"""Tests for the National ID check: access rules, notices, photos, review and the migration."""

import os
import stat
from datetime import datetime, timedelta, timezone as dt_timezone
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .atm import Atm
from .deposits import Deposits
from .kyc import ID_TAKEN, Kyc, notifications
from .models import (Account, Bill, BillPayment, Customer, DepositRequest, Friendship,
                     Institution, KycSubmission, MoneyRequest, SimulatorConfig, SmsMessage,
                     VirtualCard)
from .tests import (ZiloTestCase, approved, run_blocked, run_together, undone_afterwards,
                    use_temp_kyc_root)
from .wallet import NO_ACCOUNT, KycRequired, Wallet

AHMED, MONA = "01012345678", "01198765432"
NATIONAL_ID = "29001010000001"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32
JPEG = b"\xff\xd8\xff" + b"0" * 32
WEBP = b"RIFF\x20\x00\x00\x00WEBPVP8 " + b"0" * 20
FIVE_MB = 5 * 1024 * 1024

# kyc_status, days until the deadline (None = no deadline), paused by staff
STATES = {
    "new": ("unverified", None, False),
    "pending": ("pending", None, False),
    "rejected": ("rejected", None, False),
    "grace": ("unverified", 3, False),
    "grace_pending": ("pending", 3, False),
    "late": ("unverified", -1, False),
    "late_pending": ("pending", -1, False),
    "approved": ("approved", None, False),
    "paused": ("approved", None, True),
    "paused_new": ("unverified", None, True),
    "paused_pending": ("pending", None, True),
}
FULL_STATES = {"grace", "grace_pending", "approved"}


def set_state(customer, name):
    status, days, is_paused = STATES[name]
    customer.kyc_status, customer.kyc_paused = status, is_paused
    customer.kyc_deadline = None if days is None else timezone.now() + timedelta(days=days)
    customer.save(update_fields=["kyc_status", "kyc_paused", "kyc_deadline"])


def photo(content=PNG, name="front.png"):
    return SimpleUploadedFile(name, content, content_type="image/png")


class KycTestCase(ZiloTestCase):
    def setUp(self):
        super().setUp()
        self.root = use_temp_kyc_root(self)
        self.kyc = Kyc(self.wallet)
        self.staff = User.objects.create_superuser("boss", "", "boss12345")
        self.staff_client = APIClient()
        self.staff_client.force_authenticate(self.staff)

    def upload(self, expected_status=201, number=NATIONAL_ID, front=None, back=None):
        data = {"national_id_number": number, "full_legal_name": "Ahmed Hassan",
                "front_image": front or photo()}
        if back:
            data["back_image"] = back
        response = self.client.post("/api/kyc/submissions/", data, format="multipart")
        self.assertEqual(response.status_code, expected_status, response.data)
        return response.data

    def submit(self, customer, number=NATIONAL_ID):
        return self.kyc.submit(customer, number, customer.name, photo())

    def review(self, pk, decision="approve", note="", expected_status=200):
        response = self.staff_client.post(f"/api/staff/kyc/{pk}/review/",
                                          {"decision": decision, "note": note}, format="json")
        self.assertEqual(response.status_code, expected_status, response.data)
        return response.data

    def ahmed_now(self):
        return Customer.objects.get(pk=self.ahmed.pk)


