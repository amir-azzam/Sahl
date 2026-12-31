"""
python manage.py seed           fills an empty database with demo data
python manage.py seed --reset   deletes all wallet data first, then fills it again

Creates:
- staff user admin / admin123 (for /admin/ and staff-only endpoints)
- the profit account, the 5 companies from main.py, 6 schools and colleges
- 30 customers. Ahmed 1234, Mona 4321, Omar 1111. Everyone else's PIN
  is the last 4 digits of their phone number.
- bills, and a mix of transactions made through the Wallet (so every fee and
  balance is correct), spread over the last 120 days
- Omar is soft-deleted at the end, like in the SQL task
- 50,000 EGP in the Sahl ATM pool and a few ATM deposits
- everyone's National ID is approved, except 5 who show the other states:
    Sara Mahmoud     in the 7 days
    Youssef Ibrahim  being checked (a generated photo)
    Nour El-Din      rejected
    Hana Mostafa     past the deadline
    Karim Fathy      paused by staff
- 2 bank deposits that wait and 1 declined, with auto-accept on
All people and ID numbers are invented.
"""

import random
import struct
import zlib
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction as db
from django.utils import timezone

from zilo.atm import Atm
from zilo.deposits import Deposits
from zilo.kyc import Kyc
from zilo.models import (Account, AtmMovement, Bill, BillPayment, Block, CardPurchase, Company,
                         Customer, DepositRequest, Friendship, Institution, KycSubmission,
                         MobileRecharge, MoneyRequest, OtpCode, SmsMessage, Transaction,
                         TuitionPayment, VirtualCard)
from zilo.wallet import Wallet

COMPANIES = [
    ("North Cairo Electricity", "Electricity", "Phone number", True),
    ("South Cairo Electricity", "Electricity", "Phone number", True),
    ("Cairo Water Company", "Water", "Phone number", True),
    ("Town Gas", "Gas", "Phone number", True),
    ("WE Internet", "Internet", "Landline number", False),
]

# (name, phone, pin). PIN None = last 4 digits of the phone.
CUSTOMERS = [
    ("Ahmed Hassan", "01012345678", "1234"),
    ("Mona Adel", "01198765432", "4321"),
    ("Omar Khaled", "01234567890", "1111"),
    ("Sara Mahmoud", "01555555555", None),
    ("Youssef Ibrahim", "01011122233", None),
    ("Nour El-Din Samir", "01122233344", None),
    ("Hana Mostafa", "01233344455", None),
    ("Karim Fathy", "01544455566", None),
    ("Laila Sherif", "01055566677", None),
    ("Mahmoud Ali", "01166677788", None),
    ("Salma Tarek", "01277788899", None),
    ("Mostafa Ragab", "01588899900", None),
    ("Yasmin Fouad", "01099900011", None),
    ("Hassan Gamal", "01100011122", None),
    ("Farida Nabil", "01211122244", None),
    ("Tamer Hosny Saad", "01522233355", None),
    ("Dina Ashraf", "01033344466", None),
    ("Amr Wael", "01144455577", None),
    ("Rana Magdy", "01255566688", None),
    ("Ziad Hesham", "01566677799", None),
    ("Mariam Essam", "01077788800", None),
    ("Khaled Reda", "01188899911", None),
    ("Aya Saeed", "01299900022", None),
    ("Islam Fawzy", "01500011133", None),
    ("Nada Yehia", "01015151515", None),
    ("Sherif Adham", "01126262626", None),
    ("Heba Kamal", "01237373737", None),
    ("Ali Mansour", "01548484848", None),
    ("Reem Hamdy", "01059595959", None),
    ("Ibrahim Zaki", "01160606060", None),
]

NO_BILL = "No bill."

LANDLINES = ["0223456789", "0224681357", "0225551234", "0227778899", "0233334444", "0244445555"]

SCHOOLS = [
    ("College", "Cairo University"),
    ("College", "Ain Shams University"),
    ("College", "Helwan University"),
    ("School", "Nile Language School"),
    ("School", "El Nasr Boys School"),
    ("School", "Port Said School"),
]


