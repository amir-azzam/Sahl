# Zilo-Cash — Database Design Diagrams

These are the diagrams to draw **before** building the MySQL database. Each section has:
- a short explanation of what the diagram is for
- a **prompt to paste into the Visual Paradigm AI Assistant**

Draw them in this order:

| # | Diagram           | Question it answers                          |
|---|-------------------|----------------------------------------------|
| 1 | Use Case Diagram  | *Who* uses the system and *what* can they do? |
| 2 | DFD (Level 0 + 1) | *How* does data move through the system?      |
| 3 | Conceptual ERD    | *What things* do we store, and how are they related? |
| 4 | Logical ERD       | *Which tables*, primary keys and foreign keys? |
| 5 | Physical ERD      | *Which MySQL types* and constraints?          |
| 6 | Data Dictionary   | What does *every column* mean? (a table, not a diagram) |

All diagrams use the **same database design**, described below.

---

## 0. The Database Design (shared by all diagrams)

### Tables

| Table              | Stores                                                        |
|--------------------|---------------------------------------------------------------|
| `customers`        | Wallet customers (name, phone, PIN, balance, credit)          |
| `admins`           | Admin logins                                                  |
| `zilo_account`     | Zilo's profit account (one row)                               |
| `companies`        | Bill companies (electricity, water, gas, internet)            |
| `bills`            | Bills issued by companies, unpaid or paid                     |
| `transactions`     | **Every** money operation, with the reference ID and Zilo fee |
| `transfers`        | Extra details of a *Send money* transaction (the receiver)    |
| `bill_payments`    | Extra details of a *Bill* transaction (which bill)            |
| `tuition_payments` | Extra details of a *Tuition* transaction (school or college)  |
| `mobile_recharges` | Extra details of a *Mobile recharge* transaction (credit added) |

### Design decisions (what changes compared to the JSON file)

1. **Transactions use a supertype / subtype design.**
   Every transaction goes in `transactions`: reference ID, amount, fee, time.
   Types that need extra data also get one row in a detail table: `transfers`, `bill_payments`,
   `tuition_payments` or `mobile_recharges`. The detail table's primary key **is** the `transaction_id`,
   so the link is 1-to-1. This matches the Python classes: `Payment` is the parent of `BillPayment`,
   `TuitionPayment` and `MobileRecharge`.
2. **Bills get their own table** instead of the text key `"WE Internet|0223456789"`.
   A bill has a company, an account number and a status (`UNPAID`, `PAID` or `NO_BILL`).
3. **Companies get their own table**, so a new company is a new row and needs no code change.
4. **Customers are soft-deleted** using an `is_active` column. A deleted customer can't log in anymore,
   but their transactions stay linked to them for history and the admin reports.
5. **Money uses `DECIMAL(12,2)`**, never `FLOAT`, because floats round money wrongly.
6. **The admin password is hashed**, like the customer PIN.
7. **The database forces each detail row to match its transaction type.**
   `transactions` has `UNIQUE (transaction_id, type)`. Each detail table has its own `type` column,
   locked with a CHECK to a single value (e.g. `transfers.type = 'SEND'`), and its foreign key is the
   **pair** `(transaction_id, type)`. So a `SEND` transaction can't get a `bill_payments` row: the pair
   `(id, 'BILL')` doesn't exist in `transactions`. No triggers are needed.
8. **Each typed transaction must have exactly one detail row. The app enforces this, not the database.**
   MySQL checks constraints row by row and can't wait until COMMIT, and the parent row always has to be
   inserted before its detail row. So the app inserts both inside one `START TRANSACTION … COMMIT`
   (all or nothing). A check query finds any transaction that's missing its detail row.
9. **Every fee is linked to the Zilo account.** `transactions.zilo_account_id` is a foreign key to
   `zilo_account`, so you can trace each fee to the account that received it, and
   `zilo_account.balance` can be checked against `SUM(fee)`.

### Relationships

