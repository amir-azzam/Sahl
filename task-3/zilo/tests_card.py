"""Tests for the 24-hour card."""

import threading
from datetime import datetime, timedelta, timezone as dt_timezone
from decimal import Decimal
from io import StringIO
from unittest.mock import patch

from django.core.cache import cache
from django.core.management import call_command
from django.db import IntegrityError, connection, transaction
from django.test import TransactionTestCase, override_settings
from django.utils import timezone

from .atm import Atm
from .deposits import Deposits
from .models import (MAX_BALANCE, Account, CardPurchase, Customer, Transaction,
                     VirtualCard)
from .tests import ZiloTestCase, approved
from .wallet import Wallet


def later(**time):
    """Pretends that some time has passed."""
    return patch("django.utils.timezone.now", return_value=timezone.now() + timedelta(**time))


class CardTestCase(ZiloTestCase):
    def setUp(self):
        super().setUp()
        self.wallet.cash_in(self.ahmed, Decimal("2000"))  # 1980 after the fee
        self.login()

    def make_card(self, limit="1000.00", pin="1234", expected_status=201):
        return self.post("/api/card/", {"limit": limit, "pin": pin}, expected_status).data

    def buy(self, amount, expected_status=201, **changes):
        card = VirtualCard.objects.filter(customer=self.ahmed).first()
        data = {"number": card.number, "expiry": card.expiry, "cvv": card.get_cvv(),
                "shop": "Book shop", "amount": amount}
        return self.post("/api/card/test-purchase/", {**data, **changes}, expected_status).data


class MakeCardTests(CardTestCase):
    def test_no_card_yet(self):
        self.assertEqual(self.client.get("/api/card/").data, {"card": None})

    def test_wallet_pays_limit_and_fee(self):
        data = self.make_card("333.33")  # 1% = 3.3333 -> 3.33
        self.assertEqual(self.balance(self.ahmed), Decimal("1980") - Decimal("336.66"))
        self.assertEqual(data["receipt"]["fee"], "3.33")
        self.assertEqual(data["receipt"]["kind"], "24-hour card")
        self.assertEqual(data["card"]["status"], "active")
        self.assertEqual(data["card"]["left"], "333.33")
        self.assertEqual(self.wallet.profit(), Decimal("23.33"))  # 20 from cash in

    def test_lasts_exactly_24_hours(self):
        self.make_card()
        card = VirtualCard.objects.get()
        self.assertEqual(card.expires_at - card.created_at, timedelta(hours=24))
        self.assertTrue(card.number.startswith("0000"))
        self.assertEqual(len(card.number), 16)

    def test_limit_must_be_50_to_5000(self):
        self.make_card("49.99", expected_status=400)
        self.make_card("5000.01", expected_status=400)
        self.make_card("50.00")

    def test_wrong_pin_comes_before_the_balance(self):
        self.assertEqual(self.make_card("5000", "9999", 400)["detail"], "Wrong PIN.")
        self.assertEqual(self.make_card("5000", "1234", 400)["detail"], "Not enough balance.")
        self.assertEqual(VirtualCard.objects.count(), 0)
        self.assertEqual(self.balance(self.ahmed), Decimal("1980"))

    def test_only_one_live_card(self):
        self.make_card("100")
        self.make_card("100", expected_status=400)
        self.post("/api/card/freeze/", {}, 200)
        self.make_card("100", expected_status=400)
        self.post("/api/card/end/", {}, 200)
        self.assertEqual(self.make_card("100")["card"]["purchases"], [])

    def test_database_refuses_a_second_live_card(self):
        self.make_card("100")
        with self.assertRaises(IntegrityError), transaction.atomic():
            VirtualCard.objects.create(customer=self.ahmed, number="0" * 16, limit=100,
                                       expires_at=timezone.now())

    def test_needs_login(self):
        self.client.credentials()
        self.assertEqual(self.client.get("/api/card/").status_code, 401)


