"""
API views.

Part 1 - action endpoints: one small view per action from the main.py menus.
         Each view checks the request body with a serializer, calls the Wallet,
         and returns JSON.
Part 2 - list endpoints: dynamic-rest viewsets that give filtering, sorting,
         include/exclude and paging on every table.
"""

from django.db.models import Q
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from dynamic_rest.viewsets import DynamicModelViewSet
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from . import serializers as s
from .models import (Bill, BillPayment, Company, Customer, MobileRecharge,
                     TuitionPayment, Transaction)
from .permissions import IsCustomer, IsStaffOrReadOnly
from .wallet import Wallet

wallet = Wallet()


# =====================================================================
# Part 1: action endpoints
# =====================================================================

class WalletView(APIView):
    """Base class for the action views.

    The Wallet raises ValueError for business errors ("Not enough balance.").
    handle_exception turns that into a 400 response instead of a server error.
    """

    permission_classes = [IsCustomer]

    def handle_exception(self, exc):
        if isinstance(exc, ValueError):
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)

    def get_customer(self):
        return self.request.user.customer

    def read(self, serializer_class):
        """Validates the request body and returns the clean data."""
        serializer = serializer_class(data=self.request.data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    def receipt(self, transaction):
        return Response(s.ReceiptSerializer(transaction).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=["1. Account"])
class RegisterView(WalletView):
    permission_classes = [AllowAny]

    @extend_schema(request=s.RegisterSerializer, responses={201: s.ProfileSerializer},
                   summary="Create account")
    def post(self, request):
        data = self.read(s.RegisterSerializer)
        customer = wallet.create_account(data["name"], data["phone"], data["pin"])
        return Response(s.ProfileSerializer(customer).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=["1. Account"])
class LoginView(WalletView):
    permission_classes = [AllowAny]

    @extend_schema(request=s.LoginSerializer, responses={200: s.TokenResponseSerializer},
                   summary="Log in (returns a token)")
    def post(self, request):
        data = self.read(s.LoginSerializer)
        customer, token = wallet.login(data["phone"], data["pin"])
        return Response({"token": token, "customer": s.ProfileSerializer(customer).data})


@extend_schema(tags=["1. Account"])
class LogoutView(WalletView):
    @extend_schema(request=None, responses={200: s.MessageSerializer},
                   summary="Log out (deletes the token)")
    def post(self, request):
        wallet.logout(self.get_customer())
        return Response({"detail": "Logged out."})


@extend_schema(tags=["1. Account"])
class MeView(WalletView):
    @extend_schema(responses={200: s.ProfileSerializer}, summary="My profile and balance")
    def get(self, request):
        return Response(s.ProfileSerializer(self.get_customer()).data)


@extend_schema(tags=["1. Account"])
class ChangePinView(WalletView):
    @extend_schema(request=s.ChangePinSerializer, responses={200: s.MessageSerializer},
                   summary="Change PIN")
    def post(self, request):
        data = self.read(s.ChangePinSerializer)
        wallet.set_pin(self.get_customer(), data["old_pin"], data["new_pin"])
        return Response({"detail": "PIN changed."})


@extend_schema(tags=["1. Account"])
class DeleteAccountView(WalletView):
    @extend_schema(request=s.PinSerializer, responses={200: s.MessageSerializer},
                   summary="Delete my account")
    def post(self, request):
        data = self.read(s.PinSerializer)
        wallet.delete_account(self.get_customer(), data["pin"])
        return Response({"detail": "Account deleted."})


@extend_schema(tags=["1. Account"])
class HistoryView(WalletView):
    @extend_schema(responses={200: s.ReceiptSerializer(many=True)},
                   summary="My transaction history (sent and received)")
    def get(self, request):
        transactions = wallet.history(self.get_customer()).select_related("customer")
        return Response(s.ReceiptSerializer(transactions, many=True).data)


@extend_schema(tags=["2. Money"])
class CashInView(WalletView):
    @extend_schema(request=s.AmountSerializer, responses={201: s.ReceiptSerializer},
                   summary="Cash in")
    def post(self, request):
        data = self.read(s.AmountSerializer)
        return self.receipt(wallet.cash_in(self.get_customer(), data["amount"]))


@extend_schema(tags=["2. Money"])
class CashOutView(WalletView):
    @extend_schema(request=s.AmountSerializer, responses={201: s.ReceiptSerializer},
                   summary="Cash out")
    def post(self, request):
        data = self.read(s.AmountSerializer)
        return self.receipt(wallet.cash_out(self.get_customer(), data["amount"]))


@extend_schema(tags=["2. Money"])
class SendMoneyView(WalletView):
    @extend_schema(request=s.SendSerializer, responses={201: s.ReceiptSerializer},
                   summary="Send money to another customer")
    def post(self, request):
        data = self.read(s.SendSerializer)
        return self.receipt(wallet.send_money(
            self.get_customer(), data["receiver_phone"], data["amount"]))


@extend_schema(tags=["3. Payments"])
class RechargeView(WalletView):
    @extend_schema(request=s.AmountSerializer, responses={201: s.ReceiptSerializer},
                   summary="Recharge mobile credit (70% of the amount becomes credit)")
    def post(self, request):
        data = self.read(s.AmountSerializer)
        return self.receipt(wallet.pay(self.get_customer(), MobileRecharge(amount=data["amount"])))


@extend_schema(tags=["3. Payments"])
class TuitionView(WalletView):
    @extend_schema(request=s.TuitionInputSerializer, responses={201: s.ReceiptSerializer},
                   summary="Pay school or college fees")
    def post(self, request):
        data = self.read(s.TuitionInputSerializer)
        payment = TuitionPayment(
            amount=data["amount"],
            institution_type=data["institution_type"],
            institution_name=data["institution_name"],
            student_id=data["student_id"],
        )
        return self.receipt(wallet.pay(self.get_customer(), payment))


class BillView(WalletView):
    """Shared by check bill and pay bill: works out the company and bill ID."""

    def read_bill(self):
        data = self.read(s.BillInputSerializer)
        company = data["company"]
        if company.uses_phone:
            bill_id = self.get_customer().phone
        else:
            bill_id = data["bill_id"]
        return company, bill_id


@extend_schema(tags=["3. Payments"])
class CheckBillView(BillView):
    @extend_schema(request=s.BillInputSerializer, responses={200: s.BillCheckResponseSerializer},
                   summary="Check if there is an unpaid bill")
    def post(self, request):
        company, bill_id = self.read_bill()
        amount = wallet.check_bill(company, bill_id)
        if amount == 0:
            message = "No bills. You're good to go."
        else:
            message = f"Bill found: {amount} EGP (+ Zilo fee {wallet.calculate_fee(amount)} EGP)"
        return Response(s.BillCheckResponseSerializer({
            "company": company.name,
            "bill_id": bill_id,
            "amount": amount,
            "fee": wallet.calculate_fee(amount),
            "message": message,
        }).data)


@extend_schema(tags=["3. Payments"])
class PayBillView(BillView):
    @extend_schema(request=s.BillInputSerializer, responses={201: s.ReceiptSerializer},
                   summary="Pay the unpaid bill")
    def post(self, request):
        company, bill_id = self.read_bill()
        payment = BillPayment(company=company, bill_id=bill_id)
        return self.receipt(wallet.pay_bill(self.get_customer(), payment))


@extend_schema(tags=["4. Admin"])
class ProfitView(APIView):
    permission_classes = [IsAdminUser]

    @extend_schema(responses={200: s.ProfitSerializer}, summary="Zilo profit (staff only)")
    def get(self, request):
        return Response(s.ProfitSerializer({"zilo_profit": wallet.profit()}).data)


# =====================================================================
# Part 2: list endpoints (dynamic-rest)
# =====================================================================

def dynamic_params(*examples):
    """Query parameters shown in Swagger for a dynamic-rest list endpoint.
    Any field can be filtered, these are just examples you can fill in."""
    params = [
        OpenApiParameter("sort[]", OpenApiTypes.STR, many=True,
                         description="Sort by a field. Put - in front for descending, e.g. -amount"),
        OpenApiParameter("include[]", OpenApiTypes.STR, many=True,
                         description="Add fields or related objects, e.g. customer.*"),
        OpenApiParameter("exclude[]", OpenApiTypes.STR, many=True,
                         description="Remove fields from the result, e.g. details"),
        OpenApiParameter("page", OpenApiTypes.INT),
        OpenApiParameter("per_page", OpenApiTypes.INT, description="Rows per page (max 100)"),
    ]
    for name, description in examples:
        params.append(OpenApiParameter(name, OpenApiTypes.STR, description=description))
    return extend_schema(parameters=params)


class ReadOnlyDynamicViewSet(DynamicModelViewSet):
    http_method_names = ["get", "head", "options"]


TRANSACTION_FILTERS = [
    ("filter{kind}", "Cash in, Cash out, Send money, Bill, Tuition or Mobile recharge"),
    ("filter{amount.gte}", "Amount at least"),
    ("filter{amount.lte}", "Amount at most"),
    ("filter{time.gte}", "From date, e.g. 2026-11-01"),
    ("filter{customer.phone}", "Sender's phone"),
    ("filter{details.icontains}", "Details contain this text"),
]


class OwnTransactionsMixin:
    """Customers only see transactions they sent or received. Staff see all."""

    def get_queryset(self, queryset=None):
        rows = self.serializer_class.Meta.model.objects.all()
        if getattr(self, "swagger_fake_view", False):
            return rows
        user = self.request.user
        if user.is_staff:
            return rows
        return rows.filter(Q(customer__user=user) | Q(receiver__user=user))


@extend_schema(tags=["5. Lists (filter / sort)"])
@extend_schema_view(list=dynamic_params(
    ("filter{name.icontains}", "Name contains"),
    ("filter{phone.startswith}", "e.g. 010"),
    ("filter{balance.gte}", "Balance at least"),
    ("filter{is_active}", "true or false"),
))
class CustomerViewSet(ReadOnlyDynamicViewSet):
    """Staff see every customer. A customer only sees themself."""

    serializer_class = s.CustomerSerializer

    def get_queryset(self, queryset=None):
        rows = Customer.objects.all()
        if getattr(self, "swagger_fake_view", False) or self.request.user.is_staff:
            return rows
        return rows.filter(user=self.request.user)


@extend_schema(tags=["5. Lists (filter / sort)"])
@extend_schema_view(list=dynamic_params(
    ("filter{category}", "Electricity, Water, Gas or Internet"),
    ("filter{uses_phone}", "true or false"),
))
class CompanyViewSet(DynamicModelViewSet):
    """Anyone can list companies. Only staff can add, edit or delete."""

    serializer_class = s.CompanySerializer
    permission_classes = [IsStaffOrReadOnly]

    def get_queryset(self, queryset=None):
        return Company.objects.all()


@extend_schema(tags=["5. Lists (filter / sort)"])
@extend_schema_view(list=dynamic_params(
    ("filter{is_paid}", "true or false"),
    ("filter{company.name}", "Company name"),
    ("filter{amount.gte}", "Amount at least"),
))
class BillViewSet(DynamicModelViewSet):
    """Staff only: add, edit, delete and list bills."""

    serializer_class = s.BillSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self, queryset=None):
        return Bill.objects.all()