| Relationship                              | Type   |
|-------------------------------------------|--------|
| A customer **makes** many transactions    | 1 : N  |
| A customer **receives** many transfers    | 1 : N  |
| A company **issues** many bills           | 1 : N  |
| A bill **is settled by** one bill payment | 1 : 0..1 |
| A transaction **is a** transfer / bill payment / tuition payment / mobile recharge | 1 : 0..1 (subtype; exactly 1 for SEND / BILL / TUITION / RECHARGE, 0 for CASH_IN / CASH_OUT) |
| Every transaction's fee **goes to** the Zilo account (FK `zilo_account_id`) | N : 1 |

---

## 1. Use Case Diagram

**What it shows:** the people (actors) who use the system and every action (use case) they can do.

### Prompt for Visual Paradigm AI Assistant

```
Create a UML Use Case Diagram for "Zilo-Cash", a mobile-wallet system (similar to Vodafone Cash).

System boundary: "Zilo-Cash System"

Actors:
- User (abstract actor, the parent of Customer and Admin)
- Customer (inherits from User)
- Admin (inherits from User)

Use cases for User (both Customer and Admin):
- Log In
- Log Out

Use cases for Customer:
- Create Account (name, phone number as username, 4-digit PIN)
- View Balance and Mobile Credit
- Cash In
- Cash Out
- Send Money (to another customer's phone number)
- Recharge Mobile Credit (30% tax: 1 EGP paid gives 0.70 EGP credit)
- Pay Bill (electricity, water, gas, internet)
- Pay School / College Fees
- View Transaction History
- Delete Account

Use cases for Admin:
- View Customers (name, phone, balance, credit)
- View All Transactions
- View Zilo Profit

Internal (included) use cases:
- Check Bill
- Calculate Zilo Fee (1% of every transaction)
- Generate Reference ID
- Create PIN

Relationships:
- Generalization: Customer --> User, Admin --> User
- <<include>>: Cash In, Cash Out, Send Money, Recharge Mobile Credit, Pay Bill,
  Pay School / College Fees each include "Calculate Zilo Fee" and "Generate Reference ID"
- <<include>>: Pay Bill includes "Check Bill"
- <<include>>: Create Account includes "Create PIN"
- <<extend>>: "Create PIN" extends "Log In" (only for old accounts that have no PIN yet)
- Every Customer and Admin use case except Create Account requires the actor to be logged in.

Layout: Customer on the left, Admin on the right, User above both,
customer use cases on the left side of the boundary, admin use cases on the right side,
and the included use cases in the middle.
```

---

## 2. Data Flow Diagram (DFD)

**What it shows:** how data moves between the users, the processes and the data stores. Draw two levels:
- **Level 0 (Context diagram):** the whole system as **one** process.
- **Level 1:** that process broken into its main sub-processes, with the data stores.

### Prompt 2a: Level 0 (Context Diagram)

```
Create a Level 0 Data Flow Diagram (Context Diagram) for "Zilo-Cash", a mobile-wallet system.
Use Gane-Sarson notation.

One process in the center:
- 0  Zilo-Cash System

External entities:
- Customer
- Admin

Data flows from Customer to the system:
- Registration details (name, phone, PIN)
- Login credentials (phone, PIN)
- Transaction request (type, amount, receiver phone)
- Bill request (company, bill ID / landline number)
- Tuition details (school or college, institution name, student ID, amount)
- Delete account request

Data flows from the system to Customer:
- Balance and mobile credit
- Bill details (amount found, or "no bill")
- Transaction confirmation (reference ID, Zilo fee)
- Transaction history
- Error messages

Data flows from Admin to the system:
- Admin credentials (username, password)
- Report request

Data flows from the system to Admin:
- Customer list (name, phone, balance, credit)
- All transactions list
- Zilo profit total
```

### Prompt 2b: Level 1

