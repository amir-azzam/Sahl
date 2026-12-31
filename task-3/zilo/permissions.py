from rest_framework.permissions import SAFE_METHODS, BasePermission


class IsCustomer(BasePermission):
    """Logged in with a token that belongs to an active customer."""

    message = "Log in as a customer first (POST /api/login/)."

    def has_permission(self, request, view):
        customer = getattr(request.user, "customer", None)
        return customer is not None and customer.is_active


class IsCustomerNotStaff(IsCustomer):
    """For SMS messages: they hold codes, which staff must not read."""

    def has_permission(self, request, view):
        return super().has_permission(request, view) and not request.user.is_staff


class IsStaffOrReadOnly(BasePermission):
    """Anyone can read. Only staff (Zilo admins) can create, edit or delete."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_staff)
