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
(new)                ->  VirtualCard, CardPurchase         (24-hour card)
(new)                ->  Friendship, Block, MoneyRequest   (friends)
(new)                ->  AtmMovement, SmsMessage, OtpCode  (Sahl ATM)
(new)                ->  KycSubmission                     (National ID check)
(new)                ->  SimulatorConfig, DepositRequest   (pretend bank)
Wallet               ->  not a model, see wallet.py
Storage              ->  not needed, the ORM saves to PostgreSQL
Admin                ->  not needed, Django's own User with is_staff=True

Money is stored as Decimal (never float) so 0.1 + 0.2 is exactly 0.3.
"""

import hashlib
import hmac
import secrets
import uuid
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Greatest, Least
from django.utils import timezone

from .storage import PrivateKycStorage, kyc_file_path

ZERO = Decimal("0.00")
MAX_BALANCE = Decimal("9999999999.99")  # the largest value money_field() holds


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
        if self.balance + amount > MAX_BALANCE:
            raise ValueError("This amount is too large.")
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

    # National ID check. wallet_access below is the one rule built on these fields.
    UNVERIFIED, PENDING, APPROVED, REJECTED = "unverified", "pending", "approved", "rejected"
    KYC_CHOICES = [(s, s) for s in (UNVERIFIED, PENDING, APPROVED, REJECTED)]
    FULL, WITHDRAW_ONLY = "full", "withdraw_only"
    KYC_DAYS = timedelta(days=7)

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="customer"
    )
    phone = models.CharField(max_length=11, unique=True)
    credit = money_field(default=ZERO)
    is_active = models.BooleanField(default=True)  # False = deleted (soft delete)
    kyc_status = models.CharField(max_length=10, choices=KYC_CHOICES, default=UNVERIFIED)
    kyc_deadline = models.DateTimeField(null=True, blank=True)  # only for customers from before eKYC
    kyc_paused = models.BooleanField(default=False)  # set only by staff
    kyc_review_note = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(check=Q(credit__gte=0), name="customer_credit_not_negative"),
            models.CheckConstraint(
                check=Q(kyc_status__in=["unverified", "pending", "approved", "rejected"]),
                name="customer_kyc_status_known",
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.phone})"

    def deposit(self, amount):
        """The money left on a live card keeps its room, so its refund always fits.

        close_card ends the card before it pays the refund, so the refund is not counted twice.
        """
        card = self.cards.filter(status__in=VirtualCard.LIVE_STATUSES).first()
        if card and self.balance + card.left + amount > MAX_BALANCE:
            raise ValueError("This amount is too large.")
        super().deposit(amount)

    # The deadline is compared when it is read, so no job has to run at that moment.
    @property
    def is_in_grace(self):
        """A customer from before eKYC who still has time to upload."""
        return (self.kyc_status != self.APPROVED and self.kyc_deadline is not None
                and timezone.now() < self.kyc_deadline)

    @property
    def wallet_access(self):
        if self.kyc_paused:
            return self.WITHDRAW_ONLY
        if self.kyc_status == self.APPROVED or self.is_in_grace:
            return self.FULL
        return self.WITHDRAW_ONLY

    @property
    def is_paused(self):
        """What the customer sees as "paused": by staff, or because the deadline passed."""
        is_late = (self.kyc_status != self.APPROVED and self.kyc_deadline is not None
                   and timezone.now() >= self.kyc_deadline)
        return self.kyc_paused or is_late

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
    CARD = "24-hour card"
    CARD_REFUND = "Card refund"
    KIND_CHOICES = [
        (kind, kind)
        for kind in (CASH_IN, CASH_OUT, SEND, BILL, TUITION, RECHARGE, CARD, CARD_REFUND)
    ]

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


class VirtualCard(models.Model):
    """A 24-hour virtual card loaded from the customer's wallet.

    Numbers start with 0000 so nobody mistakes them for a real bank card.
    The CVV is never stored: it is worked out from the card and SECRET_KEY with HMAC.
    """

    ACTIVE = "active"
    FROZEN = "frozen"
    EXPIRED = "expired"
    ENDED = "ended"
    LIVE_STATUSES = (ACTIVE, FROZEN)
    STATUS_CHOICES = [(s, s) for s in (ACTIVE, FROZEN, EXPIRED, ENDED)]

    LIFETIME = timedelta(hours=24)
    MIN_LIMIT = Decimal("50.00")
    MAX_LIMIT = Decimal("5000.00")

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="cards")
    number = models.CharField(max_length=16, unique=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=ACTIVE)
    limit = money_field()
    spent = money_field(default=ZERO)
    returned = money_field(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                check=Q(limit__gte=Decimal("50.00"), limit__lte=Decimal("5000.00")),
                name="card_limit_in_range",
            ),
            models.CheckConstraint(
                check=Q(spent__gte=0, spent__lte=F("limit")),
                name="card_spent_between_zero_and_limit",
            ),
            models.CheckConstraint(
                check=Q(returned__isnull=True) | Q(returned__gte=0),
                name="card_returned_not_negative",
            ),
            models.UniqueConstraint(
                fields=["customer"],
                condition=Q(status__in=["active", "frozen"]),
                name="one_live_card_per_customer",
            ),
        ]

    def __str__(self):
        return f"Card •••• {self.last4} ({self.customer.name}, {self.status})"

    @property
    def is_live(self):
        return self.status in self.LIVE_STATUSES

    @property
    def last4(self):
        return self.number[-4:]

    @property
    def expiry(self):
        """MM/YY, the date online shops ask for. The card itself still stops after 24 hours."""
        return timezone.localtime(self.expires_at).strftime("%m/%y")

    @property
    def left(self):
        return money(self.limit - self.spent) if self.is_live else ZERO

    def is_out_of_time(self):
        return timezone.now() >= self.expires_at

    def get_cvv(self):
        """3-digit CVV worked out with HMAC (never saved in the database)."""
        message = f"zilo-cvv:{self.pk}:{self.number}".encode()
        digest = hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).digest()
        return f"{int.from_bytes(digest[:4], 'big') % 1000:03d}"

    def check_cvv(self, cvv):
        return secrets.compare_digest(self.get_cvv().encode(), cvv.encode())


class CardPurchase(models.Model):
    """One shop purchase made with a 24-hour virtual card."""

    card = models.ForeignKey(VirtualCard, on_delete=models.PROTECT, related_name="purchases")
    shop = models.CharField(max_length=100)
    amount = money_field()
    time = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-time", "-id"]
        constraints = [
            models.CheckConstraint(check=Q(amount__gt=0), name="card_purchase_amount_positive"),
        ]

    def __str__(self):
        return f"{self.shop} | {self.amount:.2f} EGP"


class Friendship(models.Model):
    """One row per pair of customers: pending until accepted."""

    PENDING = "pending"
    ACCEPTED = "accepted"
    STATUS_CHOICES = [(PENDING, PENDING), (ACCEPTED, ACCEPTED)]

    sender = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="sent_friendships"
    )
    receiver = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="received_friendships"
    )
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                check=~Q(sender=F("receiver")),
                name="friendship_not_self",
            ),
            models.UniqueConstraint(
                Least("sender", "receiver"),
                Greatest("sender", "receiver"),
                name="one_friendship_per_pair",
            ),
        ]

    def __str__(self):
        return f"{self.sender.name} -> {self.receiver.name} ({self.status})"


class Block(models.Model):
    """blocker has blocked blocked from sending money or requests to them."""

    blocker = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="blocks_made"
    )
    blocked = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="blocks_received"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                check=~Q(blocker=F("blocked")),
                name="block_not_self",
            ),
            models.UniqueConstraint(
                fields=["blocker", "blocked"],
                name="one_block_per_direction",
            ),
        ]

    def __str__(self):
        return f"{self.blocker.name} blocked {self.blocked.name}"


class MoneyRequest(models.Model):
    """A friend asking another friend to send money."""

    WAITING = "waiting"
    PAID = "paid"
    DECLINED = "declined"
    CANCELLED = "cancelled"
    STATUS_CHOICES = [(s, s) for s in (WAITING, PAID, DECLINED, CANCELLED)]

    requester = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="money_requests_sent"
    )
    payer = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="money_requests_received"
    )
    amount = money_field()
    note = models.CharField(max_length=60, blank=True, default="")
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=WAITING)
    transaction = models.OneToOneField(
        Transaction,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="money_request",
    )
    time = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-time", "-id"]
        constraints = [
            models.CheckConstraint(
                check=Q(amount__gt=0),
                name="money_request_amount_positive",
            ),
            models.CheckConstraint(
                check=~Q(requester=F("payer")),
                name="money_request_not_self",
            ),
        ]

    def __str__(self):
        return f"{self.requester.name} asked {self.payer.name} for {self.amount:.2f} EGP ({self.status})"


class AtmMovement(models.Model):
    """Every change of the cash in the Sahl ATM pool.

    A staff refill has no customer, so it can't be a Transaction.
    """

    REFILL = "refill"
    DEPOSIT = "deposit"
    WITHDRAWAL = "withdrawal"
    KIND_CHOICES = [(k, k) for k in (REFILL, DEPOSIT, WITHDRAWAL)]

    kind = models.CharField(max_length=10, choices=KIND_CHOICES)
    amount = money_field()
    balance_after = money_field()
    transaction = models.OneToOneField(
        Transaction, on_delete=models.PROTECT, null=True, blank=True, related_name="atm_movement")
    staff = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True,
        related_name="atm_refills")
    time = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(check=Q(amount__gt=0), name="atm_movement_amount_positive"),
            models.CheckConstraint(
                check=Q(balance_after__gte=0), name="atm_movement_balance_not_negative"),
            models.CheckConstraint(
                check=(Q(kind="refill", staff__isnull=False, transaction__isnull=True)
                       | Q(kind__in=["deposit", "withdrawal"], staff__isnull=True,
                           transaction__isnull=False)),
                name="atm_movement_has_one_source",
            ),
        ]

    def __str__(self):
        return f"{self.kind} {self.amount:.2f} EGP"


class OtpCode(models.Model):
    """A code that lets the Sahl ATM pay out one amount, once. Only its hash is saved."""

    LIFETIME = timedelta(minutes=5)
    MAX_WRONG = 3
    MAX_CODES = 5
    CODES_WINDOW = timedelta(minutes=10)

    request_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="otp_codes")
    amount = money_field()
    salt = models.CharField(max_length=32)
    code_hash = models.CharField(max_length=64)
    wrong_attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(check=Q(amount__gt=0), name="otp_amount_positive"),
            models.CheckConstraint(check=Q(wrong_attempts__lte=3), name="otp_at_most_3_wrong"),
            models.CheckConstraint(
                check=Q(used_at__isnull=True) | Q(cancelled_at__isnull=True),
                name="otp_used_or_cancelled",
            ),
            models.UniqueConstraint(
                fields=["customer"],
                condition=Q(used_at__isnull=True, cancelled_at__isnull=True),
                name="one_open_otp_per_customer",
            ),
        ]

    def __str__(self):
        return f"Code for customer {self.customer_id}, {self.amount:.2f} EGP"

    @staticmethod
    def hash_code(salt, customer_id, amount, code):
        message = f"sahl-otp:{salt}:{customer_id}:{money(amount)}:{code}".encode()
        return hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()

    def is_out_of_time(self):
        return timezone.now() >= self.expires_at

    def is_closed(self):
        return bool(self.used_at or self.cancelled_at) or self.is_out_of_time()

    def matches(self, code):
        return hmac.compare_digest(
            self.code_hash, self.hash_code(self.salt, self.customer_id, self.amount, code))


class SmsMessage(models.Model):
    """A text message on the customer's pretend phone.

    otp is set only while the text holds a code. Atm.hide_closed_codes removes both.
    """

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="sms_messages")
    text = models.CharField(max_length=300)
    otp = models.ForeignKey(
        OtpCode, on_delete=models.SET_NULL, null=True, blank=True, related_name="sms_messages")
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]


class KycSubmission(models.Model):
    """One upload of a National ID, and what staff decided about it."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    REPLACED = "replaced"  # an older approved ID, or a deleted account: frees the number
    STATUS_CHOICES = [(s, s) for s in (PENDING, APPROVED, REJECTED, REPLACED)]

    customer = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="kyc_submissions")
    national_id_number = models.CharField(max_length=14)
    full_legal_name = models.CharField(max_length=100)
    front_image = models.FileField(storage=PrivateKycStorage(), upload_to=kyc_file_path)
    back_image = models.FileField(
        storage=PrivateKycStorage(), upload_to=kyc_file_path, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=PENDING)
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True,
        related_name="kyc_reviews")
    review_note = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            # [0-9], because \d also accepts Arabic digits
            models.CheckConstraint(
                check=Q(national_id_number__regex=r"^[0-9]{14}$"),
                name="kyc_national_id_14_digits",
            ),
            models.UniqueConstraint(
                fields=["customer"], condition=Q(status="pending"),
                name="one_pending_kyc_per_customer",
            ),
            models.UniqueConstraint(
                fields=["national_id_number"], condition=Q(status="approved"),
                name="one_approved_kyc_per_national_id",
            ),
            models.CheckConstraint(
                check=(Q(status="pending", reviewer__isnull=True, reviewed_at__isnull=True)
                       | Q(status__in=["approved", "rejected", "replaced"],
                           reviewer__isnull=False, reviewed_at__isnull=False)),
                name="kyc_reviewed_has_reviewer",
            ),
        ]

    def __str__(self):
        return f"ID of customer {self.customer_id} ({self.status})"  # never the number

    @property
    def national_id_last4(self):
        return self.national_id_number[-4:]

    @property
    def has_back(self):
        return bool(self.back_image)