```
Create a Level 1 Data Flow Diagram for "Zilo-Cash", a mobile-wallet system.
Use Gane-Sarson notation.

External entities:
- Customer
- Admin

Processes:
- 1.0 Manage Customer Account (create account, log in, create PIN, delete account)
- 2.0 Process Wallet Transaction (cash in, cash out, send money)
- 3.0 Process Payment (pay bill, pay school/college fees, recharge mobile credit)
- 4.0 Check Bill
- 5.0 Collect Zilo Fee and Record Transaction (calculate 1% fee, generate reference ID)
- 6.0 View Transaction History
- 7.0 Admin Reporting (log in, view customers, view transactions, view Zilo profit)

Data stores:
- D1 Customers
- D2 Companies
- D3 Bills
- D4 Transactions
- D5 Zilo Account
- D6 Admins

Data flows:
- Customer -> 1.0 : registration details, login credentials, delete request
- 1.0 <-> D1 Customers : read / write customer record (phone, PIN hash, active status)
- 1.0 -> Customer : login result, account confirmation

- Customer -> 2.0 : amount, receiver phone
- 2.0 <-> D1 Customers : read balance, update sender and receiver balances
- 2.0 -> 5.0 : transaction amount and type
- 2.0 -> Customer : confirmation

- Customer -> 3.0 : payment request (company / tuition details / recharge amount)
- 3.0 -> 4.0 : company and bill ID (phone number or landline number)
- 4.0 <-> D2 Companies : read company and its ID type
- 4.0 <-> D3 Bills : read existing bill, or create a random bill on first check
- 4.0 -> 3.0 : bill amount (or no bill)
- 3.0 <-> D1 Customers : update balance, add mobile credit
- 3.0 -> D3 Bills : mark bill as paid
- 3.0 -> 5.0 : payment amount and type
- 3.0 -> Customer : bill details, confirmation

- 5.0 -> D5 Zilo Account : add fee to Zilo balance
- 5.0 -> D4 Transactions : write transaction (reference ID, amount, fee, time)
- 5.0 -> Customer : reference ID and fee

- Customer -> 6.0 : history request
- 6.0 <- D4 Transactions : read the customer's transactions
- 6.0 -> Customer : transaction history

- Admin -> 7.0 : admin credentials, report request
- 7.0 <- D6 Admins : verify credentials
- 7.0 <- D1 Customers : read customer data
- 7.0 <- D4 Transactions : read all transactions
- 7.0 <- D5 Zilo Account : read Zilo profit
- 7.0 -> Admin : customer list, transactions list, Zilo profit
```

---

## 3. Conceptual ERD (Chen Notation)

**What it shows:** the things the app stores (entities), their attributes and how they relate.
It has no data types and no foreign keys yet.

### Prompt for Visual Paradigm AI Assistant

```
Create a Conceptual Entity Relationship Diagram in Chen notation for "Zilo-Cash", a mobile-wallet system.
Entities are rectangles, attributes are ovals (key attributes underlined),
and relationships are diamonds. Show the cardinality on each relationship.

Entities and attributes:
- Customer: customer_id (key), name, phone (unique), pin_hash, balance, credit, is_active, created_at
- Admin: admin_id (key), username (unique), password_hash
- Zilo Account: account_id (key), name, balance
- Company: company_id (key), name, category, id_label, uses_phone
- Bill: bill_id (key), account_number, amount, status, created_at, paid_at
- Transaction: transaction_id (key), ref_id (unique), type, amount, fee, created_at

Specialization (ISA) of Transaction into subtypes, using the attribute "type" as the discriminator.
It is DISJOINT (a transaction is at most one subtype) and attribute-defined by type:
- type = SEND     -> exactly one Transfer: (no extra attributes; it is linked to the receiver)
- type = BILL     -> exactly one Bill Payment: (no extra attributes; it is linked to the bill)
- type = TUITION  -> exactly one Tuition Payment: institution_type, institution_name, student_id
- type = RECHARGE -> exactly one Mobile Recharge: credit_added
- type = CASH_IN / CASH_OUT -> no subtype
Mark the specialization as disjoint (d) and write "type" on the line to the ISA circle.
Add a note: "Each SEND / BILL / TUITION / RECHARGE transaction has exactly one subtype row
(the app enforces this by inserting both rows in one database transaction)."

Relationships:
- Customer MAKES Transaction : 1 to N (a customer makes many transactions; each transaction is made by one customer)
- Customer RECEIVES Transfer : 1 to N (a customer can receive many transfers; each transfer has one receiver)
- Company ISSUES Bill : 1 to N
- Bill Payment SETTLES Bill : 1 to 1 (a bill is paid at most once)
- Transaction EARNS FEE FOR Zilo Account : N to 1

Admin is a standalone entity: it reads data but has no stored relationship.
```

