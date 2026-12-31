"""Tests for the custom admin panel API (admin_api.py). Run: python manage.py test zilo"""

from decimal import Decimal

from django.contrib import admin
from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import RequestFactory, TransactionTestCase
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .models import Account, Bill, Company, Customer, Transaction
from .tests import approved, run_blocked
from .wallet import Wallet


class StaffApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.wallet = Wallet()
        self.ahmed = approved(self.wallet.create_account("Ahmed", "01012345678", "1234"))
        self.wallet.cash_in(self.ahmed, Decimal("1000"))
        User.objects.create_superuser("boss", "", "boss12345")

    def staff_login(self):
        response = self.client.post("/api/staff/login/", {"username": "boss", "password": "boss12345"})
        self.assertEqual(response.status_code, 200, response.data)
        self.client.credentials(HTTP_AUTHORIZATION="Token " + response.data["token"])

    def test_login_wrong_password(self):
        response = self.client.post("/api/staff/login/", {"username": "boss", "password": "nope"})
        self.assertEqual(response.status_code, 400)

    def test_customer_cannot_use_staff_login(self):
        # a customer's login user has username = phone, but is not staff
        response = self.client.post("/api/staff/login/", {"username": self.ahmed.user.username, "password": "1234"})
        self.assertEqual(response.status_code, 400)

    def test_stats(self):
        Bill.objects.create(company=Company.objects.create(name="Gas", category="Gas", id_label="x"),
                            bill_id="5", amount=Decimal("50"))
        self.staff_login()
        data = self.client.get("/api/staff/stats/").data
        self.assertEqual(data["customers"], 1)
        self.assertEqual(Decimal(data["total_balance"]), Decimal("990.00"))
        self.assertEqual(Decimal(data["zilo_profit"]), Decimal("10.00"))
        self.assertEqual(data["today_transactions"], 1)
        self.assertEqual(data["unpaid_bills"], 1)
        self.assertEqual(len(data["daily"]), 14)
        self.assertEqual(data["daily"][-1]["count"], 1)

    def test_stats_needs_staff(self):
        response = self.client.get("/api/staff/stats/")
        self.assertIn(response.status_code, (401, 403))

    def test_turn_customer_off_and_on(self):
        Token.objects.create(user=self.ahmed.user)
        self.staff_login()
        url = f"/api/staff/customers/{self.ahmed.pk}/active/"
        self.assertEqual(self.client.post(url, {"is_active": False}).status_code, 200)
        ahmed = Customer.objects.get(pk=self.ahmed.pk)
        self.assertFalse(ahmed.is_active)
        self.assertFalse(ahmed.user.is_active)
        self.assertFalse(Token.objects.filter(user=ahmed.user).exists())
        self.client.post(url, {"is_active": True})
        self.assertTrue(Customer.objects.get(pk=self.ahmed.pk).user.is_active)

    def test_cors_preflight(self):
        response = self.client.options("/api/staff/stats/", HTTP_ORIGIN="http://localhost:8765")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response["Access-Control-Allow-Origin"], "*")


class StaleAdminFormTests(APITestCase):
    """The Django admin reads the customer, then saves. Money can move in between."""

    def setUp(self):
        cache.clear()
        self.ahmed = approved(Wallet().create_account("Ahmed", "01012345678", "1234"))
        self.model_admin = admin.site._registry[Customer]
        self.request = RequestFactory().post("/")
        self.request.user = User.objects.create_superuser("boss", "", "boss12345")

    def save_stale_form(self, data):
        """Staff opened the page before the money and the pause arrived, and save it after."""
        stale = Customer.objects.get(pk=self.ahmed.pk)
        form_class = self.model_admin.get_form(self.request, stale, change=True)
        form = form_class(data=data, instance=stale)
        self.assertTrue(form.is_valid(), form.errors)
        Account.objects.filter(pk=self.ahmed.pk).update(balance=Decimal("500"))
        Customer.objects.filter(pk=self.ahmed.pk).update(kyc_paused=True)
        self.model_admin.save_model(self.request, form.save(commit=False), form, True)
        return Customer.objects.select_related("user").get(pk=self.ahmed.pk)

    def test_a_changed_name_keeps_the_new_balance_and_pause(self):
        saved = self.save_stale_form({"name": "Ahmed Hassan", "is_active": "on"})
        self.assertEqual((saved.name, saved.balance, saved.kyc_paused),
                         ("Ahmed Hassan", Decimal("500"), True))

    def test_turning_the_account_off_keeps_the_new_balance_and_pause(self):
        saved = self.save_stale_form({"name": "Ahmed"})
        self.assertEqual((saved.is_active, saved.user.is_active), (False, False))
        self.assertEqual((saved.balance, saved.kyc_paused), (Decimal("500"), True))

    def test_a_form_with_no_change_saves_nothing(self):
        saved = self.save_stale_form({"name": "Ahmed", "is_active": "on"})
        self.assertEqual((saved.balance, saved.kyc_paused), (Decimal("500"), True))


class AdminSaveAtTheSameMomentTests(TransactionTestCase):
    """A customer is two rows. Wallet.lock takes the customer row first, then the account."""

    def test_the_admin_save_takes_the_rows_in_the_same_order(self):
        cache.clear()
        ahmed = approved(Wallet().create_account("Ahmed", "01012345678", "1234"))
        model_admin = admin.site._registry[Customer]
        request = RequestFactory().post("/")
        request.user = User.objects.create_superuser("boss", "", "boss12345")
        stale = Customer.objects.get(pk=ahmed.pk)
        # a changed name is on the account row, the unticked Active box on the customer row
        form = model_admin.get_form(request, stale, change=True)(
            data={"name": "Ahmed Hassan"}, instance=stale)
        self.assertTrue(form.is_valid(), form.errors)

        answer = run_blocked(
            lambda: Customer.objects.select_for_update(of=("self",)).get(pk=ahmed.pk),
            lambda: model_admin.save_model(request, form.save(commit=False), form, True),
            # nowait fails if the waiting save already holds the account row (a deadlock)
            while_waiting=lambda: Account.objects.select_for_update(nowait=True).get(pk=ahmed.pk))

        self.assertIsNone(answer)
        saved = Customer.objects.get(pk=ahmed.pk)
        self.assertEqual((saved.name, saved.is_active), ("Ahmed Hassan", False))


class TransactionAdminSearchTests(APITestCase):
    """The Django admin list of transactions finds by phone number only."""

    def setUp(self):
        cache.clear()
        wallet = Wallet()
        ahmed = approved(wallet.create_account("Ahmed", "01012345678", "1234"))
        approved(wallet.create_account("Mona", "01198765432", "4321"))
        wallet.cash_in(ahmed, Decimal("100"))
        wallet.send_money(ahmed, "01198765432", Decimal("10"))
        User.objects.create_superuser("boss", "", "boss12345")
        self.client.login(username="boss", password="boss12345")

    def found(self, text):
        response = self.client.get("/admin/zilo/transaction/", {"q": text})
        self.assertEqual(response.status_code, 200)
        return response.context["cl"].result_count

    def test_search_matches_the_phone_of_the_sender_or_the_receiver(self):
        self.assertEqual(self.found("01012345678"), 2)  # the cash in and the transfer
        self.assertEqual(self.found("01198765432"), 1)  # only the receiver

    def test_search_does_not_match_a_name_or_a_reference(self):
        for text in ("Ahmed", "Mona", Transaction.objects.first().ref_id):
            with self.subTest(text=text):
                self.assertEqual(self.found(text), 0)
