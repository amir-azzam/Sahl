import hashlib
import json
import os
import random
from datetime import datetime


class Account:
    """Base class for anything that holds money (customers and Zilo itself)."""

    def __init__(self, name, balance=0.0):
        self.name = name
        self.__balance = balance

    def get_balance(self):
        return self.__balance

    def deposit(self, amount):
        if amount <= 0:
            raise ValueError("Amount must be greater than zero.")
        self.__balance = round(self.__balance + amount, 2)

    def withdraw(self, amount):
        if amount <= 0:
            raise ValueError("Amount must be greater than zero.")
        if amount > self.__balance:
            raise ValueError("Not enough balance.")
        self.__balance = round(self.__balance - amount, 2)

    def to_dict(self):
        return {"name": self.name, "balance": self.__balance}


class Customer(Account):
    """A wallet customer. Logs in with phone number (username) and a 4-digit PIN."""

    def __init__(self, name, phone, pin_hash="", balance=0.0, credit=0.0):
        super().__init__(name, balance)
        self.phone = phone
        self.__pin_hash = pin_hash
        self.__credit = credit

    @staticmethod
    def hash_pin(pin):
        return hashlib.sha256(pin.encode()).hexdigest()

    def has_pin(self):
        return self.__pin_hash != ""

    def set_pin(self, pin):
        if not (len(pin) == 4 and pin.isdigit()):
            raise ValueError("PIN must be exactly 4 digits.")
        self.__pin_hash = Customer.hash_pin(pin)

    def check_pin(self, pin):
        return self.__pin_hash == Customer.hash_pin(pin)

    def get_credit(self):
        return self.__credit

    def add_credit(self, credit):
        if credit <= 0:
            raise ValueError("Credit must be greater than zero.")
        self.__credit = round(self.__credit + credit, 2)

    def to_dict(self):
        data = super().to_dict()
        data["phone"] = self.phone
        data["pin_hash"] = self.__pin_hash
        data["credit"] = self.__credit
        return data

    @staticmethod
    def from_dict(data):
        return Customer(data["name"], data["phone"], data.get("pin_hash", ""),
                        data.get("balance", 0.0), data.get("credit", 0.0))


class Transaction:
    """One record of money moving, with a unique reference ID like ZL000001."""

    def __init__(self, ref_id, kind, phone, amount, fee, details,
                 receiver="", time=""):
        self.ref_id = ref_id
        self.kind = kind
        self.phone = phone
        self.amount = amount
        self.fee = fee
        self.details = details
        self.receiver = receiver
        self.time = time or datetime.now().strftime("%Y-%m-%d %H:%M")

    def describe(self):
        return (f"{self.ref_id} | {self.time} | {self.kind} | {self.amount:.2f} EGP "
                f"| fee {self.fee:.2f} EGP | {self.details}")

    def to_dict(self):
        return {"ref_id": self.ref_id, "kind": self.kind, "phone": self.phone,
                "amount": self.amount, "fee": self.fee, "details": self.details,
                "receiver": self.receiver, "time": self.time}

    @staticmethod
    def from_dict(data):
        return Transaction(data["ref_id"], data["kind"], data["phone"],
                           data["amount"], data["fee"], data["details"],
                           data.get("receiver", ""), data.get("time", ""))


class Company:
    """A company the customer can pay bills to.

    id_label is the ID used to find the customer's bill (e.g. "Landline number").
    If uses_phone is True, the customer's own phone number is used as the ID.
    """

    def __init__(self, name, category, id_label, uses_phone=False):
        self.name = name
        self.category = category
        self.id_label = id_label
        self.uses_phone = uses_phone

    def describe(self):
        return f"{self.name} ({self.category})"


class Payment:
    """Base class for anything the customer can pay for."""

    KIND = "Payment"

    def __init__(self, amount):
        self.amount = amount

    def describe(self):
        return f"Payment of {self.amount} EGP"

    def after_payment(self, customer):
        """Runs after the money is taken. Most payments do nothing extra."""
        pass


class BillPayment(Payment):
    """Paying a bill to a company."""

    KIND = "Bill"

    def __init__(self, amount, company, bill_id):
        super().__init__(amount)
        self.company = company
        self.bill_id = bill_id

    def describe(self):
        return (f"{self.company.category} bill to {self.company.name} "
                f"for {self.company.id_label} {self.bill_id}")