@extend_schema(tags=["5. Lists (filter / sort)"])
@extend_schema_view(list=dynamic_params(*TRANSACTION_FILTERS))
class TransactionViewSet(OwnTransactionsMixin, ReadOnlyDynamicViewSet):
    serializer_class = s.TransactionSerializer


@extend_schema(tags=["5. Lists (filter / sort)"])
@extend_schema_view(list=dynamic_params(
    *TRANSACTION_FILTERS, ("filter{company.category}", "e.g. Electricity")))
class BillPaymentViewSet(OwnTransactionsMixin, ReadOnlyDynamicViewSet):
    serializer_class = s.BillPaymentSerializer


@extend_schema(tags=["5. Lists (filter / sort)"])
@extend_schema_view(list=dynamic_params(
    *TRANSACTION_FILTERS, ("filter{institution_type}", "School or College")))
class TuitionPaymentViewSet(OwnTransactionsMixin, ReadOnlyDynamicViewSet):
    serializer_class = s.TuitionPaymentSerializer


@extend_schema(tags=["5. Lists (filter / sort)"])
@extend_schema_view(list=dynamic_params(
    *TRANSACTION_FILTERS, ("filter{credit_added.gte}", "Credit at least")))
class MobileRechargeViewSet(OwnTransactionsMixin, ReadOnlyDynamicViewSet):
    serializer_class = s.MobileRechargeSerializer
