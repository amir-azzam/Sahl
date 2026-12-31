"""
The pretend ATM, bank and phone, used by the operator portal (simulator-web).

Every path here answers 404 unless SIMULATORS_ENABLED is on, because the public ones
create money. The rules are in atm.py and deposits.py.
"""

from django.conf import settings
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle

from . import serializers as s
from .atm import POOL_NAME, Atm
from .models import DepositRequest, SimulatorConfig, SmsMessage
from .permissions import IsCustomerNotStaff
from .views import SIMULATORS, WalletView, deposits, wallet

atm = Atm(wallet)
MESSAGES_SHOWN = 50
RECENT_SHOWN = 20


class SimulatorThrottle(SimpleRateThrottle):
    """Counts by IP address, with or without a token."""

    scope = "simulator"
    rate = "60/min"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class SimulatorReadThrottle(SimulatorThrottle):
    """The bank page asks every 2 seconds and must not use up the limit of the ATM."""

    scope = "simulator_read"
    rate = "240/min"


class SimulatorView(WalletView):
    """Base class for the public simulator views."""

    tag = SIMULATORS
    authentication_classes = []
    permission_classes = [AllowAny]

    def initial(self, request, *args, **kwargs):
        # before the login and throttle checks, so every caller gets the same 404
        if not settings.SIMULATORS_ENABLED:
            raise NotFound()
        super().initial(request, *args, **kwargs)

    def get_throttles(self):
        return [SimulatorReadThrottle() if self.request.method == "GET" else SimulatorThrottle()]


class AtmStatusView(SimulatorView):
    """Cash in the Sahl ATM"""

    response_class = s.AtmStatusSerializer

    def get(self, request):
        return Response(s.AtmStatusSerializer(
            {"name": POOL_NAME, "available_cash": atm.balance()}).data)


class AtmCodeView(SimulatorView):
    """Ask for a withdrawal code (it arrives by SMS)"""

    serializer_class = s.PhoneAmountSerializer
    response_class = {201: s.AtmCodeSentSerializer}

    def post(self, request):
        otp = atm.request_code(**self.read())
        fee = wallet.calculate_fee(otp.amount)
        return Response(s.AtmCodeSentSerializer({
            "request_id": otp.request_id, "amount": otp.amount, "fee": fee,
            "total": otp.amount + fee, "expires_at": otp.expires_at,
        }).data, status=status.HTTP_201_CREATED)


class AtmWithdrawView(SimulatorView):
    """Take the cash with the code"""

    serializer_class = s.AtmCodeSerializer
    response_class = {201: s.AtmReceiptSerializer}

    def post(self, request):
        receipt = atm.withdraw(**self.read())
        return Response(s.AtmReceiptSerializer(receipt).data, status=status.HTTP_201_CREATED)


class AtmDepositView(SimulatorView):
    """Put cash into the Sahl ATM"""

    serializer_class = s.PhoneAmountSerializer
    response_class = {201: s.AtmReceiptSerializer}

    def post(self, request):
        receipt = atm.deposit(**self.read())
        return Response(s.AtmReceiptSerializer(receipt).data, status=status.HTTP_201_CREATED)


class BankConfigView(SimulatorView):
    """Auto-accept deposits: on or off"""

    serializer_class = s.BankConfigSerializer
    response_class = None

    def answer(self):
        return Response(s.BankConfigSerializer(SimulatorConfig.get_solo()).data)

    @extend_schema(request=None, responses=s.BankConfigSerializer)
    def get(self, request):
        return self.answer()

    @extend_schema(responses=s.BankConfigSerializer)
    def post(self, request):
        deposits.set_auto_approve(self.read()["auto_approve_deposits"])
        return self.answer()


class BankDepositsView(SimulatorView):
    """Deposits that wait for the bank, and the newest decisions"""

    response_class = s.BankDepositsAnswerSerializer

    @extend_schema(responses=s.BankDepositsAnswerSerializer)
    def get(self, request):
        rows = DepositRequest.objects.select_related("customer__user", "transaction")
        decided = rows.exclude(status=DepositRequest.PENDING).order_by("-decided_at", "-id")
        return Response(s.BankDepositsAnswerSerializer({
            "auto_approve_deposits": SimulatorConfig.get_solo().auto_approve_deposits,
            "pending": rows.filter(status=DepositRequest.PENDING).order_by("id"),
            "recent": decided[:RECENT_SHOWN],
        }).data)


class BankDecisionView(SimulatorView):
    """Base class for approve and decline."""

    def get_deposit(self, pk):
        deposit = DepositRequest.objects.select_related("customer").filter(pk=pk).first()
        if deposit is None:
            raise NotFound("No deposit request with this id.")
        return deposit


class BankApproveView(BankDecisionView):
    """Approve a deposit"""

    response_class = s.BankApprovalSerializer

    @extend_schema(responses=s.BankApprovalSerializer)
    def post(self, request, pk):
        deposit = deposits.approve(self.get_deposit(pk))
        return Response(s.BankApprovalSerializer(
            {"request": deposit, "receipt": deposit.transaction}).data)


class BankDeclineView(BankDecisionView):
    """Decline a deposit"""

    response_class = s.BankDeclineSerializer

    @extend_schema(responses=s.BankDeclineSerializer)
    def post(self, request, pk):
        deposit = deposits.decline(self.get_deposit(pk))
        return Response(s.BankDeclineSerializer({"request": deposit}).data)


class SmsView(SimulatorView):
    """Base class for the phone. A real code is in there, so it needs the customer's token."""

    authentication_classes = [TokenAuthentication]  # no session login, unlike the wallet
    permission_classes = [IsCustomerNotStaff]

    def inbox(self):
        return atm.inbox(self.get_customer())

    def get_message(self, pk):
        sms = self.inbox().filter(pk=pk).first()
        if sms is None:
            raise NotFound("No message with this id.")
        return sms


class SmsInboxView(SmsView):
    """My text messages (the newest 50)"""

    response_class = s.SmsInboxSerializer

    def get(self, request):
        rows = self.inbox()
        return Response(s.SmsInboxSerializer({
            "unread": rows.filter(read_at=None).count(), "messages": rows[:MESSAGES_SHOWN],
        }).data)


class SmsReadView(SmsView):
    """Mark one message as read"""

    response_class = s.SmsSerializer

    def post(self, request, pk):
        sms = self.get_message(pk)
        # the filter makes reading twice keep the first time
        SmsMessage.objects.filter(pk=sms.pk, read_at=None).update(read_at=timezone.now())
        # read again: the update can wait while a cancel or a withdrawal removes the code
        return Response(s.SmsSerializer(self.get_message(pk)).data)


class SmsReadAllView(SmsView):
    """Mark every message as read"""

    response_class = s.MessageSerializer

    def post(self, request):
        self.inbox().filter(read_at=None).update(read_at=timezone.now())
        return Response({"detail": "All messages are read."})
