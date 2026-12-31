from django.urls import include, path
from dynamic_rest.routers import DynamicRouter

from . import admin_api, kyc_api, simulator_api, views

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
    path("deposits/", views.DepositsView.as_view()),
    path("cash-out/", views.CashOutView.as_view()),
    path("send/", views.SendMoneyView.as_view()),
    path("recharge/", views.RechargeView.as_view()),
    path("tuition/", views.TuitionView.as_view()),
    path("check-bill/", views.CheckBillView.as_view()),
    path("pay-bill/", views.PayBillView.as_view()),
    path("zilo/profit/", views.ProfitView.as_view()),
    # 24-hour card
    path("card/", views.MyCardView.as_view()),
    path("card/reveal/", views.RevealCardView.as_view()),
    path("card/freeze/", views.FreezeCardView.as_view()),
    path("card/unfreeze/", views.UnfreezeCardView.as_view()),
    path("card/end/", views.EndCardView.as_view()),
    path("card/test-purchase/", views.TestPurchaseView.as_view()),
    # friends
    path("people/lookup/", views.LookupView.as_view()),
    path("people/contacts/", views.ContactsView.as_view()),
    path("friends/", views.FriendListsView.as_view()),
    path("friends/add/", views.AddFriendView.as_view()),
    path("friends/<int:pk>/", views.FriendPageView.as_view()),
    path("friends/<int:pk>/accept/", views.FriendActionView.as_view(action="accept")),
    path("friends/<int:pk>/decline/", views.FriendActionView.as_view(action="decline")),
    path("friends/<int:pk>/cancel/", views.FriendActionView.as_view(action="cancel")),
    path("friends/<int:pk>/remove/", views.FriendActionView.as_view(action="remove")),
    path("friends/<int:pk>/block/", views.FriendActionView.as_view(action="block")),
    path("friends/<int:pk>/unblock/", views.FriendActionView.as_view(action="unblock")),
    path("money-requests/", views.MoneyRequestsView.as_view()),
    path("money-requests/<int:pk>/pay/", views.PayMoneyRequestView.as_view()),
    path("money-requests/<int:pk>/decline/",
         views.CloseMoneyRequestView.as_view(action="decline_request")),
    path("money-requests/<int:pk>/cancel/",
         views.CloseMoneyRequestView.as_view(action="cancel_request")),
    # National ID, see kyc_api.py
    path("kyc/", kyc_api.KycStatusView.as_view()),
    path("kyc/submissions/", kyc_api.KycSubmitView.as_view()),
    path("kyc/submissions/<int:pk>/file/<str:side>/", kyc_api.KycFileView.as_view()),
    # pretend ATM, bank and phone, see simulator_api.py
    path("simulator/atm/status/", simulator_api.AtmStatusView.as_view()),
    path("simulator/atm/request-otp/", simulator_api.AtmCodeView.as_view()),
    path("simulator/atm/withdraw/", simulator_api.AtmWithdrawView.as_view()),
    path("simulator/deposit/", simulator_api.AtmDepositView.as_view()),
    path("simulator/bank/config/", simulator_api.BankConfigView.as_view()),
    path("simulator/bank/deposits/", simulator_api.BankDepositsView.as_view()),
    path("simulator/bank/deposits/<int:pk>/approve/", simulator_api.BankApproveView.as_view()),
    path("simulator/bank/deposits/<int:pk>/decline/", simulator_api.BankDeclineView.as_view()),
    path("simulator/sms/", simulator_api.SmsInboxView.as_view()),
    path("simulator/sms/<int:pk>/read/", simulator_api.SmsReadView.as_view()),
    path("simulator/sms/read-all/", simulator_api.SmsReadAllView.as_view()),
    # custom admin panel (trial-website/admin), see admin_api.py
    path("staff/login/", admin_api.StaffLoginView.as_view()),
    path("staff/logout/", admin_api.StaffLogoutView.as_view()),
    path("staff/stats/", admin_api.StatsView.as_view()),
    path("staff/customers/<int:pk>/active/", admin_api.CustomerActiveView.as_view()),
    path("staff/customers/<int:pk>/kyc-pause/", admin_api.KycPauseView.as_view()),
    path("staff/kyc/", admin_api.KycListView.as_view()),
    path("staff/kyc/<int:pk>/review/", admin_api.KycReviewView.as_view()),
    path("staff/atm-pool/", admin_api.AtmPoolView.as_view()),
    path("staff/atm-pool/fund/", admin_api.AtmFundView.as_view()),
    path("", include(router.urls)),
]
