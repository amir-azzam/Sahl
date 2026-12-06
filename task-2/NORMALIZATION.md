# Zilo-Cash — Database Normalization

This file explains, step by step, how the Zilo-Cash data was normalized to get the 10 tables in
`DATABASE-DIAGRAMS.md` (§5 Physical ERD). We start from the data as the app stores it today in
`accounts.json`, then apply **1NF → 2NF → 3NF**, and finally check **BCNF**.

---

## 0. Words used in this file

| Term | Meaning |
|---|---|
| **Functional dependency (FD)** `A → B` | If you know `A`, there's only one possible `B`. Example: `phone → name` (one phone number belongs to one customer name). |
| **Candidate key** | A column (or columns) that identifies a row uniquely. |
| **Primary key (PK)** | The candidate key we pick to identify rows. |
| **Partial dependency** | A column depends on **part** of a composite key, not the whole key. Breaks **2NF**. |
| **Transitive dependency** | A non-key column depends on **another non-key column**: `key → X → Y`. Breaks **3NF**. |
| **Surrogate key** | An artificial number ID (`customer_id`, `AUTO_INCREMENT`) used instead of a real-world value. |

---

## 1. Starting point: Unnormalized Form (UNF)

The JSON file keeps each customer with all of their data, plus a separate `bills` dictionary:

```json
{
  "customers": [{"name": "Ahmed", "phone": "01012345678", "pin_hash": "9af1...", "balance": 900.0, "credit": 70.0}],
  "transactions": [{"ref_id": "ZL000004", "kind": "Bill", "phone": "01012345678", "amount": 179.0, "fee": 1.79,
                    "details": "WE Internet bill (0223456789)", "receiver": "", "time": "2026-11-29 14:46"}],
  "bills": {"WE Internet|0223456789": 179, "Town Gas|01012345678": 0}
}
```

If we put everything about one customer in a single record, we get one row per customer with a
**repeating group** of transactions inside it:

**CUSTOMER_UNF**

| phone | name | pin_hash | balance | credit | transactions (repeating group) |
|---|---|---|---|---|---|
| 01012345678 | Ahmed | 9af1… | 900.00 | 70.00 | { ZL000001, Cash in, 1000, 10, "Cash in", … }<br>{ ZL000004, Bill, 179, 1.79, "WE Internet bill (0223456789)", … }<br>{ ZL000006, Send, 50, 0.50, "Send money", receiver 01198765432 … } |

**BILLS_UNF** (from the JSON `bills` dictionary)

| key | amount |
|---|---|
| `WE Internet\|0223456789` | 179 |
| `Town Gas\|01012345678` | 0 |

### Problems in UNF

1. **Repeating group**: one customer row holds many transactions.
2. **Non-atomic values**:
   - `details` packs several facts into one text: `"WE Internet bill (0223456789)"` = company + account number.
   - The bill key `"WE Internet|0223456789"` packs the company **and** the account number.
   - For tuition, `details` packs the institution type, name and student ID.
3. **Repeated data**: company info (category, ID label) is typed in the code, not stored once.
4. **Unclear status**: a bill amount of `0` means "no bill" **or** "paid". You can't tell which.

---

## 2. First Normal Form (1NF)

**Rule:** every column holds **one atomic value**, there are **no repeating groups**, and every table
has a **primary key**.

**What we did:**
- Moved the repeating group out: **one row per transaction**. A transaction belongs to a customer,
  so the key becomes **(phone, ref_id)**.
- Split `details` into its own columns: `company_name`, `account_number`, `institution_type`,
  `institution_name`, `student_id`, `credit_added`, `receiver_phone`.
- Split the bill key `"Company|number"` into `company_name` + `account_number`.
- Added a `status` column to bills (`UNPAID`, `PAID`, `NO_BILL`) so that `0` isn't ambiguous.

**CUSTOMER_TRANSACTION_1NF**: PK = (`phone`, `ref_id`)

