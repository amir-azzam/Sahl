"""
Staff API for the custom admin panel (trial-website/admin).

Everything else the panel needs already exists for staff:
    /api/customers/, /api/transactions/  -> staff see everyone
    /api/companies/, /api/institutions/, /api/bills/ -> staff can add, edit, delete
    /api/zilo/profit/
This file only adds what was missing:
    POST /api/staff/login/                  username + password -> token (staff only)
    POST /api/staff/logout/                 deletes the token
    GET  /api/staff/stats/                  numbers and charts for the dashboard
    POST /api/staff/customers/<id>/active/  turn a customer's account on or off
    GET  /api/staff/kyc/                    National ID uploads
    POST /api/staff/kyc/<id>/review/        approve or reject one
    POST /api/staff/customers/<id>/kyc-pause/  pause or unpause a customer
    GET  /api/staff/atm-pool/               the cash in the Sahl ATM
    POST /api/staff/atm-pool/fund/          add cash to it
"""

from datetime import timedelta
from django.contrib.auth import authenticate
from django.core.paginator import Paginator
from django.db.models import Count, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers, status
from rest_framework.authtoken.models import Token
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

from .atm import Atm
from .kyc import Kyc
from .models import ZERO, AtmMovement, Bill, Customer, KycSubmission, Transaction
from .serializers import (AmountSerializer, KycSubmissionSerializer, MessageSerializer,
                          RequiredBooleanField)
from .wallet import Wallet

ADMIN = "4. Admin"
DAYS_IN_CHART = 14
SUBMISSIONS_PER_PAGE = 20
MOVEMENTS_SHOWN = 20
wallet = Wallet()
atm = Atm(wallet)
kyc = Kyc(wallet)


# ---------- forms and answers (also used by the Swagger docs) ----------

class StaffLoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(style={"input_type": "password"})


class StaffTokenSerializer(serializers.Serializer):
    token = serializers.CharField()
    username = serializers.CharField()


class ActiveSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()


class KindRowSerializer(serializers.Serializer):
    kind = serializers.CharField()
    count = serializers.IntegerField()
    volume = serializers.DecimalField(max_digits=14, decimal_places=2)


class DayRowSerializer(serializers.Serializer):
    date = serializers.DateField()
    count = serializers.IntegerField()
    volume = serializers.DecimalField(max_digits=14, decimal_places=2)
    fees = serializers.DecimalField(max_digits=14, decimal_places=2)


class StatsSerializer(serializers.Serializer):
    customers = serializers.IntegerField()
    active_customers = serializers.IntegerField()
    total_balance = serializers.DecimalField(max_digits=14, decimal_places=2)
    total_credit = serializers.DecimalField(max_digits=14, decimal_places=2)
    zilo_profit = serializers.DecimalField(max_digits=14, decimal_places=2)
    transactions = serializers.IntegerField()
    volume = serializers.DecimalField(max_digits=14, decimal_places=2)
    today_transactions = serializers.IntegerField()
    today_volume = serializers.DecimalField(max_digits=14, decimal_places=2)
    today_fees = serializers.DecimalField(max_digits=14, decimal_places=2)
    unpaid_bills = serializers.IntegerField()
    unpaid_bills_amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    by_kind = KindRowSerializer(many=True)
    daily = DayRowSerializer(many=True)
    kyc_pending = serializers.IntegerField()
    atm_pool = serializers.DecimalField(max_digits=14, decimal_places=2)


class KycListQuerySerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=["pending", "approved", "rejected", "replaced", "all"], default="pending")


class SubmissionCustomerSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    phone = serializers.CharField()
    kyc_status = serializers.CharField()
    kyc_paused = serializers.BooleanField()  # the staff switch itself, not "is paused"


class StaffSubmissionSerializer(KycSubmissionSerializer):
    reviewer = serializers.CharField(source="reviewer.username", default=None, read_only=True)
    customer = SubmissionCustomerSerializer(read_only=True)

    class Meta(KycSubmissionSerializer.Meta):
        fields = [*KycSubmissionSerializer.Meta.fields, "national_id_number", "reviewer",
                  "customer"]


class PageMetaSerializer(serializers.Serializer):
    page = serializers.IntegerField()
    total_pages = serializers.IntegerField()
    total_results = serializers.IntegerField()


class KycListSerializer(serializers.Serializer):
    submissions = StaffSubmissionSerializer(many=True)
    meta = PageMetaSerializer()


class ReviewSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "reject"])
    note = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")

    def validate(self, data):
        if data["decision"] == "reject" and not data["note"]:
            raise serializers.ValidationError({"note": "Say why you reject this ID."})
        return data


