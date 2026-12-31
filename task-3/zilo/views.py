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

import re

from django.db.models import Q
from drf_spectacular.utils import extend_schema
from dynamic_rest.viewsets import DynamicModelViewSet
from rest_framework import status
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle

from . import serializers as s
from .deposits import Deposits
from .friends import Friends
from .models import (Bill, BillPayment, Company, Customer, DepositRequest, Institution,
                     MobileRecharge, TuitionPayment)
from .permissions import IsCustomer, IsStaffOrReadOnly
from .wallet import KycRequired, Wallet

wallet = Wallet()
friends = Friends(wallet)
deposits = Deposits(wallet)

# group names in the Swagger docs
ACCOUNT = "1. Account"
MONEY = "2. Money"
PAYMENTS = "3. Payments"
ADMIN = "4. Admin"
LISTS = "5. Lists (filter / sort)"
CARD = "6. Card"
FRIENDS = "7. Friends"
IDENTITY = "8. Identity"
SIMULATORS = "9. Simulators"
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
        Turn that into a 400 error message instead of a server crash.
        KycRequired is a ValueError too, but it means "not allowed yet": 403."""
        if isinstance(exc, KycRequired):
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        if isinstance(exc, ValueError):
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)

    def get_customer(self):
        """The customer who owns the token. A card older than 24 hours is closed first."""
        customer = self.request.user.customer
        if wallet.close_expired_card(customer):
            customer.refresh_from_db()  # the balance just changed
        return customer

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


class LoginThrottle(AnonRateThrottle):
    """Slows down somebody who tries every PIN."""

    scope = "login"
    rate = "20/min"


class LoginView(WalletView):
    """Log in (returns a token)"""

    tag = ACCOUNT
    permission_classes = [AllowAny]
    authentication_classes = []  # AnonRateThrottle does not count callers who send a token
    throttle_classes = [LoginThrottle]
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
    response_class = s.HistorySerializer(many=True)

    def get(self, request):
        customer = self.get_customer()
        transactions = wallet.history(customer).select_related("customer")
        return Response(s.HistorySerializer(
            transactions, many=True, context={"viewer": customer}).data)


# ---------- 2. Money ----------

class CashInView(WalletView):
    """Cash in (a bank deposit)

    201 with a receipt when the bank accepts at once. 202 when the request waits for the bank.
    """

    tag = MONEY
    serializer_class = s.AmountSerializer

    @extend_schema(responses={201: s.DepositReceiptSerializer, 202: s.DepositPendingSerializer})
    def post(self, request):
        data = self.read()
        deposit = deposits.ask(self.get_customer(), data["amount"])
        if deposit.status == DepositRequest.APPROVED:
            return Response(s.DepositReceiptSerializer(deposit.transaction).data,
                            status=status.HTTP_201_CREATED)
        return Response(s.DepositPendingSerializer({
            "deposit_status": deposit.status,
            "request": deposit,
            "detail": "Deposit request sent to the bank. Waiting for approval.",
        }).data, status=status.HTTP_202_ACCEPTED)


class DepositsView(WalletView):
    """My bank deposits (the newest 20)"""

    tag = MONEY
    response_class = s.DepositsAnswerSerializer

    def get(self, request):
        rows = self.get_customer().deposit_requests.select_related("transaction")[:20]
        return Response(s.DepositsAnswerSerializer({"deposits": rows}).data)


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
            message = f"Bill found: {amount} EGP (+ fee {fee} EGP)"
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


# ---------- 6. Card ----------

class CardView(WalletView):
    """Base class for the card views."""

    tag = CARD
    response_class = s.CardAnswerSerializer

    def answer(self, card, status_code=status.HTTP_200_OK):
        return Response(s.CardAnswerSerializer({"card": card}).data, status=status_code)


class MyCardView(CardView):
    """My 24-hour card

    GET gives the newest card, also when it is over (null if there never was one).
    POST makes a new card: the wallet pays the limit + 1% fee.
    """

    serializer_class = s.CardInputSerializer
    response_class = None

    @extend_schema(request=None, responses=s.CardAnswerSerializer)
    def get(self, request):
        return self.answer(self.get_customer().cards.first())

    @extend_schema(responses={201: s.NewCardAnswerSerializer})
    def post(self, request):
        data = self.read()
        card, receipt = wallet.create_card(self.get_customer(), data["limit"], data["pin"])
        answer = s.NewCardAnswerSerializer({"card": card, "receipt": receipt})
        return Response(answer.data, status=status.HTTP_201_CREATED)


class RevealCardView(CardView):
    """Show the card number and CVV (needs the PIN)"""

    serializer_class = s.PinSerializer
    response_class = s.CardSecretsSerializer

    def post(self, request):
        data = self.read()
        card = wallet.reveal_card(self.get_customer(), data["pin"])
        return Response(s.CardSecretsSerializer(card).data)


class FreezeCardView(CardView):
    """Freeze the card (the 24 hours keep running)"""

    def post(self, request):
        return self.answer(wallet.set_card_frozen(self.get_customer(), True))


class UnfreezeCardView(CardView):
    """Unfreeze the card"""

    def post(self, request):
        return self.answer(wallet.set_card_frozen(self.get_customer(), False))


class EndCardView(CardView):
    """End the card now (unspent money goes back to the wallet)"""

    def post(self, request):
        return self.answer(wallet.end_card(self.get_customer()))


class TestPurchaseView(CardView):
    """Pretend shop, to try the card (there is no real bank)"""

    serializer_class = s.TestPurchaseSerializer
    response_class = {201: s.CardAnswerSerializer}

    def post(self, request):
        card = wallet.buy_with_card(self.get_customer(), **self.read())
        return self.answer(card, status.HTTP_201_CREATED)


# ---------- 7. Friends ----------

class LookupThrottle(UserRateThrottle):
    """Stops somebody from trying thousands of numbers to collect names."""

    scope = "lookup"
    rate = "30/min"


class ContactsThrottle(UserRateThrottle):
    scope = "contacts"
    rate = "10/min"


class FriendsView(WalletView):
    """Base class for the friends views."""

    tag = FRIENDS
    response_class = s.MessageSerializer


class LookupView(FriendsView):
    """Who has this phone number?"""

    serializer_class = s.PhoneSerializer
    response_class = s.PersonSerializer
    throttle_classes = [LookupThrottle]

    def post(self, request):
        person = friends.lookup(self.get_customer(), self.read()["phone"])
        return Response(s.PersonSerializer(person).data)


class ContactsView(FriendsView):
    """Which of my contacts have a wallet? (nothing is saved)"""

    serializer_class = s.ContactsInputSerializer
    response_class = s.ContactsAnswerSerializer
    throttle_classes = [ContactsThrottle]

    def post(self, request):
        people = friends.match_contacts(self.get_customer(), self.read()["phones"])
        return Response(s.ContactsAnswerSerializer({"people": people}).data)


class FriendListsView(FriendsView):
    """My friends, friend requests and blocked people"""

    response_class = s.FriendListsSerializer

    def get(self, request):
        return Response(s.FriendListsSerializer(friends.lists(self.get_customer())).data)


class AddFriendView(FriendsView):
    """Send a friend request"""

    serializer_class = s.PhoneSerializer
    response_class = s.PersonSerializer

    def post(self, request):
        person = friends.add(self.get_customer(), self.read()["phone"])
        return Response(s.PersonSerializer(person).data)


class FriendPageView(FriendsView):
    """One friend: payments and money requests between us"""

    response_class = s.FriendPageSerializer

    @extend_schema(operation_id="friend_page")
    def get(self, request, pk):
        return Response(s.FriendPageSerializer(friends.page(self.get_customer(), pk)).data)


class FriendActionView(FriendsView):
    """Accept, decline, cancel, remove, block or unblock a person"""

    action = None  # set in urls.py: the method of Friends to call

    def post(self, request, pk):
        message = getattr(friends, self.action)(self.get_customer(), pk)
        return Response({"detail": message})


class MoneyRequestsView(FriendsView):
    """Money requests between me and my friends"""

    serializer_class = s.MoneyRequestInputSerializer
    response_class = None

    @extend_schema(request=None, responses=s.MoneyRequestsAnswerSerializer)
    def get(self, request):
        rows = friends.money_requests(self.get_customer())
        return Response(s.MoneyRequestsAnswerSerializer({"requests": rows}).data)

    @extend_schema(responses={201: s.MoneyRequestSerializer})
    def post(self, request):
        row = friends.ask_money(self.get_customer(), **self.read())
        return Response(s.MoneyRequestSerializer(row).data, status=status.HTTP_201_CREATED)


class PayMoneyRequestView(FriendsView):
    """Pay a friend's money request (needs the PIN)"""

    serializer_class = s.PinSerializer
    response_class = {201: s.ReceiptSerializer}

    def post(self, request, pk):
        return self.receipt(friends.pay_request(self.get_customer(), pk, self.read()["pin"]))