---

## 4. Logical ERD (Crow's Foot Notation)

**What it shows:** the real tables, with **PK** (primary key) and **FK** (foreign key) marked, and
crow's foot lines between them. It is normalized to **3NF**.

### Prompt for Visual Paradigm AI Assistant

```
Create a Logical Entity Relationship Diagram in Crow's Foot notation for "Zilo-Cash", a mobile-wallet system.
Show every table with its columns, and mark PK, FK and UNIQUE. Do not show data types.
The database is normalized to 3NF.

Tables:

customers
- customer_id (PK)
- name
- phone (UNIQUE)
- pin_hash
- balance
- credit
- is_active
- created_at

admins
- admin_id (PK)
- username (UNIQUE)
- password_hash

zilo_account
- account_id (PK)
- name
- balance

companies
- company_id (PK)
- name (UNIQUE)
- category
- id_label
- uses_phone

bills
- bill_id (PK)
- company_id (FK -> companies.company_id)
- account_number
- amount
- status
- created_at
- paid_at

transactions
- transaction_id (PK)
- ref_id (UNIQUE)
- customer_id (FK -> customers.customer_id)
- zilo_account_id (FK -> zilo_account.account_id)
- type
- amount
- fee
- created_at
- UNIQUE (transaction_id, type)

transfers
- transaction_id (PK, FK)
- type (FK, always 'SEND')
- receiver_id (FK -> customers.customer_id)
- FK (transaction_id, type) -> transactions (transaction_id, type)

bill_payments
- transaction_id (PK, FK)
- type (FK, always 'BILL')
- bill_id (FK -> bills.bill_id, UNIQUE)
- FK (transaction_id, type) -> transactions (transaction_id, type)

tuition_payments
- transaction_id (PK, FK)
- type (FK, always 'TUITION')
- institution_type
- institution_name
- student_id
- FK (transaction_id, type) -> transactions (transaction_id, type)

mobile_recharges
- transaction_id (PK, FK)
- type (FK, always 'RECHARGE')
- credit_added
- FK (transaction_id, type) -> transactions (transaction_id, type)

Relationships (crow's foot):
- customers ||--o{ transactions : one customer makes zero or many transactions
- zilo_account ||--o{ transactions : the Zilo account receives the fee of zero or many transactions
- customers ||--o{ transfers : one customer receives zero or many transfers (via receiver_id)
- companies ||--o{ bills : one company issues zero or many bills
- bills ||--o| bill_payments : one bill is settled by zero or one bill payment
- transactions ||--o| transfers : one transaction has zero or one transfer detail
- transactions ||--o| bill_payments : one transaction has zero or one bill payment detail
- transactions ||--o| tuition_payments : one transaction has zero or one tuition detail
- transactions ||--o| mobile_recharges : one transaction has zero or one recharge detail
(The four detail relationships use the composite key (transaction_id, type).)

admins has no foreign keys (it stands alone).

Add a note next to transactions:
"type decides the detail table: SEND -> transfers, BILL -> bill_payments, TUITION -> tuition_payments,
RECHARGE -> mobile_recharges, CASH_IN / CASH_OUT -> none. The composite FK stops a wrong match.
That each typed transaction has its detail row is enforced by the app (one DB transaction)."

Layout: transactions in the center, with its four detail tables around it;
customers on the left; companies and bills on the right; admins and zilo_account at the top.
```

