"""
Friends: friend requests, blocking and asking a friend for money.

Same idea as wallet.py: the views only read the request and call these methods.
Every change locks Zilo's row first, like the Wallet, so nothing happens twice.

What a customer may see about another customer:
    friend, or somebody who sent me a request -> full name
    everybody else                            -> part of the name ("Ka•••• Fa••••")
    balance                                   -> never
"""

from django.db import transaction as db
from django.db.models import Q
from django.utils import timezone

from .models import Block, Customer, Friendship, MoneyRequest, Transaction
from .wallet import BLOCKED_MESSAGE, NO_ACCOUNT

NONE, FRIEND, SENT, RECEIVED, BLOCKED = "none", "friend", "sent", "received", "blocked"


def mask_name(name):
    return " ".join(word[:2] + "••••" for word in name.split())


class Friends:
    def __init__(self, wallet):
        self.wallet = wallet

    # ---------- helpers ----------

    def between(self, me, other):
        """The one friendship row of two people, in either direction."""
        return Friendship.objects.filter(
            Q(sender=me, receiver=other) | Q(sender=other, receiver=me))

    def relations(self, me):
        """{person id: (relation, since)} for everybody I have something with."""
        found = {}
        for row in Friendship.objects.filter(Q(sender=me) | Q(receiver=me)):
            i_sent = row.sender_id == me.pk
            other_id = row.receiver_id if i_sent else row.sender_id
            if row.status == Friendship.ACCEPTED:
                found[other_id] = (FRIEND, row.accepted_at)
            else:
                found[other_id] = (SENT if i_sent else RECEIVED, None)
        for blocked_id in Block.objects.filter(blocker=me).values_list("blocked_id", flat=True):
            found[blocked_id] = (BLOCKED, None)
        return found

    def person(self, customer, relations):
        relation, since = relations.get(customer.pk, (NONE, None))
        sees_name = relation in (FRIEND, RECEIVED)
        return {
            "id": customer.pk,
            "name": customer.name if sees_name else mask_name(customer.name),
            "phone": customer.phone,
            "relation": relation,
            "since": since,
        }

    def get_person(self, me, person_id):
        customer = Customer.objects.filter(pk=person_id, is_active=True).exclude(pk=me.pk).first()
        if customer is None:
            raise ValueError("This person was not found.")
        return customer

    def find_other(self, me, phone):
        if phone == me.phone:
            raise ValueError("This is your own number.")
        return self.wallet.find_customer(phone)

    def check_not_blocked(self, me, other):
        if Block.objects.filter(blocker=other, blocked=me).exists():
            raise ValueError(BLOCKED_MESSAGE)

    def close_open_requests(self, me, other):
        """People who are not friends any more can't have a money request waiting."""
        MoneyRequest.objects.filter(
            Q(requester=me, payer=other) | Q(requester=other, payer=me),
            status=MoneyRequest.WAITING,
        ).update(status=MoneyRequest.CANCELLED)

    # ---------- finding people ----------

    def lookup(self, me, phone):
        return self.person(self.find_other(me, phone), self.relations(me))

    def match_contacts(self, me, phones):
        """Which numbers have a wallet. No names: the phone already knows them."""
        blocked_me = Block.objects.filter(blocked=me).values("blocker_id")
        customers = (Customer.objects.filter(phone__in=set(phones), is_active=True)
                     .exclude(pk=me.pk).exclude(pk__in=blocked_me))
        relations = self.relations(me)
        return [self.person(customer, relations) for customer in customers]

    # ---------- friend lists ----------

    def lists(self, me):
        relations = self.relations(me)
        people = [self.person(customer, relations)
                  for customer in Customer.objects.filter(pk__in=relations, is_active=True)
                  .order_by("name", "pk")]
        groups = {"friends": FRIEND, "received": RECEIVED, "sent": SENT, "blocked": BLOCKED}
        return {group: [person for person in people if person["relation"] == relation]
                for group, relation in groups.items()}

    def page(self, me, person_id):
        """Everything between me and one friend, newest first."""
        other = self.get_person(me, person_id)
        relations = self.relations(me)
        person = self.person(other, relations)
        if person["relation"] != FRIEND:
            raise ValueError("You are not friends with this person.")
        payments = list(Transaction.objects.filter(
            Q(customer=me, receiver=other) | Q(customer=other, receiver=me)).order_by("-id"))
        for payment in payments:
            payment.is_received = payment.receiver_id == me.pk
        requests = [row for row in self.money_requests(me) if row["person"]["id"] == other.pk]
        return {"person": person, "transactions": payments, "requests": requests}

    # ---------- friend requests ----------

    @db.atomic
    def add(self, me, phone):
        self.wallet.get_zilo(lock=True)
        other = self.find_other(me, phone)
        self.check_not_blocked(me, other)
        relation, _ = self.relations(me).get(other.pk, (NONE, None))
        if relation == BLOCKED:
            raise ValueError("You blocked this person. Unblock them first.")
        if relation == NONE:
            Friendship.objects.create(sender=me, receiver=other)
        elif relation == RECEIVED:  # they already asked me, so now both said yes
            self.accept(me, other.pk)
        return self.person(other, self.relations(me))

    @db.atomic
    def accept(self, me, person_id):
        self.wallet.get_zilo(lock=True)
        other = self.get_person(me, person_id)
        changed = Friendship.objects.filter(
            sender=other, receiver=me, status=Friendship.PENDING,
        ).update(status=Friendship.ACCEPTED, accepted_at=timezone.now())
        if not changed:
            raise ValueError("There is no request from this person.")
        return f"You and {other.name} are friends now."

    def decline(self, me, person_id):
        return self.delete_request(sender_id=person_id, receiver_id=me.pk, message="Request declined.")

    def cancel(self, me, person_id):
        return self.delete_request(sender_id=me.pk, receiver_id=person_id, message="Request cancelled.")

    @db.atomic
    def delete_request(self, sender_id, receiver_id, message):
        self.wallet.get_zilo(lock=True)
        deleted, _ = Friendship.objects.filter(
            sender_id=sender_id, receiver_id=receiver_id, status=Friendship.PENDING).delete()
        if not deleted:
            raise ValueError("This request is not open any more.")
        return message

    @db.atomic
    def remove(self, me, person_id):
        self.wallet.get_zilo(lock=True)
        other = self.get_person(me, person_id)
        deleted, _ = self.between(me, other).filter(status=Friendship.ACCEPTED).delete()
        if not deleted:
            raise ValueError("You are not friends with this person.")
        self.close_open_requests(me, other)
        return "Friend removed."

    @db.atomic
    def block(self, me, person_id):
        self.wallet.get_zilo(lock=True)
        other = self.get_person(me, person_id)
        Block.objects.get_or_create(blocker=me, blocked=other)
        self.between(me, other).delete()
        self.close_open_requests(me, other)
        return "Person blocked."

    @db.atomic
    def unblock(self, me, person_id):
        self.wallet.get_zilo(lock=True)
        deleted, _ = Block.objects.filter(blocker=me, blocked_id=person_id).delete()
        if not deleted:
            raise ValueError("You did not block this person.")
        return "Person unblocked."

    # ---------- asking for money ----------

    def money_requests(self, me):
        rows = (MoneyRequest.objects.filter(Q(requester=me) | Q(payer=me))
                .filter(requester__is_active=True, payer__is_active=True)
                .select_related("requester", "payer"))
        relations = self.relations(me)
        return [self.request_row(me, row, relations) for row in rows]

    def request_row(self, me, row, relations):
        is_mine = row.requester_id == me.pk
        return {
            "id": row.pk,
            "person": self.person(row.payer if is_mine else row.requester, relations),
            "is_mine": is_mine,
            "amount": row.amount,
            "note": row.note,
            "status": row.status,
            "time": row.time,
        }

    @db.atomic
    def ask_money(self, me, phone, amount, note):
        self.wallet.get_zilo(lock=True)
        # Lock both people, lowest id first, so staff can't turn one off before the row is saved.
        # A turned off payer is locked too: staff may turn them on again while this runs.
        payer = Customer.objects.filter(phone=phone).exclude(pk=me.pk).first()
        people = sorted(filter(None, [me, payer]), key=lambda person: person.pk)
        locked = {person.pk: self.wallet.lock(person) for person in people}
        me = locked[me.pk]
        if not me.is_active:
            raise ValueError(NO_ACCOUNT)
        self.wallet.check_full_access(me)
        if phone == me.phone:
            raise ValueError("This is your own number.")
        other = locked[payer.pk] if payer else None  # only the locked row, never a second search
        if other is None or not other.is_active or other.phone != phone:
            raise ValueError(NO_ACCOUNT)
        self.check_not_blocked(me, other)
        relations = self.relations(me)
        if relations.get(other.pk, (NONE, None))[0] != FRIEND:
            raise ValueError("You can only ask your friends for money.")
        row = MoneyRequest.objects.create(requester=me, payer=other, amount=amount, note=note.strip())
        return self.request_row(me, row, relations)

    @db.atomic
    def pay_request(self, me, request_id, pin):
        """Pays with the normal send_money. Both are saved together, or neither."""
        self.wallet.check_pin(me, pin)
        self.wallet.get_zilo(lock=True)
        row = MoneyRequest.objects.select_related("requester").filter(
            pk=request_id, payer=me, status=MoneyRequest.WAITING).first()
        if row is None:
            raise ValueError("This request is not open any more.")
        receipt = self.wallet.send_money(me, row.requester.phone, row.amount)
        row.status = MoneyRequest.PAID
        row.transaction = receipt
        row.save(update_fields=["status", "transaction"])
        return receipt

    def decline_request(self, me, request_id):
        return self.close_request(MoneyRequest.DECLINED, "Request declined.", pk=request_id, payer=me)

    def cancel_request(self, me, request_id):
        return self.close_request(MoneyRequest.CANCELLED, "Request cancelled.", pk=request_id, requester=me)

    @db.atomic
    def close_request(self, new_status, message, **which):
        self.wallet.get_zilo(lock=True)
        changed = MoneyRequest.objects.filter(
            status=MoneyRequest.WAITING, **which).update(status=new_status)
        if not changed:
            raise ValueError("This request is not open any more.")
        return message
