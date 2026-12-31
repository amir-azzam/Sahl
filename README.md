# Sahl

A mobile wallet similar to Vodafone Cash. It was first called Zilo-Cash, so the database,
the Django project (`zilo_cash`, `zilo`) and some code keep that name. It was built in steps:

| Step | Folder | What it is |
|---|---|---|
| **Task 1** | `task-1/` | Terminal app in plain Python OOP, saves to `accounts.json` |
| **Task 2** | `task-2/` | Database design: diagrams, normalization, MySQL code |
| **Task 3** | `task-3/` | Web API: Django + DRF + dynamic-rest on PostgreSQL, with Django admin and Swagger docs |
| **Website** | `task-5/` | React wallet and admin panel that use the API |
| **Operator portal** | `simulator-web/` | Separate website for the pretend bank, ATM and SMS phone (port 5184) |
| **Phone app** | `mobile-app/sahl_flutter/` | Flutter app that uses the API |

Each step builds on the one before. The OOP classes from task 1 became the
tables in task 2 and the Django models in task 3, and the basic money rules are
the same in all three. National ID checks, the ATM and bank deposits are only in task 3
and its apps.

---

## What the wallet does

**Customer** (logs in with phone + 4-digit PIN):
create account, log in, change PIN, check balance, cash in, cash out,
send money to another customer, recharge mobile credit, check and pay bills
(electricity, water, gas, internet), pay school/college fees, view history,
make a 24-hour virtual card, add friends, ask friends for money, delete account.
(The card and friends are in task 2, task 3, the website and the iPhone app.)

In task 3, a customer also uploads a National ID, asks the bank for deposits and takes cash
out of the Sahl ATM with an SMS code.

**Admin:** view customers, view all transactions, view Sahl's profit, check National IDs,
pause a customer and put cash into the ATM.

### Rules (same in every task)

