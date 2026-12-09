"""
Tests for every API action, the filters and the permissions.
Run:  python manage.py test zilo
Django creates an empty test database, runs these, then deletes it.
"""

from decimal import Decimal

from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from .models import Bill, Company, Customer, Institution, Transaction
from .wallet import Wallet


class ZiloTestCase(APITestCase):
    def setUp(self):
        self.wallet = Wallet()
        self.ahmed = self.wallet.create_account("Ahmed", "01012345678", "1234")
        self.mona = self.wallet.create_account("Mona", "01198765432", "4321")
        self.electricity = Company.objects.create(
            name="North Cairo Electricity", category="Electricity",
            id_label="Phone number", uses_phone=True)
        self.internet = Company.objects.create(
            name="WE Internet", category="Internet", id_label="Landline number")

    def login(self, phone="01012345678", pin="1234"):
        response = self.client.post("/api/login/", {"phone": phone, "pin": pin})
        self.assertEqual(response.status_code, 200, response.data)
        self.client.credentials(HTTP_AUTHORIZATION="Token " + response.data["token"])
        return response

    def login_admin(self):
        User.objects.create_superuser("admin", "", "admin123")
        self.client.force_authenticate(User.objects.get(username="admin"))

    def balance(self, customer):
        return Customer.objects.get(pk=customer.pk).balance

    def post(self, url, data, expected_status=201):
        response = self.client.post(url, data, format="json")
        self.assertEqual(response.status_code, expected_status, response.data)
        return response


class AccountTests(ZiloTestCase):
    def test_register_and_login(self):
        self.post("/api/register/", {"name": "Sara", "phone": "01555555555", "pin": "2468"})
        response = self.login("01555555555", "2468")
        self.assertEqual(response.data["customer"]["name"], "Sara")

    def test_register_rejects_bad_phone_and_duplicate(self):
        self.post("/api/register/", {"name": "X", "phone": "09123456789", "pin": "1234"}, 400)
        self.post("/api/register/", {"name": "X", "phone": "01012345678", "pin": "1234"}, 400)
        self.post("/api/register/", {"name": "X", "phone": "01099999999", "pin": "12a4"}, 400)

    def test_wrong_pin(self):
        response = self.post("/api/login/", {"phone": "01012345678", "pin": "0000"}, 400)
        self.assertEqual(response.data["detail"], "Wrong PIN.")

    def test_pin_is_hashed(self):
        self.assertNotIn("1234", self.ahmed.user.password)
        self.assertTrue(self.ahmed.user.password.startswith("pbkdf2_sha256$"))

    def test_actions_need_login(self):
        self.post("/api/cash-in/", {"amount": "100"}, 401)

    def test_me_and_change_pin(self):
        self.login()
        self.assertEqual(self.client.get("/api/me/").data["phone"], "01012345678")
        self.post("/api/me/pin/", {"old_pin": "9999", "new_pin": "5555"}, 400)
        self.post("/api/me/pin/", {"old_pin": "1234", "new_pin": "5555"}, 200)
        self.client.credentials()
        self.login("01012345678", "5555")

    def test_logout_deletes_token(self):
        self.login()
        self.post("/api/logout/", {}, 200)
        self.assertEqual(self.client.get("/api/me/").status_code, 401)

    def test_delete_account_is_soft(self):
        self.login()
        self.post("/api/me/delete/", {"pin": "1234"}, 200)
        self.assertFalse(Customer.objects.get(pk=self.ahmed.pk).is_active)  # row still there
        self.client.credentials()
        self.post("/api/login/", {"phone": "01012345678", "pin": "1234"}, 400)