class UseCardTests(CardTestCase):
    def test_buying(self):
        self.make_card()
        self.buy("189.50")
        card = self.buy("65")["card"]
        self.assertEqual((card["spent"], card["left"]), ("254.50", "745.50"))
        self.assertEqual([row["amount"] for row in card["purchases"]], ["65.00", "189.50"])
        self.assertEqual(self.balance(self.ahmed), Decimal("970"))  # buying costs no extra fee

    def test_cannot_spend_more_than_is_left(self):
        self.make_card("100")
        self.assertEqual(self.buy("100.01", 400)["detail"], "Not enough money on this card.")
        self.buy("100")
        self.buy("0.01", 400)
        self.assertEqual(CardPurchase.objects.count(), 1)

    def test_wrong_number_or_cvv(self):
        self.make_card()
        right = VirtualCard.objects.get().get_cvv()
        wrong = "000" if right != "000" else "111"
        self.buy("10", 400, cvv=wrong)
        self.buy("10", 400, cvv="١٢٣")
        self.buy("10", 400, number="0000000000000000")

    def test_expiry_date(self):
        card = self.make_card()["card"]
        ends = timezone.localtime(VirtualCard.objects.get().expires_at)
        self.assertEqual(card["expiry"], f"{ends.month:02d}/{ends.year % 100:02d}")
        self.assertEqual(self.buy("10", 400, expiry="01/20")["detail"],
                         "Wrong card number, expiry date or CVV.")
        for text in ["13/26", "1226", "2026-12", ""]:
            self.assertIn("expiry", self.buy("10", 400, expiry=text))
        self.buy("10")

    def test_expiry_date_uses_cairo_time(self):
        # 31 December 22:30 in London is already January in Cairo.
        card = VirtualCard(expires_at=datetime(2026, 12, 31, 22, 30, tzinfo=dt_timezone.utc))
        self.assertEqual(card.expiry, "01/27")

    def test_frozen_card_cannot_buy(self):
        self.make_card()
        self.assertEqual(self.post("/api/card/freeze/", {}, 200).data["card"]["status"], "frozen")
        self.assertEqual(self.buy("10", 400)["detail"], "This card is frozen.")
        self.assertEqual(self.post("/api/card/unfreeze/", {}, 200).data["card"]["status"], "active")
        self.buy("10")

    def test_somebody_else_cannot_use_my_card(self):
        self.make_card()
        self.client.credentials()
        self.login("01198765432", "4321")
        self.buy("10", 400)
        self.assertEqual(self.client.get("/api/card/").data["card"], None)

    def test_reveal_needs_the_pin(self):
        self.make_card()
        self.assertEqual(self.post("/api/card/reveal/", {"pin": "0000"}, 400).data["detail"], "Wrong PIN.")
        secrets = self.post("/api/card/reveal/", {"pin": "1234"}, 200).data
        card = VirtualCard.objects.get()
        self.assertEqual(secrets["number"], card.number)
        self.assertRegex(secrets["cvv"], r"^\d{3}$")
        self.assertEqual(secrets["expiry"], card.expiry)

    def test_number_and_cvv_are_nowhere_else(self):
        self.make_card()
        card = VirtualCard.objects.get()
        self.buy("10")
        pages = ["/api/card/", "/api/me/", "/api/transactions/", "/api/me/history/"]
        text = "".join(self.client.get(page).content.decode() for page in pages)
        text += self.post("/api/card/freeze/", {}, 200).content.decode()
        text += self.post("/api/card/end/", {}, 200).content.decode()
        self.assertNotIn(card.number, text)
        self.assertNotIn("cvv", text)


