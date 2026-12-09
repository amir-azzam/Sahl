"""
Django admin: the Zilo admin's website at /admin/.

Log in with a staff user (python manage.py createsuperuser).
- Companies, schools/colleges and bills can be added, edited and deleted.
- Customers can be viewed, searched and filtered. Balances are read-only,
  because money must only move through the Wallet (with a transaction record).
- Transactions are a money record, so they are read-only.
"""

from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User

from .models import (Account, Bill, BillPayment, Company, Customer, Institution,
                     MobileRecharge, TuitionPayment, Transaction)


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Account)
class ZiloAccountAdmin(ReadOnlyAdmin):
    """Only Zilo's own account (accounts that are not customers). Its balance is the profit."""

    list_display = ["name", "balance"]

    def get_queryset(self, request):
        return super().get_queryset(request).filter(customer__isnull=True)


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ["name", "phone", "balance", "credit", "is_active"]
    list_filter = ["is_active"]
    search_fields = ["name", "phone"]
    ordering = ["name"]
    fields = ["name", "phone", "balance", "credit", "is_active", "user"]
    readonly_fields = ["phone", "balance", "credit", "user"]

    def has_add_permission(self, request):
        return False  # customers sign up through the API (POST /api/register/)

    def has_delete_permission(self, request, obj=None):
        return False  # untick is_active instead (soft delete)

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        # the login user has its own is_active switch: keep both the same,
        # otherwise a reactivated customer still can't use their token
        if obj.user.is_active != obj.is_active:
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
    search_fields = ["ref_id", "customer__phone", "customer__name", "details"]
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
