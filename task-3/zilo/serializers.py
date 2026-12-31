"""
Serializers turn models into JSON and check incoming JSON.

Two groups:
1. Input serializers for the action endpoints (cash in, send, ...).
   They only validate the request body. The Wallet does the work.
2. dynamic-rest serializers for the list endpoints. These give us
   filter{}, sort[], include[], exclude[] and sideloading for free.
"""

from decimal import Decimal

from django.conf import settings
from drf_spectacular.utils import extend_schema_field
from dynamic_rest.fields import DynamicRelationField
from dynamic_rest.serializers import DynamicModelSerializer
from rest_framework import serializers
from rest_framework.fields import empty

from .atm import mask_code
from .kyc import notifications
from .models import (Bill, BillPayment, CardPurchase, Company, Customer, DepositRequest,
                     Institution, KycSubmission, MobileRecharge, SmsMessage, TuitionPayment,
                     Transaction, VirtualCard)
from .storage import IdImageField

PHONE = {"max_length": 11, "min_length": 11}
PIN = {"max_length": 4, "min_length": 4}


def amount_field():
    return serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))


class RequiredBooleanField(serializers.BooleanField):
    """A form post without this field is an error, not False."""

    default_empty_html = empty


# ---------- 1. input serializers ----------

class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    phone = serializers.CharField(**PHONE)
    pin = serializers.CharField(**PIN)


class LoginSerializer(serializers.Serializer):
    phone = serializers.CharField(**PHONE)
    pin = serializers.CharField(**PIN)


class ChangePinSerializer(serializers.Serializer):
    old_pin = serializers.CharField(**PIN)
    new_pin = serializers.CharField(**PIN)


class PinSerializer(serializers.Serializer):
    pin = serializers.CharField(**PIN)


class AmountSerializer(serializers.Serializer):
    amount = amount_field()


class SendSerializer(serializers.Serializer):
    receiver_phone = serializers.CharField(**PHONE)
    amount = amount_field()


class BillInputSerializer(serializers.Serializer):
    company = serializers.PrimaryKeyRelatedField(queryset=Company.objects.all())
    bill_id = serializers.CharField(
        max_length=20, required=False,
        help_text="Leave empty for companies that use your phone number (electricity, water, gas).",
    )

    def validate(self, data):
        if not data["company"].uses_phone:
            bill_id = data.get("bill_id", "")
            if not bill_id.isdigit():
                raise serializers.ValidationError(
                    {"bill_id": f"{data['company'].id_label} must be digits only."})
        return data


class TuitionInputSerializer(serializers.Serializer):
    institution = serializers.PrimaryKeyRelatedField(
        queryset=Institution.objects.all(),
        help_text="School or college ID, from GET /api/institutions/")
    student_id = serializers.CharField(max_length=30)
    amount = amount_field()


class CardInputSerializer(serializers.Serializer):
    limit = serializers.DecimalField(
        max_digits=12, decimal_places=2,
        min_value=VirtualCard.MIN_LIMIT, max_value=VirtualCard.MAX_LIMIT)
    pin = serializers.CharField(**PIN)


class TestPurchaseSerializer(serializers.Serializer):
    number = serializers.CharField(min_length=16, max_length=16)
    expiry = serializers.RegexField(
        r"^(0[1-9]|1[0-2])/[0-9]{2}$",
        error_messages={"invalid": "Write the expiry date as MM/YY, like 12/26."})
    cvv = serializers.CharField(min_length=3, max_length=3)
    shop = serializers.CharField(max_length=100)
    amount = amount_field()


class PhoneSerializer(serializers.Serializer):
    phone = serializers.CharField(**PHONE)


class ContactsInputSerializer(serializers.Serializer):
    phones = serializers.ListField(
        child=serializers.CharField(max_length=50, allow_blank=True), max_length=1000)


class MoneyRequestInputSerializer(serializers.Serializer):
    phone = serializers.CharField(**PHONE)
    amount = amount_field()
    note = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")


class KycSubmitSerializer(serializers.Serializer):
    national_id_number = serializers.RegexField(
        r"^[0-9]{14}$", error_messages={"invalid": "The National ID number is 14 digits."})
    full_legal_name = serializers.CharField(max_length=100)
    front_image = IdImageField()
    back_image = IdImageField(required=False)


