"""
The classes from main.py, turned into Django ORM models.

main.py class        ->  Django model (database table)
---------------------------------------------------------------
Account              ->  Account            (zilo_account)
Customer(Account)    ->  Customer(Account)  (zilo_customer, linked to zilo_account)
Company              ->  Company            (zilo_company)
the bills dict       ->  Bill               (zilo_bill)
(new)                ->  Institution        (zilo_institution, schools and colleges)
Transaction          ->  Transaction        (zilo_transaction)
Payment              ->  Payment(Transaction)
BillPayment          ->  BillPayment(Payment)
TuitionPayment       ->  TuitionPayment(Payment)
MobileRecharge       ->  MobileRecharge(Payment)
Wallet               ->  not a model, see wallet.py
Storage              ->  not needed, the ORM saves to PostgreSQL
Admin                ->  not needed, Django's own User with is_staff=True

Money is stored as Decimal (never float) so 0.1 + 0.2 is exactly 0.3.
"""

from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

ZERO = Decimal("0.00")


def money(value):
    """Rounds to 2 decimal places, half up: 1.785 -> 1.79 (same as SQL ROUND)."""
    return Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def money_field(**kwargs):
    return models.DecimalField(max_digits=12, decimal_places=2, **kwargs)


class Account(models.Model):
    """Base class for anything that holds money (customers and Zilo itself)."""

    name = models.CharField(max_length=100)
    balance = money_field(default=ZERO)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(check=Q(balance__gte=0), name="account_balance_not_negative"),
        ]

    def __str__(self):
        return self.name

    def get_balance(self):
        return self.balance

    def deposit(self, amount):
        if amount <= 0:
            raise ValueError("Amount must be greater than zero.")
        self.balance = money(self.balance + amount)
        self.save(update_fields=["balance"])

    def withdraw(self, amount):
        if amount <= 0:
            raise ValueError("Amount must be greater than zero.")
        if amount > self.balance:
            raise ValueError("Not enough balance.")
        self.balance = money(self.balance - amount)
        self.save(update_fields=["balance"])