def sample_id_png(width=320, height=200):
    """A plain grey card with a darker band, so no image file or package is needed."""
    def chunk(kind, data):
        return (struct.pack(">I", len(data)) + kind + data
                + struct.pack(">I", zlib.crc32(kind + data)))

    rows = b"".join(
        b"\x00" + bytes([90, 90, 96] if y < height // 4 else [224, 224, 220]) * width
        for y in range(height))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


class Command(BaseCommand):
    help = "Fill the database with demo customers, companies, bills and transactions."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true",
                            help="Delete all wallet data (not staff users) before seeding.")

    def handle(self, *args, **options):
        if options["reset"]:
            self.reset()
        elif Customer.objects.exists():
            raise CommandError("The database already has customers. Use --reset to start over.")
        self.rng = random.Random(42)  # fixed seed: same data every time
        self.wallet = Wallet()
        self.atm = Atm(self.wallet)
        self.kyc = Kyc(self.wallet)
        self.deposits = Deposits(self.wallet)
        with db.atomic():
            self.create_admin()
            self.wallet.get_zilo()
            companies = self.create_companies()
            self.institutions = self.create_institutions()
            customers = self.create_customers()
            self.approve_everyone(customers)  # or the wallet refuses the transactions below
            self.create_bills(companies, customers)
            self.create_transactions(companies, customers)
            self.spread_times()
            self.fill_atm(customers)  # after spread_times, so these happened today
            self.empty_wallet(customers[2])
            self.wallet.delete_account(customers[2], "1111")  # Omar
            people = {customer.name: customer for customer in customers}
            self.create_bank_deposits(people)
            self.create_demo_states(people)

        self.stdout.write(self.style.SUCCESS(
            f"Seeded {Customer.objects.count()} customers, {Company.objects.count()} companies, "
            f"{Institution.objects.count()} schools/colleges, {Bill.objects.count()} bills, "
            f"{Transaction.objects.count()} transactions. "
            f"Sahl profit: {self.wallet.profit()} EGP"))
        self.stdout.write("Admin login: admin / admin123   Customer: 01012345678 / 1234")

    def reset(self):
        with db.atomic():
            # these point at transactions, codes and customers, so they go first
            for model in (AtmMovement, DepositRequest, SmsMessage, OtpCode):
                model.objects.all().delete()
            for submission in KycSubmission.objects.all():
                submission.front_image.delete(save=False)
                submission.back_image.delete(save=False)
                submission.delete()
            for model in (CardPurchase, VirtualCard, MoneyRequest, Friendship, Block):
                model.objects.all().delete()  # these point at customers, so they go first
            Transaction.objects.all().delete()  # also deletes the payment rows
            Bill.objects.all().delete()
            users = User.objects.filter(customer__isnull=False)
            user_ids = list(users.values_list("id", flat=True))
            Customer.objects.all().delete()
            User.objects.filter(id__in=user_ids).delete()  # also deletes their tokens
            Account.objects.all().delete()
            Company.objects.all().delete()
            Institution.objects.all().delete()
        self.stdout.write("Old data deleted.")

    def create_admin(self):
        if not User.objects.filter(username="admin").exists():
            User.objects.create_superuser("admin", "", "admin123")

    def create_companies(self):
        return [Company.objects.create(name=name, category=category, id_label=label,
                                       uses_phone=uses_phone)
                for name, category, label, uses_phone in COMPANIES]

    def create_institutions(self):
        return [Institution.objects.create(name=name, kind=kind) for kind, name in SCHOOLS]

    def create_customers(self):
        customers = []
        for name, phone, pin in CUSTOMERS:
            customers.append(self.wallet.create_account(name, phone, pin or phone[-4:]))
        return customers

    def approve_everyone(self, customers):
        for customer in customers:
            customer.kyc_status = Customer.APPROVED
            customer.save(update_fields=["kyc_status"])

    def fill_atm(self, customers):
        admin = User.objects.get(username="admin")
        self.atm.refill(admin, Decimal("50000"))
        for customer, amount in zip(customers[:2] + customers[8:9], (500, 200, 300)):
            self.atm.deposit(customer.phone, Decimal(amount))

    def create_bank_deposits(self, people):
        """Requests for the bank page. None of them changes a balance."""
        self.deposits.set_auto_approve(False)
        self.deposits.ask(people["Ahmed Hassan"], Decimal("1250"))
        self.deposits.ask(people["Mona Adel"], Decimal("500"))
        self.deposits.decline(self.deposits.ask(people["Ahmed Hassan"], Decimal("300")))
        self.deposits.set_auto_approve(True)

    def create_demo_states(self, people):
        """The other ID states, so every screen has somebody to show it."""
        def reset(name, deadline=None):
            customer = people[name]
            customer.kyc_status = Customer.UNVERIFIED
            customer.kyc_deadline = deadline
            customer.save(update_fields=["kyc_status", "kyc_deadline"])
            return customer

        def upload(name, number):
            photo = ContentFile(sample_id_png(), "id.png")
            return self.kyc.submit(reset(name), number, name, photo)

        reset("Sara Mahmoud", timezone.now() + Customer.KYC_DAYS)
        upload("Youssef Ibrahim", "29001010000001")
        self.kyc.review(User.objects.get(username="admin"),
                        upload("Nour El-Din Samir", "29001010000002"), False,
                        "The photo is blurry. Take it again in good light.")
        reset("Hana Mostafa", timezone.now() - timedelta(days=1))
        self.kyc.pause(people["Karim Fathy"], True)

    def random_amount(self, low, high, step=Decimal("1")):
        """A random amount between low and high, in steps of step."""
        return Decimal(self.rng.randrange(low, high + 1)) * step

    def create_bills(self, companies, customers):
        phone_companies = [c for c in companies if c.uses_phone]
        internet = companies[-1]
        for customer in customers:
            for company in self.rng.sample(phone_companies, 2):
                Bill.objects.create(company=company, bill_id=customer.phone,
                                    amount=self.random_amount(50, 600))
        for landline in LANDLINES:
            Bill.objects.create(company=internet, bill_id=landline,
                                amount=self.random_amount(150, 450))

    def create_transactions(self, companies, customers):
        # 1. everyone cashes in first
        for customer in customers:
            self.wallet.cash_in(customer, self.random_amount(20, 300, Decimal("50")))

        # 2. then a few random actions each
        actions = [self.cash_out, self.send, self.recharge, self.tuition, self.pay_bill]
        for round_number in range(4):
            for customer in customers:
                action = self.rng.choice(actions)
                try:
                    action(customer, customers)
                except ValueError as error:
                    if str(error) not in ("Not enough balance.", NO_BILL):
                        raise

        # 3. a few customers pay their internet bill
        internet = companies[-1]
        for customer, landline in zip(customers[:4], LANDLINES):
            self.wallet.pay_bill(customer, BillPayment(company=internet, bill_id=landline))

    def cash_out(self, customer, customers):
        self.wallet.cash_out(customer, self.random_amount(2, 30, Decimal("50")))

    def send(self, customer, customers):
        receiver = self.rng.choice([c for c in customers if c != customer])
        self.wallet.send_money(customer, receiver.phone, self.random_amount(10, 500))

    def recharge(self, customer, customers):
        amount = self.rng.choice([Decimal(x) for x in (10, 25, 50, 100, 200)])
        self.wallet.pay(customer, MobileRecharge(amount=amount))

    def tuition(self, customer, customers):
        self.wallet.pay(customer, TuitionPayment(
            amount=self.random_amount(5, 60, Decimal("100")),
            institution=self.rng.choice(self.institutions),
            student_id=str(self.rng.randrange(20200000, 20269999)),
        ))

    def pay_bill(self, customer, customers):
        bill = Bill.objects.filter(bill_id=customer.phone, is_paid=False).first()
        if bill is None:
            raise ValueError(NO_BILL)
        self.wallet.pay_bill(customer, BillPayment(company=bill.company, bill_id=bill.bill_id))

    def empty_wallet(self, customer):
        """Cashes everything out, because an account with money can't be deleted."""
        customer.refresh_from_db()
        while customer.balance > 0:
            # taking the fee off the whole balance can leave a few piastres, so go again
            self.wallet.cash_out(customer, customer.balance - self.wallet.calculate_fee(customer.balance))
            customer.refresh_from_db()

    def spread_times(self):
        """Moves the transactions back in time (oldest first) over the last 120 days,
        so date filters and sorting have something to show."""
        ids = list(Transaction.objects.order_by("id").values_list("id", flat=True))
        now = timezone.now()
        for position, transaction_id in enumerate(ids):
            days_ago = 120 * (len(ids) - position) / len(ids)
            time = now - timedelta(days=days_ago, minutes=self.rng.randrange(0, 600))
            Transaction.objects.filter(id=transaction_id).update(time=time)
