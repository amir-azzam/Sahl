"""Tests for friends, blocking and money requests."""

from decimal import Decimal

from django.core.cache import cache
from django.db import IntegrityError, transaction

from .friends import mask_name
from .models import Block, Customer, Friendship, MoneyRequest
from .tests import ZiloTestCase, approved

AHMED, MONA, OMAR = "01012345678", "01198765432", "01234567890"


class FriendsTestCase(ZiloTestCase):
    def setUp(self):
        super().setUp()
        cache.clear()  # the "30 a minute" counter
        self.ahmed.name, self.mona.name = "Ahmed Hassan", "Mona Adel"
        self.ahmed.save()
        self.mona.save()
        self.omar = approved(self.wallet.create_account("Omar Khaled", OMAR, "1111"))
        self.wallet.cash_in(self.ahmed, Decimal("1000"))  # 990 after the fee
        self.as_ahmed()

    def switch(self, phone, pin):
        self.client.credentials()
        self.login(phone, pin)

    def as_ahmed(self):
        self.switch(AHMED, "1234")

    def as_mona(self):
        self.switch(MONA, "4321")

    def act(self, person, action, expected_status=200):
        return self.post(f"/api/friends/{person.pk}/{action}/", {}, expected_status).data

    def relation(self, phone):
        return self.post("/api/people/lookup/", {"phone": phone}, 200).data["relation"]

    def make_friends(self):
        """Ahmed asks, Mona accepts. Ends logged in as Ahmed."""
        self.post("/api/friends/add/", {"phone": MONA}, 200)
        self.as_mona()
        self.act(self.ahmed, "accept")
        self.as_ahmed()


class LookupTests(FriendsTestCase):
    def test_mask(self):
        self.assertEqual(mask_name("Karim Fathy"), "Ka•••• Fa••••")

    def test_stranger_is_masked_and_friend_is_not(self):
        person = self.post("/api/people/lookup/", {"phone": MONA}, 200).data
        self.assertEqual(person, {"id": self.mona.pk, "name": "Mo•••• Ad••••",
                                  "phone": MONA, "relation": "none"})
        self.make_friends()
        person = self.post("/api/people/lookup/", {"phone": MONA}, 200).data
        self.assertEqual((person["name"], person["relation"]), ("Mona Adel", "friend"))

    def test_unknown_own_and_closed_numbers(self):
        self.post("/api/people/lookup/", {"phone": "01000000000"}, 400)
        self.post("/api/people/lookup/", {"phone": AHMED}, 400)
        Customer.objects.filter(pk=self.mona.pk).update(is_active=False)
        self.post("/api/people/lookup/", {"phone": MONA}, 400)

    def test_at_most_30_a_minute(self):
        for _ in range(30):
            self.post("/api/people/lookup/", {"phone": MONA}, 200)
        self.post("/api/people/lookup/", {"phone": MONA}, 429)

    def test_contacts(self):
        phones = [MONA, MONA, OMAR, AHMED, "01000000000", "hello", ""]
        people = self.post("/api/people/contacts/", {"phones": phones}, 200).data["people"]
        self.assertEqual({person["phone"] for person in people}, {MONA, OMAR})
        self.assertEqual(set(people[0]), {"id", "phone", "relation"})  # no names
        self.post("/api/people/contacts/", {"phones": ["1"] * 1001}, 400)

    def test_contacts_hide_who_blocked_me(self):
        Block.objects.create(blocker=self.mona, blocked=self.ahmed)
        people = self.post("/api/people/contacts/", {"phones": [MONA, OMAR]}, 200).data["people"]
        self.assertEqual([person["phone"] for person in people], [OMAR])


class FriendRequestTests(FriendsTestCase):
    def test_both_must_say_yes(self):
        person = self.post("/api/friends/add/", {"phone": MONA}, 200).data
        self.assertEqual((person["relation"], person["name"]), ("sent", "Mo•••• Ad••••"))
        self.act(self.mona, "accept", 400)  # I can't accept my own request
        self.act(self.mona, "decline", 400)
        self.as_mona()
        lists = self.client.get("/api/friends/").data
        self.assertEqual(lists["received"][0]["name"], "Ahmed Hassan")
        self.act(self.ahmed, "cancel", 400)  # only the sender cancels
        self.act(self.ahmed, "accept")
        lists = self.client.get("/api/friends/").data
        self.assertEqual(lists["friends"][0]["name"], "Ahmed Hassan")
        self.assertIsNotNone(lists["friends"][0]["since"])
        self.assertEqual(lists["received"], [])

    def test_asking_somebody_who_asked_me_accepts(self):
        self.post("/api/friends/add/", {"phone": MONA}, 200)
        self.post("/api/friends/add/", {"phone": MONA}, 200)  # twice is still one request
        self.as_mona()
        self.assertEqual(self.post("/api/friends/add/", {"phone": AHMED}, 200).data["relation"], "friend")
        self.assertEqual(Friendship.objects.count(), 1)

    def test_decline_and_cancel(self):
        self.post("/api/friends/add/", {"phone": MONA}, 200)
        self.act(self.mona, "cancel")
        self.assertEqual(self.relation(MONA), "none")
        self.post("/api/friends/add/", {"phone": MONA}, 200)
        self.as_mona()
        self.act(self.ahmed, "decline")
        self.act(self.ahmed, "accept", 400)

    def test_not_myself(self):
        self.post("/api/friends/add/", {"phone": AHMED}, 400)

    def test_database_refuses_a_second_row_the_other_way(self):
        Friendship.objects.create(sender=self.ahmed, receiver=self.mona)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Friendship.objects.create(sender=self.mona, receiver=self.ahmed)

    def test_remove(self):
        self.make_friends()
        self.post("/api/money-requests/", {"phone": MONA, "amount": "50"})
        self.act(self.mona, "remove")
        self.act(self.mona, "remove", 400)
        self.assertEqual(self.relation(MONA), "none")
        self.assertEqual(MoneyRequest.objects.get().status, "cancelled")

    def test_needs_login(self):
        self.client.credentials()
        self.assertEqual(self.client.get("/api/friends/").status_code, 401)