class Customer(Account):
    """A wallet customer. Logs in with phone number and a 4-digit PIN.

    Multi-table inheritance: name and balance live in the Account table,
    phone and credit live here. Django joins the two tables for us.

    The PIN is stored as the password of a linked Django User, so Django hashes
    it (PBKDF2 + salt) and DRF can give the customer a login token.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="customer"
    )
    phone = models.CharField(max_length=11, unique=True)
    credit = money_field(default=ZERO)
    is_active = models.BooleanField(default=True)  # False = deleted (soft delete)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(check=Q(credit__gte=0), name="customer_credit_not_negative"),
        ]

    def __str__(self):
        return f"{self.name} ({self.phone})"

    @staticmethod
    def check_pin_format(pin):
        if not (len(pin) == 4 and pin.isdigit()):
            raise ValueError("PIN must be exactly 4 digits.")

    def has_pin(self):
        return self.user.has_usable_password()

    def set_pin(self, pin):
        Customer.check_pin_format(pin)
        self.user.set_password(pin)
        self.user.save(update_fields=["password"])

    def check_pin(self, pin):
        return self.user.check_password(pin)

    def get_credit(self):
        return self.credit

    def add_credit(self, credit):
        if credit <= 0:
            raise ValueError("Credit must be greater than zero.")
        self.credit = money(self.credit + credit)
        self.save(update_fields=["credit"])


class Company(models.Model):
    """A company the customer can pay bills to.

    id_label is the ID used to find the customer's bill (e.g. "Landline number").
    If uses_phone is True, the customer's own phone number is used as the ID.
    """

    name = models.CharField(max_length=100, unique=True)
    category = models.CharField(max_length=50)
    id_label = models.CharField(max_length=50)
    uses_phone = models.BooleanField(default=False)

    class Meta:
        verbose_name_plural = "companies"
        ordering = ["name"]

    def __str__(self):
        return self.describe()

    def describe(self):
        return f"{self.name} ({self.category})"


class Bill(models.Model):
    """An unpaid bill that an admin added. Replaces the random bills of main.py.

    One bill per (company, bill ID), like the "company|bill_id" key in main.py.
    To issue a new bill for the same ID, the admin edits the amount and unticks is_paid.
    """

    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name="bills")
    bill_id = models.CharField(max_length=20)
    amount = money_field()
    is_paid = models.BooleanField(default=False)

    class Meta:
        ordering = ["company__name", "bill_id"]
        constraints = [
            models.UniqueConstraint(fields=["company", "bill_id"], name="one_bill_per_company_id"),
            models.CheckConstraint(check=Q(amount__gt=0), name="bill_amount_positive"),
        ]

    def __str__(self):
        return f"{self.company.name} | {self.bill_id} | {self.amount} EGP"


class Institution(models.Model):
    """A school or college the customer can pay fees to. Added by the admin,
    like companies, so customers pick one from a list instead of typing a name."""

    SCHOOL = "School"
    COLLEGE = "College"
    KIND_CHOICES = [(SCHOOL, SCHOOL), (COLLEGE, COLLEGE)]

    name = models.CharField(max_length=100, unique=True)
    kind = models.CharField(max_length=10, choices=KIND_CHOICES)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.kind})"


class Transaction(models.Model):
    """One record of money moving, with a unique reference ID like ZL000001."""

    CASH_IN = "Cash in"
    CASH_OUT = "Cash out"
    SEND = "Send money"
    BILL = "Bill"
    TUITION = "Tuition"
    RECHARGE = "Mobile recharge"
    KIND_CHOICES = [(kind, kind) for kind in (CASH_IN, CASH_OUT, SEND, BILL, TUITION, RECHARGE)]

    ref_id = models.CharField(max_length=8, unique=True)
    kind = models.CharField(max_length=20, choices=KIND_CHOICES)
    customer = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="transactions"
    )
    receiver = models.ForeignKey(
        Customer,
        on_delete=models.PROTECT,
        related_name="received_transactions",
        null=True,
        blank=True,
    )
    amount = money_field()
    fee = money_field(default=ZERO)
    details = models.CharField(max_length=255)
    time = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(check=Q(amount__gt=0), name="transaction_amount_positive"),
            models.CheckConstraint(check=Q(fee__gte=0), name="transaction_fee_not_negative"),
        ]

    def __str__(self):
        return self.describe()

    def describe(self):
        return (f"{self.ref_id} | {self.time:%Y-%m-%d %H:%M} | {self.kind} | "
                f"{self.amount:.2f} EGP | fee {self.fee:.2f} EGP | {self.details}")


class Payment(Transaction):
    """Base class for anything the customer can pay for.

    Multi-table inheritance: a BillPayment row has a row in zilo_transaction
    (ref_id, amount, fee...), one in zilo_payment and one in zilo_billpayment.
    """

    KIND = "Payment"

    def payment_details(self):
        return f"Payment of {self.amount} EGP"

    def after_payment(self, customer):
        """Runs after the money is taken. Most payments do nothing extra."""
        pass


class BillPayment(Payment):
    """Paying a bill to a company."""

    KIND = Transaction.BILL

    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name="payments")
    bill_id = models.CharField(max_length=20)

    def payment_details(self):
        return (f"{self.company.category} bill to {self.company.name} "
                f"for {self.company.id_label} {self.bill_id}")


class TuitionPayment(Payment):
    """Paying school or college fees."""

    KIND = Transaction.TUITION

    institution = models.ForeignKey(
        Institution, on_delete=models.PROTECT, related_name="payments")
    student_id = models.CharField(max_length=30)

    def payment_details(self):
        return (f"{self.institution.kind} fees to {self.institution.name} "
                f"for student ID {self.student_id}")


class MobileRecharge(Payment):
    """Buying mobile credit for calls. 30% tax: 1 EGP paid gives 0.70 EGP credit."""

    KIND = Transaction.RECHARGE
    CREDIT_RATIO = Decimal("0.70")

    credit_added = money_field(default=ZERO)

    def get_credit(self):
        return money(self.amount * self.CREDIT_RATIO)

    def payment_details(self):
        return f"Recharge gives {self.get_credit()} EGP credit"

    def after_payment(self, customer):
        self.credit_added = self.get_credit()
        customer.add_credit(self.credit_added)
