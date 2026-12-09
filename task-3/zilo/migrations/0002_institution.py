# Schools and colleges get their own table (Institution).
#
# Tuition payments used to store the school as text (institution_type +
# institution_name). Now they point to an Institution row. Old payments are
# kept: step 3 creates one Institution per old name and links the payment to it.

from django.db import migrations, models
import django.db.models.deletion


def copy_names_to_institutions(apps, schema_editor):
    Institution = apps.get_model("zilo", "Institution")
    TuitionPayment = apps.get_model("zilo", "TuitionPayment")
    for payment in TuitionPayment.objects.all():
        institution, _ = Institution.objects.get_or_create(
            name=payment.institution_name, defaults={"kind": payment.institution_type})
        payment.institution = institution
        payment.save(update_fields=["institution"])


def copy_institutions_to_names(apps, schema_editor):
    TuitionPayment = apps.get_model("zilo", "TuitionPayment")
    for payment in TuitionPayment.objects.select_related("institution"):
        payment.institution_name = payment.institution.name
        payment.institution_type = payment.institution.kind
        payment.save(update_fields=["institution_name", "institution_type"])


class Migration(migrations.Migration):

    dependencies = [
        ("zilo", "0001_initial"),
    ]

    operations = [
        # 1. the new table
        migrations.CreateModel(
            name="Institution",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=100, unique=True)),
                ("kind", models.CharField(choices=[("School", "School"), ("College", "College")], max_length=10)),
            ],
            options={"ordering": ["name"]},
        ),
        # 2. the link, empty for now
        migrations.AddField(
            model_name="tuitionpayment",
            name="institution",
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT,
                                    related_name="payments", to="zilo.institution"),
        ),
        # 3. fill the link from the old text columns
        migrations.RunPython(copy_names_to_institutions, copy_institutions_to_names),
        # 4. the link is now required, and the old text columns go
        migrations.AlterField(
            model_name="tuitionpayment",
            name="institution",
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT,
                                    related_name="payments", to="zilo.institution"),
        ),
        migrations.RemoveField(model_name="tuitionpayment", name="institution_name"),
        migrations.RemoveField(model_name="tuitionpayment", name="institution_type"),
    ]
