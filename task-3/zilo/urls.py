from django.urls import include, path
from dynamic_rest.routers import DynamicRouter

from . import admin_api, views

# dynamic-rest list endpoints: /api/customers/, /api/transactions/, ...
router = DynamicRouter()
# Swagger shows them in this order (SORT_OPERATIONS is off in settings.py)
router.register("customers", views.CustomerViewSet)
router.register("transactions", views.TransactionViewSet)
router.register("bill-payments", views.BillPaymentViewSet)
router.register("tuition-payments", views.TuitionPaymentViewSet)
router.register("mobile-recharges", views.MobileRechargeViewSet)
router.register("companies", views.CompanyViewSet)
router.register("institutions", views.InstitutionViewSet)
router.register("bills", views.BillViewSet)

# action endpoints: one per action in the main.py menus
urlpatterns = [
    path("register/", views.RegisterView.as_view()),
    path("login/", views.LoginView.as_view()),
    path("logout/", views.LogoutView.as_view()),
    path("me/", views.MeView.as_view()),
    path("me/pin/", views.ChangePinView.as_view()),
    path("me/delete/", views.DeleteAccountView.as_view()),
    path("me/history/", views.HistoryView.as_view()),
    path("cash-in/", views.CashInView.as_view()),
    path("cash-out/", views.CashOutView.as_view()),
    path("send/", views.SendMoneyView.as_view()),
    path("recharge/", views.RechargeView.as_view()),
    path("tuition/", views.TuitionView.as_view()),
    path("check-bill/", views.CheckBillView.as_view()),
    path("pay-bill/", views.PayBillView.as_view()),
    path("zilo/profit/", views.ProfitView.as_view()),
    # custom admin panel (trial-website/admin), see admin_api.py
    path("staff/login/", admin_api.StaffLoginView.as_view()),
    path("staff/logout/", admin_api.StaffLogoutView.as_view()),
    path("staff/stats/", admin_api.StatsView.as_view()),
    path("staff/customers/<int:pk>/active/", admin_api.CustomerActiveView.as_view()),
    path("", include(router.urls)),
]
