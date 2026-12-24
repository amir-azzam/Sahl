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
"""

from datetime import timedelta
from django.contrib.auth import authenticate
from django.db.models import Count, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.authtoken.models import Token
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

from .models import ZERO, Bill, Customer, Transaction
from .serializers import MessageSerializer
from .wallet import Wallet

ADMIN = "4. Admin"
DAYS_IN_CHART = 14
wallet = Wallet()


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


# ---------- views ----------

class StaffView(GenericAPIView):
    tag = ADMIN
    permission_classes = [IsAdminUser]
    serializer_class = None
    response_class = MessageSerializer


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

    Customers, money held in wallets, Zilo profit, today's activity,
    unpaid bills, transactions per kind, and the last 14 days.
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