@override_settings(SIMULATORS_ENABLED=True)
class AccessMatrixTests(KycTestCase):
    """Every cell of the access matrix. Everything is made while Ahmed is approved."""

    def setUp(self):
        super().setUp()
        self.atm = Atm(self.wallet)
        deposits = Deposits(self.wallet)
        Account.objects.filter(pk__in=[self.ahmed.pk, self.mona.pk]).update(balance=1000)
        self.atm.refill(self.staff, Decimal("1000"))
        self.college = Institution.objects.create(name="Cairo University", kind="College")
        Bill.objects.create(company=self.electricity, bill_id=AHMED, amount=Decimal("20"))
        Friendship.objects.create(sender=self.ahmed, receiver=self.mona,
                                  status="accepted", accepted_at=timezone.now())
        self.asked = MoneyRequest.objects.create(requester=self.mona, payer=self.ahmed, amount=10)
        self.card, _ = self.wallet.create_card(self.ahmed, Decimal("100"), "1234")
        deposits.set_auto_approve(False)
        self.waiting = deposits.ask(self.ahmed, Decimal("50"))
        deposits.set_auto_approve(True)
        self.login()

    def status_of(self, method, path, data=None):
        return getattr(self.client, method)(f"/api/{path}", data, format="json").status_code

    def check(self, expected_full, expected_blocked, call, states=STATES):
        """call() must answer expected_full in the full states and expected_blocked elsewhere."""
        for state in states:
            expected = expected_full if state in FULL_STATES else expected_blocked
            with self.subTest(state=state), undone_afterwards():
                set_state(self.ahmed_now(), state)
                self.assertEqual(call(), expected)

    def test_reading_is_always_open(self):
        login = lambda: self.status_of("post", "login/", {"phone": AHMED, "pin": "1234"})
        self.check(200, 200, login)
        for path in ("me/", "me/history/", "deposits/", "kyc/"):
            self.check(200, 200, lambda: self.status_of("get", path))

    def test_cash_out_is_always_open(self):
        self.check(201, 201, lambda: self.status_of("post", "cash-out/", {"amount": "10"}))

    def test_atm_withdrawal_is_always_open(self):
        def take_cash():
            asked = self.client.post("/api/simulator/atm/request-otp/",
                                     {"phone": AHMED, "amount": "10"}, format="json")
            self.assertEqual(asked.status_code, 201, asked.data)
            code = SmsMessage.objects.get(otp__isnull=False).text.split("code is ")[1][:6]
            return self.status_of("post", "simulator/atm/withdraw/",
                                  {"request_id": asked.data["request_id"], "code": code})

        self.check(201, 201, take_cash)

    def test_upload(self):
        expected = {"new": 201, "pending": 400, "rejected": 201, "grace": 201,
                    "grace_pending": 400, "late": 201, "late_pending": 400, "approved": 400,
                    "paused": 201, "paused_new": 201, "paused_pending": 400}
        for state, status_code in expected.items():
            with self.subTest(state=state), undone_afterwards():
                set_state(self.ahmed_now(), state)
                self.upload(status_code)

    def test_cash_in(self):
        call = lambda: self.status_of("post", "cash-in/", {"amount": "10"})
        self.check(201, 403, call)
        SimulatorConfig.objects.update(auto_approve_deposits=False)
        self.check(202, 403, call)

    def test_atm_deposit(self):
        self.check(201, 403, lambda: self.status_of(
            "post", "simulator/deposit/", {"phone": AHMED, "amount": "10"}))

    def test_bank_decisions(self):
        path = f"simulator/bank/deposits/{self.waiting.pk}/"
        self.check(200, 403, lambda: self.status_of("post", path + "approve/"))
        self.check(200, 200, lambda: self.status_of("post", path + "decline/"))

    def test_sending_and_paying(self):
        for path, data in [
            ("send/", {"receiver_phone": MONA, "amount": "10"}),
            ("recharge/", {"amount": "10"}),
            ("tuition/", {"institution": self.college.pk, "student_id": "1", "amount": "10"}),
            ("pay-bill/", {"company": self.electricity.pk}),
        ]:
            with self.subTest(path=path):
                self.check(201, 403, lambda: self.status_of("post", path, data))

    def test_new_card(self):
        def make_card():
            self.wallet.end_card(self.ahmed)
            return self.status_of("post", "card/", {"limit": "50", "pin": "1234"})

        self.check(201, 403, make_card)

    def test_a_card_that_exists_keeps_working(self):
        self.check(201, 201, lambda: self.status_of("post", "card/test-purchase/", {
            "number": self.card.number, "expiry": self.card.expiry,
            "cvv": self.card.get_cvv(), "shop": "Book shop", "amount": "10"}))
        self.check(200, 200, lambda: self.status_of("post", "card/freeze/"))
        self.check(200, 200, lambda: self.status_of("post", "card/reveal/", {"pin": "1234"}))
        self.check(200, 200, lambda: self.status_of("post", "card/end/"))

    def test_money_requests(self):
        self.check(201, 403, lambda: self.status_of(
            "post", "money-requests/", {"phone": MONA, "amount": "10"}))
        self.check(201, 403, lambda: self.status_of(
            "post", f"money-requests/{self.asked.pk}/pay/", {"pin": "1234"}))

    def test_a_refused_payment_leaves_the_request_waiting(self):
        set_state(self.ahmed, "new")
        self.post(f"/api/money-requests/{self.asked.pk}/pay/", {"pin": "1234"}, 403)
        self.assertEqual(MoneyRequest.objects.get().status, "waiting")

    def test_a_blocked_action_says_why(self):
        set_state(self.ahmed, "new")
        response = self.post("/api/send/", {"receiver_phone": MONA, "amount": "10"}, 403)
        self.assertEqual(response.data, {
            "detail": "This service is locked until we approve your National ID."})

    def test_a_restricted_customer_still_receives_money(self):
        set_state(self.ahmed, "new")
        before = Account.objects.get(pk=self.ahmed.pk).balance
        self.wallet.send_money(self.mona, AHMED, Decimal("25"))
        self.assertEqual(Account.objects.get(pk=self.ahmed.pk).balance, before + Decimal("25"))

    def test_a_paused_customer_uses_the_old_card_and_gets_no_new_one(self):
        set_state(self.ahmed, "paused")
        self.post("/api/card/test-purchase/", {
            "number": self.card.number, "expiry": self.card.expiry,
            "cvv": self.card.get_cvv(), "shop": "Book shop", "amount": "10"})
        self.assertEqual(self.status_of("post", "card/end/"), 200)
        self.post("/api/card/", {"limit": "50", "pin": "1234"}, 403)
        self.assertFalse(VirtualCard.objects.filter(status="active").exists())


