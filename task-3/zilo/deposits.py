"""Deposits from the bank: ask, approve, decline."""

from django.db import transaction as db
from django.utils import timezone

from .models import Customer, DepositRequest, SimulatorConfig, SmsMessage, money
from .wallet import KycRequired

DECIDED = "The bank already decided this deposit."
ACCOUNT_OFF = "This account is turned off. Decline the deposit."
WALLET_CLOSED = "This wallet can't take deposits now. Decline the deposit or try again later."


class Deposits:
    def __init__(self, wallet):
        self.wallet = wallet

    def set_auto_approve(self, is_on):
        """Waiting requests stay waiting: each one needs a person's decision."""
        config = SimulatorConfig.get_solo()
        config.auto_approve_deposits = is_on
        config.save(update_fields=["auto_approve_deposits", "updated_at"])

    @db.atomic
    def ask(self, customer, amount):
        """Auto-accept on: the money arrives now. Off: the request waits for the bank."""
        zilo = self.wallet.get_zilo(lock=True)
        customer = self.wallet.lock_active(customer)
        self.wallet.check_full_access(customer)
        fee = self.wallet.calculate_fee(amount)
        deposit = DepositRequest(
            customer=customer, amount=amount, fee=fee, net_amount=money(amount - fee))
        if SimulatorConfig.get_solo().auto_approve_deposits:
            self.add_money(zilo, customer, deposit, "Bank deposit")
        else:
            deposit.save()
        return deposit

    @db.atomic
    def approve(self, deposit):
        zilo = self.wallet.get_zilo(lock=True)
        customer, deposit = self.lock_pending(deposit)
        if not customer.is_active:
            raise ValueError(ACCOUNT_OFF)
        if customer.wallet_access != Customer.FULL:
            raise KycRequired(WALLET_CLOSED)
        self.add_money(zilo, customer, deposit, "Bank deposit approved")
        return deposit

    @db.atomic
    def decline(self, deposit):
        customer, deposit = self.lock_pending(deposit)
        deposit.status = DepositRequest.DECLINED
        deposit.decided_at = timezone.now()
        deposit.save(update_fields=["status", "decided_at"])
        SmsMessage.objects.create(
            customer=customer,
            text=f"The bank declined your deposit of {deposit.amount:,.2f} EGP. "
                 "Your balance did not change.")
        return deposit

    def lock_pending(self, deposit):
        """Two operators can decide at the same moment. The second one waits here, then stops."""
        customer = self.wallet.lock(deposit.customer)
        deposit = DepositRequest.objects.select_for_update().get(pk=deposit.pk)
        if deposit.status != DepositRequest.PENDING:
            raise ValueError(DECIDED)
        deposit.customer = customer
        return customer, deposit

    def add_money(self, zilo, customer, deposit, details):
        """Uses the fee of the request, because the customer agreed to that fee."""
        receipt = self.wallet.add_cash(zilo, customer, deposit.amount, deposit.fee, details)
        deposit.status = DepositRequest.APPROVED
        deposit.transaction = receipt
        deposit.decided_at = timezone.now()
        deposit.save()
        SmsMessage.objects.create(
            customer=customer,
            text=f"{deposit.net_amount:,.2f} EGP was added to your wallet. "
                 f"Fee {deposit.fee:,.2f} EGP. Reference {receipt.ref_id}.")
