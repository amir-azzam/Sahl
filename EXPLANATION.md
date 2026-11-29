# Zilo-Cash — Code Explanation

Zilo-Cash is a simple mobile-wallet program, similar to Vodafone Cash, that runs in the terminal.
It is written in plain Python with no external libraries. It only uses `hashlib`, `json`, `os`, `random`
and `datetime`, which all come with Python.

Run it with:

```bash
python3 main.py
```

All data (customers, Zilo's profit, every transaction and the bills) is saved in `accounts.json`, in the
folder you run the program from.

---

## 1. Big Picture

The program has **12 classes**, and each one has a single job:

| Class            | Job                                                              |
|------------------|------------------------------------------------------------------|
| `Account`        | Base (parent) class for anything that holds money                |
| `Customer`       | An `Account` with a phone (username), PIN and mobile credit      |
| `Transaction`    | One record of money moving, with a **reference ID**              |
| `Company`        | A company the customer pays bills to                             |
| `Payment`        | Base (parent) class for anything the customer pays for           |
| `BillPayment`    | A `Payment` of a bill to a `Company`                             |
| `TuitionPayment` | A `Payment` of school or college fees                            |
| `MobileRecharge` | A `Payment` that buys mobile credit for phone calls              |
| `Storage`        | Saves and loads everything to and from `accounts.json`           |
| `Wallet`         | The "bank": does every operation and takes Zilo's fee            |
| `Admin`          | Checks the admin's username and password                         |
| `App`            | The terminal menus: reads input and prints results               |

How they connect:

```
App ──uses──▶ Wallet ──uses──▶ Storage ──reads/writes──▶ accounts.json
 │              │
 │              ├── holds many ──▶ Customer   (child of Account)
 │              ├── holds one ───▶ Account "Zilo"  (the profit account)
 │              ├── holds many ──▶ Transaction
 │              ├── holds many ──▶ Company
 │              └── accepts ─────▶ Payment (BillPayment / TuitionPayment / MobileRecharge)
 │
 └──uses──▶ Admin
```

The program starts at the bottom of the file:

```python
if __name__ == "__main__":
    companies = [
        Company("North Cairo Electricity", "Electricity", "Phone number", uses_phone=True),
        Company("South Cairo Electricity", "Electricity", "Phone number", uses_phone=True),
        Company("Cairo Water Company", "Water", "Phone number", uses_phone=True),
        Company("Town Gas", "Gas", "Phone number", uses_phone=True),
        Company("WE Internet", "Internet", "Landline number"),
    ]
    App(Wallet(Storage("accounts.json"), companies), Admin()).run()
```

1. Build the list of companies.
2. `Storage("accounts.json")` creates an object that knows which file to use.
3. `Wallet(...)` receives the storage and the companies, then loads the saved data.
4. `App(...)` receives the wallet and an `Admin`, and `.run()` shows the first menu.

`if __name__ == "__main__":` means "only run this when the file is started directly, not when it is imported."

---

## 2. OOP Principles Used

| Principle         | Where it appears                                                                       |
|-------------------|----------------------------------------------------------------------------------------|
| **Encapsulation** | `__balance`, `__credit` and `__pin_hash` are private and only change through methods    |
| **Inheritance**   | `Customer` inherits from `Account`; `BillPayment`, `TuitionPayment` and `MobileRecharge` inherit from `Payment` |
| **Polymorphism**  | `Wallet.pay()` calls `payment.describe()` and `payment.after_payment()` without knowing the payment type |
| **Abstraction**   | `App` calls `wallet.send_money(...)` and never deals with fees, balances or files directly |

---

## 3. How the Program Flows

```
Zilo-Cash
├── 1. Customer
│   ├── 1. Log in  (phone + PIN)  ──▶  Customer menu
│   │                                  1. Show balance
│   │                                  2. Cash in
│   │                                  3. Cash out
│   │                                  4. Send money
│   │                                  5. Recharge mobile credit
│   │                                  6. Pay bill
│   │                                  7. Pay school / college fees
│   │                                  8. Transaction history
│   │                                  9. Delete my account
│   │                                  0. Log out
│   └── 2. Create account (name, phone, PIN)
├── 2. Admin  (username + password)  ──▶  Admin menu
│                                         1. View customers
│                                         2. View all transactions
│                                         3. View Zilo profit
│                                         0. Log out
└── 0. Exit
```

---

## 4. Class `Account` (parent)

Anything that holds money. Customers are Accounts, and Zilo's profit account is an Account too.

```python
class Account:
    def __init__(self, name, balance=0.0):
        self.name = name
        self.__balance = balance
```

- `__init__` is the **constructor**. It runs when you write `Account("Zilo")`.
- `balance=0.0` is a default value, so a new account starts with 0 EGP.
- `self.__balance` starts with **two underscores**, which makes it *private*. Code outside the class cannot
  write `account.__balance = 1000000`. This is **encapsulation**: the balance only changes through
  `deposit` and `withdraw`, and those methods check the rules first.

### `get_balance()`, `deposit(amount)`, `withdraw(amount)`

```python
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
```

- `deposit` adds money and `withdraw` removes it. Both reject zero or negative amounts.
- `withdraw` **never lets the balance go below zero**.
- `round(..., 2)` keeps money at 2 decimals (piastres). Without it, float math can produce numbers like
  `4382.900000000001`.
- `raise ValueError(...)` stops the operation and sends the message up to `App`, which prints it.

### `to_dict()`

```python
def to_dict(self):
    return {"name": self.name, "balance": self.__balance}
```

JSON can't store Python objects, only basic types like dictionaries, lists, strings and numbers.
`to_dict` turns the object into a dictionary so it can be saved.

---

## 5. Class `Customer` (child of `Account`)

A wallet customer. **Username = phone number.** The customer must also create a **4-digit PIN**.

```python
class Customer(Account):
    def __init__(self, name, phone, pin_hash="", balance=0.0, credit=0.0):
        super().__init__(name, balance)
        self.phone = phone
        self.__pin_hash = pin_hash
        self.__credit = credit
```

- `class Customer(Account)` means Customer **inherits** from Account, so it *is an* Account.
  It gets `deposit`, `withdraw` and `get_balance` for free, without rewriting them.
- `super().__init__(name, balance)` runs the parent's constructor to set the name and balance.
- It adds its own data: `phone`, a private `__pin_hash` and a private `__credit` (mobile credit for calls).

### The PIN: `hash_pin`, `set_pin`, `check_pin`, `has_pin`

```python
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
```

- **The PIN is never saved as plain text.** `hash_pin` turns `"1234"` into a long code
  (`03ac6742...`) using SHA-256. The same PIN always gives the same code, but you can't easily get the PIN
  back from the code. Anyone who opens `accounts.json` sees only the code, not the PIN.
- `set_pin` checks that the PIN is exactly 4 digits, then stores its hash.
- `check_pin` hashes the PIN the user typed and compares it to the stored hash. This is how login works.
- `has_pin` is used for **old accounts** that were saved before PINs existed (see section 14).
- `@staticmethod` means the method doesn't need an object, so it's called as `Customer.hash_pin(...)`.

### `get_credit()` and `add_credit(credit)`

```python
def get_credit(self):
    return self.__credit

def add_credit(self, credit):
    if credit <= 0:
        raise ValueError("Credit must be greater than zero.")
    self.__credit = round(self.__credit + credit, 2)
```

The wallet **balance** and the mobile **credit** are separate amounts. Only a mobile recharge adds credit.

### `to_dict()` and `from_dict(data)`

```python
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
```

- `to_dict` **overrides** the parent's version. It calls `super().to_dict()` to get the name and balance,
  then adds the customer's own fields.
- `from_dict` rebuilds a `Customer` from saved data. `data.get("pin_hash", "")` uses a default value when a
  field is missing, so older saved files still load.

---

## 6. Class `Transaction` (reference IDs)

Every money operation creates one `Transaction`, and each has a unique **reference ID**.

```python
class Transaction:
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
```

| Field      | Meaning                                                      |
|------------|--------------------------------------------------------------|
| `ref_id`   | The reference ID, for example `ZL000004`                     |
| `kind`     | Cash in, Cash out, Send money, Bill, Tuition, Mobile recharge |
| `phone`    | The customer who made it                                     |
| `amount`   | The amount of the operation                                  |
| `fee`      | What Zilo earned from it                                     |
| `details`  | A readable description                                       |
| `receiver` | Only for Send money: the receiver's phone                    |
| `time`     | When it happened                                             |

`time or datetime.now()...` means: if a saved time was passed in (when loading from the file), use it.
Otherwise use the current date and time (for a new transaction).

### `describe()`

```python
def describe(self):
    return (f"{self.ref_id} | {self.time} | {self.kind} | {self.amount:.2f} EGP "
            f"| fee {self.fee:.2f} EGP | {self.details}")
```

Prints one line like:
`ZL000004 | 2026-11-29 14:46 | Bill | 200.00 EGP | fee 2.00 EGP | Internet bill to WE Internet for customer #777`

`:.2f` shows a number with exactly 2 decimals.

`to_dict` and `from_dict` work the same way as in `Customer`.

**How the reference ID is created** is explained in `Wallet.record` (section 10).

---

## 7. Class `Company`

A company the customer can pay bills to.

```python
class Company:
    def __init__(self, name, category, id_label, uses_phone=False):
        self.name = name
        self.category = category
        self.id_label = id_label
        self.uses_phone = uses_phone

    def describe(self):
        return f"{self.name} ({self.category})"
```

| Field        | Meaning                                                                  |
|--------------|--------------------------------------------------------------------------|
| `name`       | Company name, for example `WE Internet`                                  |
| `category`   | Electricity, Water, Gas or Internet                                      |
| `id_label`   | The ID used to find the bill, for example `Phone number` or `Landline number` |
| `uses_phone` | `True` means the customer's **own phone number** is the bill ID automatically |

For each company, the ID used to look up a bill is:

| Company type                | Bill ID                                        |
|-----------------------------|------------------------------------------------|
| Electricity, Water, Gas     | The customer's phone number (nothing to type)  |
| Internet                    | The home landline number (the customer types it) |

**Adding a new company takes one line.** Add it to the list at the bottom of `main.py`:

```python
companies = [
    Company("North Cairo Electricity", "Electricity", "Phone number", uses_phone=True),
    ...
    Company("Orange Internet", "Internet", "Landline number"),     # ← new company
]
```

Nothing else changes. The "Pay bill" menu loops over this list, so the new company appears automatically.

---

## 8. Classes `Payment`, `BillPayment`, `TuitionPayment`, `MobileRecharge`

These four classes show **inheritance** and **polymorphism**.

### `Payment` (parent)

```python
class Payment:
    KIND = "Payment"

    def __init__(self, amount):
        self.amount = amount

    def describe(self):
        return f"Payment of {self.amount} EGP"

    def after_payment(self, customer):
        pass
```

Every payment has:
- an `amount`
- `KIND`: a **class attribute** (one value shared by the whole class) used as the transaction type
- `describe()`: a readable description
- `after_payment(customer)`: something extra to do after the money is taken. By default it does
  nothing (`pass` means "do nothing").

### `BillPayment` (child)

```python
class BillPayment(Payment):
    KIND = "Bill"

    def __init__(self, amount, company, bill_id):
        super().__init__(amount)
        self.company = company
        self.bill_id = bill_id

    def describe(self):
        return (f"{self.company.category} bill to {self.company.name} "
                f"for {self.company.id_label} {self.bill_id}")
```

- It holds a whole **`Company` object**, not just text, so it can use `company.name`, `company.category`
  and `company.id_label`.
- `bill_id` is the phone or landline number the bill belongs to.
- Example description: `Internet bill to WE Internet for Landline number 0223456789`.
- `super().__init__(amount)` runs the parent's constructor to set `self.amount`.
- It **overrides** `KIND` and `describe()`.

### `TuitionPayment` (child)

```python
class TuitionPayment(Payment):
    KIND = "Tuition"

    def __init__(self, amount, institution_type, institution_name, student_id):
        super().__init__(amount)
        self.institution_type = institution_type
        self.institution_name = institution_name
        self.student_id = student_id

    def describe(self):
        return (f"{self.institution_type} fees to {self.institution_name} "
                f"for student ID {self.student_id}")
```

This class is built the same way. It stores School or College, the institution's name and the student ID.

### `MobileRecharge` (child)

```python
class MobileRecharge(Payment):
    KIND = "Mobile recharge"
    CREDIT_RATIO = 0.70

    def get_credit(self):
        return round(self.amount * self.CREDIT_RATIO, 2)

    def describe(self):
        return f"Recharge gives {self.get_credit()} EGP credit"

    def after_payment(self, customer):
        customer.add_credit(self.get_credit())
```

Recharges in Egypt have about **30% tax**, so each 1 EGP paid gives only **0.70 EGP** of usable credit.

| Paid    | Credit received |
|---------|-----------------|
| 8 EGP   | 5.6 EGP         |
| 10 EGP  | 7.0 EGP         |
| 100 EGP | 70.0 EGP        |

- It has **no `__init__`**, so it uses the parent's directly. `MobileRecharge(8)` sets `self.amount = 8`.
- `CREDIT_RATIO` keeps the ratio in one place. If the tax changes, edit only this number.
- It **overrides `after_payment`** to add credit to the customer. This is the only payment type that
  does something after the money is taken.

### Why this design is useful (polymorphism)

`Wallet.pay()` handles **every** payment type with the same code:

```python
def pay(self, customer, payment):
    fee = self.charge(customer, payment.amount)
    payment.after_payment(customer)
    return self.record(payment.KIND, customer.phone, payment.amount, fee,
                       payment.describe())
```

It never checks which type of payment it received. Python automatically runs the right `describe()` and
`after_payment()`. For a `MobileRecharge`, `after_payment` adds credit; for the others it does nothing.
To add a new payment type, such as a donation, write a new child class. **`Wallet` doesn't change.**

(Bills also use `Wallet.pay_bill`, which **checks** the bill first and **marks it paid** afterwards. Inside,
it still calls this same `pay()`. See section 10.)

---

## 9. Class `Storage`

The only class that touches the file.

### `load()`

```python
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
```

It returns **four things**:
1. `customers`: a dictionary keyed by phone number, like `{"01044566799": <Customer>}`, so finding
   a customer by phone is easy.
2. `zilo`: Zilo's profit account, as a plain `Account`.
3. `transactions`: a list of every `Transaction`.
4. `bills`: a dictionary of bills, like `{"WE Internet|0223456789": 255}`. The key is
   `company name|bill ID`, and the value is the unpaid amount (`0` means nothing to pay).

Notes:
- On the first run there is no file, so it returns empty data and a Zilo account with 0 EGP.
- `isinstance(data, list)`: the **old** file format was only a list of customers. If an old file is
  found, it is treated as the customer list, so old data still loads (see section 14).
- `with open(...) as file:` closes the file automatically when the block ends.

### `save(customers, zilo, transactions)`

```python
def save(self, customers, zilo, transactions, bills):
    data = {
        "zilo_balance": zilo.get_balance(),
        "customers": [customer.to_dict() for customer in customers.values()],
        "transactions": [transaction.to_dict() for transaction in transactions],
        "bills": bills,
    }
    with open(self.file_name, "w") as file:
        json.dump(data, file, indent=4)
```

Example `accounts.json`:

```json
{
    "zilo_balance": 7.1,
    "customers": [
        {
            "name": "amir",
            "balance": 4382.9,
            "phone": "01044566799",
            "pin_hash": "03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4",
            "credit": 77.0
        }
    ],
    "transactions": [
        {
            "ref_id": "ZL000001",
            "kind": "Cash in",
            "phone": "01044566799",
            "amount": 100.0,
            "fee": 1.0,
            "details": "Cash in",
            "receiver": "",
            "time": "2026-11-29 14:46"
        }
    ],
    "bills": {
        "North Cairo Electricity|01044566799": 0,
        "WE Internet|0223456789": 255
    }
}
```

---

## 10. Class `Wallet`

The core logic. It holds all the data and does every operation. It doesn't use `print` or `input`.

```python
class Wallet:
    FEE_RATE = 0.01
    NO_BILL_CHANCE = 0.3
    MIN_BILL = 50
    MAX_BILL = 600

    def __init__(self, storage, companies):
        self.storage = storage
        self.companies = companies
        (self.customers, self.zilo,
         self.transactions, self.bills) = storage.load()
```

- `FEE_RATE = 0.01` means **Zilo takes 1%** of every transaction. To change the profit, change this one number.
- `NO_BILL_CHANCE = 0.3`: when a bill is checked, there is a 30% chance there is **no bill**.
- `MIN_BILL` / `MAX_BILL`: otherwise, the bill is a random amount between 50 and 600 EGP.
- `storage.load()` returns 4 values, and one line unpacks them into 4 variables.

### `save()`

```python
def save(self):
    self.storage.save(self.customers, self.zilo, self.transactions, self.bills)
```

A small helper, so other methods can just call `self.save()`.

### Zilo's profit: `calculate_fee` and `charge`

```python
def calculate_fee(self, amount):
    return round(amount * self.FEE_RATE, 2)

def charge(self, customer, amount):
    if amount <= 0:
        raise ValueError("Amount must be greater than zero.")
    fee = self.calculate_fee(amount)
    customer.withdraw(round(amount + fee, 2))
    if fee > 0:
        self.zilo.deposit(fee)
    return fee
```

`charge` is used by **every operation that takes money out**. Step by step:
1. Calculate the fee, for example 1% of 200 = 2 EGP.
2. Withdraw **amount + fee** (202 EGP) from the customer **in one step**. If the balance is too low,
   it stops here and nothing changes. The customer is never charged half.
3. Give the fee to Zilo's account.
4. Return the fee so it can be stored in the transaction.

`if fee > 0` covers very small amounts. For example, 1% of 0.10 EGP rounds to 0, and `deposit(0)` would raise an error.

### Reference IDs: `record(...)`

```python
def record(self, kind, phone, amount, fee, details, receiver=""):
    ref_id = f"ZL{len(self.transactions) + 1:06d}"
    transaction = Transaction(ref_id, kind, phone, amount, fee, details, receiver)
    self.transactions.append(transaction)
    self.save()
    return transaction
```

Every operation ends by calling `record`:
- **The reference ID** is `ZL` plus the transaction number, padded to 6 digits. `:06d` means "6 digits,
  filled with zeros", so transaction 1 is `ZL000001` and transaction 25 is `ZL000025`.
  Transactions are never deleted (even when a customer deletes their account), so each number is unique.
- It adds the transaction to the list, **saves everything**, and returns it so `App` can show the reference ID.

### Accounts: `find_customer`, `create_account`, `login`, `set_pin`, `delete_account`

```python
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
```

- `create_account` checks that the name isn't empty, that the phone is a valid Egyptian mobile number
  (11 digits, starting with `01`) and that the phone isn't used yet. `set_pin` checks the PIN is 4 digits.
- `login` finds the customer by phone (the username) and checks the PIN. It returns the customer, who
  is then "logged in".
- `set_pin(customer, pin)` sets a PIN and saves. It's used for old accounts without a PIN.
- `delete_account(customer)` removes the customer from the dictionary and saves.

### Money operations

```python
def cash_in(self, customer, amount):
    customer.deposit(amount)
    fee = self.calculate_fee(amount)
    if fee > 0:
        customer.withdraw(fee)
        self.zilo.deposit(fee)
    return self.record("Cash in", customer.phone, amount, fee, "Cash in")
```

**Cash in** is the only operation where money comes *in*, so it works differently: deposit the full
amount, then take the fee out of it. Cashing in 100 EGP gives the customer 99 EGP and Zilo 1 EGP.

```python
def cash_out(self, customer, amount):
    fee = self.charge(customer, amount)
    return self.record("Cash out", customer.phone, amount, fee, "Cash out")
```

**Cash out** takes amount + fee, then records the transaction.

```python
def send_money(self, customer, receiver_phone, amount):
    if receiver_phone == customer.phone:
        raise ValueError("You cannot send money to yourself.")
    receiver = self.find_customer(receiver_phone)
    fee = self.charge(customer, amount)
    receiver.deposit(amount)
    return self.record("Send money", customer.phone, amount, fee,
                       f"To {receiver.name} ({receiver.phone})", receiver.phone)
```

**Send money.** The order of these steps matters:
1. Block sending money to yourself.
2. Find the receiver **before** moving any money. If the phone is wrong, the sender loses nothing.
3. `charge` the sender amount + fee.
4. The receiver gets the **full amount**. The sender pays the fee.
5. Record the transaction with the receiver's phone, so it also appears in the receiver's history.

**`pay(customer, payment)`** is explained in section 8.

### Bills: `bill_key`, `check_bill`, `pay_bill`

The program isn't connected to real companies, so **bills are created randomly the first time an ID is checked**.

```python
def bill_key(self, company, bill_id):
    return f"{company.name}|{bill_id}"

def check_bill(self, company, bill_id):
    key = self.bill_key(company, bill_id)
    if key not in self.bills:
        if random.random() < self.NO_BILL_CHANCE:
            self.bills[key] = 0
        else:
            self.bills[key] = random.randint(self.MIN_BILL, self.MAX_BILL)
        self.save()
    return self.bills[key]
```

- `bill_key` builds one text key from the company and the ID, like `"Town Gas|01044566799"`.
  The same phone number has **separate** bills at different companies.
- `check_bill`:
  1. If this company + ID has **never been checked**, decide randomly:
     - `random.random()` gives a number between 0 and 1. If it's below 0.3 (a 30% chance), there's **no bill** (`0`).
     - Otherwise, `random.randint(50, 600)` picks a random bill amount.
  2. **Save the result.** Checking the same ID again shows the **same** bill instead of a new random one,
     even after the program restarts.
  3. Return the amount (`0` means no bill).

```python
def pay_bill(self, customer, payment):
    if self.check_bill(payment.company, payment.bill_id) == 0:
        raise ValueError("There is no bill to pay.")
    transaction = self.pay(customer, payment)
    self.bills[self.bill_key(payment.company, payment.bill_id)] = 0
    self.save()
    return transaction
```

1. Make sure there really is an unpaid bill.
2. Pay it with the normal `pay()` (amount + Zilo fee, with a reference ID).
3. Set the bill to `0`, meaning **paid**. The next check says "No bills. You're good to go."

If the balance is too low, `pay()` raises an error at step 2, so the bill stays unpaid.

### `history(phone)`

```python
def history(self, phone):
    return [transaction for transaction in self.transactions
            if transaction.phone == phone or transaction.receiver == phone]
```

Returns the transactions this customer **made** or **received** (money sent to them).
This is a *list comprehension*: a short way to build a list with a loop and a condition.

---

## 11. Class `Admin`

```python
class Admin:
    USERNAME = "admin"
    PASSWORD = "admin123"

    def check(self, username, password):
        return username == self.USERNAME and password == self.PASSWORD
```

Returns `True` only if both the username and the password match. Change the login by editing the two class attributes.

---

## 12. Class `App`

The terminal menus. This is the **only** class that uses `input()` and `print()`.

```python
class App:
    def __init__(self, wallet, admin):
        self.wallet = wallet
        self.admin = admin
        self.customer = None
```

`self.customer` holds the **logged-in customer**. It is `None` when nobody is logged in.

### Helpers: `read_amount`, `to_index`, `read_number`, `print_done`

```python
def read_amount(self):
    text = input("Amount (EGP): ")
    try:
        return float(text)
    except ValueError:
        raise ValueError("Amount must be a number.")

def to_index(self, choice, count):
    if not choice.isdigit() or not 1 <= int(choice) <= count:
        raise ValueError("Invalid choice.")
    return int(choice) - 1

def read_number(self, prompt, count):
    return self.to_index(input(prompt).strip(), count)

def print_done(self, transaction):
    print(f"Done. Zilo fee: {transaction.fee:.2f} EGP")
    print(f"Reference ID: {transaction.ref_id}")
```

- `read_amount` turns the typed text into a number, with a friendly error message for text like `abc`.
- `to_index` checks the choice is between 1 and `count` and converts it to a list index:
  the user types `1`, and the list position is `0`.
- `read_number` asks a question and then uses `to_index`. It's used to pick a company or School/College.
- `print_done` shows the fee and **reference ID** after every operation.

### `show_menu(title, options, back_text)`: one function for every menu

```python
def show_menu(self, title, options, back_text="Back"):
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
```

The program has 4 menus (start, customer, customer actions, admin), and **all of them use this one function**.
You give it a title and a list of `(text, method)` pairs:

```python
self.show_menu("Admin", [
    ("View customers", self.view_customers),
    ("View all transactions", self.view_transactions),
    ("View Zilo profit", self.view_profit),
], back_text="Log out")
```

How it works:
- `enumerate(..., start=1)` numbers the options from 1.
- `options[index][1]()` takes the method from the pair and **calls it**.
- `0` leaves the menu (Back, Log out or Exit).
- If a method **returns `True`**, the menu closes too. Only `delete_account` does this, because after
  deleting your account you must be logged out.
- **`try / except ValueError`**: any error raised anywhere (in `Account`, `Wallet` or `App`) is caught
  here and printed as `Error: ...`. The program **keeps running instead of crashing**.

### Start: `run`, `customer_start`, `create_account`

```python
def run(self):
    self.show_menu("Zilo-Cash", [
        ("Customer", self.customer_start),
        ("Admin", self.admin_login),
    ], back_text="Exit")
    print("Goodbye.")
```

The first question is: **Customer or Admin?** Customer leads to `customer_start` (Log in or Create account),
and Admin leads to `admin_login`.

`create_account` asks for the name, the phone (the username) and a new 4-digit PIN.

### `customer_login()`

```python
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
        ...
        ("Delete my account", self.delete_account),
    ], back_text="Log out")
    self.customer = None
```

1. Ask for the phone and find the customer.
2. **Normal case:** ask for the PIN and check it. A wrong PIN raises an error and you go back.
3. **Old account without a PIN:** ask the customer to create one now.
4. Set `self.customer`, which means "logged in", and show the customer menu.
5. When the menu closes (Log out or account deleted), set `self.customer = None`, which means "logged out".

The customer **doesn't type their phone again** for each action. Every action uses `self.customer`.

### Customer actions

Each action follows the same steps: **ask → call wallet → print the result**.

```python
def cash_out(self):
    self.print_done(self.wallet.cash_out(self.customer, self.read_amount()))
```

| Method            | What it does                                                          |
|-------------------|-----------------------------------------------------------------------|
| `show_balance`    | Prints the balance and mobile credit                                  |
| `cash_in`         | Asks for an amount, then deposits (minus the fee)                     |
| `cash_out`        | Asks for an amount, then withdraws (plus the fee)                     |
| `send_money`      | Asks for the receiver's phone and the amount                          |
| `recharge_mobile` | Builds a `MobileRecharge` and also prints the credit added            |
| `pay_bill`        | Picks a company, checks for a bill, then pays it if the user says y   |
| `pay_tuition`     | Asks School or College, then builds a `TuitionPayment`                |
| `show_history`    | Prints the customer's transactions with reference IDs                 |
| `delete_account`  | Asks y/n, deletes the account, and returns `True` to log out          |

`pay_bill` in detail:

```python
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
```

Step by step:
1. List the companies and pick one. The menu loops over the list, so **new companies appear automatically**.
2. **Get the bill ID:**
   - Electricity, Water and Gas (`uses_phone=True`) use the logged-in customer's **phone number**
     automatically. It's printed but not typed.
   - Internet asks for the **landline number**, and it must be digits only.
3. **Check the bill** with `wallet.check_bill`:
   - `0` prints "No bills. You're good to go." and stops.
   - Otherwise it shows the amount and Zilo's fee.
4. Ask "Pay now? (y/n)". The customer **doesn't type the amount**: they pay exactly what the bill says.
5. Pay with `wallet.pay_bill` and print the reference ID.

### Admin: `admin_login`, `view_customers`, `view_transactions`, `view_profit`

```python
def admin_login(self):
    username = input("Username: ").strip()
    password = input("Password: ").strip()
    if not self.admin.check(username, password):
        raise ValueError("Wrong username or password.")
    self.show_menu("Admin", [...], back_text="Log out")
```

After a successful login, the admin can:
- **View customers**: a table with each customer's name, phone, balance and credit.
  The PIN is **never** shown.

  ```python
  print(f"{'Name':<15}{'Phone':<14}{'Balance':>12}{'Credit':>10}")
  ```
  `:<15` means "left-align in 15 characters" and `:>12` means "right-align in 12 characters". Together they
  line the columns up into a table.
- **View all transactions**: every transaction from every customer, with reference IDs.
- **View Zilo profit**: the total fees Zilo has earned.

---

## 13. Example Session

```
===== Zilo-Cash =====
1. Customer
2. Admin
0. Exit
Choose: 1

===== Customer =====
1. Log in
2. Create account
0. Back
Choose: 1
Phone: 01044566799
PIN: 1234

===== Welcome amir =====
1. Show balance
...
Choose: 6
1. North Cairo Electricity (Electricity)
2. South Cairo Electricity (Electricity)
3. Cairo Water Company (Water)
4. Town Gas (Gas)
5. WE Internet (Internet)
Company: 1
Phone number: 01044566799          ← filled in automatically
Bill found: 394.00 EGP (+ Zilo fee 3.94 EGP)
Pay now? (y/n): y
Done. Zilo fee: 3.94 EGP
Reference ID: ZL000004

Choose: 6
Company: 1
Phone number: 01044566799
No bills. You're good to go.       ← already paid

Choose: 6
Company: 5
Landline number: 0223456789        ← typed by the customer
Bill found: 255.00 EGP (+ Zilo fee 2.55 EGP)
Pay now? (y/n): n
Cancelled.

Choose: 0          ← log out
Choose: 2          ← admin
Username: admin
Password: admin123

===== Admin =====
Choose: 1
Name           Phone              Balance    Credit
amir           01044566799        4382.90     77.00
mohamed        01044566788        4600.00      0.00

Choose: 3
Zilo profit: 7.10 EGP
```

---

## 14. Old Data Still Works

Files saved by the older version (a plain list of customers, with no PINs and no transactions) still load:
- `Storage.load` sees a list and treats it as the customers.
- Missing fields get default values: no PIN, 0 credit, 0 Zilo profit, no transactions.
- At an old customer's first login, they are asked to **create a PIN**.
- The next save writes the file in the new format.

---

## 15. Easy to Change

| What                           | Where to change it                         |
|--------------------------------|--------------------------------------------|
| Add a bill company             | Add one `Company(...)` line at the bottom  |
| Zilo's profit percentage       | `Wallet.FEE_RATE`                          |
| Mobile recharge tax            | `MobileRecharge.CREDIT_RATIO`              |
| Chance of no bill              | `Wallet.NO_BILL_CHANCE`                    |
| Random bill range              | `Wallet.MIN_BILL`, `Wallet.MAX_BILL`       |
| Which ID a company uses        | `id_label` / `uses_phone` in its `Company(...)` line |
| Admin username / password      | `Admin.USERNAME`, `Admin.PASSWORD`         |
| New payment type               | A new child class of `Payment`             |

---

## 16. Feature Checklist

| Requirement                                | Where                                                     |
|--------------------------------------------|-----------------------------------------------------------|
| Create and delete accounts, saved in JSON  | `Wallet.create_account`, `Wallet.delete_account`, `Storage` |
| Cash in / cash out                         | `Wallet.cash_in`, `Wallet.cash_out`                       |
| Send money using the other phone number    | `Wallet.send_money`                                       |
| Pay bills to companies                     | `Company` + `BillPayment` + `Wallet.pay_bill`             |
| Check whether there's a bill before paying | `Wallet.check_bill` (random on first check, then saved)   |
| Electricity / Water / Gas ID = phone number | `Company(..., uses_phone=True)`                          |
| Internet ID = landline number              | `Company(..., "Landline number")`                         |
| Pay school or college fees                 | `TuitionPayment` + `Wallet.pay`                           |
| Recharge mobile credit (30% tax)           | `MobileRecharge` + `Wallet.pay`                           |
| Company class, easy to add companies       | `Company` + the `companies` list                          |
| Reference ID on every transaction          | `Transaction` + `Wallet.record`                           |
| Zilo profit account                        | `Wallet.zilo`, `Wallet.FEE_RATE`, `Wallet.charge`         |
| Log in as Customer or Admin                | `App.run`                                                 |
| Customer username = phone, with a PIN      | `Customer.set_pin`, `Wallet.login`                        |
| Admin views name, phone, balance and credit | `App.view_customers`                                     |