class CardOverTests(CardTestCase):
    def test_ending_early_returns_the_rest_once(self):
        self.make_card()  # wallet: 1980 - 1010 = 970
        self.buy("300")
        card = self.post("/api/card/end/", {}, 200).data["card"]
        self.assertEqual((card["status"], card["returned"], card["left"]), ("ended", "700.00", "0.00"))
        self.assertEqual(self.balance(self.ahmed), Decimal("1670"))
        self.post("/api/card/end/", {}, 400)
        self.assertEqual(self.balance(self.ahmed), Decimal("1670"))
        refund = Transaction.objects.get(kind="Card refund")
        self.assertEqual((refund.amount, refund.fee), (Decimal("700"), Decimal("0")))

    def test_nothing_changes_one_second_before_24_hours(self):
        self.make_card()
        with later(hours=23, minutes=59, seconds=55):
            self.assertEqual(self.client.get("/api/card/").data["card"]["status"], "active")
            self.buy("10")

    def test_24_hours_later_the_money_is_back(self):
        self.make_card()
        self.buy("300")
        with later(hours=24, seconds=1):
            me = self.client.get("/api/me/").data
            self.assertEqual(me["balance"], "1670.00")  # the very first answer is already right
            card = self.client.get("/api/card/").data["card"]
            self.assertEqual((card["status"], card["returned"]), ("expired", "700.00"))
            self.assertEqual(card["ended_at"], card["expires_at"])
            self.client.get("/api/me/")
        self.assertEqual(self.balance(self.ahmed), Decimal("1670"))
        self.assertEqual(Transaction.objects.filter(kind="Card refund").count(), 1)

    def test_transactions_list_also_closes_an_old_card(self):
        self.make_card()
        with later(hours=25):
            rows = self.client.get("/api/transactions/").data["transactions"]
        self.assertIn("Card refund", [row["kind"] for row in rows])

    def test_frozen_card_also_runs_out(self):
        self.make_card()
        self.post("/api/card/freeze/", {}, 200)
        with later(hours=25):
            self.assertEqual(self.client.get("/api/card/").data["card"]["status"], "expired")
        self.assertEqual(self.balance(self.ahmed), Decimal("1970"))

    def test_refund_stays_when_the_request_itself_fails(self):
        self.make_card()
        with later(hours=25):
            self.buy("10", 400)
            self.post("/api/card/end/", {}, 400)
            self.post("/api/card/reveal/", {"pin": "1234"}, 400)
        self.assertEqual(self.balance(self.ahmed), Decimal("1970"))

    def test_returned_money_can_be_used_straight_away(self):
        self.make_card("1900")
        self.post("/api/cash-out/", {"amount": "1000"}, 400)
        with later(hours=25):
            self.post("/api/cash-out/", {"amount": "1000"})

    def test_no_refund_row_when_everything_was_spent(self):
        self.make_card("100")
        self.buy("100")
        self.assertEqual(self.post("/api/card/end/", {}, 200).data["card"]["returned"], "0.00")
        self.assertFalse(Transaction.objects.filter(kind="Card refund").exists())

    def test_end_cards_command(self):
        self.make_card()
        out = StringIO()
        call_command("end_cards", stdout=out)
        self.assertIn("Closed 0", out.getvalue())
        with later(hours=25):
            call_command("end_cards", stdout=out)
            call_command("end_cards", stdout=out)
        self.assertEqual(self.balance(self.ahmed), Decimal("1970"))

    def test_delete_refused_while_only_the_card_has_money(self):
        self.make_card()
        self.wallet.cash_out(self.ahmed, Decimal("960.40"))  # 960.40 + 9.60 empties the wallet
        response = self.post("/api/me/delete/", {"pin": "1234"}, 400)
        self.assertEqual(response.data["detail"],
                         "Your wallet still has money. Cash out first, then delete it.")
        self.assertEqual(VirtualCard.objects.get().status, "active")  # nothing changed
        self.assertEqual(self.balance(self.ahmed), Decimal("0"))
        self.assertFalse(Transaction.objects.filter(kind="Card refund").exists())

    def test_deleting_an_empty_account_ends_the_card(self):
        self.make_card()
        self.buy("1000")
        self.wallet.cash_out(self.ahmed, Decimal("960.40"))
        self.post("/api/me/delete/", {"pin": "0000"}, 400)
        self.assertEqual(VirtualCard.objects.get().status, "active")
        self.post("/api/me/delete/", {"pin": "1234"}, 200)
        self.assertEqual(VirtualCard.objects.get().status, "ended")
        self.assertFalse(Customer.objects.get(pk=self.ahmed.pk).is_active)

    def test_money_adds_up(self):
        """Money put in = wallets + Zilo + spent in shops."""
        self.make_card()
        self.buy("123.45")
        self.post("/api/card/end/", {}, 200)
        self.assertEqual(self.balance(self.ahmed) + self.wallet.profit() + Decimal("123.45"),
                         Decimal("2000"))