| phone | ref_id | name | pin_hash | balance | credit | type | amount | fee | time | receiver_phone | receiver_name | company_name | category | id_label | uses_phone | account_number | bill_amount | bill_status | institution_type | institution_name | student_id | credit_added |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 01012345678 | ZL000001 | Ahmed | 9af1… | 900 | 70 | CASH_IN | 1000 | 10 | … | | | | | | | | | | | | | |
| 01012345678 | ZL000004 | Ahmed | 9af1… | 900 | 70 | BILL | 179 | 1.79 | … | | | WE Internet | Internet | Landline number | FALSE | 0223456789 | 179 | PAID | | | | |
| 01012345678 | ZL000006 | Ahmed | 9af1… | 900 | 70 | SEND | 50 | 0.50 | … | 01198765432 | Mona | | | | | | | | | | | |
| 01012345678 | ZL000007 | Ahmed | 9af1… | 900 | 70 | RECHARGE | 100 | 1 | … | | | | | | | | | | | | | 70 |

**BILL_1NF**: PK = (`company_name`, `account_number`)

| company_name | account_number | category | id_label | uses_phone | amount | status |
|---|---|---|---|---|---|---|
| WE Internet | 0223456789 | Internet | Landline number | FALSE | 179 | PAID |
| Town Gas | 01012345678 | Gas | Phone number | TRUE | 0 | NO_BILL |

### Problems still left in 1NF

- `name`, `pin_hash`, `balance` and `credit` are **repeated on every transaction row** of the customer.
  Changing the name means updating many rows (**update anomaly**).
- You can't add a customer who has no transactions yet without empty transaction columns
  (**insertion anomaly**).
- Deleting a customer's last transaction would delete the customer too (**deletion anomaly**).
- Company details repeat on every bill row.

---

## 3. Second Normal Form (2NF)

**Rule:** be in 1NF, and **no partial dependencies**: every non-key column must depend on the
**whole** composite key, not just part of it.

### Finding the partial dependencies

In **CUSTOMER_TRANSACTION_1NF**, the key is (`phone`, `ref_id`):

| Dependency | Depends on | Partial? |
|---|---|---|
| `phone → name, pin_hash, balance, credit` | only `phone` | **Yes** |
| `ref_id → type, amount, fee, time, receiver_phone, company_name, …` | only `ref_id` | **Yes** |

`ref_id` alone already identifies the transaction (each reference ID is unique), and it also tells us
the customer (`ref_id → phone`).

In **BILL_1NF**, the key is (`company_name`, `account_number`):

| Dependency | Depends on | Partial? |
|---|---|---|
| `company_name → category, id_label, uses_phone` | only `company_name` | **Yes** |
| `(company_name, account_number) → amount, status` | the whole key | No |

### What we did: split each partial dependency into its own table

**CUSTOMERS**: PK = `phone`

| phone | name | pin_hash | balance | credit |
|---|---|---|---|---|

**TRANSACTIONS_2NF**: PK = `ref_id`, `phone` → CUSTOMERS

| ref_id | phone | type | amount | fee | time | receiver_phone | receiver_name | company_name | category | id_label | uses_phone | account_number | bill_amount | bill_status | institution_type | institution_name | student_id | credit_added |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|

**COMPANIES**: PK = `company_name`

| company_name | category | id_label | uses_phone |
|---|---|---|---|

**BILLS**: PK = (`company_name`, `account_number`), `company_name` → COMPANIES

| company_name | account_number | amount | status |
|---|---|---|---|

Now customer data and company data are stored **once**. A customer can exist with no transactions.

### Problems still left in 2NF

`TRANSACTIONS_2NF` has a single-column key, so it has no partial dependencies. But it still has
**transitive dependencies** (non-key → non-key):

- `ref_id → receiver_phone → receiver_name`: the receiver's name is a fact about the **receiver**, not the transaction.
- `ref_id → company_name → category, id_label, uses_phone`: company facts again.
- `ref_id → (company_name, account_number) → bill_amount, bill_status`: bill facts, not transaction facts.

---

## 4. Third Normal Form (3NF)

**Rule:** be in 2NF, and **no transitive dependencies**: a non-key column must depend on the key,
**"the whole key, and nothing but the key"**.