class PausedCustomerTests(KycTestCase):
    def test_log_in_take_everything_out_and_delete(self):
        Account.objects.filter(pk=self.ahmed.pk).update(balance=Decimal("101"))
        response = self.staff_client.post(f"/api/staff/customers/{self.ahmed.pk}/kyc-pause/",
                                          {"is_paused": True}, format="json")
        self.assertEqual((response.status_code, response.data["kyc_paused"]), (200, True))
        login = self.login()
        self.assertEqual(login.data["customer"]["wallet_access"], "withdraw_only")
        self.assertIs(login.data["customer"]["kyc_paused"], True)
        self.assertEqual(login.data["customer"]["notifications"][0]["id"], "account_paused")
        self.post("/api/cash-out/", {"amount": "100"})
        self.post("/api/me/delete/", {"pin": "1234"}, 200)

    def test_pause_endpoint(self):
        url = f"/api/staff/customers/{self.ahmed.pk}/kyc-pause/"
        self.assertEqual(self.client.post(url, {"is_paused": True}).status_code, 401)
        self.login()
        self.post(url, {"is_paused": True}, 403)
        self.assertEqual(self.staff_client.post(url, {}).status_code, 400)
        self.assertEqual(self.staff_client.post(url, {}, format="json").status_code, 400)
        self.assertFalse(self.ahmed_now().kyc_paused)
        self.assertEqual(self.staff_client.post(
            "/api/staff/customers/999999/kyc-pause/", {"is_paused": True}).status_code, 404)

    def test_unpausing_opens_the_wallet_again(self):
        self.kyc.pause(self.ahmed, True)
        self.assertEqual(self.ahmed_now().wallet_access, "withdraw_only")
        self.kyc.pause(self.ahmed, False)
        self.assertEqual(self.ahmed_now().wallet_access, "full")