---

## 5. Physical ERD (MySQL)

**What it shows:** the logical ERD plus **real MySQL data types and constraints**. You turn this diagram
into `CREATE TABLE` statements later.

### Prompt for Visual Paradigm AI Assistant

```
Create a Physical Entity Relationship Diagram for a MySQL 8 database called "zilo_cash",
using Crow's Foot notation. Show every column with its MySQL data type, PK, FK, UNIQUE,
NOT NULL, DEFAULT and AUTO_INCREMENT.

customers
- customer_id   INT            PK, AUTO_INCREMENT
- name          VARCHAR(100)   NOT NULL
- phone         CHAR(11)       NOT NULL, UNIQUE
- pin_hash      CHAR(64)       NOT NULL
- balance       DECIMAL(12,2)  NOT NULL, DEFAULT 0.00, CHECK (balance >= 0)
- credit        DECIMAL(10,2)  NOT NULL, DEFAULT 0.00, CHECK (credit >= 0)
- is_active     BOOLEAN        NOT NULL, DEFAULT TRUE
- created_at    DATETIME       NOT NULL, DEFAULT CURRENT_TIMESTAMP

admins
- admin_id      INT            PK, AUTO_INCREMENT
- username      VARCHAR(50)    NOT NULL, UNIQUE
- password_hash CHAR(64)       NOT NULL

zilo_account
- account_id    INT            PK, AUTO_INCREMENT
- name          VARCHAR(50)    NOT NULL, DEFAULT 'Zilo'
- balance       DECIMAL(14,2)  NOT NULL, DEFAULT 0.00

companies
- company_id    INT            PK, AUTO_INCREMENT
- name          VARCHAR(100)   NOT NULL, UNIQUE
- category      ENUM('Electricity','Water','Gas','Internet')  NOT NULL
- id_label      VARCHAR(30)    NOT NULL
- uses_phone    BOOLEAN        NOT NULL, DEFAULT FALSE

bills
- bill_id        INT           PK, AUTO_INCREMENT
- company_id     INT           NOT NULL, FK -> companies.company_id (ON DELETE RESTRICT)
- account_number VARCHAR(15)   NOT NULL
- amount         DECIMAL(10,2) NOT NULL, DEFAULT 0.00
- status         ENUM('UNPAID','PAID','NO_BILL')  NOT NULL, DEFAULT 'UNPAID'
- created_at     DATETIME      NOT NULL, DEFAULT CURRENT_TIMESTAMP
- paid_at        DATETIME      NULL
- INDEX (company_id, account_number)

transactions
- transaction_id  INT           PK, AUTO_INCREMENT
- ref_id          CHAR(8)       NOT NULL, UNIQUE   (format ZL000001)
- customer_id     INT           NOT NULL, FK -> customers.customer_id (ON DELETE RESTRICT)
- zilo_account_id INT           NOT NULL, DEFAULT 1, FK -> zilo_account.account_id (ON DELETE RESTRICT)
- type            ENUM('CASH_IN','CASH_OUT','SEND','BILL','TUITION','RECHARGE')  NOT NULL
- amount          DECIMAL(12,2) NOT NULL, CHECK (amount > 0)
- fee             DECIMAL(10,2) NOT NULL, DEFAULT 0.00, CHECK (fee >= 0)
- created_at      DATETIME      NOT NULL, DEFAULT CURRENT_TIMESTAMP
- UNIQUE (transaction_id, type)
- INDEX (customer_id)

transfers
- transaction_id INT            PK
- type           ENUM(same 6 values as transactions.type)  NOT NULL, DEFAULT 'SEND', CHECK (type = 'SEND')
- receiver_id    INT            NOT NULL, FK -> customers.customer_id (ON DELETE RESTRICT)
- FK (transaction_id, type) -> transactions (transaction_id, type) (ON DELETE RESTRICT)

bill_payments
- transaction_id INT            PK
- type           ENUM(same 6 values as transactions.type)  NOT NULL, DEFAULT 'BILL', CHECK (type = 'BILL')
- bill_id        INT            NOT NULL, UNIQUE, FK -> bills.bill_id (ON DELETE RESTRICT)
- FK (transaction_id, type) -> transactions (transaction_id, type) (ON DELETE RESTRICT)

tuition_payments
- transaction_id   INT                        PK
- type             ENUM(same 6 values as transactions.type)  NOT NULL, DEFAULT 'TUITION', CHECK (type = 'TUITION')
- institution_type ENUM('School','College')   NOT NULL
- institution_name VARCHAR(150)               NOT NULL
- student_id       VARCHAR(30)                NOT NULL
- FK (transaction_id, type) -> transactions (transaction_id, type) (ON DELETE RESTRICT)

mobile_recharges
- transaction_id INT               PK
- type           ENUM(same 6 values as transactions.type)  NOT NULL, DEFAULT 'RECHARGE', CHECK (type = 'RECHARGE')
- credit_added   DECIMAL(10,2)     NOT NULL
- FK (transaction_id, type) -> transactions (transaction_id, type) (ON DELETE RESTRICT)

Relationships: the same as the logical design
(customers 1-N transactions, zilo_account 1-N transactions, customers 1-N transfers as receiver,
companies 1-N bills, bills 1-0..1 bill_payments, transactions 1-0..1 each detail table
through the composite key (transaction_id, type)).
```

