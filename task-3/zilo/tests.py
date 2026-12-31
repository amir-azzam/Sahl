"""
Tests for every API action, the filters and the permissions.
Run:  python manage.py test zilo
Django creates an empty test database, runs these, then deletes it.
"""

import os
import queue
import shutil
import tempfile
import threading
import time
from contextlib import contextmanager
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection, transaction
from django.test import SimpleTestCase, TransactionTestCase, override_settings
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .friends import Friends
from .models import (Account, Bill, BillPayment, Company, Customer, Institution, MobileRecharge,
                     MoneyRequest, Transaction, TuitionPayment, VirtualCard)
from .wallet import NO_ACCOUNT, Wallet


def approved(customer):
    """A customer whose National ID staff approved, so every service is open."""
    customer.kyc_status = Customer.APPROVED
    customer.save(update_fields=["kyc_status"])
    return customer


def use_temp_kyc_root(test):
    """ID photos of this test go to their own folder, which is removed afterwards."""
    folder = tempfile.mkdtemp(prefix="sahl-kyc-test-")
    test.addCleanup(shutil.rmtree, folder)
    override = override_settings(PRIVATE_KYC_ROOT=folder)
    override.enable()
    test.addCleanup(override.disable)
    return folder


@contextmanager
def undone_afterwards():
    """Everything inside is rolled back, so each case of a table starts from the same data."""
    savepoint = transaction.savepoint()
    cache.clear()
    try:
        yield
    finally:
        transaction.savepoint_rollback(savepoint)