class NotificationTests(KycTestCase):
    """The approved words, with the clock fixed at 30 December 2026."""

    NOW = datetime(2026, 12, 30, 10, 0, tzinfo=dt_timezone.utc)
    # 23:30 UTC on the 5th is already the 6th in Cairo
    DEADLINE = datetime(2027, 1, 5, 23, 30, tzinfo=dt_timezone.utc)
    PASSED = datetime(2026, 12, 29, tzinfo=dt_timezone.utc)

    WITH_CARD = ("withdraw, receive money, and use your existing card until it expires",
                 "withdraw, receive, and use your existing card until it expires")
    WITHOUT_CARD = ("withdraw and receive money", "withdraw and receive money")

    def check(self, state, deadline, is_paused, expected):
        """expected(long, short) -> (id, level, title, text, short_title, short_text, action)"""
        for has_card, words in ((False, self.WITHOUT_CARD), (True, self.WITH_CARD)):
            with self.subTest(has_card=has_card), undone_afterwards():
                if has_card:
                    VirtualCard.objects.create(
                        customer=self.ahmed, number="0" * 16, limit=100,
                        created_at=self.NOW, expires_at=self.NOW + timedelta(hours=1))
                customer = self.ahmed_now()
                customer.kyc_status, customer.kyc_deadline = state, deadline
                customer.kyc_paused = is_paused
                customer.kyc_review_note = "The photo is blurry"
                with patch("django.utils.timezone.now", return_value=self.NOW):
                    found = notifications(customer)
                notice_id, level, title, text, short_title, short_text, action = expected(*words)
                self.assertEqual(found, [{
                    "id": notice_id, "level": level, "title": title, "text": text,
                    "short_title": short_title or title, "short_text": short_text or text,
                    "actions": [action]}])

    def paused(self, action):
        return lambda can, _: (
            "account_paused", "warning", "Your account is paused",
            f"You can only {can}. Other services stay locked until we approve your National ID.",
            None, None, action)

    def test_paused_by_staff(self):
        self.check("approved", None, True, self.paused("upload_id"))
        self.check("unverified", self.DEADLINE, True, self.paused("upload_id"))
        self.check("pending", None, True, self.paused("view_status"))

    def test_pending_in_grace(self):
        self.check("pending", self.DEADLINE, False, lambda can, _: (
            "kyc_pending", "info", "We are checking your National ID",
            "Usually within 24 hours. You can use all services while we check it.",
            "We are checking your ID", "Usually within 24 hours.", "view_status"))

    def test_pending(self):
        for deadline in (None, self.PASSED):
            self.check("pending", deadline, False, lambda can, _: (
                "kyc_pending", "info", "We are checking your National ID",
                f"Usually within 24 hours. Until then, you can {can}.",
                None, None, "view_status"))

    def test_rejected_in_grace(self):
        self.check("rejected", self.DEADLINE, False, lambda can, _: (
            "kyc_rejected", "error", "Your National ID was rejected",
            "The photo is blurry. Upload it again by 6 January 2027 to keep all services.",
            None, "Upload it again by 6 Jan 2027.", "upload_id"))

    def test_rejected(self):
        self.check("rejected", None, False, lambda can, _: (
            "kyc_rejected", "error", "Your National ID was rejected",
            f"The photo is blurry. Upload it again. Until we approve it, you can {can}.",
            None, None, "upload_id"))

    def test_unverified_in_grace(self):
        self.check("unverified", self.DEADLINE, False, lambda can, short: (
            "kyc_upload", "warning", "Upload your National ID by 6 January 2027",
            f"After that, you can only {can}.",
            "Upload your ID by 6 Jan 2027", f"After that, you can only {short}.", "upload_id"))

    def test_unverified_after_the_deadline(self):
        self.check("unverified", self.PASSED, False, self.paused("upload_id"))

    def test_unverified_new_customer(self):
        self.check("unverified", None, False, lambda can, _: (
            "kyc_upload", "warning", "Verify your identity",
            "Upload your National ID to use all services. Until we approve it, you can "
            f"{can}.", None, None, "upload_id"))

    def test_approved_has_none(self):
        self.assertEqual(notifications(self.ahmed), [])

    def test_an_old_card_is_not_a_live_card(self):
        VirtualCard.objects.create(customer=self.ahmed, number="0" * 16, limit=100,
                                   expires_at=timezone.now() - timedelta(seconds=1))
        set_state(self.ahmed, "new")
        self.assertNotIn("card", notifications(self.ahmed)[0]["text"])

    def test_register_shows_the_notice(self):
        data = self.post("/api/register/",
                         {"name": "Sara Mahmoud", "phone": "01000000459", "pin": "1234"}).data
        self.assertEqual(
            (data["kyc_status"], data["kyc_deadline"], data["wallet_access"],
             data["kyc_paused"]), ("unverified", None, "withdraw_only", False))
        self.assertEqual(data["notifications"][0]["title"], "Verify your identity")