class TuitionPayment(Payment):
    """Paying school or college fees."""

    KIND = "Tuition"

    def __init__(self, amount, institution_type, institution_name, student_id):
        super().__init__(amount)
        self.institution_type = institution_type
        self.institution_name = institution_name
        self.student_id = student_id

    def describe(self):
        return (f"{self.institution_type} fees to {self.institution_name} "
                f"for student ID {self.student_id}")


class MobileRecharge(Payment):
    """Buying mobile credit for calls. 30% tax: 1 EGP paid gives 0.70 EGP credit."""

    KIND = "Mobile recharge"
    CREDIT_RATIO = 0.70

    def get_credit(self):
        return round(self.amount * self.CREDIT_RATIO, 2)

    def describe(self):
        return f"Recharge gives {self.get_credit()} EGP credit"

    def after_payment(self, customer):
        customer.add_credit(self.get_credit())


class Storage:
    """Reads and writes customers, Zilo's profit, transactions and bills to a JSON file."""

    def __init__(self, file_name):
        self.file_name = file_name

    def load(self):
        if not os.path.exists(self.file_name):
            return {}, Account("Zilo"), [], {}
        with open(self.file_name, "r") as file:
            data = json.load(file)
        if isinstance(data, list):
            data = {"customers": data}
        customers = {}
        for item in data.get("customers", []):
            customer = Customer.from_dict(item)
            customers[customer.phone] = customer
        zilo = Account("Zilo", data.get("zilo_balance", 0.0))
        transactions = [Transaction.from_dict(item)
                        for item in data.get("transactions", [])]
        bills = data.get("bills", {})
        return customers, zilo, transactions, bills

    def save(self, customers, zilo, transactions, bills):
        data = {
            "zilo_balance": zilo.get_balance(),
            "customers": [customer.to_dict() for customer in customers.values()],
            "transactions": [transaction.to_dict() for transaction in transactions],
            "bills": bills,
        }
        with open(self.file_name, "w") as file:
            json.dump(data, file, indent=4)


class Wallet:
    """Holds all customers and does every money operation. Zilo takes a fee on each one."""

    FEE_RATE = 0.01
    NO_BILL_CHANCE = 0.3
    MIN_BILL = 50
    MAX_BILL = 600

    def __init__(self, storage, companies):
        self.storage = storage
        self.companies = companies
        (self.customers, self.zilo,
         self.transactions, self.bills) = storage.load()

    def save(self):
        self.storage.save(self.customers, self.zilo, self.transactions, self.bills)

    def calculate_fee(self, amount):
        return round(amount * self.FEE_RATE, 2)

    def charge(self, customer, amount):
        """Takes amount + fee from the customer and gives the fee to Zilo."""
        if amount <= 0:
            raise ValueError("Amount must be greater than zero.")
        fee = self.calculate_fee(amount)
        customer.withdraw(round(amount + fee, 2))
        if fee > 0:
            self.zilo.deposit(fee)
        return fee

    def record(self, kind, phone, amount, fee, details, receiver=""):
        ref_id = f"ZL{len(self.transactions) + 1:06d}"
        transaction = Transaction(ref_id, kind, phone, amount, fee, details, receiver)
        self.transactions.append(transaction)
        self.save()
        return transaction

    def find_customer(self, phone):
        if phone not in self.customers:
            raise ValueError("No account with this phone number.")
        return self.customers[phone]

    def create_account(self, name, phone, pin):
        if not name:
            raise ValueError("Name cannot be empty.")
        if not (len(phone) == 11 and phone.isdigit() and phone.startswith("01")):
            raise ValueError("Phone must be 11 digits and start with 01.")
        if phone in self.customers:
            raise ValueError("An account with this phone already exists.")
        customer = Customer(name, phone)
        customer.set_pin(pin)
        self.customers[phone] = customer
        self.save()

    def login(self, phone, pin):
        customer = self.find_customer(phone)
        if not customer.check_pin(pin):
            raise ValueError("Wrong PIN.")
        return customer

    def set_pin(self, customer, pin):
        customer.set_pin(pin)
        self.save()

    def delete_account(self, customer):
        del self.customers[customer.phone]
        self.save()

    def cash_in(self, customer, amount):
        customer.deposit(amount)
        fee = self.calculate_fee(amount)
        if fee > 0:
            customer.withdraw(fee)
            self.zilo.deposit(fee)
        return self.record("Cash in", customer.phone, amount, fee, "Cash in")

    def cash_out(self, customer, amount):
        fee = self.charge(customer, amount)
        return self.record("Cash out", customer.phone, amount, fee, "Cash out")

    def send_money(self, customer, receiver_phone, amount):
        if receiver_phone == customer.phone:
            raise ValueError("You cannot send money to yourself.")
        receiver = self.find_customer(receiver_phone)
        fee = self.charge(customer, amount)
        receiver.deposit(amount)
        return self.record("Send money", customer.phone, amount, fee,
                           f"To {receiver.name} ({receiver.phone})", receiver.phone)

    def pay(self, customer, payment):
        fee = self.charge(customer, payment.amount)
        payment.after_payment(customer)
        return self.record(payment.KIND, customer.phone, payment.amount, fee,
                           payment.describe())

    def bill_key(self, company, bill_id):
        return f"{company.name}|{bill_id}"

    def check_bill(self, company, bill_id):
        """Returns the unpaid bill amount for this ID (0 = no bill).

        The first check of an ID randomly creates a bill (or no bill) and saves it,
        so checking again shows the same result.
        """
        key = self.bill_key(company, bill_id)
        if key not in self.bills:
            if random.random() < self.NO_BILL_CHANCE:
                self.bills[key] = 0
            else:
                self.bills[key] = random.randint(self.MIN_BILL, self.MAX_BILL)
            self.save()
        return self.bills[key]

    def pay_bill(self, customer, payment):
        if self.check_bill(payment.company, payment.bill_id) == 0:
            raise ValueError("There is no bill to pay.")
        transaction = self.pay(customer, payment)
        self.bills[self.bill_key(payment.company, payment.bill_id)] = 0
        self.save()
        return transaction

    def history(self, phone):
        return [transaction for transaction in self.transactions
                if transaction.phone == phone or transaction.receiver == phone]