def run_together(*jobs):
    """Starts every job at the same moment, each with its own database connection.
    Returns what each one returned or raised, in the order of the jobs."""
    answers = [None] * len(jobs)
    gate = threading.Barrier(len(jobs))

    def run(number, job):
        try:
            gate.wait(20)
            answers[number] = job()
        except Exception as error:
            answers[number] = error
        finally:
            connection.close()

    threads = [threading.Thread(target=run, args=item) for item in enumerate(jobs)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(30)
    if any(thread.is_alive() for thread in threads):
        raise AssertionError("A job never finished: deadlock?")
    return answers


def run_blocked(holder, action, while_waiting=None):
    """holder() locks a row. action() starts and waits for it. Then holder's change is saved.
    while_waiting() runs before that save. Returns what action() returned or raised."""
    pids, answers = queue.Queue(), queue.Queue()

    def work():
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_backend_pid()")
                pids.put(cursor.fetchone()[0])
            answers.put(action())
        except Exception as error:
            answers.put(error)
        finally:
            connection.close()

    thread = threading.Thread(target=work)
    with transaction.atomic():
        holder()
        thread.start()
        pid = pids.get(timeout=5)
        stop_at = time.monotonic() + 10
        with connection.cursor() as cursor:
            while True:
                cursor.execute("SELECT cardinality(pg_blocking_pids(%s))", [pid])
                if cursor.fetchone()[0]:
                    break
                assert time.monotonic() < stop_at, "The second request never waited."
                time.sleep(0.01)
        if while_waiting:
            while_waiting()
    thread.join(10)
    return answers.get(timeout=1)


class ZiloTestCase(APITestCase):
    def setUp(self):
        cache.clear()  # the throttles count in the cache
        self.wallet = Wallet()
        self.ahmed = approved(self.wallet.create_account("Ahmed", "01012345678", "1234"))
        self.mona = approved(self.wallet.create_account("Mona", "01198765432", "4321"))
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

    def test_delete_refused_while_the_wallet_has_money(self):
        self.wallet.cash_in(self.ahmed, Decimal("100"))
        self.login()
        response = self.post("/api/me/delete/", {"pin": "1234"}, 400)
        self.assertEqual(response.data["detail"],
                         "Your wallet still has money. Cash out first, then delete it.")
        self.assertTrue(Customer.objects.get(pk=self.ahmed.pk).is_active)
        self.assertEqual(self.client.get("/api/me/").status_code, 200)  # still logged in

    def test_delete_with_a_wrong_pin_says_only_that(self):
        self.wallet.cash_in(self.ahmed, Decimal("100"))
        self.login()
        response = self.post("/api/me/delete/", {"pin": "0000"}, 400)
        self.assertEqual(response.data, {"detail": "Wrong PIN."})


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

    def test_history_never_shows_the_senders_balance_to_the_receiver(self):
        self.wallet.cash_in(self.mona, Decimal("100"))
        self.post("/api/send/", {"receiver_phone": "01198765432", "amount": "50"})
        sent = self.client.get("/api/me/history/").data[-1]
        self.assertEqual(sent["balance"], f"{self.balance(self.ahmed):.2f}")
        self.client.credentials()
        self.login("01198765432", "4321")
        own, received = self.client.get("/api/me/history/").data
        self.assertEqual(own["balance"], f"{self.balance(self.mona):.2f}")
        self.assertEqual((received["kind"], received["balance"]), ("Send money", None))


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
        self.wallet.cash_out(self.ahmed, Decimal("580.20"))  # only an empty wallet can be deleted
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


class LoginThrottleTests(ZiloTestCase):
    """A PIN has only 10,000 values, so one address may try 20 times a minute."""

    def guess(self, pin="0000", **headers):
        return self.client.post(
            "/api/login/", {"phone": "01012345678", "pin": pin}, format="json", **headers)

    def test_the_21st_try_is_refused(self):
        for _ in range(20):
            self.assertEqual(self.guess().status_code, 400)
        response = self.guess("1234")  # the right PIN waits too
        self.assertEqual(response.status_code, 429)
        self.assertIn("Request was throttled.", response.data["detail"])

    def test_a_token_or_an_invented_address_does_not_help(self):
        token = Token.objects.create(user=self.mona.user)
        self.client.credentials(HTTP_AUTHORIZATION="Token " + token.key)
        for number in range(20):
            self.assertEqual(
                self.guess(HTTP_X_FORWARDED_FOR=f"10.0.0.{number}").status_code, 400)
        self.assertEqual(self.guess(HTTP_X_FORWARDED_FOR="10.9.9.9").status_code, 429)
        self.client.credentials()
        self.assertEqual(self.guess().status_code, 429)


class SchemaTests(SimpleTestCase):
    def test_openapi_schema_has_no_warnings(self):
        cache.clear()
        call_command("spectacular", validate=True, fail_on_warn=True, file=os.devnull)


class DeactivatedAtTheSameMomentTests(TransactionTestCase):
    """A request passed the login check, then waits while staff turn an account off."""

    def setUp(self):
        cache.clear()
        self.wallet = Wallet()
        self.friends = Friends(self.wallet)
        self.ahmed = approved(self.wallet.create_account("Ahmed", "01012345678", "1234"))
        self.mona = approved(self.wallet.create_account("Mona", "01198765432", "4321"))
        self.wallet.cash_in(self.ahmed, Decimal("1000"))
        self.wallet.cash_in(self.mona, Decimal("1000"))
        self.friends.add(self.ahmed, self.mona.phone)
        self.friends.accept(self.mona, self.ahmed.pk)

    def money(self):
        """Everything that a refused request must leave as it was."""
        return (list(Account.objects.order_by("pk").values_list("balance", flat=True)),
                list(Customer.objects.order_by("pk").values_list("credit", flat=True)),
                list(MoneyRequest.objects.values_list("status", flat=True)),
                list(Bill.objects.values_list("is_paid", flat=True)),
                Transaction.objects.count(), VirtualCard.objects.count())

    def turn_off_during(self, customer, action):
        before = self.money()
        answer = run_blocked(
            lambda: Customer.objects.filter(pk=customer.pk).update(is_active=False), action)
        self.assertIsInstance(answer, ValueError, answer)
        self.assertEqual(str(answer), NO_ACCOUNT)
        self.assertEqual(self.money(), before)

    def test_ask_money(self):
        self.turn_off_during(self.ahmed, lambda: self.friends.ask_money(
            self.ahmed, self.mona.phone, Decimal("10"), ""))

    def test_ask_money_from_a_turned_off_payer(self):
        self.turn_off_during(self.mona, lambda: self.friends.ask_money(
            self.ahmed, self.mona.phone, Decimal("10"), ""))
        self.assertFalse(MoneyRequest.objects.exists())

    def test_ask_money_while_staff_switch_the_payer_off_on_and_off(self):
        """Off before the request, on while it runs, off again just before it is saved."""
        def set_mona(active):
            Customer.objects.filter(pk=self.mona.pk).update(is_active=active)

        def switch_off():
            set_mona(False)
            connection.close()

        real_lock, real_check = self.wallet.lock, self.friends.check_not_blocked
        staff, had_to_wait = threading.Thread(target=switch_off), []

        def lock(customer):
            locked = real_lock(customer)
            if customer.pk == self.ahmed.pk:  # Ahmed is locked, Mona is not yet: on again
                run_together(lambda: set_mona(True))
            return locked

        def check_not_blocked(me, other):  # the last step before the row is saved: off again
            staff.start()
            staff.join(1)
            had_to_wait.append(staff.is_alive())
            real_check(me, other)

        set_mona(False)
        with patch.object(self.wallet, "lock", lock), \
                patch.object(self.friends, "check_not_blocked", check_not_blocked):
            self.friends.ask_money(self.ahmed, self.mona.phone, Decimal("10"), "")
        staff.join(10)
        self.assertEqual(had_to_wait, [True])  # Mona stayed locked until the row was saved
        self.assertEqual(MoneyRequest.objects.count(), 1)
        self.assertFalse(Customer.objects.get(pk=self.mona.pk).is_active)

    def test_two_people_asking_each_other(self):
        def ask(me, other):
            return lambda: self.friends.ask_money(me, other.phone, Decimal("10"), "")

        both = [ask(self.ahmed, self.mona), ask(self.mona, self.ahmed)]
        order = sorted([self.ahmed.pk, self.mona.pk])
        for job in both:  # whoever asks, the two rows are locked in the same order
            with patch.object(self.wallet, "lock", wraps=self.wallet.lock) as lock:
                job()
            self.assertEqual([call.args[0].pk for call in lock.call_args_list], order)
        MoneyRequest.objects.all().delete()
        answers = run_together(*both)
        self.assertEqual([type(answer) for answer in answers], [dict, dict], answers)
        self.assertEqual(MoneyRequest.objects.count(), 2)

    def test_cash_in(self):
        self.turn_off_during(
            self.ahmed, lambda: self.wallet.cash_in(self.ahmed, Decimal("10")))

    def test_cash_out(self):
        self.turn_off_during(
            self.ahmed, lambda: self.wallet.cash_out(self.ahmed, Decimal("10")))

    def test_send_money_from_a_turned_off_sender(self):
        self.turn_off_during(self.ahmed, lambda: self.wallet.send_money(
            self.ahmed, self.mona.phone, Decimal("10")))

    def test_send_money_to_a_turned_off_receiver(self):
        self.turn_off_during(self.mona, lambda: self.wallet.send_money(
            self.ahmed, self.mona.phone, Decimal("10")))

    def test_recharge(self):
        self.turn_off_during(self.ahmed, lambda: self.wallet.pay(
            self.ahmed, MobileRecharge(amount=Decimal("10"))))

    def test_tuition(self):
        school = Institution.objects.create(name="Nile School", kind="School")
        self.turn_off_during(self.ahmed, lambda: self.wallet.pay(
            self.ahmed, TuitionPayment(institution=school, student_id="7", amount=Decimal("10"))))

    def test_pay_bill(self):
        company = Company.objects.create(name="Gas", category="Gas", id_label="Meter")
        Bill.objects.create(company=company, bill_id="5", amount=Decimal("10"))
        self.turn_off_during(self.ahmed, lambda: self.wallet.pay_bill(
            self.ahmed, BillPayment(company=company, bill_id="5")))

    def test_create_card(self):
        self.turn_off_during(
            self.ahmed, lambda: self.wallet.create_card(self.ahmed, Decimal("100"), "1234"))

    def test_pay_request(self):
        asked = self.friends.ask_money(self.mona, self.ahmed.phone, Decimal("10"), "")
        for who in (self.ahmed, self.mona):  # the payer, then the person who asked
            with self.subTest(turned_off=who.name):
                Customer.objects.update(is_active=True)
                self.turn_off_during(who, lambda: self.friends.pay_request(
                    self.ahmed, asked["id"], "1234"))