class PhoneAmountSerializer(serializers.Serializer):
    phone = serializers.CharField(**PHONE)
    amount = amount_field()


class AtmCodeSerializer(serializers.Serializer):
    request_id = serializers.UUIDField()
    code = serializers.RegexField(
        r"^[0-9]{6}$", error_messages={"invalid": "The code is 6 digits."})


class BankConfigSerializer(serializers.Serializer):
    auto_approve_deposits = RequiredBooleanField()


# ---------- outputs of the action endpoints ----------

class NotificationSerializer(serializers.Serializer):
    id = serializers.CharField()
    level = serializers.CharField()
    title = serializers.CharField()
    text = serializers.CharField()
    short_title = serializers.CharField()
    short_text = serializers.CharField()
    actions = serializers.ListField(child=serializers.CharField())


class ProfileSerializer(serializers.ModelSerializer):
    kyc_paused = serializers.BooleanField(source="is_paused", read_only=True)
    wallet_access = serializers.CharField(read_only=True)
    simulators_enabled = serializers.SerializerMethodField()
    notifications = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = ["id", "name", "phone", "balance", "credit", "kyc_status", "kyc_deadline",
                  "kyc_paused", "kyc_review_note", "wallet_access", "simulators_enabled",
                  "notifications"]

    def get_simulators_enabled(self, customer) -> bool:
        return settings.SIMULATORS_ENABLED

    @extend_schema_field(NotificationSerializer(many=True))
    def get_notifications(self, customer):
        return notifications(customer)