class UploadTests(KycTestCase):
    def setUp(self):
        super().setUp()
        set_state(self.ahmed, "new")
        self.login()

    def test_answer_and_status(self):
        data = self.upload(back=photo(JPEG, "back.jpg"))
        self.assertEqual(set(data), {"id", "status", "full_legal_name", "national_id_last4",
                                     "has_back", "review_note", "created_at", "reviewed_at"})
        self.assertEqual((data["status"], data["national_id_last4"], data["has_back"]),
                         ("pending", "0001", True))
        response = self.client.get("/api/kyc/")
        self.assertEqual(
            (response.data["kyc_status"], response.data["can_submit"],
             response.data["wallet_access"], response.data["submission"]["id"]),
            ("pending", False, "withdraw_only", data["id"]))
        self.assertNotIn(NATIONAL_ID, response.content.decode())
        self.assertEqual(self.upload(400)["detail"], "We are already checking your ID.")

    def test_status_before_any_upload(self):
        data = self.client.get("/api/kyc/").data
        self.assertEqual((data["can_submit"], data["submission"]), (True, None))

    def test_refused_files(self):
        svg = b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'
        for label, content in [("svg", svg), ("html", b"<html></html>"),
                               ("gif", b"GIF89a" + b"0" * 20), ("empty", b""),
                               ("too big", PNG + b"0" * (FIVE_MB + 1 - len(PNG)))]:
            with self.subTest(label):
                self.assertIn("front_image", self.upload(400, front=photo(content, "a.png")))
        self.assertIn("back_image", self.upload(400, back=photo(svg, "a.png")))
        self.assertFalse(KycSubmission.objects.exists())
        self.assertEqual(os.listdir(self.root), [])

    def test_error_texts(self):
        self.assertEqual(self.upload(400, front=photo(b"GIF89a"))["front_image"],
                         ["Use a PNG, JPEG or WEBP photo."])
        big = PNG + b"0" * FIVE_MB
        self.assertEqual(self.upload(400, front=photo(big))["front_image"],
                         ["The photo must be 5 MB or smaller."])

    def test_accepted_files(self):
        for extension, content in [("png", PNG), ("jpg", JPEG), ("webp", WEBP),
                                   ("png", PNG + b"0" * (FIVE_MB - len(PNG)))]:
            with self.subTest(extension, size=len(content)), undone_afterwards():
                self.upload(front=photo(content, "anything.bin"))
                self.assertTrue(
                    KycSubmission.objects.get().front_image.name.endswith("." + extension))

    def test_the_id_number_is_14_latin_digits(self):
        for number in ("2900101000000", "290010100000011", "2900101000000a",
                       "٢٩٠٠١٠١٠٠٠٠٠٠١"):
            with self.subTest(number):
                self.assertIn("national_id_number", self.upload(400, number=number))

    def test_the_file_name_never_reaches_the_disk(self):
        self.upload(front=photo(name="../../evil.svg"))
        name = KycSubmission.objects.get().front_image.name
        self.assertRegex(name, rf"^{self.ahmed.pk}/[0-9a-f]{{32}}\.png$")
        path = os.path.join(self.root, name)
        self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(os.path.dirname(path)).st_mode), 0o700)

    def test_photos_have_no_address(self):
        self.upload()
        with self.assertRaises(ValueError):
            KycSubmission.objects.get().front_image.url

    def test_first_upload_in_grace_moves_the_deadline_and_the_second_does_not(self):
        set_state(self.ahmed, "grace")
        first = self.upload()
        deadline = self.ahmed_now().kyc_deadline
        self.assertAlmostEqual(deadline, timezone.now() + timedelta(days=7),
                               delta=timedelta(minutes=1))
        self.review(first["id"], "reject", "Too dark.")
        self.upload()
        self.assertEqual(self.ahmed_now().kyc_deadline, deadline)


class FileViewTests(KycTestCase):
    def setUp(self):
        super().setUp()
        set_state(self.ahmed, "new")
        self.pk = self.submit(self.ahmed).pk

    def get(self, client=None, side="front", pk=None):
        return (client or self.client).get(
            f"/api/kyc/submissions/{pk or self.pk}/file/{side}/", HTTP_ACCEPT="image/png, */*")

    def test_owner_and_staff_with_all_headers(self):
        self.login()
        for client in (self.client, self.staff_client):
            response = self.get(client)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(b"".join(response.streaming_content), PNG)
            self.assertEqual(response["Content-Type"], "image/png")
            self.assertEqual(response["Content-Disposition"], 'inline; filename="front.png"')
            self.assertEqual(response["Cache-Control"], "private, no-store")
            self.assertEqual(response["Content-Security-Policy"], "default-src 'none'; sandbox")
            self.assertEqual(response["X-Content-Type-Options"], "nosniff")

    def test_who_and_what_is_refused(self):
        self.assertEqual(self.get().status_code, 401)
        self.login(MONA, "4321")
        self.assertEqual(self.get().status_code, 403)
        self.client.credentials()
        self.login()
        self.assertEqual(self.get(side="side").status_code, 404)
        self.assertEqual(self.get(side="back").status_code, 404)
        self.assertEqual(self.get(pk=999999).status_code, 404)

    def test_only_staff_answers_have_the_full_number(self):
        self.login()
        for path in ("/api/kyc/", "/api/me/", "/api/customers/"):
            self.assertNotIn(NATIONAL_ID, self.client.get(path).content.decode(), path)
        listed = self.staff_client.get("/api/staff/kyc/").content.decode()
        self.assertIn(NATIONAL_ID, listed)
        self.assertNotIn(".png", listed)

    def test_django_admin_hides_photos_and_number(self):
        self.client.login(username="boss", password="boss12345")
        file_name = KycSubmission.objects.get().front_image.name
        for url in ("/admin/zilo/kycsubmission/",
                    f"/admin/zilo/kycsubmission/{self.pk}/change/"):
            text = self.client.get(url).content.decode()
            self.assertIn("0001", text)
            self.assertNotIn(NATIONAL_ID, text)
            self.assertNotIn(file_name, text)
        for url in ("/admin/zilo/depositrequest/", f"/admin/zilo/customer/{self.ahmed.pk}/change/"):
            self.assertEqual(self.client.get(url).status_code, 200, url)


