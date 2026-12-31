"""Tests for bank deposits: auto-accept on and off, approve and decline."""

from decimal import Decimal

from django.contrib.auth.models import User
from django.core.cache import cache
from django.db import IntegrityError, connection, transaction
from django.test import TransactionTestCase, override_settings
from django.test.utils import CaptureQueriesContext

from .atm import Atm
from .deposits import ACCOUNT_OFF, DECIDED, WALLET_CLOSED, Deposits
from .kyc import Kyc
from .models import (Account, Customer, DepositRequest, SimulatorConfig, SmsMessage,
                     Transaction)
from .tests import ZiloTestCase, approved, run_blocked, run_together
from .wallet import KycRequired, Wallet

AHMED, MONA = "01012345678", "01198765432"
DEPOSIT_KEYS = {"id", "amount", "fee", "net_amount", "status", "ref_id", "created_at",
                "decided_at"}
BANK_KEYS = DEPOSIT_KEYS | {"customer_name", "customer_username", "customer_phone"}
RECEIPT_KEYS = {"ref_id", "kind", "amount", "fee", "details", "time", "balance"}


@override_settings(SIMULATORS_ENABLED=True)
class DepositTestCase(ZiloTestCase):
    def setUp(self):
        super().setUp()
        self.deposits = Deposits(self.wallet)
        self.atm = Atm(self.wallet)
        self.login()

    def balance_now(self):
        return Account.objects.get(pk=self.ahmed.pk).balance

    def money(self):
        """Everything a deposit could change."""
        return (self.balance_now(), self.wallet.profit(), self.atm.balance(),
                Transaction.objects.count())

    def cash_in(self, amount="500", expected_status=201):
        return self.post("/api/cash-in/", {"amount": amount}, expected_status).data

    def auto(self, is_on):
        data = self.post("/api/simulator/bank/config/",
                         {"auto_approve_deposits": is_on}, 200).data
        self.assertEqual(data, {"auto_approve_deposits": is_on})

    def waiting(self, amount="500"):
        self.auto(False)
        return self.cash_in(amount, 202)["request"]["id"]

    def decide(self, pk, decision, expected_status=200):
        return self.post(f"/api/simulator/bank/deposits/{pk}/{decision}/", {},
                         expected_status).data


class AskTests(DepositTestCase):
    def test_auto_accept_on_is_the_default(self):
        self.assertEqual(self.client.get("/api/simulator/bank/config/").data,
                         {"auto_approve_deposits": True})
        data = self.cash_in()
        self.assertEqual(set(data), RECEIPT_KEYS | {"deposit_status"})
        self.assertEqual(
            (data["deposit_status"], data["balance"], data["fee"], data["details"]),
            ("approved", "495.00", "5.00", "Bank deposit"))
        self.assertEqual(self.wallet.profit(), Decimal("5"))
        deposit = DepositRequest.objects.get()
        self.assertEqual((deposit.status, deposit.transaction.ref_id), ("approved", data["ref_id"]))
        self.assertEqual(SmsMessage.objects.get().text,
                         f"495.00 EGP was added to your wallet. Fee 5.00 EGP. "
                         f"Reference {data['ref_id']}.")

    def test_auto_accept_off_changes_no_money(self):
        before = self.money()
        self.auto(False)
        data = self.cash_in(expected_status=202)
        self.assertEqual(data["deposit_status"], "pending")
        self.assertEqual(data["detail"],
                         "Deposit request sent to the bank. Waiting for approval.")
        self.assertEqual(set(data["request"]), DEPOSIT_KEYS)
        self.assertEqual(
            (data["request"]["amount"], data["request"]["fee"], data["request"]["net_amount"],
             data["request"]["ref_id"], data["request"]["decided_at"]),
            ("500.00", "5.00", "495.00", None, None))
        self.assertEqual(self.money(), before)
        self.assertFalse(SmsMessage.objects.exists())

    def test_smallest_amounts(self):
        self.assertEqual(self.cash_in("0.01")["fee"], "0.00")
        self.assertEqual(self.cash_in("0.50")["fee"], "0.01")
        self.assertEqual(
            list(DepositRequest.objects.order_by("id").values_list("net_amount", flat=True)),
            [Decimal("0.01"), Decimal("0.49")])

    def test_the_balance_has_a_largest_value(self):
        Account.objects.filter(pk=self.ahmed.pk).update(balance=Decimal("9999999999.99"))
        self.assertEqual(self.cash_in("10", 400)["detail"], "This amount is too large.")
        self.assertFalse(DepositRequest.objects.exists())
        self.assertEqual(self.wallet.profit(), Decimal("0"))

    def test_restricted_or_not_logged_in(self):
        Customer.objects.filter(pk=self.ahmed.pk).update(kyc_status="unverified")
        for is_on in (True, False):
            self.auto(is_on)
            self.cash_in(expected_status=403)
        self.assertFalse(DepositRequest.objects.exists())
        self.client.credentials()
        self.cash_in(expected_status=401)

    def test_config_needs_the_field_and_has_one_row(self):
        for body in ({}, {"other": 1}):
            self.post("/api/simulator/bank/config/", body, 400)
        response = self.client.post("/api/simulator/bank/config/", {}, format="multipart")
        self.assertEqual(response.status_code, 400)
        self.auto(False)
        self.auto(True)
        self.assertEqual(SimulatorConfig.objects.count(), 1)
        with self.assertRaises(IntegrityError), transaction.atomic():
            SimulatorConfig.objects.create(pk=2)

    def test_turning_auto_accept_on_decides_nothing(self):
        pk = self.waiting()
        self.auto(True)
        self.assertEqual(DepositRequest.objects.get(pk=pk).status, "pending")
        self.cash_in("10")

    def test_my_deposits(self):
        self.auto(False)
        for amount in range(1, 23):
            self.cash_in(str(amount), 202)
        DepositRequest.objects.create(customer=self.mona, amount=5, fee=0, net_amount=5)
        rows = self.client.get("/api/deposits/").data["deposits"]
        self.assertEqual(len(rows), 20)
        self.assertEqual((rows[0]["amount"], rows[-1]["amount"]), ("22.00", "3.00"))
        self.client.credentials()
        self.assertEqual(self.client.get("/api/deposits/").status_code, 401)