class MoneyTests(ZiloTestCase):
    def setUp(self):
        super().setUp()
        self.login()
        self.post("/api/cash-in/", {"amount": "1000"})  # balance 1000 - 10 fee = 990

    def test_cash_in_takes_1_percent_fee(self):
        self.assertEqual(self.balance(self.ahmed), Decimal("990.00"))
        self.assertEqual(self.wallet.profit(), Decimal("10.00"))

    def test_ref_id_format(self):
        response = self.post("/api/cash-out/", {"amount": "100"})
        self.assertEqual(response.data["ref_id"], "ZL000002")

    def test_cash_out(self):
        response = self.post("/api/cash-out/", {"amount": "178.50"})
        self.assertEqual(response.data["fee"], "1.79")  # 1.785 rounds half up
        self.assertEqual(self.balance(self.ahmed), Decimal("990.00") - Decimal("180.29"))

    def test_not_enough_balance_changes_nothing(self):
        response = self.post("/api/cash-out/", {"amount": "5000"}, 400)
        self.assertEqual(response.data["detail"], "Not enough balance.")
        self.assertEqual(self.balance(self.ahmed), Decimal("990.00"))
        self.assertEqual(Transaction.objects.count(), 1)

    def test_amount_must_be_positive(self):
        self.post("/api/cash-out/", {"amount": "0"}, 400)
        self.post("/api/cash-out/", {"amount": "-5"}, 400)

    def test_send_money(self):
        self.post("/api/send/", {"receiver_phone": "01198765432", "amount": "200"})
        self.assertEqual(self.balance(self.ahmed), Decimal("788.00"))
        self.assertEqual(self.balance(self.mona), Decimal("200.00"))

    def test_cannot_send_to_self_or_unknown(self):
        self.post("/api/send/", {"receiver_phone": "01012345678", "amount": "10"}, 400)
        self.post("/api/send/", {"receiver_phone": "01000000000", "amount": "10"}, 400)

    def test_recharge_gives_70_percent_credit(self):
        self.post("/api/recharge/", {"amount": "100"})
        ahmed = Customer.objects.get(pk=self.ahmed.pk)
        self.assertEqual(ahmed.credit, Decimal("70.00"))
        self.assertEqual(ahmed.balance, Decimal("889.00"))

    def test_tuition(self):
        college = Institution.objects.create(name="Cairo University", kind="College")
        response = self.post("/api/tuition/", {
            "institution": college.id, "student_id": "2024001", "amount": "500"})
        self.assertEqual(response.data["kind"], "Tuition")
        self.assertIn("College fees to Cairo University", response.data["details"])

    def test_tuition_needs_a_real_institution(self):
        self.post("/api/tuition/", {"institution": 999, "student_id": "1", "amount": "500"}, 400)

    def test_history_shows_sent_and_received(self):
        self.post("/api/send/", {"receiver_phone": "01198765432", "amount": "50"})
        self.client.credentials()
        self.login("01198765432", "4321")
        history = self.client.get("/api/me/history/").data
        self.assertEqual([row["kind"] for row in history], ["Send money"])


class BillTests(ZiloTestCase):
    def setUp(self):
        super().setUp()
        Bill.objects.create(company=self.electricity, bill_id="01012345678", amount=Decimal("320"))
        Bill.objects.create(company=self.internet, bill_id="0223456789", amount=Decimal("179"))
        self.login()
        self.post("/api/cash-in/", {"amount": "1000"})

    def test_check_bill_uses_phone(self):
        response = self.post("/api/check-bill/", {"company": self.electricity.pk}, 200)
        self.assertEqual(response.data["bill_id"], "01012345678")
        self.assertEqual(response.data["amount"], "320.00")

    def test_landline_must_be_digits(self):
        self.post("/api/check-bill/", {"company": self.internet.pk, "bill_id": "abc"}, 400)

    def test_pay_bill_then_no_bill(self):
        data = {"company": self.internet.pk, "bill_id": "0223456789"}
        response = self.post("/api/pay-bill/", data)
        self.assertEqual(response.data["amount"], "179.00")
        self.assertTrue(Bill.objects.get(bill_id="0223456789").is_paid)
        self.assertEqual(self.post("/api/check-bill/", data, 200).data["amount"], "0.00")
        self.post("/api/pay-bill/", data, 400)

    def test_no_bill(self):
        data = {"company": self.internet.pk, "bill_id": "0000000"}
        self.assertEqual(self.post("/api/check-bill/", data, 200).data["amount"], "0.00")