class ReviewTests(KycTestCase):
    def setUp(self):
        super().setUp()
        set_state(self.ahmed, "new")
        set_state(self.mona, "new")

    def test_approve(self):
        pk = self.submit(self.ahmed).pk
        data = self.review(pk)
        self.assertEqual(
            (data["status"], data["reviewer"], data["national_id_number"]),
            ("approved", "boss", NATIONAL_ID))
        self.assertEqual(data["customer"], {
            "id": self.ahmed.pk, "name": "Ahmed", "phone": AHMED,
            "kyc_status": "approved", "kyc_paused": False})
        self.assertEqual(self.ahmed_now().wallet_access, "full")

    def test_reject_needs_a_note_and_the_customer_reads_it(self):
        pk = self.submit(self.ahmed).pk
        self.assertIn("note", self.review(pk, "reject", "  ", 400))
        self.review(pk, "reject", "The photo is blurry")
        self.login()
        data = self.client.get("/api/kyc/").data
        self.assertEqual(
            (data["kyc_status"], data["kyc_review_note"], data["can_submit"]),
            ("rejected", "The photo is blurry", True))
        self.upload()
        self.assertEqual(self.ahmed_now().kyc_review_note, "")

    def test_a_reviewed_id_is_not_reviewed_again(self):
        pk = self.submit(self.ahmed).pk
        self.review(pk)
        self.assertEqual(self.review(pk, "reject", "No.", 400)["detail"],
                         "This ID was already reviewed.")
        self.review(999999, expected_status=404)

    def test_review_does_not_change_the_pause(self):
        self.kyc.pause(self.ahmed, True)
        self.review(self.submit(self.ahmed).pk)
        self.assertEqual(
            (self.ahmed_now().kyc_paused, self.ahmed_now().wallet_access), (True, "withdraw_only"))

    def test_one_national_id_for_one_customer(self):
        self.review(self.submit(self.ahmed).pk)
        second = self.submit(self.mona).pk
        self.assertEqual(self.review(second, expected_status=400)["detail"], ID_TAKEN)
        self.assertEqual(KycSubmission.objects.get(pk=second).status, "pending")

    def test_a_new_approval_replaces_the_old_one(self):
        first = self.submit(self.ahmed).pk
        self.review(first)
        self.kyc.pause(self.ahmed, True)
        self.review(self.submit(self.ahmed).pk)
        self.assertEqual(KycSubmission.objects.get(pk=first).status, "replaced")

    def test_delete_account(self):
        pk = self.submit(self.ahmed).pk
        self.login()
        self.assertEqual(self.post("/api/me/delete/", {"pin": "1234"}, 400).data["detail"],
                         "We are checking your ID. Delete the account after that.")
        self.review(pk)
        self.post("/api/me/delete/", {"pin": "1234"}, 200)
        self.assertEqual(KycSubmission.objects.get(pk=pk).status, "replaced")
        self.review(self.submit(self.mona).pk)  # the number is free again

    def test_the_queue(self):
        first, second = self.submit(self.ahmed).pk, self.submit(self.mona, "29001010000002").pk
        data = self.staff_client.get("/api/staff/kyc/").data
        self.assertEqual([row["id"] for row in data["submissions"]], [first, second])
        self.assertEqual(data["meta"], {"page": 1, "total_pages": 1, "total_results": 2})
        self.assertEqual(self.staff_client.get("/api/staff/stats/").data["kyc_pending"], 2)
        self.review(first)
        self.review(second)
        for query, ids in [("", []), ("?status=approved", [second, first]),
                           ("?status=all", [second, first]), ("?status=rejected", [])]:
            data = self.staff_client.get("/api/staff/kyc/" + query).data
            self.assertEqual([row["id"] for row in data["submissions"]], ids, query)
        self.assertEqual(self.staff_client.get("/api/staff/kyc/?status=x").status_code, 400)

    def test_20_a_page(self):
        KycSubmission.objects.bulk_create([KycSubmission(
            customer=self.ahmed, national_id_number=NATIONAL_ID, full_legal_name="Ahmed",
            front_image="x.png", status="rejected", reviewer=self.staff,
            reviewed_at=timezone.now()) for _ in range(21)])
        data = self.staff_client.get("/api/staff/kyc/?status=rejected&page=2").data
        self.assertEqual(data["meta"], {"page": 2, "total_pages": 2, "total_results": 21})
        self.assertEqual(len(data["submissions"]), 1)

    def test_staff_only(self):
        self.assertEqual(self.client.get("/api/staff/kyc/").status_code, 401)
        self.login()
        self.assertEqual(self.client.get("/api/staff/kyc/").status_code, 403)
        self.post("/api/staff/kyc/1/review/", {"decision": "approve"}, 403)


