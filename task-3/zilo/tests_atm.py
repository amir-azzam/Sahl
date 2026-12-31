"""Tests for the Sahl ATM: codes, the cash pool, the SMS inbox and the simulator switch."""

import os
import subprocess
import sys
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.core.cache import cache
from django.db import transaction
from django.db.models import Sum
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from .atm import CODE_IN_TEXT, NO_CODE, POOL_SHORT, Atm
from .models import (ZERO, Account, AtmMovement, Customer, OtpCode, SmsMessage, Transaction,
                     VirtualCard)
from .tests import ZiloTestCase, approved, run_blocked, run_together
from .wallet import NO_ACCOUNT, Wallet

AHMED, MONA = "01012345678", "01198765432"
HIDDEN = "••••••"
SIMULATOR_PATHS = [
    ("get", "atm/status/"), ("post", "atm/request-otp/"), ("post", "atm/withdraw/"),
    ("post", "deposit/"), ("get", "bank/config/"), ("get", "bank/deposits/"),
    ("post", "bank/deposits/1/approve/"), ("post", "bank/deposits/1/decline/"),
    ("get", "sms/"), ("post", "sms/1/read/"), ("post", "sms/read-all/"),
]


def set_balance(customer, amount):
    Account.objects.filter(pk=customer.pk).update(balance=Decimal(amount))


def balance_of(customer):
    return Account.objects.get(pk=customer.pk).balance


def code_in(sms):
    return CODE_IN_TEXT.search(sms.text).group()


def wrong_code(code):
    return f"{(int(code) + 1) % 10 ** 6:06d}"


def pool_from_movements():
    totals = dict(AtmMovement.objects.order_by().values_list("kind").annotate(Sum("amount")))
    return (totals.get("refill", ZERO) + totals.get("deposit", ZERO)
            - totals.get("withdrawal", ZERO))


@override_settings(SIMULATORS_ENABLED=True)
class AtmTestCase(ZiloTestCase):
    def setUp(self):
        super().setUp()
        self.atm = Atm(self.wallet)
        self.staff = User.objects.create_superuser("boss", "", "boss12345")
        set_balance(self.ahmed, "1000")
        self.atm.refill(self.staff, Decimal("500"))

    def ask(self, amount="100", phone=AHMED, expected_status=201):
        return self.post("/api/simulator/atm/request-otp/",
                         {"phone": phone, "amount": amount}, expected_status).data

    def open_sms(self, customer=None):
        return SmsMessage.objects.get(customer=customer or self.ahmed, otp__isnull=False)

    def ask_code(self, amount="100"):
        """A request and the code that arrived for it."""
        request_id = self.ask(amount)["request_id"]
        return request_id, code_in(self.open_sms())

    def withdraw(self, request_id, code, expected_status=201):
        return self.post("/api/simulator/atm/withdraw/",
                         {"request_id": request_id, "code": code}, expected_status).data

    def put_in(self, amount, phone=AHMED, expected_status=201):
        return self.post("/api/simulator/deposit/",
                         {"phone": phone, "amount": amount}, expected_status).data