class ReceiptSerializer(serializers.ModelSerializer):
    """What the customer sees after a money action."""

    balance = serializers.DecimalField(
        source="customer.balance", max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Transaction
        fields = ["ref_id", "kind", "amount", "fee", "details", "time", "balance"]


class HistorySerializer(ReceiptSerializer):
    """A receipt in the history. Its balance is the sender's, so the receiver gets null."""

    balance = serializers.SerializerMethodField()

    @extend_schema_field(serializers.DecimalField(
        max_digits=12, decimal_places=2, allow_null=True))
    def get_balance(self, transaction):
        if transaction.customer_id != self.context["viewer"].pk:
            return None
        return f"{transaction.customer.balance:.2f}"


class DepositRequestSerializer(serializers.ModelSerializer):
    ref_id = serializers.CharField(source="transaction.ref_id", default=None, read_only=True)

    class Meta:
        model = DepositRequest
        fields = ["id", "amount", "fee", "net_amount", "status", "ref_id", "created_at",
                  "decided_at"]


class BankDepositSerializer(DepositRequestSerializer):
    customer_name = serializers.CharField(source="customer.name")
    customer_username = serializers.CharField(source="customer.user.username")
    customer_phone = serializers.CharField(source="customer.phone")

    class Meta(DepositRequestSerializer.Meta):
        fields = ["id", "customer_name", "customer_username", "customer_phone",
                  *DepositRequestSerializer.Meta.fields[1:]]


class DepositReceiptSerializer(ReceiptSerializer):
    deposit_status = serializers.CharField(source="deposit_request.status", read_only=True)

    class Meta(ReceiptSerializer.Meta):
        fields = [*ReceiptSerializer.Meta.fields, "deposit_status"]


class DepositPendingSerializer(serializers.Serializer):
    deposit_status = serializers.CharField()
    request = DepositRequestSerializer()
    detail = serializers.CharField()


class DepositsAnswerSerializer(serializers.Serializer):
    deposits = DepositRequestSerializer(many=True)


class KycSubmissionSerializer(serializers.ModelSerializer):
    """What the customer sees: never the full ID number."""

    national_id_last4 = serializers.CharField(read_only=True)
    has_back = serializers.BooleanField(read_only=True)

    class Meta:
        model = KycSubmission
        fields = ["id", "status", "full_legal_name", "national_id_last4", "has_back",
                  "review_note", "created_at", "reviewed_at"]


class KycStatusSerializer(serializers.Serializer):
    kyc_status = serializers.CharField()
    kyc_deadline = serializers.DateTimeField(allow_null=True)
    kyc_paused = serializers.BooleanField()
    kyc_review_note = serializers.CharField()
    wallet_access = serializers.CharField()
    can_submit = serializers.BooleanField()
    submission = KycSubmissionSerializer(allow_null=True)


# ---------- outputs of the pretend ATM, bank and phone ----------

class AtmStatusSerializer(serializers.Serializer):
    name = serializers.CharField()
    available_cash = serializers.DecimalField(max_digits=12, decimal_places=2)


class AtmCodeSentSerializer(serializers.Serializer):
    request_id = serializers.UUIDField()
    amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    fee = serializers.DecimalField(max_digits=14, decimal_places=2)
    total = serializers.DecimalField(max_digits=14, decimal_places=2)
    expires_at = serializers.DateTimeField()


class AtmReceiptSerializer(serializers.ModelSerializer):
    """The terminal is public, so this has no balance and no name."""

    total = serializers.SerializerMethodField()
    wallet_change = serializers.SerializerMethodField()

    class Meta:
        model = Transaction
        fields = ["ref_id", "kind", "amount", "fee", "total", "wallet_change", "time"]

    def get_total(self, row) -> str:
        return f"{row.amount + row.fee:.2f}"

    def get_wallet_change(self, row) -> str:
        if row.kind == Transaction.CASH_OUT:
            return f"{-(row.amount + row.fee):.2f}"
        return f"{row.amount - row.fee:.2f}"


class BankDepositsAnswerSerializer(serializers.Serializer):
    auto_approve_deposits = serializers.BooleanField()
    pending = BankDepositSerializer(many=True)
    recent = BankDepositSerializer(many=True)


class BankApprovalSerializer(serializers.Serializer):
    request = BankDepositSerializer()
    receipt = AtmReceiptSerializer()


class BankDeclineSerializer(serializers.Serializer):
    request = BankDepositSerializer()


class SmsSerializer(serializers.ModelSerializer):
    is_read = serializers.SerializerMethodField()
    code_expires_at = serializers.DateTimeField(
        source="otp.expires_at", default=None, read_only=True)

    class Meta:
        model = SmsMessage
        fields = ["id", "text", "created_at", "is_read", "code_expires_at"]

    def get_is_read(self, sms) -> bool:
        return sms.read_at is not None

    def to_representation(self, sms):
        data = super().to_representation(sms)
        # the code can stop working after Atm.inbox cleaned the table
        if sms.otp and sms.otp.is_closed():
            data["text"] = mask_code(data["text"])
            data["code_expires_at"] = None
        return data


class SmsInboxSerializer(serializers.Serializer):
    unread = serializers.IntegerField()
    messages = SmsSerializer(many=True)


class TokenResponseSerializer(serializers.Serializer):
    token = serializers.CharField()
    customer = ProfileSerializer()


class BillCheckResponseSerializer(serializers.Serializer):
    company = serializers.CharField()
    bill_id = serializers.CharField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    fee = serializers.DecimalField(max_digits=12, decimal_places=2)
    message = serializers.CharField()


class ProfitSerializer(serializers.Serializer):
    zilo_profit = serializers.DecimalField(max_digits=12, decimal_places=2)


class MessageSerializer(serializers.Serializer):
    detail = serializers.CharField()


class CardPurchaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = CardPurchase
        fields = ["id", "shop", "amount", "time"]


class CardSerializer(serializers.ModelSerializer):
    """The card without its number and CVV. Those need the PIN (card/reveal/)."""

    left = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    last4 = serializers.CharField(read_only=True)
    expiry = serializers.CharField(read_only=True, help_text="MM/YY, for online shops")
    purchases = CardPurchaseSerializer(many=True, read_only=True)

    class Meta:
        model = VirtualCard
        fields = ["id", "status", "limit", "spent", "left", "last4", "expiry", "created_at",
                  "expires_at", "ended_at", "returned", "purchases"]


class CardAnswerSerializer(serializers.Serializer):
    card = CardSerializer(allow_null=True)


class NewCardAnswerSerializer(serializers.Serializer):
    card = CardSerializer()
    receipt = ReceiptSerializer()


class CardSecretsSerializer(serializers.Serializer):
    number = serializers.CharField()
    expiry = serializers.CharField()
    cvv = serializers.CharField(source="get_cvv")
    expires_at = serializers.DateTimeField()


class PersonSerializer(serializers.Serializer):
    """Another customer. friends.py hides part of the name when it must."""

    id = serializers.IntegerField()
    name = serializers.CharField()
    phone = serializers.CharField()
    relation = serializers.ChoiceField(choices=["none", "friend", "sent", "received", "blocked"])


class FriendSerializer(PersonSerializer):
    since = serializers.DateTimeField()


class ContactSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    phone = serializers.CharField()
    relation = serializers.CharField()


class ContactsAnswerSerializer(serializers.Serializer):
    people = ContactSerializer(many=True)


class FriendListsSerializer(serializers.Serializer):
    friends = FriendSerializer(many=True)
    received = PersonSerializer(many=True)
    sent = PersonSerializer(many=True)
    blocked = PersonSerializer(many=True)


class MoneyRequestSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    person = PersonSerializer()
    is_mine = serializers.BooleanField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    note = serializers.CharField()
    status = serializers.CharField()
    time = serializers.DateTimeField()


class MoneyRequestsAnswerSerializer(serializers.Serializer):
    requests = MoneyRequestSerializer(many=True)


class SharedTransactionSerializer(serializers.ModelSerializer):
    """A payment between two friends, without anybody's balance."""

    is_received = serializers.BooleanField()

    class Meta:
        model = Transaction
        fields = ["ref_id", "kind", "amount", "fee", "details", "time", "is_received"]


class FriendPageSerializer(serializers.Serializer):
    person = FriendSerializer()
    transactions = SharedTransactionSerializer(many=True)
    requests = MoneyRequestSerializer(many=True)


# ---------- 2. dynamic-rest serializers (list endpoints) ----------

class CustomerPublicSerializer(DynamicModelSerializer):
    """Only name and phone. Used when a customer shows up inside a transaction,
    so a customer can never see (or filter on) another customer's balance."""

    class Meta:
        model = Customer
        name = "customer"
        fields = ["id", "name", "phone"]


class CustomerSerializer(DynamicModelSerializer):
    class Meta:
        model = Customer
        name = "customer"
        fields = ["id", "name", "phone", "balance", "credit", "is_active", "kyc_status",
                  "kyc_deadline", "kyc_paused"]
        read_only_fields = fields


class CompanySerializer(DynamicModelSerializer):
    class Meta:
        model = Company
        name = "company"
        plural_name = "companies"
        fields = ["id", "name", "category", "id_label", "uses_phone"]


class InstitutionSerializer(DynamicModelSerializer):
    class Meta:
        model = Institution
        name = "institution"
        fields = ["id", "name", "kind"]


class BillSerializer(DynamicModelSerializer):
    company = DynamicRelationField("CompanySerializer")

    class Meta:
        model = Bill
        name = "bill"
        fields = ["id", "company", "bill_id", "amount", "is_paid"]


class TransactionSerializer(DynamicModelSerializer):
    customer = DynamicRelationField("CustomerPublicSerializer")
    receiver = DynamicRelationField("CustomerPublicSerializer")

    class Meta:
        model = Transaction
        name = "transaction"
        fields = ["id", "ref_id", "kind", "customer", "receiver",
                  "amount", "fee", "details", "time"]
        read_only_fields = fields


class BillPaymentSerializer(TransactionSerializer):
    company = DynamicRelationField("CompanySerializer")

    class Meta(TransactionSerializer.Meta):
        model = BillPayment
        name = "bill_payment"
        fields = TransactionSerializer.Meta.fields + ["company", "bill_id"]
        read_only_fields = fields


class TuitionPaymentSerializer(TransactionSerializer):
    institution = DynamicRelationField("InstitutionSerializer")

    class Meta(TransactionSerializer.Meta):
        model = TuitionPayment
        name = "tuition_payment"
        fields = TransactionSerializer.Meta.fields + ["institution", "student_id"]
        read_only_fields = fields


class MobileRechargeSerializer(TransactionSerializer):
    class Meta(TransactionSerializer.Meta):
        model = MobileRecharge
        name = "mobile_recharge"
        fields = TransactionSerializer.Meta.fields + ["credit_added"]
        read_only_fields = fields
