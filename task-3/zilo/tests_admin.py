"""Tests for the custom admin panel API (admin_api.py). Run: python manage.py test zilo"""

from decimal import Decimal

from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .models import Bill, Company, Customer
from .wallet import Wallet


class StaffApiTests(APITestCase):
    def setUp(self):
        self.wallet = Wallet()
        self.ahmed = self.wallet.create_account("Ahmed", "01012345678", "1234")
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