class KycAtTheSameMomentTests(TransactionTestCase):
    def setUp(self):
        cache.clear()
        use_temp_kyc_root(self)
        self.wallet = Wallet()
        self.kyc = Kyc(self.wallet)
        self.staff = User.objects.create_superuser("boss", "", "boss12345")
        self.ahmed = self.wallet.create_account("Ahmed", AHMED, "1234")
        self.mona = self.wallet.create_account("Mona", MONA, "4321")

    def submit(self, customer):
        return self.kyc.submit(customer, NATIONAL_ID, customer.name, photo())

    def test_one_id_approved_for_two_customers_at_once(self):
        first, second = self.submit(self.ahmed), self.submit(self.mona)
        answer = run_blocked(lambda: self.kyc.review(self.staff, first, True),
                             lambda: self.kyc.review(self.staff, second, True))
        self.assertIsInstance(answer, ValueError)
        self.assertEqual(str(answer), ID_TAKEN)
        second.refresh_from_db()
        self.assertEqual((second.status, second.reviewer), ("pending", None))
        self.assertEqual(Customer.objects.get(pk=self.mona.pk).kyc_status, "pending")

    def test_two_reviews_of_one_upload(self):
        submission = self.submit(self.ahmed)
        answers = run_together(lambda: self.kyc.review(self.staff, submission, True),
                               lambda: self.kyc.review(self.staff, submission, False, "No."))
        errors = [str(answer) for answer in answers if isinstance(answer, Exception)]
        self.assertEqual(errors, ["This ID was already reviewed."])

    def test_two_uploads_at_once(self):
        answers = run_together(*[lambda: self.submit(self.ahmed)] * 3)
        self.assertEqual(sum(isinstance(answer, KycSubmission) for answer in answers), 1)
        self.assertEqual(KycSubmission.objects.count(), 1)

    def test_a_pause_during_the_wait_stops_a_transfer(self):
        approved(self.ahmed)
        self.wallet.cash_in(self.ahmed, Decimal("1000"))
        answer = run_blocked(
            lambda: self.kyc.pause(self.ahmed, True),
            lambda: self.wallet.send_money(self.ahmed, MONA, Decimal("10")))
        self.assertIsInstance(answer, KycRequired)
        self.assertEqual(Customer.objects.get(pk=self.ahmed.pk).balance, Decimal("990"))


class MigrationTests(TransactionTestCase):
    """0004 and 0005 on a customer from before eKYC."""

    def migrate(self, name):
        executor = MigrationExecutor(connection)
        executor.migrate([("zilo", name)])
        return MigrationExecutor(connection).loader.project_state([("zilo", name)]).apps

    def test_existing_customers_get_7_days(self):
        self.addCleanup(self.migrate, "0005_kyc_deadline_and_accounts")
        before = self.migrate("0003_card_and_friends")
        user = before.get_model("auth", "User").objects.create(username="01000000001")
        before.get_model("zilo", "Customer").objects.create(
            user=user, name="Ahmed Hassan", phone="01000000001")

        self.migrate("0005_kyc_deadline_and_accounts")

        customer = Customer.objects.get(phone="01000000001")
        self.assertEqual((customer.kyc_status, customer.wallet_access), ("unverified", "full"))
        self.assertAlmostEqual(customer.kyc_deadline, timezone.now() + timedelta(days=7),
                               delta=timedelta(minutes=1))
        self.assertEqual(Account.objects.filter(name="Sahl ATM Pool").count(), 1)
        self.assertEqual(Account.objects.filter(name="Zilo").count(), 1)
        self.assertEqual(
            list(SimulatorConfig.objects.values_list("pk", "auto_approve_deposits")), [(1, True)])
        new = Wallet().create_account("Mona Adel", "01000000112", "1234")
        self.assertIsNone(new.kyc_deadline)
        self.assertEqual(DepositRequest.objects.count() + BillPayment.objects.count(), 0)


