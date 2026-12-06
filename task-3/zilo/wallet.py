"""
Wallet: every money operation, same methods as the Wallet class in main.py.

The API views only read the request and call these methods. All the rules
(fees, balance checks, bills) live here, in one place.

Each money method runs inside db.atomic(): either every change is saved
(balances, Zilo fee, transaction record) or none of them is.
The Zilo account row is locked first (select_for_update), so two requests
can't change money at the same time or get the same ref_id.
"""

from decimal import Decimal

from django.contrib.auth.models import User
from django.db import transaction as db
from django.db.models import Q
from rest_framework.authtoken.models import Token

from .models import Account, Bill, Customer, Transaction, money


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
            raise ValueError("No account with this phone number.")
        return customer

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
        if not customer.check_pin(pin):
            raise ValueError("Wrong PIN.")
        customer.is_active = False
        customer.save(update_fields=["is_active"])
        customer.user.is_active = False
        customer.user.save(update_fields=["is_active"])
        self.logout(customer)

    # ---------- money ----------

    @db.atomic
    def cash_in(self, customer, amount):
        zilo = self.get_zilo(lock=True)
        customer = self.lock(customer)
        customer.deposit(amount)
        fee = self.calculate_fee(amount)
        if fee > 0:
            customer.withdraw(fee)
            zilo.deposit(fee)
        return self.record(Transaction(kind=Transaction.CASH_IN), customer, amount, fee, "Cash in")

    @db.atomic
    def cash_out(self, customer, amount):
        zilo = self.get_zilo(lock=True)
        customer = self.lock(customer)
        fee = self.charge(zilo, customer, amount)
        return self.record(Transaction(kind=Transaction.CASH_OUT), customer, amount, fee, "Cash out")

    @db.atomic
    def send_money(self, customer, receiver_phone, amount):
        if receiver_phone == customer.phone:
            raise ValueError("You cannot send money to yourself.")
        zilo = self.get_zilo(lock=True)
        receiver = self.lock(self.find_customer(receiver_phone))
        customer = self.lock(customer)
        fee = self.charge(zilo, customer, amount)
        receiver.deposit(amount)
        return self.record(Transaction(kind=Transaction.SEND), customer, amount, fee,
                           f"To {receiver.name} ({receiver.phone})", receiver)

    @db.atomic
    def pay(self, customer, payment):
        """Pays any Payment subclass: BillPayment, TuitionPayment or MobileRecharge."""
        zilo = self.get_zilo(lock=True)
        customer = self.lock(customer)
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

    # ---------- reports ----------

    def history(self, customer):
        return Transaction.objects.filter(Q(customer=customer) | Q(receiver=customer))

    def profit(self):
        return self.get_zilo().get_balance()