class SimulatorConfig(models.Model):
    """The settings of the pretend bank. There is only one row, with id 1."""

    auto_approve_deposits = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.CheckConstraint(check=Q(id=1), name="simulator_config_one_row")]

    @classmethod
    def get_solo(cls):
        return cls.objects.get_or_create(pk=1)[0]


class DepositRequest(models.Model):
    """Money that a customer asks the bank to add to the wallet."""

    PENDING, APPROVED, DECLINED = "pending", "approved", "declined"
    STATUS_CHOICES = [(s, s) for s in (PENDING, APPROVED, DECLINED)]

    customer = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="deposit_requests")
    amount = money_field()
    fee = money_field()
    net_amount = money_field()
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=PENDING)
    transaction = models.OneToOneField(
        Transaction, on_delete=models.PROTECT, null=True, blank=True,
        related_name="deposit_request")
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.CheckConstraint(check=Q(amount__gt=0), name="deposit_amount_positive"),
            models.CheckConstraint(check=Q(fee__gte=0), name="deposit_fee_not_negative"),
            models.CheckConstraint(check=Q(net_amount__gt=0), name="deposit_net_positive"),
            models.CheckConstraint(check=Q(net_amount=F("amount") - F("fee")),
                                   name="deposit_net_is_amount_less_fee"),
            models.CheckConstraint(
                check=(Q(status="pending", transaction__isnull=True, decided_at__isnull=True)
                       | Q(status="approved", transaction__isnull=False, decided_at__isnull=False)
                       | Q(status="declined", transaction__isnull=True, decided_at__isnull=False)),
                name="deposit_status_matches_fields"),
        ]

    def __str__(self):
        return f"Deposit of {self.amount:.2f} EGP ({self.status})"
