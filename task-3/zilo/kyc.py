"""
National ID checks: upload, review, pause, and the notice the customer sees.

These methods lock the customer row and never lock Zilo afterwards,
so they can't deadlock with the money methods.
"""

from django.db import IntegrityError
from django.db import transaction as db
from django.utils import timezone

from .models import Customer, KycSubmission, VirtualCard

ID_TAKEN = "Another customer already uses this National ID."


def submit_problem(customer):
    """Why this customer can't upload an ID now, or None when they can."""
    if customer.kyc_status == Customer.PENDING:
        return "We are already checking your ID."
    if customer.kyc_status == Customer.APPROVED and not customer.kyc_paused:
        return "Your ID is already approved."
    return None


class Kyc:
    def __init__(self, wallet):
        self.wallet = wallet

    @db.atomic
    def submit(self, customer, national_id_number, full_legal_name, front_image, back_image=None):
        customer = self.wallet.lock_active(customer)
        problem = submit_problem(customer)
        if problem:
            raise ValueError(problem)
        # Somebody who uploads on day 6 is not paused while staff check. Only the first
        # upload does this, so repeated bad uploads can't extend the time for ever.
        if customer.is_in_grace and not customer.kyc_submissions.exists():
            customer.kyc_deadline = timezone.now() + Customer.KYC_DAYS
        submission = KycSubmission.objects.create(
            customer=customer, national_id_number=national_id_number,
            full_legal_name=full_legal_name, front_image=front_image,
            back_image=back_image or "")
        customer.kyc_status = Customer.PENDING
        customer.kyc_review_note = ""
        customer.save(update_fields=["kyc_status", "kyc_review_note", "kyc_deadline"])
        return submission

    @db.atomic
    def review(self, staff, submission, is_approved, note=""):
        customer = self.wallet.lock(submission.customer)
        submission = KycSubmission.objects.select_for_update().get(pk=submission.pk)
        if submission.status != KycSubmission.PENDING:
            raise ValueError("This ID was already reviewed.")
        if is_approved:
            approved = KycSubmission.objects.filter(status=KycSubmission.APPROVED)
            if (approved.filter(national_id_number=submission.national_id_number)
                    .exclude(customer=customer).exists()):
                raise ValueError(ID_TAKEN)
            approved.filter(customer=customer).update(status=KycSubmission.REPLACED)
        submission.status = KycSubmission.APPROVED if is_approved else KycSubmission.REJECTED
        submission.reviewer = staff
        submission.reviewed_at = timezone.now()
        submission.review_note = note
        self.save_review(submission)
        customer.kyc_status = Customer.APPROVED if is_approved else Customer.REJECTED
        customer.kyc_review_note = "" if is_approved else note
        customer.save(update_fields=["kyc_status", "kyc_review_note"])
        submission.customer = customer
        return submission

    def save_review(self, submission):
        """Two staff can approve the same ID number for two customers at the same moment.

        Both pass the check in review(). The database refuses the second one.
        """
        try:
            with db.atomic():  # a savepoint, so the outer transaction survives the error
                submission.save(update_fields=["status", "reviewer", "reviewed_at", "review_note"])
        except IntegrityError as error:
            if error.__cause__.diag.constraint_name != "one_approved_kyc_per_national_id":
                raise
            raise ValueError(ID_TAKEN) from error

    @db.atomic
    def pause(self, customer, is_paused):
        customer = self.wallet.lock(customer)
        customer.kyc_paused = is_paused
        customer.save(update_fields=["kyc_paused"])
        return customer


def notice(notice_id, level, title, text, action, short_title=None, short_text=None):
    """One notice. Phones show the short texts, which differ only in the grace period."""
    return {
        "id": notice_id, "level": level, "title": title, "text": text,
        "short_title": short_title or title, "short_text": short_text or text,
        "actions": [action],
    }


def notifications(customer):
    """A list with 0 or 1 notice. The first matching case below wins."""
    status = customer.kyc_status
    if status == Customer.APPROVED and not customer.kyc_paused:
        return []

    has_card = customer.cards.filter(
        status__in=VirtualCard.LIVE_STATUSES, expires_at__gt=timezone.now()).exists()
    if has_card:
        can_open = "withdraw, receive money, and use your existing card until it expires"
        can_open_short = "withdraw, receive, and use your existing card until it expires"
    else:
        can_open = can_open_short = "withdraw and receive money"
    action = "view_status" if status == Customer.PENDING else "upload_id"
    paused = notice("account_paused", "warning", "Your account is paused",
                    f"You can only {can_open}. Other services stay locked until we approve "
                    "your National ID.", action)
    if customer.kyc_paused:
        return [paused]

    in_grace = customer.is_in_grace
    if in_grace:
        deadline = timezone.localtime(customer.kyc_deadline)
        date = f"{deadline.day} {deadline:%B %Y}"
        short_date = f"{deadline.day} {deadline:%b %Y}"

    if status == Customer.PENDING:
        title = "We are checking your National ID"
        if in_grace:
            return [notice("kyc_pending", "info", title,
                           "Usually within 24 hours. You can use all services while we check it.",
                           action, "We are checking your ID", "Usually within 24 hours.")]
        return [notice("kyc_pending", "info", title,
                       f"Usually within 24 hours. Until then, you can {can_open}.", action)]

    if status == Customer.REJECTED:
        title = "Your National ID was rejected"
        note = customer.kyc_review_note
        if not note.endswith("."):
            note += "."
        if in_grace:
            return [notice("kyc_rejected", "error", title,
                           f"{note} Upload it again by {date} to keep all services.", action,
                           short_text=f"Upload it again by {short_date}.")]
        return [notice("kyc_rejected", "error", title,
                       f"{note} Upload it again. Until we approve it, you can {can_open}.",
                       action)]

    if in_grace:
        return [notice("kyc_upload", "warning", f"Upload your National ID by {date}",
                       f"After that, you can only {can_open}.", action,
                       f"Upload your ID by {short_date}",
                       f"After that, you can only {can_open_short}.")]
    if customer.kyc_deadline is not None:  # the deadline passed
        return [paused]
    return [notice("kyc_upload", "warning", "Verify your identity",
                   "Upload your National ID to use all services. Until we approve it, you can "
                   f"{can_open}.", action)]