---

## 6. Data Dictionary

**What it is:** a reference table of every column: its type, its constraints and what it means.
It isn't drawn in Visual Paradigm. It goes in your report as tables, like the ones below.

**Key:** PK = primary key, FK = foreign key, UQ = unique, NN = not null, AI = auto increment.

### Table `customers`: wallet customers

| Column        | Type          | Constraints          | Default           | Description                                  |
|---------------|---------------|----------------------|-------------------|----------------------------------------------|
| `customer_id` | INT           | PK, AI               |                   | Unique number for each customer              |
| `name`        | VARCHAR(100)  | NN                   |                   | Customer's full name                         |
| `phone`       | CHAR(11)      | NN, UQ               |                   | Egyptian mobile (11 digits, starts `01`). Used as the **username** and as the bill ID for electricity / water / gas |
| `pin_hash`    | CHAR(64)      | NN                   |                   | SHA-256 hash of the 4-digit PIN (the real PIN is never stored) |
| `balance`     | DECIMAL(12,2) | NN, CHECK ≥ 0        | 0.00              | Wallet money in EGP                          |
| `credit`      | DECIMAL(10,2) | NN, CHECK ≥ 0        | 0.00              | Mobile credit for calls in EGP               |
| `is_active`   | BOOLEAN       | NN                   | TRUE              | FALSE = account deleted (soft delete)        |
| `created_at`  | DATETIME      | NN                   | CURRENT_TIMESTAMP | When the account was created                 |

### Table `admins`: system administrators

| Column          | Type        | Constraints | Default | Description                     |
|-----------------|-------------|-------------|---------|---------------------------------|
| `admin_id`      | INT         | PK, AI      |         | Unique number for each admin    |
| `username`      | VARCHAR(50) | NN, UQ      |         | Admin login name                |
| `password_hash` | CHAR(64)    | NN          |         | SHA-256 hash of the password    |

### Table `zilo_account`: Zilo's profit account

| Column       | Type          | Constraints | Default | Description                              |
|--------------|---------------|-------------|---------|------------------------------------------|
| `account_id` | INT           | PK, AI      |         | Account number (only one row exists)     |
| `name`       | VARCHAR(50)   | NN          | 'Zilo'  | Account name                             |
| `balance`    | DECIMAL(14,2) | NN          | 0.00    | Total fees Zilo has earned, in EGP        |