### What we did

| Transitive dependency | Fix |
|---|---|
| `receiver_phone → receiver_name` | Removed `receiver_name`. The receiver is a customer, so we store only a reference to `customers`. |
| `company_name → category, id_label, uses_phone` | Removed from transactions. Already in `companies`. |
| `(company_name, account_number) → bill_amount, bill_status` | Removed from transactions. The transaction stores only **which bill** was paid. Amount and status stay in `bills`. |

After this step the transactions table holds only facts about **the transaction itself**:

**TRANSACTIONS_3NF**: PK = `ref_id`

| ref_id | phone (FK) | type | amount | fee | time | receiver_phone (FK) | bill (FK) | institution_type | institution_name | student_id | credit_added |
|---|---|---|---|---|---|---|---|---|---|---|---|

---

## 5. Final step: subtype tables (removing empty columns)

`TRANSACTIONS_3NF` is in 3NF, but many columns only apply to **one** type of transaction:

| Column(s) | Only used by |
|---|---|
| `receiver_phone` | `SEND` |
| `bill` | `BILL` |
| `institution_type`, `institution_name`, `student_id` | `TUITION` |
| `credit_added` | `RECHARGE` |

A `CASH_IN` row would have **all of them empty (NULL)**. So we used a **supertype / subtype** design:

- **`transactions`** (supertype) keeps the columns that **every** transaction has: ref ID, customer,
  type, amount, fee, time.
- Each type with extra data gets a **detail table** whose primary key **is also** the foreign key to
  `transactions` (a 1-to-1 link):

| Subtype table | Extra columns |
|---|---|
| `transfers` | `receiver_id` |
| `bill_payments` | `bill_id` (UNIQUE: a bill can be paid only once) |
| `tuition_payments` | `institution_type`, `institution_name`, `student_id` |
| `mobile_recharges` | `credit_added` |

**Keeping type and detail table in sync.** Splitting into subtypes creates a new risk: nothing stops
a `SEND` transaction from getting a `bill_payments` row. To block that without triggers:

- `transactions` gets `UNIQUE (transaction_id, type)`.
- Each detail table repeats `type`, locked with a CHECK (e.g. `bill_payments.type = 'BILL'`), and its
  foreign key is the pair `(transaction_id, type)`.

So a `bill_payments` row can only point to a transaction whose type is `BILL`. Repeating `type` here
doesn't break 3NF: in the detail table it's a constant that's part of a foreign key, not a fact that
can disagree with the parent (the FK guarantees they match).

What the database **can't** force is that a typed transaction *has* its detail row. MySQL checks each
row right away and can't wait until COMMIT, and the parent row has to exist first. The app inserts both
rows inside one `START TRANSACTION … COMMIT`, and a check query lists any transaction missing its detail.

This also matches the Python code: `Payment` is the parent class of `BillPayment`, `TuitionPayment`
and `MobileRecharge`, just like `transactions` is the parent table of the detail tables.

---

## 6. Surrogate keys

The natural keys (phone, company name, company + account number) work, but they have problems as
primary keys:

- A phone number is **text** and can change. Every foreign key would need to change with it.
- A composite key (`company_name`, `account_number`) must be copied into every table that references it.
- One account number can get **many bills over time** (e.g. one per month), so it can't be the key.