class SameMomentTests(TransactionTestCase):
    """Real parallel requests: two threads, two database connections."""

    def run_together(self, *jobs):
        errors = []
        gate = threading.Barrier(len(jobs))

        def run(job):
            try:
                gate.wait()
                job()
            except ValueError as error:
                errors.append(str(error))
            finally:
                connection.close()

        threads = [threading.Thread(target=run, args=(job,)) for job in jobs]
        [thread.start() for thread in threads]
        [thread.join(20) for thread in threads]
        self.assertFalse(any(thread.is_alive() for thread in threads), "deadlock")
        return errors

    def setUp(self):
        cache.clear()
        self.wallet = Wallet()
        self.ahmed = approved(self.wallet.create_account("Ahmed", "01012345678", "1234"))
        self.wallet.cash_in(self.ahmed, Decimal("2000"))

    def balance(self):
        return Customer.objects.get(pk=self.ahmed.pk).balance

    def test_two_ends_give_one_refund(self):
        self.wallet.create_card(self.ahmed, Decimal("1000"), "1234")
        errors = self.run_together(*[lambda: self.wallet.end_card(self.ahmed)] * 4)
        self.assertEqual(len(errors), 3)
        self.assertEqual(self.balance(), Decimal("1970"))

    def test_two_new_cards_make_one(self):
        errors = self.run_together(
            *[lambda: self.wallet.create_card(self.ahmed, Decimal("100"), "1234")] * 3)
        self.assertEqual(len(errors), 2)
        self.assertEqual(self.balance(), Decimal("1879"))

    def test_buying_and_ending_never_lose_money(self):
        card, _ = self.wallet.create_card(self.ahmed, Decimal("1000"), "1234")
        buy = lambda: self.wallet.buy_with_card(
            self.ahmed, card.number, card.expiry, card.get_cvv(), "Shop", Decimal("400"))
        self.run_together(buy, buy, buy, lambda: self.wallet.end_card(self.ahmed))
        card.refresh_from_db()
        self.assertLessEqual(card.spent, Decimal("800"))
        self.assertEqual(self.balance(), Decimal("1970") - card.spent)


@override_settings(SIMULATORS_ENABLED=True)
class FullWalletWithCardTests(CardTestCase):
    """The unspent money of a card comes back, so incoming money must leave room for it."""

    def setUp(self):
        super().setUp()
        self.make_card("1000")
        # 100 EGP of room is left once the 1000 on the card is counted
        Account.objects.filter(pk=self.ahmed.pk).update(balance=MAX_BALANCE - Decimal("1100"))
        self.wallet.cash_in(self.mona, Decimal("1000"))

    def test_incoming_money_leaves_room_for_the_card(self):
        deposits = Deposits(self.wallet)
        deposits.set_auto_approve(False)
        waiting = deposits.ask(self.ahmed, Decimal("500"))
        for credit in (
            lambda: self.wallet.cash_in(self.ahmed, Decimal("500")),
            lambda: self.wallet.send_money(self.mona, self.ahmed.phone, Decimal("500")),
            lambda: Atm(self.wallet).deposit(self.ahmed.phone, Decimal("500")),
            lambda: deposits.approve(waiting),
        ):
            with self.assertRaisesMessage(ValueError, "This amount is too large."):
                credit()
        self.assertEqual(self.balance(self.ahmed), MAX_BALANCE - Decimal("1100"))

    def test_an_expired_card_on_a_full_wallet_does_not_block_cash_out(self):
        with self.assertRaisesMessage(ValueError, "This amount is too large."):
            self.wallet.send_money(self.mona, self.ahmed.phone, Decimal("100.01"))
        self.wallet.send_money(self.mona, self.ahmed.phone, Decimal("100"))  # fills the room
        with later(hours=25):
            self.post("/api/cash-out/", {"amount": "100"})
        self.assertEqual(VirtualCard.objects.get().status, "expired")
        self.assertEqual(self.balance(self.ahmed), MAX_BALANCE - Decimal("101"))

    def test_money_spent_on_the_card_frees_its_room(self):
        self.buy("400")
        self.wallet.send_money(self.mona, self.ahmed.phone, Decimal("500"))