class DecisionTests(DepositTestCase):
    def test_approve(self):
        pk = self.waiting()
        pool = self.atm.balance()
        data = self.decide(pk, "approve")
        self.assertEqual(set(data["request"]), BANK_KEYS)
        self.assertEqual(
            (data["request"]["status"], data["request"]["customer_name"],
             data["request"]["customer_username"], data["request"]["customer_phone"]),
            ("approved", "Ahmed", AHMED, AHMED))
        self.assertEqual(data["receipt"]["wallet_change"], "495.00")
        self.assertEqual(data["request"]["ref_id"], data["receipt"]["ref_id"])
        self.assertNotIn("balance", data["receipt"])
        self.assertNotIn("balance", data["request"])
        deposit = DepositRequest.objects.get()
        self.assertEqual(deposit.transaction.details, "Bank deposit approved")
        self.assertIsNotNone(deposit.decided_at)
        self.assertEqual((self.balance_now(), self.wallet.profit(), self.atm.balance()),
                         (Decimal("495"), Decimal("5"), pool))
        self.assertIn(data["receipt"]["ref_id"], SmsMessage.objects.get().text)

    def test_decline(self):
        pk = self.waiting("1250")
        before = self.money()
        data = self.decide(pk, "decline")
        self.assertEqual((data["request"]["status"], data["request"]["ref_id"]),
                         ("declined", None))
        self.assertIsNotNone(data["request"]["decided_at"])
        self.assertNotIn("balance", data["request"])
        self.assertEqual(self.money(), before)
        self.assertEqual(
            SmsMessage.objects.get().text,
            "The bank declined your deposit of 1,250.00 EGP. Your balance did not change.")

    def test_a_decision_is_final(self):
        pk = self.waiting()
        self.decide(pk, "approve")
        for decision in ("approve", "decline"):
            self.assertEqual(self.decide(pk, decision, 400)["detail"], DECIDED)
            self.decide(999999, decision, 404)
        self.assertEqual(self.balance_now(), Decimal("495"))

    def test_paused_while_the_request_waits(self):
        pk = self.waiting()
        Customer.objects.filter(pk=self.ahmed.pk).update(kyc_paused=True)
        self.assertEqual(self.decide(pk, "approve", 403)["detail"], WALLET_CLOSED)
        self.assertEqual(DepositRequest.objects.get().status, "pending")
        self.assertEqual(self.balance_now(), Decimal("0"))
        self.decide(pk, "decline")

    def test_turned_off_while_the_request_waits(self):
        pk = self.waiting()
        Customer.objects.filter(pk=self.ahmed.pk).update(is_active=False)
        self.assertEqual(self.decide(pk, "approve", 400)["detail"], ACCOUNT_OFF)
        self.assertEqual(DepositRequest.objects.get().status, "pending")
        self.decide(pk, "decline")

    def test_approval_uses_the_fee_the_customer_saw(self):
        pk = self.waiting()
        DepositRequest.objects.filter(pk=pk).update(fee=Decimal("2"), net_amount=Decimal("498"))
        self.decide(pk, "approve")
        self.assertEqual(self.balance_now(), Decimal("498"))

    def test_an_account_with_a_waiting_deposit_stays(self):
        pk = self.waiting()
        self.assertEqual(
            self.post("/api/me/delete/", {"pin": "1234"}, 400).data["detail"],
            "The bank is checking your deposit. Delete the account after that.")
        self.decide(pk, "decline")
        self.post("/api/me/delete/", {"pin": "1234"}, 200)


