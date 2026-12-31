"""Data only, because PostgreSQL can refuse schema and data changes in one transaction."""

from datetime import timedelta

from django.db import migrations
from django.utils import timezone


def forward(apps, schema_editor):
    Account = apps.get_model("zilo", "Account")
    Customer = apps.get_model("zilo", "Customer")
    for name in ("Zilo", "Sahl ATM Pool"):
        if not Account.objects.filter(name=name, customer__isnull=True).exists():
            Account.objects.create(name=name)
    # customers from before eKYC keep the full wallet for 7 days
    Customer.objects.filter(kyc_status="unverified").update(
        kyc_deadline=timezone.now() + timedelta(days=7))
    apps.get_model("zilo", "SimulatorConfig").objects.get_or_create(pk=1)


class Migration(migrations.Migration):

    dependencies = [("zilo", "0004_sahl_phase_2")]

    operations = [migrations.RunPython(forward, migrations.RunPython.noop)]
