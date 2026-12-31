"""
Django admin: the Sahl admin's website at /admin/.

Log in with a staff user (python manage.py createsuperuser).
- Companies, schools/colleges and bills can be added, edited and deleted.
- Customers can be viewed, searched and filtered. Balances are read-only,
  because money must only move through the Wallet (with a transaction record).
- Transactions are a money record, so they are read-only.
- ATM movements, ID uploads and deposit requests are look only.
  SMS messages and ATM codes are not here: staff must not read codes.
"""

from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User
from django.db import transaction

from .models import (Account, AtmMovement, Bill, BillPayment, Block, CardPurchase, Company,
                     Customer, DepositRequest, Friendship, Institution, KycSubmission,
                     MobileRecharge, MoneyRequest, TuitionPayment, Transaction, VirtualCard)


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Account)
class ZiloAccountAdmin(ReadOnlyAdmin):
    """The accounts that are not customers: Sahl's profit and the cash in the Sahl ATM."""

    list_display = ["name", "balance"]

    def get_queryset(self, request):
        return super().get_queryset(request).filter(customer__isnull=True)


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ["name", "phone", "balance", "credit", "is_active", "kyc_status"]
    list_filter = ["is_active", "kyc_status"]
    search_fields = ["name", "phone"]
    ordering = ["name"]
    fields = ["name", "phone", "balance", "credit", "is_active", "kyc_status", "kyc_deadline",
              "kyc_paused", "user"]
    # money moves only through the Wallet, and the ID fields only through Kyc (the admin panel)
    readonly_fields = ["phone", "balance", "credit", "kyc_status", "kyc_deadline", "kyc_paused",
                       "user"]

    def has_add_permission(self, request):
        return False  # customers sign up through the API (POST /api/register/)

    def has_delete_permission(self, request, obj=None):
        return False  # untick is_active instead (soft delete)

    def save_model(self, request, obj, form, change):
        # Only the edited columns: a full save would write back the balance and the pause as
        # they were when obj was read. Adding is off, so this is always a change.
        with transaction.atomic():
            # A customer is two rows. Lock both with the query of Wallet.lock first, so the
            # save below can't take them in the other order and deadlock with a money method.
            Customer.objects.select_for_update().get(pk=obj.pk)
            if form.changed_data:
                obj.save(update_fields=form.changed_data)
            # the login user has its own is_active switch: keep both the same,
            # otherwise a reactivated customer still can't use their token
            if "is_active" in form.changed_data:
                obj.user.is_active = obj.is_active
                obj.user.save(update_fields=["is_active"])


# Django's own Users page, plus one change: if this user is a customer,
# ticking/unticking Active also updates the customer (same two switches as above)
admin.site.unregister(User)


@admin.register(User)
class ZiloUserAdmin(UserAdmin):
    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        customer = Customer.objects.filter(user=obj).first()
        if customer and customer.is_active != obj.is_active:
            customer.is_active = obj.is_active
            customer.save(update_fields=["is_active"])


@admin.register(Company)
class CompanyAdmin(admin.ModelAdmin):
    list_display = ["name", "category", "id_label", "uses_phone"]
    list_filter = ["category", "uses_phone"]
    search_fields = ["name"]


@admin.register(Institution)
class InstitutionAdmin(admin.ModelAdmin):
    list_display = ["name", "kind"]
    list_filter = ["kind"]
    search_fields = ["name"]


@admin.register(Bill)
class BillAdmin(admin.ModelAdmin):
    list_display = ["company", "bill_id", "amount", "is_paid"]
    list_filter = ["is_paid", "company"]
    search_fields = ["bill_id", "company__name"]
    list_editable = ["is_paid"]


class TransactionAdmin(ReadOnlyAdmin):
    list_display = ["ref_id", "time", "kind", "customer", "receiver", "amount", "fee", "details"]
    list_filter = ["kind", "time"]
    search_fields = ["customer__phone", "receiver__phone"]
    date_hierarchy = "time"
    list_select_related = ["customer", "receiver"]


admin.site.register(Transaction, TransactionAdmin)


@admin.register(BillPayment)
class BillPaymentAdmin(TransactionAdmin):
    list_display = ["ref_id", "time", "customer", "company", "bill_id", "amount", "fee"]
    list_filter = ["company", "time"]


@admin.register(TuitionPayment)
class TuitionPaymentAdmin(TransactionAdmin):
    list_display = ["ref_id", "time", "customer", "institution", "student_id", "amount", "fee"]
    list_filter = ["institution__kind", "institution", "time"]


@admin.register(MobileRecharge)
class MobileRechargeAdmin(TransactionAdmin):
    list_display = ["ref_id", "time", "customer", "amount", "credit_added", "fee"]
    list_filter = ["time"]


@admin.register(VirtualCard)
class VirtualCardAdmin(ReadOnlyAdmin):
    """Only the last 4 digits. The full number is for the customer."""

    list_display = ["last4", "customer", "status", "limit", "spent", "returned", "expires_at"]
    list_filter = ["status"]
    search_fields = ["customer__phone", "customer__name"]
    exclude = ["number"]
    list_select_related = ["customer"]


@admin.register(CardPurchase)
class CardPurchaseAdmin(ReadOnlyAdmin):
    list_display = ["time", "shop", "amount", "card"]
    list_select_related = ["card__customer"]


@admin.register(Friendship)
class FriendshipAdmin(ReadOnlyAdmin):
    list_display = ["sender", "receiver", "status", "created_at"]
    list_filter = ["status"]


@admin.register(Block)
class BlockAdmin(ReadOnlyAdmin):
    list_display = ["blocker", "blocked", "created_at"]


@admin.register(MoneyRequest)
class MoneyRequestAdmin(ReadOnlyAdmin):
    list_display = ["requester", "payer", "amount", "status", "time"]
    list_filter = ["status"]


@admin.register(AtmMovement)
class AtmMovementAdmin(ReadOnlyAdmin):
    list_display = ["time", "kind", "amount", "balance_after", "staff", "transaction"]
    list_filter = ["kind"]
    list_select_related = ["staff", "transaction"]


@admin.register(KycSubmission)
class KycSubmissionAdmin(ReadOnlyAdmin):
    """No photos and only the last 4 digits. Staff review uploads in the admin panel."""

    list_display = ["customer", "status", "id_ending", "reviewer", "created_at", "reviewed_at"]
    list_filter = ["status"]
    search_fields = ["customer__phone", "customer__name"]
    fields = ["customer", "full_legal_name", "id_ending", "status", "reviewer", "review_note",
              "created_at", "reviewed_at"]
    readonly_fields = ["id_ending"]
    list_select_related = ["customer", "reviewer"]

    @admin.display(description="ID ends with")
    def id_ending(self, submission):
        return submission.national_id_last4


@admin.register(DepositRequest)
class DepositRequestAdmin(ReadOnlyAdmin):
    list_display = ["customer", "amount", "fee", "net_amount", "status", "created_at",
                    "decided_at"]
    list_filter = ["status"]
    search_fields = ["customer__phone", "customer__name"]
    list_select_related = ["customer"]
