"""
Wallet: every money operation, same methods as the Wallet class in main.py.

The API views only read the request and call these methods. All the rules
(fees, balance checks, bills) live here, in one place.

Each money method runs inside db.atomic(): either every change is saved
(balances, Zilo fee, transaction record) or none of them is.
The Zilo account row is locked first (select_for_update), so two requests
can't change money at the same time or get the same ref_id.
"""

import secrets
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import transaction as db
from django.db.models import Q
from django.utils import timezone
from rest_framework.authtoken.models import Token

from .models import (ZERO, Account, Bill, Block, CardPurchase, Customer, DepositRequest,
                     KycSubmission, Transaction, VirtualCard, money)

BLOCKED_MESSAGE = "You can't do this with this person."
NO_ACCOUNT = "No account with this phone number."


class KycRequired(ValueError):
    """This service is locked until staff approve the customer's National ID."""


class Wallet:
    """Does every money operation. Zilo takes a fee on each one."""

    FEE_RATE = Decimal("0.01")
    ZILO_NAME = "Zilo"

    # ---------- helpers ----------

    def get_zilo(self, lock=False):
        """Returns Zilo's own account (an Account that is not a Customer)."""
        accounts = Account.objects.filter(name=self.ZILO_NAME, customer__isnull=True)
        if lock:
            accounts = accounts.select_for_update(of=("self",))
        zilo = accounts.first()
        if zilo is None:
            zilo = Account.objects.create(name=self.ZILO_NAME)
        return zilo

    def lock(self, customer):
        """Re-reads the customer from the database and locks the row until commit."""
        return Customer.objects.select_for_update().get(pk=customer.pk)

    def lock_active(self, customer):
        """lock() for a request that may have waited while the account was turned off."""
        customer = self.lock(customer)
        if not customer.is_active:
            raise ValueError(NO_ACCOUNT)
        return customer

    def check_full_access(self, customer):
        """Call it on the locked customer, so a pause also stops a waiting request."""
        if customer.wallet_access != Customer.FULL:
            raise KycRequired("This service is locked until we approve your National ID.")

    def calculate_fee(self, amount):
        return money(amount * self.FEE_RATE)

    def charge(self, zilo, customer, amount):
        """Takes amount + fee from the customer and gives the fee to Zilo."""
        if amount <= 0:
            raise ValueError("Amount must be greater than zero.")
        fee = self.calculate_fee(amount)
        customer.withdraw(money(amount + fee))
        if fee > 0:
            zilo.deposit(fee)
        return fee

    def record(self, transaction, customer, amount, fee, details, receiver=None):
        """Fills in and saves a Transaction (or a Payment subclass)."""
        transaction.ref_id = f"ZL{Transaction.objects.count() + 1:06d}"
        transaction.customer = customer
        transaction.receiver = receiver
        transaction.amount = amount
        transaction.fee = fee
        transaction.details = details
        transaction.save()
        return transaction

    def find_customer(self, phone):
        customer = Customer.objects.filter(phone=phone, is_active=True).first()
        if customer is None:
            raise ValueError(NO_ACCOUNT)
        return customer

    def check_pin(self, customer, pin):
        if not customer.check_pin(pin):
            raise ValueError("Wrong PIN.")

    # ---------- account ----------

    @db.atomic
    def create_account(self, name, phone, pin):
        name = name.strip()
        if not name:
            raise ValueError("Name cannot be empty.")
        if not (len(phone) == 11 and phone.isdigit() and phone.startswith("01")):
            raise ValueError("Phone must be 11 digits and start with 01.")
        Customer.check_pin_format(pin)
        if Customer.objects.filter(phone=phone).exists() or User.objects.filter(username=phone).exists():
            raise ValueError("An account with this phone already exists.")
        user = User.objects.create_user(username=phone, first_name=name)
        customer = Customer.objects.create(user=user, name=name, phone=phone)
        customer.set_pin(pin)
        return customer

    def login(self, phone, pin):
        """Checks phone + PIN and returns (customer, token key)."""
        customer = self.find_customer(phone)
        if not customer.check_pin(pin):
            raise ValueError("Wrong PIN.")
        token, _ = Token.objects.get_or_create(user=customer.user)
        return customer, token.key

    def logout(self, customer):
        Token.objects.filter(user=customer.user).delete()

    def set_pin(self, customer, old_pin, new_pin):
        if not customer.check_pin(old_pin):
            raise ValueError("Wrong PIN.")
        customer.set_pin(new_pin)

    @db.atomic
    def delete_account(self, customer, pin):
        """Soft delete: the row stays (old transactions point to it) but it can't log in."""
        self.check_pin(customer, pin)
        self.close_card(customer)  # money on a live card goes back first
        customer = self.lock(customer)  # read the balance again, with the card money in it
        if customer.balance > 0:
            # raising inside atomic also undoes the card closing
            raise ValueError("Your wallet still has money. Cash out first, then delete it.")
        if customer.kyc_submissions.filter(status=KycSubmission.PENDING).exists():
            raise ValueError("We are checking your ID. Delete the account after that.")
        if customer.deposit_requests.filter(status=DepositRequest.PENDING).exists():
            raise ValueError("The bank is checking your deposit. Delete the account after that.")
        # frees the National ID number; the photos stay, because the account is only soft deleted
        customer.kyc_submissions.filter(status=KycSubmission.APPROVED).update(
            status=KycSubmission.REPLACED)
        customer.is_active = False
        # that number can now belong to somebody else, so a reactivated account verifies again.
        # A rejected replacement must not keep the days of the old approval either
        customer.kyc_status = Customer.UNVERIFIED
        customer.kyc_deadline = None
        customer.save(update_fields=["is_active", "kyc_status", "kyc_deadline"])
        customer.user.is_active = False
        customer.user.save(update_fields=["is_active"])
        self.logout(customer)

    # ---------- money ----------

    def add_cash(self, zilo, customer, amount, fee, details):
        """Adds amount - fee to the wallet and the fee to Zilo. Both rows are already locked."""
        customer.deposit(money(amount - fee))
        if fee > 0:
            zilo.deposit(fee)
        return self.record(Transaction(kind=Transaction.CASH_IN), customer, amount, fee, details)

    @db.atomic
    def cash_in(self, customer, amount):
        zilo = self.get_zilo(lock=True)
        customer = self.lock_active(customer)
        self.check_full_access(customer)
        return self.add_cash(zilo, customer, amount, self.calculate_fee(amount), "Cash in")

    @db.atomic
    def cash_out(self, customer, amount):
        zilo = self.get_zilo(lock=True)
        customer = self.lock_active(customer)
        fee = self.charge(zilo, customer, amount)
        return self.record(Transaction(kind=Transaction.CASH_OUT), customer, amount, fee, "Cash out")

    @db.atomic
    def send_money(self, customer, receiver_phone, amount):
        if receiver_phone == customer.phone:
            raise ValueError("You cannot send money to yourself.")
        zilo = self.get_zilo(lock=True)
        receiver = self.lock_active(self.find_customer(receiver_phone))
        if Block.objects.filter(blocker=receiver, blocked=customer).exists():
            raise ValueError(BLOCKED_MESSAGE)
        customer = self.lock_active(customer)
        self.check_full_access(customer)
        fee = self.charge(zilo, customer, amount)
        receiver.deposit(amount)
        return self.record(Transaction(kind=Transaction.SEND), customer, amount, fee,
                           f"To {receiver.name} ({receiver.phone})", receiver)

    @db.atomic
    def pay(self, customer, payment):
        """Pays any Payment subclass: BillPayment, TuitionPayment or MobileRecharge."""
        zilo = self.get_zilo(lock=True)
        customer = self.lock_active(customer)
        self.check_full_access(customer)
        fee = self.charge(zilo, customer, payment.amount)
        payment.after_payment(customer)
        payment.kind = payment.KIND
        return self.record(payment, customer, payment.amount, fee, payment.payment_details())

    # ---------- bills ----------

    def check_bill(self, company, bill_id):
        """Returns the unpaid bill amount for this ID (0 = no bill)."""
        bill = Bill.objects.filter(company=company, bill_id=bill_id, is_paid=False).first()
        return bill.amount if bill else Decimal("0.00")

    @db.atomic
    def pay_bill(self, customer, payment):
        """payment is a BillPayment with company and bill_id set. The amount comes from the bill."""
        self.get_zilo(lock=True)
        bill = (Bill.objects.select_for_update()
                .filter(company=payment.company, bill_id=payment.bill_id, is_paid=False).first())
        if bill is None:
            raise ValueError("There is no bill to pay.")
        payment.amount = bill.amount
        transaction = self.pay(customer, payment)
        bill.is_paid = True
        bill.save(update_fields=["is_paid"])
        return transaction

    # ---------- 24-hour card ----------

    @db.atomic
    def create_card(self, customer, limit, pin):
        """The wallet pays limit + fee. The limit then sits on the card. Returns (card, receipt)."""
        self.check_pin(customer, pin)
        zilo = self.get_zilo(lock=True)
        customer = self.lock_active(customer)
        self.check_full_access(customer)
        if customer.cards.filter(status__in=VirtualCard.LIVE_STATUSES).exists():
            raise ValueError("You already have a card. You can have one at a time.")
        fee = self.charge(zilo, customer, limit)
        now = timezone.now()
        card = VirtualCard.objects.create(
            customer=customer, number=self.new_card_number(), limit=limit,
            created_at=now, expires_at=now + VirtualCard.LIFETIME)
        receipt = self.record(Transaction(kind=Transaction.CARD), customer, limit, fee,
                              f"24-hour card ending {card.last4}")
        return card, receipt

    def new_card_number(self):
        """0000 + 12 random digits. No real bank card starts with 0000."""
        while True:
            number = f"0000{secrets.randbelow(10 ** 12):012d}"
            if not VirtualCard.objects.filter(number=number).exists():
                return number

    def get_live_card(self, customer):
        """Locks and returns the card that works right now."""
        card = (VirtualCard.objects.select_for_update()
                .filter(customer=customer, status__in=VirtualCard.LIVE_STATUSES).first())
        if card is None or card.is_out_of_time():
            raise ValueError("You don't have a live card.")
        return card

    @db.atomic
    def close_card(self, customer, only_if_expired=False):
        """Ends the live card and gives back what was not spent, once.

        The card row is locked and must still be live, so two requests at the
        same moment can't both give the money back.
        """
        self.get_zilo(lock=True)
        customer = self.lock(customer)
        card = (VirtualCard.objects.select_for_update()
                .filter(customer=customer, status__in=VirtualCard.LIVE_STATUSES).first())
        if card is None or (only_if_expired and not card.is_out_of_time()):
            return None
        returned = card.left
        if card.is_out_of_time():
            card.status, card.ended_at = VirtualCard.EXPIRED, card.expires_at
        else:
            card.status, card.ended_at = VirtualCard.ENDED, timezone.now()
        card.returned = returned
        card.save(update_fields=["status", "ended_at", "returned"])
        if returned > 0:
            customer.deposit(returned)
            self.record(Transaction(kind=Transaction.CARD_REFUND), customer, returned, ZERO,
                        f"Unspent money from card ending {card.last4}")
        return card

    def close_expired_card(self, customer):
        """Called before every customer request. Returns True if a card was closed.

        It runs in its own transaction: if the request fails afterwards,
        the money that came back stays in the wallet.
        """
        is_expired = customer.cards.filter(
            status__in=VirtualCard.LIVE_STATUSES, expires_at__lte=timezone.now()).exists()
        return is_expired and self.close_card(customer, only_if_expired=True) is not None

    def end_card(self, customer):
        card = self.close_card(customer)
        if card is None:
            raise ValueError("You don't have a live card.")
        return card

    @db.atomic
    def set_card_frozen(self, customer, is_frozen):
        card = self.get_live_card(customer)
        card.status = VirtualCard.FROZEN if is_frozen else VirtualCard.ACTIVE
        card.save(update_fields=["status"])
        return card

    @db.atomic
    def reveal_card(self, customer, pin):
        self.check_pin(customer, pin)
        return self.get_live_card(customer)

    @db.atomic
    def buy_with_card(self, customer, number, expiry, cvv, shop, amount):
        """A pretend shop. There is no real bank, so only the owner can try the card here."""
        card = self.get_live_card(customer)
        if card.number != number or card.expiry != expiry or not card.check_cvv(cvv):
            raise ValueError("Wrong card number, expiry date or CVV.")
        if card.status == VirtualCard.FROZEN:
            raise ValueError("This card is frozen.")
        if amount > card.left:
            raise ValueError("Not enough money on this card.")
        card.spent = money(card.spent + amount)
        card.save(update_fields=["spent"])
        CardPurchase.objects.create(card=card, shop=shop, amount=amount)
        return card

    # ---------- reports ----------

    def history(self, customer):
        return Transaction.objects.filter(Q(customer=customer) | Q(receiver=customer))

    def profit(self):
        return self.get_zilo().get_balance()
