"""
The API.

Part 1 - action endpoints: one small view per action from the main.py menus.
         Every money view does the same 3 steps: read the form, call the Wallet,
         give back a receipt.
Part 2 - list endpoints: dynamic-rest viewsets that give filtering, sorting,
         include/exclude and paging on every table.

Each view sets a few plain attributes:
    serializer_class = the form it takes (what you send)
    response_class   = what it gives back (only when it's not a receipt)
    tag              = its group in the Swagger docs
The docstring is the title shown in Swagger. All docs code is in schema.py.
"""

from django.db.models import Q
from dynamic_rest.viewsets import DynamicModelViewSet
from rest_framework import status
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

from . import serializers as s
from .models import (Bill, BillPayment, Company, Customer, Institution,
                     MobileRecharge, TuitionPayment)
from .permissions import IsCustomer, IsStaffOrReadOnly
from .wallet import Wallet

wallet = Wallet()

# group names in the Swagger docs
ACCOUNT = "1. Account"
MONEY = "2. Money"
PAYMENTS = "3. Payments"
ADMIN = "4. Admin"
LISTS = "5. Lists (filter / sort)"
TRUE_OR_FALSE = "true or false"


# =====================================================================
# Part 1: action endpoints
# =====================================================================

class WalletView(GenericAPIView):
    """Base class for all action views. Holds the code they share."""

    permission_classes = [IsCustomer]  # must be logged in as a customer
    serializer_class = None            # the form this endpoint takes
    response_class = {201: s.ReceiptSerializer}  # what it gives back

    def handle_exception(self, exc):
        """The Wallet raises ValueError("Not enough balance.") etc.
        Turn that into a 400 error message instead of a server crash."""
        if isinstance(exc, ValueError):
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)

    def get_customer(self):
        """The customer who owns the token."""
        return self.request.user.customer

    def read(self):
        """Checks the request body against serializer_class and returns it."""
        serializer = self.get_serializer(data=self.request.data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    def receipt(self, transaction):
        return Response(s.ReceiptSerializer(transaction).data, status=status.HTTP_201_CREATED)


# ---------- 1. Account ----------

class RegisterView(WalletView):
    """Create account"""

    tag = ACCOUNT
    permission_classes = [AllowAny]
    serializer_class = s.RegisterSerializer
    response_class = {201: s.ProfileSerializer}

    def post(self, request):
        data = self.read()
        customer = wallet.create_account(data["name"], data["phone"], data["pin"])
        return Response(s.ProfileSerializer(customer).data, status=status.HTTP_201_CREATED)


class LoginView(WalletView):
    """Log in (returns a token)"""

    tag = ACCOUNT
    permission_classes = [AllowAny]
    serializer_class = s.LoginSerializer
    response_class = s.TokenResponseSerializer

    def post(self, request):
        data = self.read()
        customer, token = wallet.login(data["phone"], data["pin"])
        return Response({"token": token, "customer": s.ProfileSerializer(customer).data})


class LogoutView(WalletView):
    """Log out (deletes the token)"""

    tag = ACCOUNT
    response_class = s.MessageSerializer

    def post(self, request):
        wallet.logout(self.get_customer())
        return Response({"detail": "Logged out."})


class MeView(WalletView):
    """My profile and balance"""

    tag = ACCOUNT
    response_class = s.ProfileSerializer

    def get(self, request):
        return Response(s.ProfileSerializer(self.get_customer()).data)


class ChangePinView(WalletView):
    """Change PIN"""

    tag = ACCOUNT
    serializer_class = s.ChangePinSerializer
    response_class = s.MessageSerializer

    def post(self, request):
        data = self.read()
        wallet.set_pin(self.get_customer(), data["old_pin"], data["new_pin"])
        return Response({"detail": "PIN changed."})


class DeleteAccountView(WalletView):
    """Delete my account"""

    tag = ACCOUNT
    serializer_class = s.PinSerializer
    response_class = s.MessageSerializer

    def post(self, request):
        data = self.read()
        wallet.delete_account(self.get_customer(), data["pin"])
        return Response({"detail": "Account deleted."})


class HistoryView(WalletView):
    """My transaction history (sent and received)"""

    tag = ACCOUNT
    response_class = s.ReceiptSerializer(many=True)

    def get(self, request):
        transactions = wallet.history(self.get_customer()).select_related("customer")
        return Response(s.ReceiptSerializer(transactions, many=True).data)


# ---------- 2. Money ----------

class CashInView(WalletView):
    """Cash in"""

    tag = MONEY
    serializer_class = s.AmountSerializer

    def post(self, request):
        data = self.read()
        return self.receipt(wallet.cash_in(self.get_customer(), data["amount"]))


class CashOutView(WalletView):
    """Cash out"""

    tag = MONEY
    serializer_class = s.AmountSerializer

    def post(self, request):
        data = self.read()
        return self.receipt(wallet.cash_out(self.get_customer(), data["amount"]))


class SendMoneyView(WalletView):
    """Send money to another customer"""

    tag = MONEY
    serializer_class = s.SendSerializer

    def post(self, request):
        data = self.read()
        return self.receipt(wallet.send_money(
            self.get_customer(), data["receiver_phone"], data["amount"]))


# ---------- 3. Payments ----------

class RechargeView(WalletView):
    """Recharge mobile credit (70% of the amount becomes credit)"""

    tag = PAYMENTS
    serializer_class = s.AmountSerializer

    def post(self, request):
        data = self.read()
        return self.receipt(wallet.pay(self.get_customer(), MobileRecharge(amount=data["amount"])))


class TuitionView(WalletView):
    """Pay school or college fees"""

    tag = PAYMENTS
    serializer_class = s.TuitionInputSerializer

    def post(self, request):
        data = self.read()
        payment = TuitionPayment(
            amount=data["amount"],
            institution=data["institution"],
            student_id=data["student_id"],
        )
        return self.receipt(wallet.pay(self.get_customer(), payment))


class BillView(WalletView):
    """Shared by check bill and pay bill: works out the company and bill ID."""

    tag = PAYMENTS
    serializer_class = s.BillInputSerializer

    def read_bill(self):
        data = self.read()
        company = data["company"]
        if company.uses_phone:
            bill_id = self.get_customer().phone  # electricity, water, gas
        else:
            bill_id = data["bill_id"]            # internet: landline number
        return company, bill_id


class CheckBillView(BillView):
    """Check if there is an unpaid bill"""

    response_class = s.BillCheckResponseSerializer

    def post(self, request):
        company, bill_id = self.read_bill()
        amount = wallet.check_bill(company, bill_id)
        fee = wallet.calculate_fee(amount)
        if amount == 0:
            message = "No bills. You're good to go."
        else:
            message = f"Bill found: {amount} EGP (+ Zilo fee {fee} EGP)"
        return Response(s.BillCheckResponseSerializer({
            "company": company.name,
            "bill_id": bill_id,
            "amount": amount,
            "fee": fee,
            "message": message,
        }).data)


class PayBillView(BillView):
    """Pay the unpaid bill"""

    response_class = {201: s.ReceiptSerializer}

    def post(self, request):
        company, bill_id = self.read_bill()
        payment = BillPayment(company=company, bill_id=bill_id)
        return self.receipt(wallet.pay_bill(self.get_customer(), payment))


# ---------- 4. Admin ----------

class ProfitView(WalletView):
    """Zilo profit (staff only)"""

    tag = ADMIN
    permission_classes = [IsAdminUser]
    response_class = s.ProfitSerializer

    def get(self, request):
        return Response(s.ProfitSerializer({"zilo_profit": wallet.profit()}).data)


# =====================================================================
# Part 2: list endpoints (dynamic-rest)
# =====================================================================

class ListViewSet(DynamicModelViewSet):
    """Base class for the lists. Read-only unless a child allows more."""

    tag = LISTS
    http_method_names = ["get", "head", "options"]
    filter_examples = []  # example filter boxes shown in Swagger


TRANSACTION_FILTERS = [
    ("filter{kind}", "Cash in, Cash out, Send money, Bill, Tuition or Mobile recharge"),
    ("filter{amount.gte}", "Amount at least"),
    ("filter{amount.lte}", "Amount at most"),
    ("filter{time.gte}", "From date, e.g. 2026-11-01"),
    ("filter{customer.phone}", "Sender's phone"),
    ("filter{details.icontains}", "Details contain this text"),
]


class CustomerViewSet(ListViewSet):
    """Customers. Staff see everyone, a customer only sees themself."""

    serializer_class = s.CustomerSerializer
    filter_examples = [
        ("filter{name.icontains}", "Name contains"),
        ("filter{phone.startswith}", "e.g. 010"),
        ("filter{balance.gte}", "Balance at least"),
        ("filter{is_active}", TRUE_OR_FALSE),
    ]

    def get_queryset(self, queryset=None):
        rows = Customer.objects.all()
        if getattr(self, "swagger_fake_view", False) or self.request.user.is_staff:
            return rows
        return rows.filter(user=self.request.user)


class CompanyViewSet(ListViewSet):
    """Companies. Anyone can list them, only staff can add, edit or delete."""

    serializer_class = s.CompanySerializer
    permission_classes = [IsStaffOrReadOnly]
    http_method_names = ["get", "post", "put", "patch", "delete", "head", "options"]
    filter_examples = [
        ("filter{category}", "Electricity, Water, Gas or Internet"),
        ("filter{uses_phone}", TRUE_OR_FALSE),
    ]

    def get_queryset(self, queryset=None):
        return Company.objects.all()


class InstitutionViewSet(ListViewSet):
    """Schools and colleges. Anyone can list them, only staff can add, edit or delete."""

    serializer_class = s.InstitutionSerializer
    permission_classes = [IsStaffOrReadOnly]
    http_method_names = ["get", "post", "put", "patch", "delete", "head", "options"]
    filter_examples = [
        ("filter{kind}", "School or College"),
        ("filter{name.icontains}", "Name contains"),
    ]

    def get_queryset(self, queryset=None):
        return Institution.objects.all()


class BillViewSet(ListViewSet):
    """Bills. Staff only: add, edit, delete and list."""

    serializer_class = s.BillSerializer
    permission_classes = [IsAdminUser]
    http_method_names = ["get", "post", "put", "patch", "delete", "head", "options"]
    filter_examples = [
        ("filter{is_paid}", TRUE_OR_FALSE),
        ("filter{company.name}", "Company name"),
        ("filter{amount.gte}", "Amount at least"),
    ]

    def get_queryset(self, queryset=None):
        return Bill.objects.all()


class OwnTransactionsMixin:
    """Customers only see transactions they sent or received. Staff see all."""

    def get_queryset(self, queryset=None):
        rows = self.serializer_class.Meta.model.objects.all()
        if getattr(self, "swagger_fake_view", False) or self.request.user.is_staff:
            return rows
        user = self.request.user
        return rows.filter(Q(customer__user=user) | Q(receiver__user=user))


class TransactionViewSet(OwnTransactionsMixin, ListViewSet):
    """All transactions (customers see only their own)."""

    serializer_class = s.TransactionSerializer
    filter_examples = TRANSACTION_FILTERS


class BillPaymentViewSet(OwnTransactionsMixin, ListViewSet):
    """Bill payments (customers see only their own)."""

    serializer_class = s.BillPaymentSerializer
    filter_examples = TRANSACTION_FILTERS + [("filter{company.category}", "e.g. Electricity")]


class TuitionPaymentViewSet(OwnTransactionsMixin, ListViewSet):
    """Tuition payments (customers see only their own)."""

    serializer_class = s.TuitionPaymentSerializer
    filter_examples = TRANSACTION_FILTERS + [("filter{institution.kind}", "School or College")]


class MobileRechargeViewSet(OwnTransactionsMixin, ListViewSet):
    """Mobile recharges (customers see only their own)."""

    serializer_class = s.MobileRechargeSerializer
    filter_examples = TRANSACTION_FILTERS + [("filter{credit_added.gte}", "Credit at least")]