class Admin:
    """The admin who can view customer data, transactions and Zilo's profit."""

    USERNAME = "admin"
    PASSWORD = "admin123"

    def check(self, username, password):
        return username == self.USERNAME and password == self.PASSWORD


class App:
    """Terminal menus. Reads user input and calls the Wallet."""

    def __init__(self, wallet, admin):
        self.wallet = wallet
        self.admin = admin
        self.customer = None

    def read_amount(self):
        text = input("Amount (EGP): ")
        try:
            return float(text)
        except ValueError:
            raise ValueError("Amount must be a number.")

    def to_index(self, choice, count):
        """Checks a choice is between 1 and count and returns it as a list index."""
        if not choice.isdigit() or not 1 <= int(choice) <= count:
            raise ValueError("Invalid choice.")
        return int(choice) - 1

    def read_number(self, prompt, count):
        return self.to_index(input(prompt).strip(), count)

    def show_menu(self, title, options, back_text="Back"):
        """Shows a menu until the user picks 0, or an action returns True."""
        while True:
            print(f"\n===== {title} =====")
            for number, (text, action) in enumerate(options, start=1):
                print(f"{number}. {text}")
            print(f"0. {back_text}")
            choice = input("Choose: ").strip()
            if choice == "0":
                return
            try:
                index = self.to_index(choice, len(options))
                if options[index][1]():
                    return
            except ValueError as error:
                print("Error:", error)

    def print_done(self, transaction):
        print(f"Done. Zilo fee: {transaction.fee:.2f} EGP")
        print(f"Reference ID: {transaction.ref_id}")

    # ---------- start ----------

    def run(self):
        self.show_menu("Zilo-Cash", [
            ("Customer", self.customer_start),
            ("Admin", self.admin_login),
        ], back_text="Exit")
        print("Goodbye.")

    def customer_start(self):
        self.show_menu("Customer", [
            ("Log in", self.customer_login),
            ("Create account", self.create_account),
        ])

    def create_account(self):
        name = input("Name: ").strip()
        phone = input("Phone (this is your username): ").strip()
        pin = input("Create a 4-digit PIN: ").strip()
        self.wallet.create_account(name, phone, pin)
        print("Account created. You can log in now.")

    def customer_login(self):
        phone = input("Phone: ").strip()
        customer = self.wallet.find_customer(phone)
        if not customer.has_pin():
            print("This account has no PIN yet.")
            self.wallet.set_pin(customer, input("Create a 4-digit PIN: ").strip())
            print("PIN created.")
        else:
            customer = self.wallet.login(phone, input("PIN: ").strip())
        self.customer = customer
        self.show_menu(f"Welcome {customer.name}", [
            ("Show balance", self.show_balance),
            ("Cash in", self.cash_in),
            ("Cash out", self.cash_out),
            ("Send money", self.send_money),
            ("Recharge mobile credit", self.recharge_mobile),
            ("Pay bill", self.pay_bill),
            ("Pay school / college fees", self.pay_tuition),
            ("Transaction history", self.show_history),
            ("Delete my account", self.delete_account),
        ], back_text="Log out")
        self.customer = None

    # ---------- customer actions ----------

    def show_balance(self):
        print(f"Balance: {self.customer.get_balance():.2f} EGP")
        print(f"Mobile credit: {self.customer.get_credit():.2f} EGP")

    def cash_in(self):
        self.print_done(self.wallet.cash_in(self.customer, self.read_amount()))

    def cash_out(self):
        self.print_done(self.wallet.cash_out(self.customer, self.read_amount()))

    def send_money(self):
        receiver = input("Receiver phone: ").strip()
        self.print_done(self.wallet.send_money(self.customer, receiver,
                                               self.read_amount()))

    def recharge_mobile(self):
        recharge = MobileRecharge(self.read_amount())
        self.print_done(self.wallet.pay(self.customer, recharge))
        print(f"Credit added: {recharge.get_credit():.2f} EGP")

    def pay_bill(self):
        companies = self.wallet.companies
        for number, company in enumerate(companies, start=1):
            print(f"{number}. {company.describe()}")
        company = companies[self.read_number("Company: ", len(companies))]
        if company.uses_phone:
            bill_id = self.customer.phone
            print(f"{company.id_label}: {bill_id}")
        else:
            bill_id = input(f"{company.id_label}: ").strip()
            if not bill_id.isdigit():
                raise ValueError(f"{company.id_label} must be digits only.")
        amount = self.wallet.check_bill(company, bill_id)
        if amount == 0:
            print("No bills. You're good to go.")
            return
        fee = self.wallet.calculate_fee(amount)
        print(f"Bill found: {amount:.2f} EGP (+ Zilo fee {fee:.2f} EGP)")
        if input("Pay now? (y/n): ").strip().lower() != "y":
            print("Cancelled.")
            return
        payment = BillPayment(amount, company, bill_id)
        self.print_done(self.wallet.pay_bill(self.customer, payment))

    def pay_tuition(self):
        institution_types = ["School", "College"]
        institution_type = institution_types[self.read_number("1. School  2. College: ", 2)]
        institution_name = input(f"{institution_type} name: ").strip()
        student_id = input("Student ID: ").strip()
        payment = TuitionPayment(self.read_amount(), institution_type,
                                 institution_name, student_id)
        self.print_done(self.wallet.pay(self.customer, payment))

    def show_history(self):
        transactions = self.wallet.history(self.customer.phone)
        if not transactions:
            print("No transactions yet.")
        for transaction in transactions:
            print(transaction.describe())

    def delete_account(self):
        confirm = input("Delete your account? (y/n): ").strip().lower()
        if confirm != "y":
            print("Cancelled.")
            return False
        self.wallet.delete_account(self.customer)
        print("Account deleted.")
        return True

    # ---------- admin ----------

    def admin_login(self):
        username = input("Username: ").strip()
        password = input("Password: ").strip()
        if not self.admin.check(username, password):
            raise ValueError("Wrong username or password.")
        self.show_menu("Admin", [
            ("View customers", self.view_customers),
            ("View all transactions", self.view_transactions),
            ("View Zilo profit", self.view_profit),
        ], back_text="Log out")

    def view_customers(self):
        if not self.wallet.customers:
            print("No customers yet.")
            return
        print(f"{'Name':<15}{'Phone':<14}{'Balance':>12}{'Credit':>10}")
        for customer in self.wallet.customers.values():
            print(f"{customer.name:<15}{customer.phone:<14}"
                  f"{customer.get_balance():>12.2f}{customer.get_credit():>10.2f}")

    def view_transactions(self):
        if not self.wallet.transactions:
            print("No transactions yet.")
        for transaction in self.wallet.transactions:
            print(f"{transaction.phone} | {transaction.describe()}")

    def view_profit(self):
        print(f"Zilo profit: {self.wallet.zilo.get_balance():.2f} EGP")


if __name__ == "__main__":
    companies = [
        Company("North Cairo Electricity", "Electricity", "Phone number", uses_phone=True),
        Company("South Cairo Electricity", "Electricity", "Phone number", uses_phone=True),
        Company("Cairo Water Company", "Water", "Phone number", uses_phone=True),
        Company("Town Gas", "Gas", "Phone number", uses_phone=True),
        Company("WE Internet", "Internet", "Landline number"),
    ]
    App(Wallet(Storage("accounts.json"), companies), Admin()).run()
