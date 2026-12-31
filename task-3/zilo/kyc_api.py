"""
National ID endpoints for the customer, and the only way to read an ID photo.

Staff review the uploads in admin_api.py. The rules are in kyc.py.
"""

from django.http import FileResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.generics import GenericAPIView
from rest_framework.response import Response

from . import serializers as s
from .kyc import Kyc, submit_problem
from .models import KycSubmission
from .storage import CONTENT_TYPES
from .views import IDENTITY, WalletView, wallet

kyc = Kyc(wallet)


class KycStatusView(WalletView):
    """My National ID check"""

    tag = IDENTITY
    response_class = s.KycStatusSerializer

    def get(self, request):
        customer = self.get_customer()
        return Response(s.KycStatusSerializer({
            "kyc_status": customer.kyc_status,
            "kyc_deadline": customer.kyc_deadline,
            "kyc_paused": customer.is_paused,
            "kyc_review_note": customer.kyc_review_note,
            "wallet_access": customer.wallet_access,
            "can_submit": submit_problem(customer) is None,
            "submission": customer.kyc_submissions.first(),
        }).data)


class KycSubmitView(WalletView):
    """Upload my National ID

    Send it as multipart/form-data. PNG, JPEG or WEBP, 5 MB at most for each photo.
    """

    tag = IDENTITY
    serializer_class = s.KycSubmitSerializer
    response_class = {201: s.KycSubmissionSerializer}

    def post(self, request):
        data = self.read()
        submission = kyc.submit(self.get_customer(), **data)
        return Response(s.KycSubmissionSerializer(submission).data,
                        status=status.HTTP_201_CREATED)


class KycFileView(GenericAPIView):
    """One photo of an ID upload (the owner and staff only)"""

    tag = IDENTITY
    serializer_class = None

    def perform_content_negotiation(self, request, force=False):
        # the answer is an image, so "Accept: image/png" must not give a 406
        return super().perform_content_negotiation(request, force=True)

    @extend_schema(responses={(200, "image/*"): OpenApiTypes.BINARY})
    def get(self, request, pk, side):
        submission = KycSubmission.objects.select_related("customer").filter(pk=pk).first()
        if submission is None:
            raise NotFound("No ID upload with this id.")
        if submission.customer.user_id != request.user.pk and not request.user.is_staff:
            raise PermissionDenied("This photo is not yours.")
        image = {"front": submission.front_image, "back": submission.back_image}.get(side)
        if not image:
            raise NotFound("There is no such photo.")
        kind = image.name.rsplit(".", 1)[-1]
        response = FileResponse(
            image.open("rb"), content_type=CONTENT_TYPES[kind], filename=f"{side}.{kind}")
        response["Cache-Control"] = "private, no-store"
        response["Content-Security-Policy"] = "default-src 'none'; sandbox"
        return response