class PauseSerializer(serializers.Serializer):
    is_paused = RequiredBooleanField()


class PauseAnswerSerializer(serializers.Serializer):
    detail = serializers.CharField()
    kyc_paused = serializers.BooleanField()


class MovementCustomerSerializer(serializers.Serializer):
    name = serializers.CharField()
    phone = serializers.CharField()


class AtmMovementSerializer(serializers.ModelSerializer):
    staff = serializers.CharField(source="staff.username", default=None, read_only=True)
    customer = MovementCustomerSerializer(
        source="transaction.customer", default=None, read_only=True)
    ref_id = serializers.CharField(source="transaction.ref_id", default=None, read_only=True)

    class Meta:
        model = AtmMovement
        fields = ["id", "kind", "amount", "balance_after", "time", "staff", "customer", "ref_id"]


class AtmPoolSerializer(serializers.Serializer):
    balance = serializers.DecimalField(max_digits=12, decimal_places=2)
    withdrawn_today = serializers.DecimalField(max_digits=14, decimal_places=2)
    deposited_today = serializers.DecimalField(max_digits=14, decimal_places=2)
    last_refill = serializers.DateTimeField(allow_null=True)
    movements = AtmMovementSerializer(many=True)


class AtmFundedSerializer(serializers.Serializer):
    balance = serializers.DecimalField(max_digits=12, decimal_places=2)
    movement = AtmMovementSerializer()


# ---------- views ----------

class StaffView(GenericAPIView):
    tag = ADMIN
    permission_classes = [IsAdminUser]
    serializer_class = None
    response_class = MessageSerializer

    def handle_exception(self, exc):
        """The same rule as WalletView: "This ID was already reviewed." is a 400."""
        if isinstance(exc, ValueError):
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return super().handle_exception(exc)


class StaffLoginView(StaffView):
    """Admin log in (returns a token)

    For the custom admin panel. Only staff users (is_staff) can log in here;
    customers keep using /api/login/ with phone and PIN.
    """

    permission_classes = [AllowAny]
    serializer_class = StaffLoginSerializer
    response_class = StaffTokenSerializer

    def post(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        user = authenticate(request, username=form.validated_data["username"],
                            password=form.validated_data["password"])
        if user is None or not user.is_staff:
            return Response({"detail": "Wrong username or password, or not an admin."},
                            status=status.HTTP_400_BAD_REQUEST)
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "username": user.get_username()})


class StaffLogoutView(StaffView):
    """Admin log out (deletes the token)"""

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response({"detail": "Logged out."})


def total(rows, field):
    return rows.aggregate(value=Sum(field))["value"] or ZERO


class StatsView(StaffView):
    """Dashboard numbers (staff only)

    Customers, money held in wallets, Sahl profit, today's activity,
    unpaid bills, transactions per kind, the last 14 days,
    ID uploads that wait and the cash in the ATM.
    """

    response_class = StatsSerializer

    def get(self, request):
        now = timezone.localtime()
        today = now.replace(hour=0, minute=0, second=0, microsecond=0)
        customers = Customer.objects.all()
        active = customers.filter(is_active=True)
        txns = Transaction.objects.all()
        todays = txns.filter(time__gte=today)
        unpaid = Bill.objects.filter(is_paid=False)

        by_kind = [
            {"kind": row["kind"], "count": row["count"], "volume": row["volume"] or ZERO}
            for row in txns.values("kind").annotate(count=Count("id"), volume=Sum("amount")).order_by("-count")
        ]

        start = today - timedelta(days=DAYS_IN_CHART - 1)
        per_day = {
            row["day"]: row
            for row in txns.filter(time__gte=start)
            .annotate(day=TruncDate("time", tzinfo=timezone.get_current_timezone()))
            .values("day")
            .annotate(count=Count("id"), volume=Sum("amount"), fees=Sum("fee"))
        }
        daily = []
        for n in range(DAYS_IN_CHART):
            day = (start + timedelta(days=n)).date()
            row = per_day.get(day, {})
            daily.append({"date": day, "count": row.get("count", 0),
                          "volume": row.get("volume") or ZERO, "fees": row.get("fees") or ZERO})

        data = {
            "customers": customers.count(),
            "active_customers": active.count(),
            "total_balance": total(active, "balance"),
            "total_credit": total(active, "credit"),
            "zilo_profit": wallet.profit(),
            "transactions": txns.count(),
            "volume": total(txns, "amount"),
            "today_transactions": todays.count(),
            "today_volume": total(todays, "amount"),
            "today_fees": total(todays, "fee"),
            "unpaid_bills": unpaid.count(),
            "unpaid_bills_amount": total(unpaid, "amount"),
            "by_kind": by_kind,
            "daily": daily,
            "kyc_pending": KycSubmission.objects.filter(status=KycSubmission.PENDING).count(),
            "atm_pool": atm.balance(),
        }
        return Response(StatsSerializer(data).data)