| Rule | Value |
|---|---|
| Sahl fee | **1%** of every operation, rounded to 2 decimals. It goes to Sahl's profit account. |
| Cash in | Money comes in, then the 1% fee is taken from it |
| Cash out / send / pay | The customer pays amount + 1% fee |
| 24-hour card | Limit 50 to 5,000 EGP plus the 1% fee. Unspent money comes back when the card ends |
| Mobile recharge | 30% tax: paying 100 EGP gives **70 EGP** credit |
| Reference ID | `ZL000001`, `ZL000002`, ... one per transaction |
| Phone | 11 digits, starts with `01` |
| PIN | exactly 4 digits, stored hashed (never as plain text) |
| Companies | North Cairo Electricity, South Cairo Electricity, Cairo Water Company, Town Gas (all use the customer's phone as the bill ID), WE Internet (uses a landline number) |

---

## Task 1: terminal app (`task-1/`)

```bash
cd task-1
python3 main.py
```

- Plain Python, standard library only (`hashlib`, `json`, `os`, `random`, `datetime`).
- 12 classes: `Account` → `Customer`, `Transaction`, `Company`,
  `Payment` → `BillPayment` / `TuitionPayment` / `MobileRecharge`,
  `Storage`, `Wallet`, `Admin`, `App`.
- OOP used: inheritance (`Customer(Account)`, the payment classes),
  encapsulation (private `__balance`, `__pin_hash`), polymorphism
  (`Wallet.pay()` takes any payment), one job per class.
- Data is saved to `task-1/accounts.json`.
- Admin login: `admin` / `admin`.
- Bills are random the first time you check an ID (30% chance of no bill).


---

## Task 2: database design (`task-2/`)

The task 1 data moved into a relational database design (MySQL).

| File | What's inside |
|---|---|
| `DATABASE-DIAGRAMS.md` | Use case diagram, DFDs (context + level 1), Conceptual ERD (Chen), Logical ERD (Crow's Foot), Physical ERD, data dictionary |
| `NORMALIZATION.md` | Step by step from UNF → 1NF → 2NF → 3NF → BCNF, with tables at each step |
| `SQL-CODE.md` | Full MySQL script: create the 10 tables, seed data, a view, every app operation as SQL (Q4–Q20), joins, subqueries, aggregation (`GROUP BY`, `HAVING`, `ROLLUP`, window functions), integrity checks, and "should fail" tests |
| `*.png` | The diagrams as images |

Main design ideas:
- `transactions` is a **supertype** table. `transfers`, `bill_payments`,
  `tuition_payments` and `mobile_recharges` are its **subtypes** (disjoint by `type`).
- A composite foreign key `(transaction_id, type)` makes sure, for example,
  that a "SEND" transaction can only have a `transfers` row.
- Money is `DECIMAL(12,2)`, accounts are soft-deleted (`is_active`), and every
  fee is traceable to `zilo_account`.

Run it: open `SQL-CODE.md`, copy the parts in order into MySQL Workbench, and run.

---

## Task 3: Django web API (`task-3/`)

The same wallet as a web API.

| Requirement | How it's done |
|---|---|
| Django admin | `/admin/`: customers, companies, schools/colleges, bills, transactions, Sahl's profit. Admin = Django staff user. |
| ORM models for the classes | Each class in `task-1/main.py` became a model in `zilo/models.py`. Inheritance is kept: `Customer(Account)`, `BillPayment(Payment(Transaction))` |
| API for each action | One endpoint per menu action: `/api/cash-in/`, `/api/send/`, `/api/pay-bill/`, ... |
| Filtering, sorting and more | `filter{amount.gte}=500`, `sort[]=-amount`, `include[]=customer.*`, `exclude[]=details`, `page`, `per_page` on every list |
| DRF dynamic-rest | List endpoints use `DynamicModelViewSet` + `DynamicModelSerializer` |
| Docs on localhost | Swagger at `/api/docs/`, ReDoc at `/api/redoc/` |
| Database | PostgreSQL (also opens in DBeaver) |

Quick start (full steps, including PostgreSQL setup, are in `task-3/README.md`):

```bash
cd task-3
uv venv -p 3.12 .venv && source .venv/bin/activate
uv pip install -r requirements.txt
python manage.py migrate
python manage.py seed          # 30 customers, bills, 150 transactions, admin user
SIMULATORS_ENABLED=1 python manage.py runserver   # open http://localhost:8000/api/docs/
python manage.py test zilo -v 2   # 262 tests, prints each one
```

> **Warning: `SIMULATORS_ENABLED=1` is only for development and demos.** It opens public
> endpoints that create money and that list customer names and phone numbers, without a login.
> Never use it on a public server or with real data.

> **Warning: auto-accept deposits (`auto_approve_deposits`).** While it is on, every deposit
> adds money at once. While it is off, a deposit waits for the pretend bank. Turn it on before
> you start the API without simulators. Otherwise deposits wait and nobody can decide them.

National ID photos are saved in `task-3/private_kyc/`. Set `PRIVATE_KYC_ROOT` to use another
folder. Keep it outside any folder that a web server sends out.

The operator portal (`simulator-web/`) runs on port 5184 and needs the simulators on. The
wallet website and the phone app have no link to it.

| Login | |
|---|---|
| Admin (`/admin/`) | `admin` / `admin123` |
| Customer | `01012345678` / PIN `1234` (Ahmed) |

What changed from task 1 to task 3:

| Task 1 | Task 3 |
|---|---|
| JSON file | PostgreSQL through the Django ORM |
| `float` money | `Decimal` money (exact) |
| SHA-256 PIN | Django PBKDF2 + salt (much harder to crack) |
| `Admin` class with admin/admin | Django staff user + Django admin site |
| Delete account removes it | Soft delete: the account is kept but can't log in |
| Random bills | Bills added by the admin |
| Customer types any school name | Admin keeps a list of schools/colleges, customer picks one |
| Terminal menus | REST API + Swagger |
| Save at the end | Every operation is atomic (all or nothing) with row locks |

📄 **`task-3/README.md`** covers setup, every endpoint and the filter examples.

---

## Folder layout

```
et3-project-1/
├── README.md               ← this file
├── task-1/                 Task 1: terminal app
│   ├── main.py
│   └── accounts.json       saved data
├── task-2/                 Task 2: database design + SQL
│   ├── DATABASE-DIAGRAMS.md
│   ├── NORMALIZATION.md
│   ├── SQL-CODE.md
│   └── *.png
├── task-3/                 Task 3: Django API
│   ├── README.md
│   ├── requirements.txt
│   ├── manage.py
│   ├── zilo_cash/          settings + main URLs
│   └── zilo/               models, wallet, API, admin, tests, seed
├── task-5/                 React website (wallet and admin)
├── simulator-web/          operator portal: pretend bank, ATM and SMS phone
└── mobile-app/             sahl_flutter/ (Flutter app), ZiloCash/ (older iPhone app)
```