class ListAndPermissionTests(ZiloTestCase):
    def setUp(self):
        super().setUp()
        self.wallet.cash_in(self.ahmed, Decimal("1000"))
        self.wallet.cash_in(self.mona, Decimal("500"))
        self.wallet.cash_out(self.ahmed, Decimal("100"))
        self.wallet.send_money(self.ahmed, self.mona.phone, Decimal("300"))

    def test_customer_sees_only_own_transactions(self):
        self.login("01198765432", "4321")  # Mona
        rows = self.client.get("/api/transactions/").data["transactions"]
        self.assertEqual({row["kind"] for row in rows}, {"Cash in", "Send money"})
        customers = self.client.get("/api/customers/").data["customers"]
        self.assertEqual([c["phone"] for c in customers], ["01198765432"])

    def test_sideloaded_customer_has_no_balance(self):
        self.login("01198765432", "4321")
        data = self.client.get("/api/transactions/?include[]=customer.*").data
        self.assertNotIn("balance", data["customers"][0])

    def test_filter_and_sort(self):
        self.login_admin()
        rows = self.client.get("/api/transactions/?filter{kind}=Cash in&sort[]=-amount").data
        self.assertEqual([r["amount"] for r in rows["transactions"]], ["1000.00", "500.00"])
        rows = self.client.get("/api/transactions/?filter{amount.gte}=300&filter{-kind}=Cash in").data
        self.assertEqual([r["kind"] for r in rows["transactions"]], ["Send money"])
        rows = self.client.get("/api/customers/?filter{name.icontains}=mon").data
        self.assertEqual(len(rows["customers"]), 1)

    def test_paging(self):
        self.login_admin()
        data = self.client.get("/api/transactions/?per_page=2&page=2").data
        self.assertEqual(len(data["transactions"]), 2)
        self.assertEqual(data["meta"]["total_results"], 4)

    def test_companies_public_read_staff_write(self):
        self.assertEqual(self.client.get("/api/companies/").status_code, 200)
        self.login()
        self.post("/api/companies/", {"name": "X", "category": "Gas", "id_label": "ID"}, 403)
        self.client.credentials()
        self.login_admin()
        self.post("/api/companies/", {"name": "X", "category": "Gas", "id_label": "ID"}, 201)

    def test_institutions_public_read_staff_write(self):
        Institution.objects.create(name="Nile Language School", kind="School")
        self.login()
        rows = self.client.get("/api/institutions/?filter{kind}=School").data["institutions"]
        self.assertEqual([row["name"] for row in rows], ["Nile Language School"])
        self.post("/api/institutions/", {"name": "X", "kind": "College"}, 403)
        self.client.credentials()
        self.login_admin()
        self.post("/api/institutions/", {"name": "X", "kind": "College"}, 201)

    def test_profit_staff_only(self):
        self.login()
        self.assertEqual(self.client.get("/api/zilo/profit/").status_code, 403)
        self.client.credentials()
        self.login_admin()
        self.assertEqual(self.client.get("/api/zilo/profit/").data["zilo_profit"], "19.00")

    def test_bills_staff_only(self):
        self.login()
        self.assertEqual(self.client.get("/api/bills/").status_code, 403)

    def test_admin_site_and_docs_load(self):
        User.objects.create_superuser("admin", "", "admin123")
        self.client.login(username="admin", password="admin123")
        for url in ["/admin/", "/admin/zilo/customer/", "/admin/zilo/transaction/",
                    "/admin/zilo/bill/", "/admin/zilo/account/", "/admin/zilo/institution/", "/api/docs/", "/api/schema/"]:
            self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_admin_reactivates_deleted_customer(self):
        self.wallet.delete_account(self.ahmed, "1234")
        User.objects.create_superuser("admin", "", "admin123")
        self.client.login(username="admin", password="admin123")
        response = self.client.post(f"/admin/zilo/customer/{self.ahmed.pk}/change/",
                                    {"name": "Ahmed", "is_active": "on"})
        self.assertEqual(response.status_code, 302)  # saved, back to the list
        self.client.logout()
        self.login()  # works again
        self.assertEqual(self.client.get("/api/me/").status_code, 200)

    def test_admin_users_page_also_updates_customer(self):
        User.objects.create_superuser("admin", "", "admin123")
        self.client.login(username="admin", password="admin123")
        user = self.ahmed.user
        response = self.client.post(f"/admin/auth/user/{user.pk}/change/", {
            "username": user.username, "date_joined_0": "2026-01-01",
            "date_joined_1": "00:00:00"})  # Active box left unticked
        self.assertEqual(response.status_code, 302)
        self.assertFalse(Customer.objects.get(pk=self.ahmed.pk).is_active)