So every main table got a short number key with `AUTO_INCREMENT`, and the old natural key stays as
a `UNIQUE` column (it's still a candidate key):

| Table | Surrogate PK | Natural key kept as |
|---|---|---|
| `customers` | `customer_id` | `phone` UNIQUE |
| `companies` | `company_id` | `name` UNIQUE |
| `bills` | `bill_id` | `(company_id, account_number)` INDEX |
| `transactions` | `transaction_id` | `ref_id` UNIQUE |
| `admins` | `admin_id` | `username` UNIQUE |

`admins` and `zilo_account` didn't come from the transaction data. They're separate things with their
own facts, so they were their own tables from the start. `zilo_account` is still linked: every
transaction stores `zilo_account_id` (the account that received the fee), so each fee can be traced
through a foreign key.

---

## 7. Final schema (3NF)

```
customers        (customer_id PK, name, phone UQ, pin_hash, balance, credit, is_active, created_at)
admins           (admin_id PK, username UQ, password_hash)
zilo_account     (account_id PK, name, balance)
companies        (company_id PK, name UQ, category, id_label, uses_phone)
bills            (bill_id PK, company_id FK, account_number, amount, status, created_at, paid_at)
transactions     (transaction_id PK, ref_id UQ, customer_id FK, zilo_account_id FK, type, amount, fee, created_at,
                  UQ (transaction_id, type))
transfers        (transaction_id PK, type = 'SEND',     receiver_id FK,   FK (transaction_id, type))
bill_payments    (transaction_id PK, type = 'BILL',     bill_id FK UQ,    FK (transaction_id, type))
tuition_payments (transaction_id PK, type = 'TUITION',  institution_type, institution_name, student_id,
                  FK (transaction_id, type))
mobile_recharges (transaction_id PK, type = 'RECHARGE', credit_added,     FK (transaction_id, type))
```

### Check: every table is in 3NF (and BCNF)

**BCNF** is a stricter 3NF: the left side of **every** dependency must be a candidate key.

| Table | Functional dependencies | Every left side is a candidate key? |
|---|---|---|
| `customers` | `customer_id → all`, `phone → all` | Yes (both are keys) |
| `admins` | `admin_id → all`, `username → all` | Yes |
| `zilo_account` | `account_id → all` | Yes |
| `companies` | `company_id → all`, `name → all` | Yes |
| `bills` | `bill_id → all` | Yes |
| `transactions` | `transaction_id → all`, `ref_id → all` | Yes |
| `transfers` | `transaction_id → receiver_id` (`type` is a constant) | Yes |
| `bill_payments` | `transaction_id → bill_id`, `bill_id → transaction_id` (`type` is a constant) | Yes (both are keys) |
| `tuition_payments` | `transaction_id → all` | Yes |
| `mobile_recharges` | `transaction_id → credit_added` (`type` is a constant) | Yes |

So all 10 tables are in **3NF** and also in **BCNF**.

---

## 8. Values we store on purpose (controlled denormalization)

Some columns could be calculated from other data. We still store them, for a reason:

| Column | Could be calculated from | Why we store it anyway |
|---|---|---|
| `transactions.fee` | `amount × 1%` | The fee rate can change later. The fee must stay what the customer **actually paid** at that time. |
| `mobile_recharges.credit_added` | `amount × 0.70` | Same reason: the tax ratio can change. The row keeps the credit that was really added. |
| `customers.balance` | Sum of all the customer's transactions | Calculating it on every login would be slow. Each operation updates it in the same step as the transaction row. |
| `zilo_account.balance` | Sum of all `transactions.fee` | Same reason: fast to read for the admin's "Zilo profit" view. |

These aren't normalization mistakes. The fee and credit are **historical facts** (they depend on the
rate at that moment, which isn't stored anywhere else), and the balances are a known, deliberate
trade-off for speed.

---

## 9. Summary

| Step | Problem removed | Result |
|---|---|---|
| UNF → **1NF** | Repeating groups and packed text (`details`, `"Company\|number"`) | One row per transaction, atomic columns, `status` for bills |
| 1NF → **2NF** | Partial dependencies on (`phone`, `ref_id`) and (`company_name`, `account_number`) | `customers`, `transactions`, `companies`, `bills` |
| 2NF → **3NF** | Transitive dependencies (receiver name, company facts, bill facts inside transactions) | Transactions keep only references (FKs) |
| Subtypes | Columns that are empty for most transaction types | `transfers`, `bill_payments`, `tuition_payments`, `mobile_recharges`, linked by FK `(transaction_id, type)` so the type always matches |
| Surrogate keys | Long, changeable natural keys | `*_id` `AUTO_INCREMENT` PKs, natural keys kept as `UNIQUE` |
| **BCNF** check | — | All 10 tables pass |