class CustomerActiveView(StaffView):
    """Turn a customer's account on or off (staff only)

    Same as ticking is_active in the Django admin: the customer's login user
    is switched too, so a turned-off customer can't use the app.
    """

    serializer_class = ActiveSerializer

    def post(self, request, pk):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        customer = Customer.objects.filter(pk=pk).select_related("user").first()
        if customer is None:
            return Response({"detail": "No customer with this id."}, status=status.HTTP_404_NOT_FOUND)
        customer.is_active = form.validated_data["is_active"]
        customer.save(update_fields=["is_active"])
        customer.user.is_active = customer.is_active
        customer.user.save(update_fields=["is_active"])
        if not customer.is_active:
            Token.objects.filter(user=customer.user).delete()  # log them out everywhere
        state = "on" if customer.is_active else "off"
        return Response({"detail": f"{customer.name}'s account is {state}."})


class KycListView(StaffView):
    """National ID uploads (staff only)

    20 a page. The ones that wait are oldest first, the others newest first.
    """

    response_class = KycListSerializer

    @extend_schema(parameters=[
        OpenApiParameter("status", str, enum=["pending", "approved", "rejected", "replaced", "all"]),
        OpenApiParameter("page", int),
    ])
    def get(self, request):
        query = KycListQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        wanted = query.validated_data["status"]
        rows = KycSubmission.objects.select_related("customer", "reviewer")
        if wanted != "all":
            rows = rows.filter(status=wanted)
        rows = rows.order_by("id" if wanted == KycSubmission.PENDING else "-id")
        pages = Paginator(rows, SUBMISSIONS_PER_PAGE)
        page = pages.get_page(request.query_params.get("page"))
        return Response(KycListSerializer({
            "submissions": page.object_list,
            "meta": {"page": page.number, "total_pages": pages.num_pages,
                     "total_results": pages.count},
        }).data)


class KycReviewView(StaffView):
    """Approve or reject a National ID (staff only)"""

    serializer_class = ReviewSerializer
    response_class = StaffSubmissionSerializer

    def post(self, request, pk):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        submission = KycSubmission.objects.select_related("customer").filter(pk=pk).first()
        if submission is None:
            return Response({"detail": "No ID upload with this id."},
                            status=status.HTTP_404_NOT_FOUND)
        submission = kyc.review(request.user, submission,
                                form.validated_data["decision"] == "approve",
                                form.validated_data["note"])
        return Response(StaffSubmissionSerializer(submission).data)


class KycPauseView(StaffView):
    """Pause or unpause a customer (staff only)

    A paused customer can still log in, withdraw and receive money.
    """

    serializer_class = PauseSerializer
    response_class = PauseAnswerSerializer

    def post(self, request, pk):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        customer = Customer.objects.filter(pk=pk).first()
        if customer is None:
            return Response({"detail": "No customer with this id."}, status=status.HTTP_404_NOT_FOUND)
        customer = kyc.pause(customer, form.validated_data["is_paused"])
        state = "paused" if customer.kyc_paused else "not paused"
        return Response({"detail": f"{customer.name}'s account is {state}.",
                         "kyc_paused": customer.kyc_paused})


class AtmPoolView(StaffView):
    """The cash in the Sahl ATM (staff only)

    Today's totals use the Cairo day. The list has the newest 20 movements.
    """

    response_class = AtmPoolSerializer

    def get(self, request):
        today = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        movements = AtmMovement.objects.select_related("staff", "transaction__customer")
        todays = movements.filter(time__gte=today)
        last_refill = movements.filter(kind=AtmMovement.REFILL).first()
        return Response(AtmPoolSerializer({
            "balance": atm.balance(),
            "withdrawn_today": total(todays.filter(kind=AtmMovement.WITHDRAWAL), "amount"),
            "deposited_today": total(todays.filter(kind=AtmMovement.DEPOSIT), "amount"),
            "last_refill": last_refill.time if last_refill else None,
            "movements": movements[:MOVEMENTS_SHOWN],
        }).data)


class AtmFundView(StaffView):
    """Add cash to the Sahl ATM (staff only)"""

    serializer_class = AmountSerializer
    response_class = {201: AtmFundedSerializer}

    def post(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        movement = atm.refill(request.user, form.validated_data["amount"])
        return Response(
            AtmFundedSerializer({"balance": movement.balance_after, "movement": movement}).data,
            status=status.HTTP_201_CREATED)