### Table `companies`: companies the customer pays bills to

| Column       | Type         | Constraints | Default | Description                                         |
|--------------|--------------|-------------|---------|-----------------------------------------------------|
| `company_id` | INT          | PK, AI      |         | Unique number for each company                      |
| `name`       | VARCHAR(100) | NN, UQ      |         | Company name, e.g. `WE Internet`                    |
| `category`   | ENUM         | NN          |         | `Electricity`, `Water`, `Gas` or `Internet`         |
| `id_label`   | VARCHAR(30)  | NN          |         | ID used to find the bill, e.g. `Phone number`, `Landline number` |
| `uses_phone` | BOOLEAN      | NN          | FALSE   | TRUE = the customer's phone number is the bill ID   |

### Table `bills`: bills issued by companies

| Column           | Type          | Constraints | Default           | Description                                       |
|------------------|---------------|-------------|-------------------|---------------------------------------------------|
| `bill_id`        | INT           | PK, AI      |                   | Unique number for each bill                       |
| `company_id`     | INT           | FK, NN      |                   | The company that issued the bill → `companies`     |
| `account_number` | VARCHAR(15)   | NN          |                   | The phone number (electricity / water / gas) or landline number (internet) |
| `amount`         | DECIMAL(10,2) | NN          | 0.00              | Bill amount in EGP (random 50–600 on first check)  |
| `status`         | ENUM          | NN          | 'UNPAID'          | `UNPAID`, `PAID` or `NO_BILL`                      |
| `created_at`     | DATETIME      | NN          | CURRENT_TIMESTAMP | When the bill was first checked or created        |
| `paid_at`        | DATETIME      | NULL        |                   | When it was paid (empty if unpaid)                |

### Table `transactions`: every money operation

| Column           | Type          | Constraints   | Default           | Description                                      |
|------------------|---------------|---------------|-------------------|--------------------------------------------------|
| `transaction_id` | INT           | PK, AI        |                   | Internal unique number                           |
| `ref_id`         | CHAR(8)       | NN, UQ        |                   | Reference ID shown to the customer, e.g. `ZL000004` |
| `customer_id`    | INT           | FK, NN        |                   | The customer who made it → `customers`            |
| `zilo_account_id`| INT           | FK, NN        | 1                 | The account that receives the fee → `zilo_account` |
| `type`           | ENUM          | NN            |                   | `CASH_IN`, `CASH_OUT`, `SEND`, `BILL`, `TUITION`, `RECHARGE`. Decides which detail table it has |
| `amount`         | DECIMAL(12,2) | NN, CHECK > 0 |                   | Amount of the operation in EGP                   |
| `fee`            | DECIMAL(10,2) | NN, CHECK ≥ 0 | 0.00              | Zilo's fee (1% of the amount)                    |
| `created_at`     | DATETIME      | NN            | CURRENT_TIMESTAMP | When it happened                                 |

Extra constraint: `UNIQUE (transaction_id, type)`. The detail tables reference this pair, so a detail
row can only point to a transaction of the matching type.

### Table `transfers`: details of *Send money*

| Column           | Type | Constraints | Description                                   |
|------------------|------|-------------|-----------------------------------------------|
| `transaction_id` | INT  | PK, FK      | The transaction it belongs to → `transactions` |
| `type`           | ENUM (same 6 values as `transactions.type`) | FK, NN, CHECK = 'SEND' | Always `SEND`. With `transaction_id`, it forms the FK → `transactions (transaction_id, type)` |
| `receiver_id`    | INT  | FK, NN      | The customer who received the money → `customers` |

### Table `bill_payments`: details of *Pay bill*