class BlockTests(FriendsTestCase):
    def test_blocked_person_can_do_nothing_to_me(self):
        self.make_friends()
        self.wallet.cash_in(self.mona, Decimal("500"))
        self.act(self.mona, "block")
        self.assertEqual(self.client.get("/api/friends/").data["blocked"][0]["name"], "Mo•••• Ad••••")
        self.post("/api/friends/add/", {"phone": MONA}, 400)
        self.as_mona()
        self.assertEqual(self.client.get("/api/friends/").data["friends"], [])
        no = "You can't do this with this person."
        for url, data in [("/api/send/", {"receiver_phone": AHMED, "amount": "10"}),
                          ("/api/friends/add/", {"phone": AHMED}),
                          ("/api/money-requests/", {"phone": AHMED, "amount": "10"})]:
            self.assertEqual(self.post(url, data, 400).data["detail"], no)
        self.assertEqual(self.balance(self.mona), Decimal("495"))

    def test_unblock(self):
        self.act(self.mona, "block")
        self.act(self.mona, "block")  # twice is fine
        self.as_mona()
        self.act(self.ahmed, "unblock", 400)  # she can't unblock herself
        self.as_ahmed()
        self.act(self.mona, "unblock")
        self.assertEqual(self.relation(MONA), "none")
        self.post("/api/friends/add/", {"phone": MONA}, 200)


class FriendPageTests(FriendsTestCase):
    def test_only_what_is_between_us(self):
        self.wallet.send_money(self.ahmed, OMAR, Decimal("20"))
        self.wallet.send_money(self.ahmed, MONA, Decimal("100"))
        self.wallet.send_money(self.mona, AHMED, Decimal("30"))
        self.assertEqual(self.client.get(f"/api/friends/{self.mona.pk}/").status_code, 400)
        self.make_friends()
        response = self.client.get(f"/api/friends/{self.mona.pk}/")
        rows = response.data["transactions"]
        self.assertEqual([(row["amount"], row["is_received"]) for row in rows],
                         [("30.00", True), ("100.00", False)])
        self.assertNotIn("balance", response.content.decode())


class MoneyRequestTests(FriendsTestCase):
    def ask_ahmed(self, amount="240", expected_status=201):
        """Mona asks Ahmed. Ends logged in as Ahmed."""
        self.as_mona()
        data = self.post("/api/money-requests/",
                         {"phone": AHMED, "amount": amount, "note": "Dinner"}, expected_status).data
        self.as_ahmed()
        return data

    def pay(self, pk, pin="1234", expected_status=201):
        return self.post(f"/api/money-requests/{pk}/pay/", {"pin": pin}, expected_status).data

    def test_friends_only(self):
        self.ask_ahmed(expected_status=400)

    def test_pay_once(self):
        self.make_friends()
        asked = self.ask_ahmed()
        self.assertTrue(asked["is_mine"])
        row = self.client.get("/api/money-requests/").data["requests"][0]
        self.assertEqual((row["person"]["name"], row["is_mine"], row["note"]), ("Mona Adel", False, "Dinner"))
        self.assertEqual(self.pay(asked["id"], "0000", 400)["detail"], "Wrong PIN.")
        receipt = self.pay(asked["id"])
        self.assertEqual((receipt["amount"], receipt["fee"], receipt["balance"]), ("240.00", "2.40", "747.60"))
        self.pay(asked["id"], expected_status=400)
        self.assertEqual(self.balance(self.mona), Decimal("240"))
        request = MoneyRequest.objects.get()
        self.assertEqual((request.status, request.transaction.ref_id), ("paid", receipt["ref_id"]))

    def test_not_enough_money_leaves_it_waiting(self):
        self.make_friends()
        asked = self.ask_ahmed("5000")
        self.assertEqual(self.pay(asked["id"], expected_status=400)["detail"], "Not enough balance.")
        self.assertEqual(MoneyRequest.objects.get().status, "waiting")

    def test_only_the_right_person_can_act(self):
        self.make_friends()
        pk = self.ask_ahmed()["id"]
        self.post(f"/api/money-requests/{pk}/cancel/", {}, 400)  # Ahmed did not ask
        self.switch(OMAR, "1111")
        for action in ("pay", "decline", "cancel"):
            self.post(f"/api/money-requests/{pk}/{action}/", {"pin": "1111"}, 400)
        self.assertEqual(self.client.get("/api/money-requests/").data["requests"], [])
        self.as_mona()
        self.pay(pk, "4321", 400)  # she can't pay herself
        self.post(f"/api/money-requests/{pk}/cancel/", {}, 200)
        self.as_ahmed()
        self.pay(pk, expected_status=400)

    def test_decline(self):
        self.make_friends()
        pk = self.ask_ahmed()["id"]
        self.post(f"/api/money-requests/{pk}/decline/", {}, 200)
        self.pay(pk, expected_status=400)
        self.assertEqual(self.balance(self.ahmed), Decimal("990"))

    def test_bad_amount_and_long_note(self):
        self.make_friends()
        for data in ({"amount": "0"}, {"amount": "1e3x"}, {"amount": "5", "note": "x" * 61}):
            self.post("/api/money-requests/", {"phone": MONA, **data}, 400)