class CloseMoneyRequestView(FriendsView):
    """Decline a friend's money request, or cancel my own"""

    action = None  # set in urls.py: "decline_request" or "cancel_request"

    def post(self, request, pk):
        message = getattr(friends, self.action)(self.get_customer(), pk)
        return Response({"detail": message})


# ---------- 4. Admin ----------

class ProfitView(WalletView):
    """Sahl profit (staff only)"""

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
    ("filter{kind}", "Cash in, Cash out, Send money, Bill, Tuition, "
                       "Mobile recharge, 24-hour card or Card refund"),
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


LATIN_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def clean_phone(typed):
    """ "+20 119-876" -> "0119876". Empty text when it is not a phone number."""
    text = re.sub(r"[\s()-]", "", typed.translate(LATIN_DIGITS))
    text = re.sub(r"^(\+|00)?20(?=1)", "0", text)
    return text if re.fullmatch(r"[0-9]{1,11}", text) else ""


class TransactionViewSet(OwnTransactionsMixin, ListViewSet):
    """All transactions (customers see only their own)."""

    serializer_class = s.TransactionSerializer
    filter_examples = TRANSACTION_FILTERS + [
        ("customer_phone", "Sender or receiver phone, or its first digits")]

    def get_queryset(self, queryset=None):
        rows = super().get_queryset(queryset)
        # there is no request while the Swagger schema is built
        params = self.request.query_params if self.request else {}
        typed = params.get("customer_phone") or params.get("phone") or ""
        if not typed.strip():
            return rows
        digits = clean_phone(typed)
        if not digits:
            return rows.none()  # bad text must not list every row
        return rows.filter(Q(customer__phone__startswith=digits)
                           | Q(receiver__phone__startswith=digits))

    def list(self, request, *args, **kwargs):
        customer = getattr(request.user, "customer", None)
        if customer:
            wallet.close_expired_card(customer)  # so its refund is already in the list
        return super().list(request, *args, **kwargs)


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
