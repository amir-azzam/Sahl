"""Tests for searching transactions by phone number."""

from decimal import Decimal

from .tests import ZiloTestCase, approved
from .views import clean_phone

AHMED, MONA, OMAR = "01012345678", "01198765432", "01000000237"


class PhoneSearchTests(ZiloTestCase):
    def setUp(self):
        super().setUp()
        self.omar = approved(self.wallet.create_account("Omar Khaled", OMAR, "1234"))
        self.wallet.cash_in(self.ahmed, Decimal("1000"))  # ZL000001
        self.wallet.cash_in(self.mona, Decimal("500"))  # ZL000002
        self.wallet.cash_in(self.omar, Decimal("500"))  # ZL000003
        self.wallet.send_money(self.ahmed, MONA, Decimal("100"))  # ZL000004
        self.wallet.send_money(self.omar, AHMED, Decimal("50"))  # ZL000005
        self.login_admin()

    def refs(self, query):
        response = self.client.get("/api/transactions/?" + query)
        self.assertEqual(response.status_code, 200, response.data)
        return [row["ref_id"][-1] for row in response.data["transactions"]]

    def test_clean_phone(self):
        for typed, digits in [
            (AHMED, AHMED), ("+20 101 234-5678", AHMED), ("0020(101)2345678", AHMED),
            ("201012345678", AHMED), ("٠١٠١٢٣٤٥٦٧٨", AHMED), ("010", "010"),
            ("abc", ""), ("010a", ""), ("010123456789", ""),
        ]:
            self.assertEqual(clean_phone(typed), digits, typed)

    def test_sent_and_received_rows(self):
        self.assertEqual(self.refs(f"customer_phone={AHMED}"), ["1", "4", "5"])
        self.assertEqual(self.refs(f"customer_phone={MONA}"), ["2", "4"])

    def test_first_digits(self):
        self.assertEqual(self.refs("customer_phone=011"), ["2", "4"])
        self.assertEqual(self.refs("customer_phone=12345678"), [])  # not the first digits

    def test_ways_to_type_it(self):
        for typed in ["%2B20%20119%20876%205432", "119876", "011%209876", "%2B20119876",
                      "٠١١٩٨٧٦"]:
            expected = [] if typed == "119876" else ["2", "4"]
            self.assertEqual(self.refs("customer_phone=" + typed), expected, typed)

    def test_phone_is_another_name_for_it(self):
        self.assertEqual(self.refs(f"phone={MONA}"), ["2", "4"])

    def test_bad_text_gives_nothing_and_empty_text_everything(self):
        self.assertEqual(self.refs("customer_phone=ahmed"), [])
        self.assertEqual(self.refs("customer_phone=ZL000001"), [])
        self.assertEqual(len(self.refs("customer_phone=")), 5)

    def test_with_a_filter_a_sort_and_paging(self):
        self.assertEqual(
            self.refs(f"customer_phone={AHMED}&filter{{kind}}=Send money&sort[]=-amount"
                      "&include[]=customer.*"), ["4", "5"])
        data = self.client.get(f"/api/transactions/?phone={AHMED}&per_page=2&page=2").data
        self.assertEqual(data["meta"]["total_results"], 3)
        self.assertEqual(len(data["transactions"]), 1)

    def test_a_customer_still_sees_only_own_rows(self):
        self.client.force_authenticate(None)
        self.login(MONA, "4321")
        self.assertEqual(self.refs(f"customer_phone={AHMED}"), ["4"])
        self.assertEqual(self.refs(f"customer_phone={OMAR}"), [])
