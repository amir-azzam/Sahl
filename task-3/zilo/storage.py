"""
ID photos: where they are saved and which files are accepted.

The photos stay outside STATIC and MEDIA, so no web address leads to them.
Only kyc_api.py can send one, after it checks who asks.
"""

import os
import uuid

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible
from rest_framework import serializers

MAX_IMAGE_BYTES = 5 * 1024 * 1024
CONTENT_TYPES = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}


def image_kind(head):
    """The real type from the first 12 bytes. The file name and Content-Type can lie."""
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return None


def kyc_file_path(submission, filename):
    return f"{submission.customer_id}/{uuid.uuid4().hex}.{filename.rsplit('.', 1)[-1]}"


@deconstructible
class PrivateKycStorage(FileSystemStorage):
    """Reads PRIVATE_KYC_ROOT each time, so tests can use a temporary folder."""

    def __init__(self):
        super().__init__(file_permissions_mode=0o600, directory_permissions_mode=0o700)

    @property
    def base_location(self):
        return settings.PRIVATE_KYC_ROOT

    @property
    def location(self):
        return os.path.abspath(self.base_location)

    def url(self, name):
        raise ValueError("ID photos have no public address.")


class IdImageField(serializers.FileField):
    """A photo of at most 5 MB that really is a PNG, JPEG or WEBP."""

    def to_internal_value(self, data):
        upload = super().to_internal_value(data)
        if upload.size > MAX_IMAGE_BYTES:
            raise serializers.ValidationError("The photo must be 5 MB or smaller.")
        kind = image_kind(upload.read(12))
        upload.seek(0)
        if kind is None:
            raise serializers.ValidationError("Use a PNG, JPEG or WEBP photo.")
        upload.name = f"id.{kind}"  # the customer's file name never reaches the disk
        return upload