class DeletedAccountTests(KycTestCase):
    def approve(self, customer, number):
        submission = self.kyc.submit(customer, number, customer.name, photo())
        self.kyc.review(self.staff, submission, True)

    def test_a_reactivated_customer_must_verify_again(self):
        """The National ID of a deleted account is free, so somebody else can hold it now."""
        set_state(self.ahmed, "new")
        self.approve(self.ahmed, NATIONAL_ID)
        Customer.objects.filter(pk=self.ahmed.pk).update(
            kyc_deadline=timezone.now() + timedelta(days=3))
        self.wallet.delete_account(self.ahmed_now(), "1234")
        set_state(self.mona, "new")
        self.approve(self.mona, NATIONAL_ID)

        response = self.staff_client.post(
            f"/api/staff/customers/{self.ahmed.pk}/active/", {"is_active": True}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        ahmed = self.ahmed_now()
        self.assertEqual((ahmed.kyc_status, ahmed.kyc_deadline, ahmed.wallet_access),
                         ("unverified", None, "withdraw_only"))
        self.login()
        self.post("/api/cash-in/", {"amount": "10"}, 403)
        self.upload(number="29001010000002")


    def test_deleting_also_resets_a_rejected_replacement(self):
        """Approved in the 7 days, then a replacement is rejected: still 'full' on delete."""
        set_state(self.ahmed, "grace")
        self.approve(self.ahmed, NATIONAL_ID)
        self.kyc.pause(self.ahmed, True)
        replacement = self.submit(self.ahmed_now(), "29001010000002")
        self.kyc.review(self.staff, replacement, False, "The photo is blurry")
        self.kyc.pause(self.ahmed, False)
        ahmed = self.ahmed_now()
        self.assertEqual((ahmed.kyc_status, ahmed.wallet_access), ("rejected", "full"))

        self.wallet.delete_account(ahmed, "1234")
        set_state(self.mona, "new")
        self.approve(self.mona, NATIONAL_ID)
        response = self.staff_client.post(
            f"/api/staff/customers/{self.ahmed.pk}/active/", {"is_active": True}, format="json")
        self.assertEqual(response.status_code, 200, response.data)

        ahmed = self.ahmed_now()
        self.assertEqual((ahmed.kyc_status, ahmed.kyc_deadline, ahmed.wallet_access),
                         ("unverified", None, "withdraw_only"))
        self.login()
        self.post("/api/cash-in/", {"amount": "10"}, 403)


class DeleteAtTheSameMomentTests(TransactionTestCase):
    """A request passed the login check, then waits while the account is deleted."""

    def setUp(self):
        cache.clear()
        use_temp_kyc_root(self)
        self.wallet = Wallet()
        self.wallet.get_zilo()
        self.ahmed = self.wallet.create_account("Ahmed", AHMED, "1234")

    def delete_during(self, action):
        stale = Customer.objects.get(pk=self.ahmed.pk)
        answer = run_blocked(
            lambda: self.wallet.delete_account(Customer.objects.get(pk=stale.pk), "1234"),
            lambda: action(stale))
        self.assertIsInstance(answer, ValueError)
        self.assertEqual(str(answer), NO_ACCOUNT)
        self.assertFalse(Customer.objects.get(pk=stale.pk).is_active)

    def test_no_deposit_reaches_a_deleted_account(self):
        approved(self.ahmed)
        for is_on in (True, False):
            with self.subTest(auto_approve=is_on):
                Customer.objects.filter(pk=self.ahmed.pk).update(is_active=True)
                Deposits(self.wallet).set_auto_approve(is_on)
                self.delete_during(
                    lambda customer: Deposits(self.wallet).ask(customer, Decimal("10")))
                self.assertFalse(DepositRequest.objects.exists())
                self.assertEqual(Account.objects.get(pk=self.ahmed.pk).balance, Decimal("0"))

    def test_no_id_upload_reaches_a_deleted_account(self):
        self.delete_during(lambda customer: Kyc(self.wallet).submit(
            customer, NATIONAL_ID, "Ahmed Hassan", photo()))
        self.assertFalse(KycSubmission.objects.exists())
