"""
The Sahl ATM: its cash pool, one-time codes, withdraw, deposit and the SMS inbox.

Same idea as wallet.py: the views only read the request and call these methods.
Rows are always locked in this order: Zilo, the pool, the customer, then the code.
"""

import re
import secrets

from django.db import transaction as db
from django.db.models import Q
from django.utils import timezone

from .models import (ZERO, Account, AtmMovement, Customer, OtpCode, SmsMessage, Transaction,
                     money)
from .wallet import KycRequired

POOL_NAME = "Sahl ATM Pool"
POOL_SHORT = "This ATM doesn't have enough cash now. Try a smaller amount."
NO_CODE = "This code no longer works. Ask for a new one."
CODE_IN_TEXT = re.compile(r"\b[0-9]{6}\b")


def mask_code(text):
    return CODE_IN_TEXT.sub("••••••", text, count=1)


class Atm:
    def __init__(self, wallet):
        self.wallet = wallet

    def get_pool(self, lock=False):
        rows = Account.objects.filter(name=POOL_NAME, customer__isnull=True)
        if lock:
            rows = rows.select_for_update(of=("self",))
        return rows.first() or Account.objects.create(name=POOL_NAME)

    def balance(self):
        """For the public status page, which must never create the pool."""
        pool = Account.objects.filter(name=POOL_NAME, customer__isnull=True).first()
        return pool.balance if pool else ZERO

    def check_cash(self, pool, amount):
        # Account.withdraw would say "Not enough balance.", which clients read as the
        # customer's own balance
        if amount > pool.balance:
            raise ValueError(POOL_SHORT)

    def record_movement(self, pool, kind, amount, transaction=None, staff=None):
        return AtmMovement.objects.create(
            kind=kind, amount=amount, balance_after=pool.balance,
            transaction=transaction, staff=staff)

    def hide_closed_codes(self, customer):
        """A message keeps its code only while the code still works."""
        closed = (Q(otp__used_at__isnull=False) | Q(otp__cancelled_at__isnull=False)
                  | Q(otp__expires_at__lte=timezone.now()))
        for sms in SmsMessage.objects.filter(closed, customer=customer):
            sms.text = mask_code(sms.text)
            sms.otp = None
            sms.save(update_fields=["text", "otp"])

    def inbox(self, customer):
        self.hide_closed_codes(customer)
        return SmsMessage.objects.filter(customer=customer).select_related("otp")

    @db.atomic
    def refill(self, staff, amount):
        self.wallet.get_zilo(lock=True)
        pool = self.get_pool(lock=True)
        pool.deposit(amount)
        return self.record_movement(pool, AtmMovement.REFILL, amount, staff=staff)

    @db.atomic
    def request_code(self, phone, amount):
        """Sends a code by SMS. It never says whether the wallet has enough money."""
        customer = self.wallet.find_customer(phone)
        self.wallet.get_zilo(lock=True)
        self.check_cash(self.get_pool(lock=True), amount)
        customer = self.wallet.lock_active(customer)
        now = timezone.now()
        codes = OtpCode.objects.filter(customer=customer)
        if codes.filter(created_at__gt=now - OtpCode.CODES_WINDOW).count() >= OtpCode.MAX_CODES:
            raise ValueError("Too many codes. Try again in 10 minutes.")
        codes.filter(used_at=None, cancelled_at=None).update(cancelled_at=now)
        self.hide_closed_codes(customer)
        code = f"{secrets.randbelow(10 ** 6):06d}"
        salt = secrets.token_hex(16)
        otp = OtpCode.objects.create(
            customer=customer, amount=amount, salt=salt,
            code_hash=OtpCode.hash_code(salt, customer.pk, amount, code),
            created_at=now, expires_at=now + OtpCode.LIFETIME)
        SmsMessage.objects.create(
            customer=customer, otp=otp,
            text=f"Your Sahl ATM code is {code}. It withdraws {amount:,.2f} EGP "
                 "and works for 5 minutes. Never share it.")
        return otp

    def withdraw(self, request_id, code):
        otp = OtpCode.objects.select_related("customer").filter(
            request_id=request_id, customer__is_active=True).first()
        if otp is None:
            raise ValueError(NO_CODE)
        # money still on an expired card counts. Its refund commits on its own, so it stays
        self.wallet.close_expired_card(otp.customer)
        problem = None
        # durable: an outer rollback would erase the count of wrong tries
        with db.atomic(durable=True):
            zilo = self.wallet.get_zilo(lock=True)
            pool = self.get_pool(lock=True)
            customer = self.wallet.lock(otp.customer)
            otp = OtpCode.objects.select_for_update().get(pk=otp.pk)
            if (not customer.is_active or otp.used_at or otp.cancelled_at
                    or otp.is_out_of_time()):
                problem = NO_CODE
            elif not otp.matches(code):
                problem = self.count_wrong(otp)
            else:
                self.check_cash(pool, otp.amount)
                fee = self.wallet.charge(zilo, customer, otp.amount)
                pool.withdraw(otp.amount)
                receipt = self.wallet.record(
                    Transaction(kind=Transaction.CASH_OUT), customer, otp.amount, fee,
                    "Sahl ATM withdrawal")
                self.record_movement(pool, AtmMovement.WITHDRAWAL, otp.amount,
                                     transaction=receipt)
                otp.used_at = timezone.now()
                otp.save(update_fields=["used_at"])
                SmsMessage.objects.create(
                    customer=customer,
                    text=f"You withdrew {otp.amount:,.2f} EGP at a Sahl ATM. "
                         f"Fee {fee:,.2f} EGP. Reference {receipt.ref_id}.")
            self.hide_closed_codes(customer)
        if problem:  # raised after the block, so the wrong try stays saved
            raise ValueError(problem)
        return receipt

    def count_wrong(self, otp):
        otp.wrong_attempts += 1
        left = OtpCode.MAX_WRONG - otp.wrong_attempts
        if left == 0:
            otp.cancelled_at = timezone.now()
        otp.save(update_fields=["wrong_attempts", "cancelled_at"])
        if left == 0:
            return "Wrong code 3 times. Ask for a new one."
        return f"Wrong code. {left} {'try' if left == 1 else 'tries'} left."

    @db.atomic
    def deposit(self, phone, amount):
        customer = self.wallet.find_customer(phone)
        zilo = self.wallet.get_zilo(lock=True)
        pool = self.get_pool(lock=True)
        customer = self.wallet.lock_active(customer)
        if customer.wallet_access != Customer.FULL:
            # the terminal is public, so this does not mention the ID
            raise KycRequired("This wallet can't take deposits now. Open the Sahl app to see why.")
        fee = self.wallet.calculate_fee(amount)
        customer.deposit(money(amount - fee))
        if fee > 0:
            zilo.deposit(fee)
        pool.deposit(amount)
        receipt = self.wallet.record(
            Transaction(kind=Transaction.CASH_IN), customer, amount, fee, "Sahl ATM deposit")
        self.record_movement(pool, AtmMovement.DEPOSIT, amount, transaction=receipt)
        SmsMessage.objects.create(
            customer=customer,
            text=f"{amount - fee:,.2f} EGP was added to your wallet. "
                 f"Fee {fee:,.2f} EGP. Reference {receipt.ref_id}.")
        return receipt
