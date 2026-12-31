"""Closes every 24-hour card that ran out and gives the unspent money back.

The API does this by itself the next time the customer opens the app.
This command does it for everybody at once:  python manage.py end_cards
"""

from django.core.management.base import BaseCommand
from django.utils import timezone

from zilo.models import VirtualCard
from zilo.wallet import Wallet


class Command(BaseCommand):
    help = "Close 24-hour cards that ran out and return the unspent money."

    def handle(self, *args, **options):
        wallet = Wallet()
        cards = VirtualCard.objects.filter(
            status__in=VirtualCard.LIVE_STATUSES, expires_at__lte=timezone.now(),
        ).select_related("customer")
        closed = sum(wallet.close_expired_card(card.customer) for card in cards)
        self.stdout.write(f"Closed {closed} card(s).")
