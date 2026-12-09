"""
Serializers turn models into JSON and check incoming JSON.

Two groups:
1. Input serializers for the action endpoints (cash in, send, ...).
   They only validate the request body. The Wallet does the work.
2. dynamic-rest serializers for the list endpoints. These give us
   filter{}, sort[], include[], exclude[] and sideloading for free.
"""

from decimal import Decimal

from dynamic_rest.fields import DynamicRelationField
from dynamic_rest.serializers import DynamicModelSerializer
from rest_framework import serializers

from .models import (Bill, BillPayment, Company, Customer, Institution,
                     MobileRecharge, TuitionPayment, Transaction)

PHONE = {"max_length": 11, "min_length": 11}
PIN = {"max_length": 4, "min_length": 4}


def amount_field():
    return serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))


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


# ---------- outputs of the action endpoints ----------

class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["id", "name", "phone", "balance", "credit"]


class ReceiptSerializer(serializers.ModelSerializer):
    """What the customer sees after a money action."""

    balance = serializers.DecimalField(
        source="customer.balance", max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Transaction
        fields = ["ref_id", "kind", "amount", "fee", "details", "time", "balance"]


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
        fields = ["id", "name", "phone", "balance", "credit", "is_active"]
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