class BankPageTests(DepositTestCase):
    def page(self):
        response = self.client.get("/api/simulator/bank/deposits/")
        self.assertEqual(response.status_code, 200, response.data)
        return response

    def test_pending_oldest_first_and_newest_decisions(self):
        first, second = self.waiting("10"), self.waiting("20")
        third = self.waiting("30")
        self.decide(second, "decline")
        data = self.page().data
        self.assertEqual(data["auto_approve_deposits"], False)
        self.assertEqual([row["id"] for row in data["pending"]], [first, third])
        self.assertEqual([row["id"] for row in data["recent"]], [second])
        self.decide(first, "approve")
        self.assertEqual([row["id"] for row in self.page().data["recent"]], [first, second])
        self.assertNotIn("balance", self.page().content.decode())

    def test_only_20_decisions(self):
        for _ in range(21):
            self.cash_in("1")
        self.assertEqual(len(self.page().data["recent"]), 20)

    def test_the_number_of_queries_does_not_grow(self):
        def add(count):
            DepositRequest.objects.bulk_create(
                [DepositRequest(customer=self.ahmed, amount=5, fee=0, net_amount=5)
                 for _ in range(count)])

        def queries():
            with CaptureQueriesContext(connection) as captured:
                self.page()
            return len(captured)

        add(1)
        one = queries()
        add(49)
        self.assertEqual(queries(), one)

    def test_the_bank_page_does_not_use_up_the_limit_of_the_atm(self):
        cache.clear()
        for _ in range(100):
            self.page()
        self.atm.refill(User.objects.create_superuser("boss", "", "boss12345"), Decimal("100"))
        self.post("/api/simulator/atm/request-otp/", {"phone": AHMED, "amount": "10"})


class BankAtTheSameMomentTests(TransactionTestCase):
    def setUp(self):
        cache.clear()
        self.wallet = Wallet()
        self.deposits = Deposits(self.wallet)
        self.ahmed = approved(self.wallet.create_account("Ahmed", AHMED, "1234"))
        self.wallet.cash_in(self.ahmed, Decimal("100"))  # makes the profit account
        self.deposits.set_auto_approve(False)
        self.deposit = self.deposits.ask(self.ahmed, Decimal("500"))

    def balance(self):
        return Account.objects.get(pk=self.ahmed.pk).balance

    def test_six_approvals_add_the_money_once(self):
        answers = run_together(*[lambda: self.deposits.approve(self.deposit)] * 6)
        self.assertEqual(sum(isinstance(answer, DepositRequest) for answer in answers), 1)
        self.assertEqual([str(answer) for answer in answers if isinstance(answer, ValueError)],
                         [DECIDED] * 5)
        self.assertEqual(self.balance(), Decimal("594"))
        self.assertEqual(self.wallet.profit(), Decimal("6"))
        self.assertEqual(SmsMessage.objects.count(), 1)

    def test_approve_against_decline(self):
        answers = run_together(*[lambda: self.deposits.approve(self.deposit),
                                 lambda: self.deposits.decline(self.deposit)] * 3)
        self.assertEqual(sum(isinstance(answer, DepositRequest) for answer in answers), 1)
        self.assertEqual([str(answer) for answer in answers if isinstance(answer, ValueError)],
                         [DECIDED] * 5)
        self.deposit.refresh_from_db()
        sms = SmsMessage.objects.get().text
        if self.deposit.status == "approved":
            self.assertEqual(self.balance(), Decimal("594"))
            self.assertIn("495.00 EGP was added", sms)
        else:
            self.assertEqual(self.balance(), Decimal("99"))
            self.assertIn("declined", sms)

    def test_a_pause_during_the_wait_stops_the_approval(self):
        answer = run_blocked(lambda: Kyc(self.wallet).pause(self.ahmed, True),
                             lambda: self.deposits.approve(self.deposit))
        self.assertIsInstance(answer, KycRequired)
        self.deposit.refresh_from_db()
        self.assertEqual((self.deposit.status, self.balance()), ("pending", Decimal("99")))