| Column           | Type | Constraints | Description                                   |
|------------------|------|-------------|-----------------------------------------------|
| `transaction_id` | INT  | PK, FK      | The transaction it belongs to → `transactions` |
| `type`           | ENUM (same 6 values as `transactions.type`) | FK, NN, CHECK = 'BILL' | Always `BILL`. Part of the FK → `transactions (transaction_id, type)` |
| `bill_id`        | INT  | FK, NN, UQ  | The bill that was paid → `bills` (UQ: a bill can only be paid once) |

### Table `tuition_payments`: details of *Pay school / college fees*

| Column             | Type         | Constraints | Description                                   |
|--------------------|--------------|-------------|-----------------------------------------------|
| `transaction_id`   | INT          | PK, FK      | The transaction it belongs to → `transactions` |
| `type`             | ENUM (same 6 values as `transactions.type`) | FK, NN, CHECK = 'TUITION' | Always `TUITION`. Part of the FK → `transactions (transaction_id, type)` |
| `institution_type` | ENUM         | NN          | `School` or `College`                         |
| `institution_name` | VARCHAR(150) | NN          | e.g. `Cairo University`                       |
| `student_id`       | VARCHAR(30)  | NN          | The student's ID at that institution          |

### Table `mobile_recharges`: details of *Recharge mobile credit*

| Column           | Type          | Constraints | Description                                         |
|------------------|---------------|-------------|-----------------------------------------------------|
| `transaction_id` | INT           | PK, FK      | The transaction it belongs to → `transactions`       |
| `type`           | ENUM (same 6 values as `transactions.type`) | FK, NN, CHECK = 'RECHARGE' | Always `RECHARGE`. Part of the FK → `transactions (transaction_id, type)` |
| `credit_added`   | DECIMAL(10,2) | NN          | Credit given after the 30% tax (amount × 0.70)       |

---

## Notes for the Report

- **Normalization (3NF):** every non-key column depends only on its table's primary key.
  Company details live only in `companies`, so a bill stores just `company_id`. Subtype details live
  only in their own tables, so `transactions` has no empty columns for unrelated types.
- **Type ↔ detail table rule:** the composite FK `(transaction_id, type)` makes a wrong match impossible
  (a `SEND` can't have a `bill_payments` row). That a typed transaction **has** its detail row can't be
  forced by MySQL, because it can't delay a check until COMMIT. The app inserts both rows in one database
  transaction, and a check query finds any transaction without its detail row.
  The detail tables use `ON DELETE RESTRICT`, not `CASCADE`. MySQL doesn't allow a cascade on a column
  that has a CHECK, and transactions are never deleted anyway.
- **The detail tables' `type` must be the same ENUM as `transactions.type`** (all 6 values), locked to
  one value by the CHECK. MySQL stores an ENUM as its position number, so a short `ENUM('BILL')`
  (BILL = #1) would be compared with `SEND` (#1 in the parent): tested, it **accepted** a BILL detail
  row for a SEND transaction and **rejected** the correct one.
- **Fee traceability:** `transactions.zilo_account_id` links every fee to `zilo_account`.
  Check: `zilo_account.balance` should equal `SUM(transactions.fee)`.
- **Why soft delete:** deleting a customer row would break the links from their old transactions
  (`ON DELETE RESTRICT` prevents that). Setting `is_active = FALSE` keeps the history and blocks login.
- **Why `DECIMAL` for money:** `FLOAT` stores approximate values (0.1 + 0.2 = 0.30000000000000004).
  `DECIMAL(12,2)` stores exact piastres.
- **Mapping to the Python classes:**

| Python class      | Database table(s)                         |
|-------------------|-------------------------------------------|
| `Customer`        | `customers`                               |
| `Account` (Zilo)  | `zilo_account`                            |
| `Admin`           | `admins`                                  |
| `Company`         | `companies`                               |
| `Transaction`     | `transactions`                            |
| `Payment` children | `bill_payments`, `tuition_payments`, `mobile_recharges` |
| Send money        | `transfers`                               |
| `Wallet.bills`    | `bills`                                   |