class MoneyAtTheAtmTests(AtmTestCase):
    def test_withdrawal_moves_the_money(self):
        request_id, code = self.ask_code("100")
        receipt = self.withdraw(request_id, code)
        self.assertEqual(
            (receipt["kind"], receipt["amount"], receipt["fee"], receipt["total"],
             receipt["wallet_change"]),
            ("Cash out", "100.00", "1.00", "101.00", "-101.00"))
        self.assertEqual(balance_of(self.ahmed), Decimal("899"))
        self.assertEqual(self.atm.balance(), Decimal("400"))
        self.assertEqual(self.wallet.profit(), Decimal("1"))
        movement = AtmMovement.objects.get(kind="withdrawal")
        self.assertEqual((movement.amount, movement.balance_after), (Decimal("100"), Decimal("400")))
        self.assertEqual(movement.transaction.details, "Sahl ATM withdrawal")
        self.assertIsNotNone(OtpCode.objects.get().used_at)

    def test_money_on_an_expired_card_can_be_withdrawn(self):
        set_balance(self.ahmed, "1010")
        card, _ = self.wallet.create_card(self.ahmed, Decimal("1000"), "1234")
        VirtualCard.objects.filter(pk=card.pk).update(
            expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(balance_of(self.ahmed), ZERO)
        self.withdraw(*self.ask_code("500"))
        self.assertEqual(balance_of(self.ahmed), Decimal("495"))  # 1000 back, 505 out
        card.refresh_from_db()
        self.assertEqual((card.status, card.returned), ("expired", Decimal("1000")))

    def test_deposit_moves_the_money(self):
        receipt = self.put_in("50")
        self.assertEqual((receipt["kind"], receipt["wallet_change"]), ("Cash in", "49.50"))
        self.assertEqual(balance_of(self.ahmed), Decimal("1049.50"))
        self.assertEqual(self.atm.balance(), Decimal("550"))
        self.assertEqual(self.wallet.profit(), Decimal("0.50"))
        self.assertEqual(Transaction.objects.get().details, "Sahl ATM deposit")

    def test_both_sums_hold_after_a_mix(self):
        def money_in_wallets():
            customers = Customer.objects.aggregate(total=Sum("balance"))["total"]
            return customers + self.wallet.profit()

        before = money_in_wallets()
        self.put_in("333.33")
        self.withdraw(*self.ask_code("200"))
        self.atm.refill(self.staff, Decimal("77.77"))
        self.put_in("0.50", MONA)
        self.withdraw(*self.ask_code("0.49"))
        self.assertEqual(self.atm.balance(), pool_from_movements())
        self.assertEqual(money_in_wallets() - before,
                         Decimal("333.33") - Decimal("200") + Decimal("0.50") - Decimal("0.49"))

    def test_receipts_have_no_balance_and_no_name(self):
        keys = {"ref_id", "kind", "amount", "fee", "total", "wallet_change", "time"}
        self.assertEqual(set(self.put_in("10")), keys)
        self.assertEqual(set(self.withdraw(*self.ask_code("10"))), keys)

    def test_status_is_public(self):
        data = self.client.get("/api/simulator/atm/status/").data
        self.assertEqual(data, {"name": "Sahl ATM Pool", "available_cash": "500.00"})

    def test_a_restricted_wallet_takes_no_deposit_and_the_terminal_says_nothing_about_the_id(self):
        Customer.objects.filter(pk=self.ahmed.pk).update(kyc_status="unverified")
        detail = self.put_in("10", expected_status=403)["detail"]
        self.assertEqual(
            detail, "This wallet can't take deposits now. Open the Sahl app to see why.")
        self.assertEqual(balance_of(self.ahmed), Decimal("1000"))
        self.assertEqual(self.atm.balance(), Decimal("500"))
        self.withdraw(*self.ask_code("10"))  # taking money out stays open

    def test_the_last_piastre_takes_two_steps(self):
        set_balance(self.ahmed, "0.50")
        self.login()
        self.post("/api/cash-out/", {"amount": "0.50"}, 400)
        self.assertEqual(self.post("/api/cash-out/", {"amount": "0.49"}).data["fee"], "0.00")
        self.assertEqual(balance_of(self.ahmed), Decimal("0.01"))
        self.post("/api/me/delete/", {"pin": "1234"}, 400)
        self.assertEqual(self.post("/api/cash-out/", {"amount": "0.01"}).data["fee"], "0.00")
        self.assertEqual(balance_of(self.ahmed), Decimal("0"))
        self.post("/api/me/delete/", {"pin": "1234"}, 200)


class CodeTests(AtmTestCase):
    def test_the_answer_has_no_secret(self):
        response = self.client.post("/api/simulator/atm/request-otp/",
                                    {"phone": AHMED, "amount": "100"}, format="json")
        self.assertEqual(set(response.data),
                         {"request_id", "amount", "fee", "total", "expires_at"})
        otp = OtpCode.objects.get()
        sms = self.open_sms()
        text = response.content.decode()
        for secret in (code_in(sms), sms.text, otp.code_hash, otp.salt):
            self.assertNotIn(secret, text)

    def test_the_balance_is_never_told_before_the_right_code(self):
        set_balance(self.ahmed, "1")
        request_id, code = self.ask_code("400")  # 201, although the wallet has 1 EGP
        self.assertEqual(self.withdraw(request_id, wrong_code(code), 400)["detail"],
                         "Wrong code. 2 tries left.")

    def test_only_a_salted_hash_is_saved(self):
        with patch("zilo.atm.secrets.randbelow", return_value=123456):
            self.ask("10")
            self.ask("10")
        first, second = OtpCode.objects.all()
        self.assertNotEqual(first.code_hash, second.code_hash)
        for otp in (first, second):
            values = [str(value) for key, value in vars(otp).items() if not key.startswith("_")]
            self.assertNotIn("123456", values)
            self.assertEqual(len(otp.code_hash), 64)

    def test_wrong_tries_stay_saved_and_the_third_cancels(self):
        request_id, code = self.ask_code()
        wrong = wrong_code(code)
        self.withdraw(request_id, wrong, 400)
        self.assertEqual(OtpCode.objects.get().wrong_attempts, 1)
        self.assertEqual(self.withdraw(request_id, wrong, 400)["detail"],
                         "Wrong code. 1 try left.")
        self.assertEqual(self.withdraw(request_id, wrong, 400)["detail"],
                         "Wrong code 3 times. Ask for a new one.")
        self.assertIsNotNone(OtpCode.objects.get().cancelled_at)
        self.assertEqual(self.withdraw(request_id, code, 400)["detail"], NO_CODE)
        self.assertEqual(balance_of(self.ahmed), Decimal("1000"))

    def test_a_code_lives_exactly_5_minutes(self):
        request_id, code = self.ask_code()
        otp = OtpCode.objects.get()
        self.assertEqual(otp.expires_at - otp.created_at, timedelta(minutes=5))
        with patch("django.utils.timezone.now", return_value=otp.expires_at):
            self.assertEqual(self.withdraw(request_id, code, 400)["detail"], NO_CODE)
        with patch("django.utils.timezone.now",
                   return_value=otp.expires_at - timedelta(seconds=1)):
            self.withdraw(request_id, code)

    def test_a_code_works_once_and_a_new_one_cancels_the_old(self):
        request_id, code = self.ask_code()
        self.withdraw(request_id, code)
        self.assertEqual(self.withdraw(request_id, code, 400)["detail"], NO_CODE)
        old_id, old_code = self.ask_code()
        new_id, new_code = self.ask_code()
        self.assertEqual(self.withdraw(old_id, old_code, 400)["detail"], NO_CODE)
        self.withdraw(new_id, new_code)
        self.assertEqual(balance_of(self.ahmed), Decimal("798"))

    def test_the_sixth_code_in_10_minutes_is_refused(self):
        for _ in range(5):
            self.ask()
        self.assertEqual(self.ask(expected_status=400)["detail"],
                         "Too many codes. Try again in 10 minutes.")
        with patch("django.utils.timezone.now",
                   return_value=timezone.now() + timedelta(minutes=10, seconds=1)):
            self.ask()

    def test_unknown_phone_and_bad_input(self):
        self.assertEqual(self.ask(phone="01000000000", expected_status=400)["detail"], NO_ACCOUNT)
        self.ask("0", expected_status=400)
        request_id, _ = self.ask_code()
        self.withdraw(request_id, "12345", 400)
        self.withdraw(request_id, "١٢٣٤٥٦", 400)
        self.withdraw("not-a-uuid", "123456", 400)
        self.assertEqual(
            self.withdraw("00000000-0000-0000-0000-000000000000", "123456", 400)["detail"],
            NO_CODE)

    def test_pool_too_small(self):
        self.assertEqual(self.ask("500.01", expected_status=400)["detail"], POOL_SHORT)
        request_id, code = self.ask_code("100")
        Account.objects.filter(pk=self.atm.get_pool().pk).update(balance=Decimal("99"))
        self.assertEqual(self.withdraw(request_id, code, 400)["detail"], POOL_SHORT)
        self.assertEqual(balance_of(self.ahmed), Decimal("1000"))
        self.assertIsNone(OtpCode.objects.get().used_at)
        self.assertIn(code, self.open_sms().text)

    def test_wallet_too_small(self):
        set_balance(self.ahmed, "100")  # the fee does not fit
        request_id, code = self.ask_code("100")
        self.assertEqual(self.withdraw(request_id, code, 400)["detail"], "Not enough balance.")
        self.assertEqual(self.atm.balance(), Decimal("500"))
        self.assertEqual(self.wallet.profit(), Decimal("0"))
        otp = OtpCode.objects.get()
        self.assertEqual((otp.used_at, otp.cancelled_at, otp.wrong_attempts), (None, None, 0))
        self.assertIn(code, self.open_sms().text)

    def test_withdraw_refuses_to_run_inside_another_transaction(self):
        request_id, code = self.ask_code()
        with self.assertRaises(RuntimeError), transaction.atomic():
            self.atm.withdraw(request_id, code)

    def test_account_turned_off_after_the_request(self):
        request_id, code = self.ask_code()
        Customer.objects.filter(pk=self.ahmed.pk).update(is_active=False)
        self.assertEqual(self.withdraw(request_id, code, 400)["detail"], NO_CODE)


class SmsTests(AtmTestCase):
    def setUp(self):
        super().setUp()
        self.login()

    def inbox(self):
        response = self.client.get("/api/simulator/sms/")
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def assert_hidden(self, pk, code):
        """In the table itself, not only in an answer."""
        sms = SmsMessage.objects.get(pk=pk)
        self.assertIn(HIDDEN, sms.text)
        self.assertNotIn(code, sms.text)
        self.assertIsNone(sms.otp_id)

    def test_a_working_code_is_readable(self):
        self.ask()
        sms = self.open_sms()
        data = self.inbox()
        self.assertEqual(data["unread"], 1)
        message = data["messages"][0]
        self.assertEqual(set(message), {"id", "text", "created_at", "is_read", "code_expires_at"})
        self.assertEqual(message["text"], sms.text)
        self.assertIsNotNone(message["code_expires_at"])
        self.assertIn("It withdraws 100.00 EGP and works for 5 minutes.", sms.text)

    def test_amounts_have_thousands_separators(self):
        set_balance(self.ahmed, "5000")
        self.atm.refill(self.staff, Decimal("5000"))
        self.ask("1250")
        self.assertIn("1,250.00 EGP", self.open_sms().text)

    def test_the_code_goes_after_use(self):
        request_id, code = self.ask_code()
        pk = self.open_sms().pk
        receipt = self.withdraw(request_id, code)
        self.assert_hidden(pk, code)
        newest, old = self.inbox()["messages"]
        self.assertIsNone(old["code_expires_at"])
        self.assertIn(receipt["ref_id"], newest["text"])  # a reference keeps its digits
        self.assertIn("You withdrew 100.00 EGP at a Sahl ATM. Fee 1.00 EGP.", newest["text"])

    def test_the_code_goes_after_the_third_wrong_try(self):
        request_id, code = self.ask_code()
        pk = self.open_sms().pk
        for _ in range(3):
            self.withdraw(request_id, wrong_code(code), 400)
        self.assert_hidden(pk, code)

    def test_the_code_goes_when_a_new_one_is_made(self):
        _, code = self.ask_code()
        pk = self.open_sms().pk
        self.ask()
        self.assert_hidden(pk, code)

    def test_an_expired_code_goes_at_the_next_read(self):
        _, code = self.ask_code()
        pk = self.open_sms().pk
        with patch("django.utils.timezone.now",
                   return_value=timezone.now() + timedelta(minutes=5, seconds=1)):
            message = self.inbox()["messages"][0]
        self.assertNotIn(code, message["text"])
        self.assertIsNone(message["code_expires_at"])
        self.assert_hidden(pk, code)

    def test_reading(self):
        self.put_in("10")
        self.put_in("20")
        first = self.inbox()["messages"][0]["id"]
        self.assertTrue(self.post(f"/api/simulator/sms/{first}/read/", {}, 200).data["is_read"])
        read_at = SmsMessage.objects.get(pk=first).read_at
        self.post(f"/api/simulator/sms/{first}/read/", {}, 200)
        self.assertEqual(SmsMessage.objects.get(pk=first).read_at, read_at)
        self.assertEqual(self.inbox()["unread"], 1)
        self.post("/api/simulator/sms/read-all/", {}, 200)
        self.assertEqual(self.inbox()["unread"], 0)

    def test_only_my_messages(self):
        self.put_in("10", MONA)
        other = SmsMessage.objects.get().pk
        self.assertEqual(self.inbox(), {"unread": 0, "messages": []})
        self.post(f"/api/simulator/sms/{other}/read/", {}, 404)
        self.client.credentials()
        self.assertEqual(self.client.get("/api/simulator/sms/").status_code, 401)
        token = Token.objects.create(user=self.staff)
        self.client.credentials(HTTP_AUTHORIZATION="Token " + token.key)
        self.assertEqual(self.client.get("/api/simulator/sms/").status_code, 403)

    def test_a_session_without_a_token_reads_nothing(self):
        self.ask()
        pk = self.open_sms().pk
        self.client.credentials()
        self.client.force_login(self.ahmed.user)
        self.assertEqual(self.client.get("/api/simulator/sms/").status_code, 401)
        self.post(f"/api/simulator/sms/{pk}/read/", {}, 401)
        self.post("/api/simulator/sms/read-all/", {}, 401)

    def test_a_staff_token_reads_nothing_even_with_a_wallet(self):
        self.ask()
        pk = self.open_sms().pk
        User.objects.filter(pk=self.ahmed.user.pk).update(is_staff=True)
        self.assertEqual(self.client.get("/api/simulator/sms/").status_code, 403)
        self.post(f"/api/simulator/sms/{pk}/read/", {}, 403)
        self.post("/api/simulator/sms/read-all/", {}, 403)

    def test_a_code_that_expires_after_the_cleanup_is_not_sent(self):
        _, code = self.ask_code()
        pk = self.open_sms().pk
        OtpCode.objects.update(expires_at=timezone.now())
        with patch.object(Atm, "hide_closed_codes"):
            listed = self.client.get("/api/simulator/sms/")
            read = self.post(f"/api/simulator/sms/{pk}/read/", {}, 200)
        for message in (listed.data["messages"][0], read.data):
            self.assertIn(HIDDEN, message["text"])
            self.assertNotIn(code, message["text"])
            self.assertIsNone(message["code_expires_at"])

    def test_the_newest_50(self):
        SmsMessage.objects.bulk_create(
            [SmsMessage(customer=self.ahmed, text=str(number)) for number in range(55)])
        data = self.inbox()
        self.assertEqual((data["unread"], len(data["messages"])), (55, 50))
        self.assertEqual(data["messages"][0]["text"], "54")


class StaffPoolTests(AtmTestCase):
    def fund(self, expected_status=201):
        return self.post("/api/staff/atm-pool/fund/", {"amount": "10000.00"}, expected_status).data

    def test_refill_is_staff_only(self):
        self.fund(401)
        self.login()
        self.fund(403)
        self.assertEqual(self.client.get("/api/staff/atm-pool/").status_code, 403)
        self.client.credentials()
        self.client.force_authenticate(self.staff)
        data = self.fund()
        self.assertEqual(data["balance"], "10500.00")
        self.assertEqual(
            (data["movement"]["kind"], data["movement"]["staff"], data["movement"]["customer"],
             data["movement"]["ref_id"]),
            ("refill", "boss", None, None))
        self.post("/api/staff/atm-pool/fund/", {"amount": "0"}, 400)

    def test_pool_page(self):
        self.put_in("50")
        receipt = self.withdraw(*self.ask_code("20"))
        self.client.force_authenticate(self.staff)
        data = self.client.get("/api/staff/atm-pool/").data
        self.assertEqual(
            (data["balance"], data["withdrawn_today"], data["deposited_today"]),
            ("530.00", "20.00", "50.00"))
        self.assertIsNotNone(data["last_refill"])
        newest = data["movements"][0]
        self.assertEqual(newest["customer"], {"name": "Ahmed", "phone": AHMED})
        self.assertEqual((newest["staff"], newest["ref_id"]), (None, receipt["ref_id"]))
        stats = self.client.get("/api/staff/stats/").data
        self.assertEqual((stats["atm_pool"], stats["kyc_pending"]), ("530.00", 0))

    def test_the_django_admin_shows_the_pool_and_its_movements(self):
        self.client.login(username="boss", password="boss12345")
        self.assertContains(self.client.get("/admin/zilo/account/"), "Sahl ATM Pool")
        self.assertEqual(self.client.get("/admin/zilo/atmmovement/").status_code, 200)


class SimulatorSwitchTests(AtmTestCase):
    @override_settings(SIMULATORS_ENABLED=False)
    def test_every_path_is_404_when_off(self):
        token = Token.objects.create(user=self.ahmed.user)
        for header in ({}, {"HTTP_AUTHORIZATION": "Token " + token.key}):
            for method, path in SIMULATOR_PATHS:
                with self.subTest(path=path, header=header):
                    response = getattr(self.client, method)(f"/api/simulator/{path}", **header)
                    self.assertEqual(response.status_code, 404)
        self.login()
        self.assertIs(self.client.get("/api/me/").data["simulators_enabled"], False)

    def test_me_says_they_are_on(self):
        self.login()
        self.assertIs(self.client.get("/api/me/").data["simulators_enabled"], True)

    def test_off_unless_asked_for_by_name(self):
        environment = {key: value for key, value in os.environ.items()
                       if key != "SIMULATORS_ENABLED"}
        output = subprocess.run(
            [sys.executable, "-c",
             "from zilo_cash import settings; print(settings.SIMULATORS_ENABLED)"],
            env={**environment, "DJANGO_DEBUG": "1"}, cwd=settings.BASE_DIR,
            capture_output=True, text=True, check=True).stdout
        self.assertEqual(output.strip(), "False")

    def test_the_throttles(self):
        for _ in range(60):
            self.put_in("0.01")
        self.put_in("0.01", expected_status=429)
        for _ in range(240):
            self.assertEqual(self.client.get("/api/simulator/atm/status/").status_code, 200)
        self.assertEqual(self.client.get("/api/simulator/atm/status/").status_code, 429)


class AtmAtTheSameMomentTests(TransactionTestCase):
    """Real parallel requests: each thread has its own database connection."""

    def setUp(self):
        cache.clear()
        self.wallet = Wallet()
        self.atm = Atm(self.wallet)
        self.staff = User.objects.create_superuser("boss", "", "boss12345")
        self.ahmed = approved(self.wallet.create_account("Ahmed", AHMED, "1234"))
        self.mona = approved(self.wallet.create_account("Mona", MONA, "4321"))
        self.wallet.cash_in(self.ahmed, Decimal("1000"))  # makes the profit account
        self.wallet.cash_in(self.mona, Decimal("1000"))
        self.atm.refill(self.staff, Decimal("100"))  # makes the pool

    def request(self, customer, amount="100"):
        otp = self.atm.request_code(customer.phone, Decimal(amount))
        return otp.request_id, code_in(SmsMessage.objects.get(otp=otp))

    def test_four_withdrawals_with_one_code_pay_once(self):
        self.atm.refill(self.staff, Decimal("1000"))
        request_id, code = self.request(self.ahmed)
        answers = run_together(*[lambda: self.atm.withdraw(request_id, code)] * 4)
        self.assertEqual(sum(isinstance(answer, Transaction) for answer in answers), 1)
        self.assertEqual([str(answer) for answer in answers if isinstance(answer, ValueError)],
                         [NO_CODE] * 3)
        self.assertEqual(balance_of(self.ahmed), Decimal("990") - Decimal("101"))
        self.assertEqual(self.atm.balance(), Decimal("1000"))

    def test_six_wrong_codes_count_three(self):
        request_id, code = self.request(self.ahmed)
        answers = run_together(
            *[lambda: self.atm.withdraw(request_id, wrong_code(code))] * 6)
        self.assertEqual(sorted(str(answer) for answer in answers), sorted(
            ["Wrong code. 2 tries left.", "Wrong code. 1 try left.",
             "Wrong code 3 times. Ask for a new one.", NO_CODE, NO_CODE, NO_CODE]))
        self.assertEqual(OtpCode.objects.get().wrong_attempts, 3)

    def test_cash_for_one_of_two(self):
        first, second = self.request(self.ahmed), self.request(self.mona)
        answers = run_together(lambda: self.atm.withdraw(*first),
                               lambda: self.atm.withdraw(*second))
        self.assertEqual(sum(isinstance(answer, Transaction) for answer in answers), 1)
        self.assertIn(POOL_SHORT, [str(answer) for answer in answers])
        self.assertEqual(self.atm.balance(), Decimal("0"))

    def test_twenty_mixed_requests(self):
        def send(sender, receiver):
            return lambda: self.wallet.send_money(sender, receiver.phone, Decimal("10"))

        jobs = [send(self.ahmed, self.mona), send(self.mona, self.ahmed)] * 3
        jobs += [lambda: self.atm.deposit(AHMED, Decimal("5")),
                 lambda: self.atm.deposit(MONA, Decimal("5"))] * 2
        jobs += [lambda: self.atm.refill(self.staff, Decimal("5"))] * 4
        jobs += [lambda: self.atm.request_code(AHMED, Decimal("5")),
                 lambda: self.atm.request_code(MONA, Decimal("5"))] * 3
        self.assertEqual(len(jobs), 20)
        answers = run_together(*jobs)
        self.assertEqual([answer for answer in answers if isinstance(answer, Exception)], [])
        refs = list(Transaction.objects.values_list("ref_id", flat=True))
        self.assertEqual(len(refs), len(set(refs)))
        self.assertEqual(self.atm.balance(), pool_from_movements())
        self.assertEqual(self.atm.balance(), Decimal("140"))
        self.assertEqual(OtpCode.objects.filter(cancelled_at=None, used_at=None).count(), 2)

    def turn_off_during(self, action):
        """action() is already past the first check when staff turn the account off."""
        sms_count = SmsMessage.objects.count()
        answer = run_blocked(
            lambda: Customer.objects.filter(pk=self.ahmed.pk).update(is_active=False), action)
        self.assertEqual(balance_of(self.ahmed), Decimal("990"))
        self.assertEqual(self.atm.balance(), Decimal("100"))
        self.assertEqual(SmsMessage.objects.count(), sms_count)
        self.assertIsInstance(answer, ValueError)
        return str(answer)

    def test_turned_off_while_a_withdrawal_waits(self):
        request_id, code = self.request(self.ahmed)
        self.assertEqual(
            self.turn_off_during(lambda: self.atm.withdraw(request_id, code)), NO_CODE)
        self.assertEqual(OtpCode.objects.get().wrong_attempts, 0)

    def test_turned_off_while_a_wrong_code_waits(self):
        request_id, code = self.request(self.ahmed)
        self.turn_off_during(lambda: self.atm.withdraw(request_id, wrong_code(code)))
        self.assertEqual(OtpCode.objects.get().wrong_attempts, 0)

    def test_turned_off_while_a_deposit_waits(self):
        self.assertEqual(
            self.turn_off_during(lambda: self.atm.deposit(AHMED, Decimal("10"))), NO_ACCOUNT)

    def test_turned_off_while_a_code_request_waits(self):
        self.assertEqual(
            self.turn_off_during(lambda: self.atm.request_code(AHMED, Decimal("10"))),
            NO_ACCOUNT)

    def read_during(self, closing):
        """The phone marks the message as read while `closing` ends its code, not yet saved."""
        pk = SmsMessage.objects.get(otp__isnull=False).pk
        client = APIClient()
        token = Token.objects.create(user=self.ahmed.user)
        client.credentials(HTTP_AUTHORIZATION="Token " + token.key)
        return run_blocked(closing, lambda: client.post(f"/api/simulator/sms/{pk}/read/"))

    def assert_no_code(self, response, code):
        self.assertEqual(response.status_code, 200, response.data)
        self.assertNotIn(code, response.data["text"])
        self.assertIn(HIDDEN, response.data["text"])
        self.assertIsNone(response.data["code_expires_at"])
        self.assertTrue(response.data["is_read"])

    @override_settings(SIMULATORS_ENABLED=True)
    def test_reading_a_message_while_its_code_is_cancelled(self):
        _, code = self.request(self.ahmed)
        self.assert_no_code(
            self.read_during(lambda: self.atm.request_code(AHMED, Decimal("10"))), code)

    @override_settings(SIMULATORS_ENABLED=True)
    def test_reading_a_message_while_its_code_is_used(self):
        request_id, code = self.request(self.ahmed)

        def withdraw():
            # withdraw() insists on its own commit. Here the holder's commit stands for it,
            # the same way Django lets a TestCase transaction hold a durable block.
            transaction.get_connection().atomic_blocks[-1]._from_testcase = True
            self.atm.withdraw(request_id, code)

        self.assert_no_code(self.read_during(withdraw), code)
        self.assertEqual(balance_of(self.ahmed), Decimal("889"))
