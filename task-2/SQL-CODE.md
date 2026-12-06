# Zilo-Cash — SQL Code (MySQL 8)

All the SQL for the Zilo-Cash database, ready to copy into **MySQL Workbench**.
Every query is explained in `SQL-EXPLANATION.md` (same numbers: Q1, Q2, …).

## How to run it in MySQL Workbench

1. Open a new SQL tab: **File → New Query Tab**.
2. Copy **Part 1** and run it with the ⚡ button (*Execute all*). This creates the database and all 10 tables.
3. Copy **Part 2** and run it. This adds the starting data (Zilo account, admin, companies, customers, bills).
4. Copy **Part 3** and run it. This creates the `transaction_details` view.
5. Run the blocks in **Part 4** **in order, one block at a time** (they're the app operations and they
   create the sample transactions).
6. Parts 5, 6 and 7 are read-only queries. Run any of them, in any order.
7. Part 8 contains tests that are **supposed to fail**. Run them one at a time.

> **If a block stops with an error** in the middle of a `START TRANSACTION`, run `ROLLBACK;` before
> anything else. That cancels the half-finished operation.

---

## Part 1 — Create the database (schema)

```sql
-- =====================================================================
-- Q1. Create the database and all 10 tables
-- =====================================================================
DROP DATABASE IF EXISTS zilo_cash;
CREATE DATABASE zilo_cash CHARACTER SET utf8mb4;
USE zilo_cash;

-- 1) Customers of the wallet
CREATE TABLE customers (
    customer_id INT           NOT NULL AUTO_INCREMENT,
    name        VARCHAR(100)  NOT NULL,
    phone       CHAR(11)      NOT NULL,
    pin_hash    CHAR(64)      NOT NULL,
    balance     DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    credit      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    is_active   BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (customer_id),
    UNIQUE KEY uq_customers_phone (phone),
    CONSTRAINT chk_customers_balance CHECK (balance >= 0),
    CONSTRAINT chk_customers_credit  CHECK (credit >= 0)
) ENGINE = InnoDB;

-- 2) Admins (they log in to see reports)
CREATE TABLE admins (
    admin_id      INT         NOT NULL AUTO_INCREMENT,
    username      VARCHAR(50) NOT NULL,
    password_hash CHAR(64)    NOT NULL,
    PRIMARY KEY (admin_id),
    UNIQUE KEY uq_admins_username (username)
) ENGINE = InnoDB;

-- 3) Zilo's profit account (one row)
CREATE TABLE zilo_account (
    account_id INT           NOT NULL AUTO_INCREMENT,
    name       VARCHAR(50)   NOT NULL DEFAULT 'Zilo',
    balance    DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    PRIMARY KEY (account_id)
) ENGINE = InnoDB;

-- 4) Companies the customer pays bills to
CREATE TABLE companies (
    company_id INT          NOT NULL AUTO_INCREMENT,
    name       VARCHAR(100) NOT NULL,
    category   ENUM('Electricity', 'Water', 'Gas', 'Internet') NOT NULL,
    id_label   VARCHAR(30)  NOT NULL,
    uses_phone BOOLEAN      NOT NULL DEFAULT FALSE,
    PRIMARY KEY (company_id),
    UNIQUE KEY uq_companies_name (name)
) ENGINE = InnoDB;

-- 5) Bills issued by companies
CREATE TABLE bills (
    bill_id        INT           NOT NULL AUTO_INCREMENT,
    company_id     INT           NOT NULL,
    account_number VARCHAR(15)   NOT NULL,
    amount         DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    status         ENUM('UNPAID', 'PAID', 'NO_BILL') NOT NULL DEFAULT 'UNPAID',
    created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    paid_at        DATETIME      NULL,
    PRIMARY KEY (bill_id),
    INDEX idx_bills_company_account (company_id, account_number),
    CONSTRAINT fk_bills_company FOREIGN KEY (company_id)
        REFERENCES companies (company_id) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- 6) Every money operation (the parent of the 4 detail tables)
CREATE TABLE transactions (
    transaction_id  INT           NOT NULL AUTO_INCREMENT,
    ref_id          CHAR(8)       NOT NULL,
    customer_id     INT           NOT NULL,
    zilo_account_id INT           NOT NULL DEFAULT 1,
    type            ENUM('CASH_IN', 'CASH_OUT', 'SEND', 'BILL', 'TUITION', 'RECHARGE') NOT NULL,
    amount          DECIMAL(12,2) NOT NULL,
    fee             DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (transaction_id),
    UNIQUE KEY uq_transactions_ref (ref_id),
    UNIQUE KEY uq_transactions_id_type (transaction_id, type),
    INDEX idx_transactions_customer (customer_id),
    CONSTRAINT chk_transactions_amount CHECK (amount > 0),
    CONSTRAINT chk_transactions_fee    CHECK (fee >= 0),
    CONSTRAINT fk_transactions_customer FOREIGN KEY (customer_id)
        REFERENCES customers (customer_id) ON DELETE RESTRICT,
    CONSTRAINT fk_transactions_zilo FOREIGN KEY (zilo_account_id)
        REFERENCES zilo_account (account_id) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- 7) Details of "Send money"
CREATE TABLE transfers (
    transaction_id INT NOT NULL,
    type           ENUM('CASH_IN', 'CASH_OUT', 'SEND', 'BILL', 'TUITION', 'RECHARGE') NOT NULL DEFAULT 'SEND',
    receiver_id    INT NOT NULL,
    PRIMARY KEY (transaction_id),
    CONSTRAINT chk_transfers_type CHECK (type = 'SEND'),
    CONSTRAINT fk_transfers_transaction FOREIGN KEY (transaction_id, type)
        REFERENCES transactions (transaction_id, type) ON DELETE RESTRICT,
    CONSTRAINT fk_transfers_receiver FOREIGN KEY (receiver_id)
        REFERENCES customers (customer_id) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- 8) Details of "Pay bill"
CREATE TABLE bill_payments (
    transaction_id INT NOT NULL,
    type           ENUM('CASH_IN', 'CASH_OUT', 'SEND', 'BILL', 'TUITION', 'RECHARGE') NOT NULL DEFAULT 'BILL',
    bill_id        INT NOT NULL,
    PRIMARY KEY (transaction_id),
    UNIQUE KEY uq_bill_payments_bill (bill_id),
    CONSTRAINT chk_bill_payments_type CHECK (type = 'BILL'),
    CONSTRAINT fk_bill_payments_transaction FOREIGN KEY (transaction_id, type)
        REFERENCES transactions (transaction_id, type) ON DELETE RESTRICT,
    CONSTRAINT fk_bill_payments_bill FOREIGN KEY (bill_id)
        REFERENCES bills (bill_id) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- 9) Details of "Pay school / college fees"
CREATE TABLE tuition_payments (
    transaction_id   INT          NOT NULL,
    type             ENUM('CASH_IN', 'CASH_OUT', 'SEND', 'BILL', 'TUITION', 'RECHARGE') NOT NULL DEFAULT 'TUITION',
    institution_type ENUM('School', 'College') NOT NULL,
    institution_name VARCHAR(150) NOT NULL,
    student_id       VARCHAR(30)  NOT NULL,
    PRIMARY KEY (transaction_id),
    CONSTRAINT chk_tuition_payments_type CHECK (type = 'TUITION'),
    CONSTRAINT fk_tuition_payments_transaction FOREIGN KEY (transaction_id, type)
        REFERENCES transactions (transaction_id, type) ON DELETE RESTRICT
) ENGINE = InnoDB;

-- 10) Details of "Recharge mobile credit"
CREATE TABLE mobile_recharges (
    transaction_id INT           NOT NULL,
    type           ENUM('CASH_IN', 'CASH_OUT', 'SEND', 'BILL', 'TUITION', 'RECHARGE') NOT NULL DEFAULT 'RECHARGE',
    credit_added   DECIMAL(10,2) NOT NULL,
    PRIMARY KEY (transaction_id),
    CONSTRAINT chk_mobile_recharges_type CHECK (type = 'RECHARGE'),
    CONSTRAINT fk_mobile_recharges_transaction FOREIGN KEY (transaction_id, type)
        REFERENCES transactions (transaction_id, type) ON DELETE RESTRICT
) ENGINE = InnoDB;

SHOW TABLES;
```

---

## Part 2 — Starting data (seed)

```sql
-- =====================================================================
-- Q2. Starting data
-- =====================================================================
USE zilo_cash;

-- The Zilo profit account (must be account_id = 1)
INSERT INTO zilo_account (account_id, name, balance) VALUES (1, 'Zilo', 0.00);

-- The admin (password admin123, stored as a SHA-256 hash)
INSERT INTO admins (username, password_hash) VALUES ('admin', SHA2('admin123', 256));

-- The 5 companies (the same as the bottom of main.py)
INSERT INTO companies (name, category, id_label, uses_phone) VALUES
    ('North Cairo Electricity', 'Electricity', 'Phone number',    TRUE),
    ('South Cairo Electricity', 'Electricity', 'Phone number',    TRUE),
    ('Cairo Water Company',     'Water',       'Phone number',    TRUE),
    ('Town Gas',                'Gas',         'Phone number',    TRUE),
    ('WE Internet',             'Internet',    'Landline number', FALSE);

-- 3 customers (PINs: 1234, 4321, 1111), starting with 0 EGP
INSERT INTO customers (name, phone, pin_hash) VALUES
    ('Ahmed', '01012345678', SHA2('1234', 256)),
    ('Mona',  '01198765432', SHA2('4321', 256)),
    ('Omar',  '01234567890', SHA2('1111', 256));

-- Some bills that were already checked
INSERT INTO bills (company_id, account_number, amount, status) VALUES
    ((SELECT company_id FROM companies WHERE name = 'WE Internet'),             '0223456789',  179.00, 'UNPAID'),
    ((SELECT company_id FROM companies WHERE name = 'North Cairo Electricity'), '01198765432', 320.00, 'UNPAID'),
    ((SELECT company_id FROM companies WHERE name = 'Cairo Water Company'),     '01012345678',  95.00, 'UNPAID'),
    ((SELECT company_id FROM companies WHERE name = 'Town Gas'),                '01012345678',   0.00, 'NO_BILL');

SELECT * FROM customers;
SELECT * FROM bills;
```

---

## Part 3 — View

```sql
-- =====================================================================
-- Q3. View: every transaction with its details in one readable line
-- =====================================================================
USE zilo_cash;

CREATE OR REPLACE VIEW transaction_details AS
SELECT
    t.transaction_id,
    t.ref_id,
    c.name  AS customer_name,
    c.phone AS customer_phone,
    t.type,
    t.amount,
    t.fee,
    t.created_at,
    CASE t.type
        WHEN 'CASH_IN'  THEN 'Cash in'
        WHEN 'CASH_OUT' THEN 'Cash out'
        WHEN 'SEND'     THEN CONCAT('To ', r.name, ' (', r.phone, ')')
        WHEN 'BILL'     THEN CONCAT(co.name, ' bill (', b.account_number, ')')
        WHEN 'TUITION'  THEN CONCAT(tp.institution_type, ': ', tp.institution_name, ', student ', tp.student_id)
        WHEN 'RECHARGE' THEN CONCAT('Mobile recharge, credit +', mr.credit_added)
    END AS details
FROM transactions t
JOIN customers c              ON c.customer_id     = t.customer_id
LEFT JOIN transfers tr        ON tr.transaction_id = t.transaction_id
LEFT JOIN customers r         ON r.customer_id     = tr.receiver_id
LEFT JOIN bill_payments bp    ON bp.transaction_id = t.transaction_id
LEFT JOIN bills b             ON b.bill_id         = bp.bill_id
LEFT JOIN companies co        ON co.company_id     = b.company_id
LEFT JOIN tuition_payments tp ON tp.transaction_id = t.transaction_id
LEFT JOIN mobile_recharges mr ON mr.transaction_id = t.transaction_id;
```

---

## Part 4 — App operations (what each menu option does)

Run these **in order**, one block at a time. Every block starts with `SET` lines: change those values to
try other customers or amounts.

### Q4. Create an account

```sql
USE zilo_cash;
SET @name  = 'Sara';
SET @phone = '01555555555';
SET @pin   = '2468';

INSERT INTO customers (name, phone, pin_hash)
VALUES (@name, @phone, SHA2(@pin, 256));

SELECT customer_id, name, phone, balance FROM customers WHERE phone = @phone;
```

### Q5. Customer login (phone + PIN)

```sql
USE zilo_cash;
SET @phone = '01012345678';
SET @pin   = '1234';

-- 1 row = login OK, 0 rows = wrong phone or PIN
SELECT customer_id, name, balance, credit
FROM customers
WHERE phone = @phone
  AND pin_hash = SHA2(@pin, 256)
  AND is_active = TRUE;
```

### Q6. Change PIN

```sql
USE zilo_cash;
SET @phone   = '01555555555';
SET @new_pin = '1357';

UPDATE customers
SET pin_hash = SHA2(@new_pin, 256)
WHERE phone = @phone;
```

### Q7. Show balance and credit

```sql
USE zilo_cash;
SET @phone = '01012345678';

SELECT name, phone, balance, credit
FROM customers
WHERE phone = @phone;
```

### Q8. Cash in (deposit, then the 1% fee is taken from it)

```sql
USE zilo_cash;
SET @phone  = '01012345678';
SET @amount = 10000.00;

SET @fee         = ROUND(@amount * 0.01, 2);
SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'CASH_IN', @amount, @fee);
UPDATE customers    SET balance = balance + @amount - @fee WHERE customer_id = @customer_id;
UPDATE zilo_account SET balance = balance + @fee           WHERE account_id = 1;
COMMIT;

SELECT @ref AS reference, @amount AS amount, @fee AS fee;
```

Run Q8 again for the other customers, so they have money for the next steps:

```sql
USE zilo_cash;
SET @phone  = '01198765432';
SET @amount = 2000.00;

SET @fee         = ROUND(@amount * 0.01, 2);
SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'CASH_IN', @amount, @fee);
UPDATE customers    SET balance = balance + @amount - @fee WHERE customer_id = @customer_id;
UPDATE zilo_account SET balance = balance + @fee           WHERE account_id = 1;
COMMIT;
```

```sql
USE zilo_cash;
SET @phone  = '01234567890';
SET @amount = 500.00;

SET @fee         = ROUND(@amount * 0.01, 2);
SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'CASH_IN', @amount, @fee);
UPDATE customers    SET balance = balance + @amount - @fee WHERE customer_id = @customer_id;
UPDATE zilo_account SET balance = balance + @fee           WHERE account_id = 1;
COMMIT;
```

### Q9. Cash out (amount + 1% fee are taken)

```sql
USE zilo_cash;
SET @phone  = '01012345678';
SET @amount = 500.00;

SET @fee         = ROUND(@amount * 0.01, 2);
SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
UPDATE customers    SET balance = balance - (@amount + @fee) WHERE customer_id = @customer_id;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'CASH_OUT', @amount, @fee);
UPDATE zilo_account SET balance = balance + @fee WHERE account_id = 1;
COMMIT;

SELECT @ref AS reference, @amount AS amount, @fee AS fee;
```

### Q10. Send money

```sql
USE zilo_cash;
SET @from_phone = '01012345678';
SET @to_phone   = '01198765432';
SET @amount     = 200.00;

SET @fee         = ROUND(@amount * 0.01, 2);
SET @sender_id   = (SELECT customer_id FROM customers WHERE phone = @from_phone AND is_active = TRUE);
SET @receiver_id = (SELECT customer_id FROM customers
                    WHERE phone = @to_phone AND is_active = TRUE AND phone <> @from_phone);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
UPDATE customers SET balance = balance - (@amount + @fee) WHERE customer_id = @sender_id;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @sender_id, 'SEND', @amount, @fee);
SET @transaction_id = LAST_INSERT_ID();
INSERT INTO transfers (transaction_id, type, receiver_id)
VALUES (@transaction_id, 'SEND', @receiver_id);
UPDATE customers    SET balance = balance + @amount WHERE customer_id = @receiver_id;
UPDATE zilo_account SET balance = balance + @fee    WHERE account_id = 1;
COMMIT;

SELECT @ref AS reference, @amount AS amount, @fee AS fee;
```

### Q11. Recharge mobile credit (credit = amount × 0.70)

```sql
USE zilo_cash;
SET @phone  = '01012345678';
SET @amount = 100.00;

SET @fee         = ROUND(@amount * 0.01, 2);
SET @credit      = ROUND(@amount * 0.70, 2);
SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
UPDATE customers
SET balance = balance - (@amount + @fee),
    credit  = credit + @credit
WHERE customer_id = @customer_id;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'RECHARGE', @amount, @fee);
SET @transaction_id = LAST_INSERT_ID();
INSERT INTO mobile_recharges (transaction_id, type, credit_added)
VALUES (@transaction_id, 'RECHARGE', @credit);
UPDATE zilo_account SET balance = balance + @fee WHERE account_id = 1;
COMMIT;

SELECT @ref AS reference, @amount AS paid, @credit AS credit_added;
```

### Q12. Check a bill (creates a random bill the first time, like the app)

Electricity, water and gas use the customer's **phone** as the account number. Internet uses the **landline**.

```sql
USE zilo_cash;
SET @company        = 'Town Gas';
SET @account_number = '01198765432';

SET @company_id = (SELECT company_id FROM companies WHERE name = @company);
SET @r          = RAND();

-- First check only: 30% chance of no bill, otherwise a bill of 50–600 EGP
INSERT INTO bills (company_id, account_number, amount, status)
SELECT @company_id,
       @account_number,
       IF(@r < 0.3, 0, FLOOR(50 + RAND() * 551)),
       IF(@r < 0.3, 'NO_BILL', 'UNPAID')
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM bills
                  WHERE company_id = @company_id AND account_number = @account_number);

-- Show the result
SELECT c.name AS company, b.account_number, b.amount, b.status
FROM bills b
JOIN companies c ON c.company_id = b.company_id
WHERE b.company_id = @company_id
  AND b.account_number = @account_number
ORDER BY b.bill_id DESC
LIMIT 1;
```

### Q13. Pay a bill

```sql
USE zilo_cash;
SET @phone          = '01012345678';
SET @company        = 'WE Internet';
SET @account_number = '0223456789';

SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @bill_id     = (SELECT b.bill_id
                    FROM bills b
                    JOIN companies c ON c.company_id = b.company_id
                    WHERE c.name = @company
                      AND b.account_number = @account_number
                      AND b.status = 'UNPAID'
                    ORDER BY b.bill_id
                    LIMIT 1);
SET @amount      = (SELECT amount FROM bills WHERE bill_id = @bill_id);
SET @fee         = ROUND(@amount * 0.01, 2);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
UPDATE customers SET balance = balance - (@amount + @fee) WHERE customer_id = @customer_id;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'BILL', @amount, @fee);
SET @transaction_id = LAST_INSERT_ID();
INSERT INTO bill_payments (transaction_id, type, bill_id)
VALUES (@transaction_id, 'BILL', @bill_id);
UPDATE bills        SET status = 'PAID', paid_at = NOW() WHERE bill_id = @bill_id;
UPDATE zilo_account SET balance = balance + @fee         WHERE account_id = 1;
COMMIT;

SELECT @ref AS reference, @amount AS bill_amount, @fee AS fee;
```

Mona pays her electricity bill (her phone is the account number):

```sql
USE zilo_cash;
SET @phone          = '01198765432';
SET @company        = 'North Cairo Electricity';
SET @account_number = @phone;

SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @bill_id     = (SELECT b.bill_id
                    FROM bills b
                    JOIN companies c ON c.company_id = b.company_id
                    WHERE c.name = @company
                      AND b.account_number = @account_number
                      AND b.status = 'UNPAID'
                    ORDER BY b.bill_id
                    LIMIT 1);
SET @amount      = (SELECT amount FROM bills WHERE bill_id = @bill_id);
SET @fee         = ROUND(@amount * 0.01, 2);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
UPDATE customers SET balance = balance - (@amount + @fee) WHERE customer_id = @customer_id;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'BILL', @amount, @fee);
SET @transaction_id = LAST_INSERT_ID();
INSERT INTO bill_payments (transaction_id, type, bill_id)
VALUES (@transaction_id, 'BILL', @bill_id);
UPDATE bills        SET status = 'PAID', paid_at = NOW() WHERE bill_id = @bill_id;
UPDATE zilo_account SET balance = balance + @fee         WHERE account_id = 1;
COMMIT;
```

### Q14. Pay school / college fees

```sql
USE zilo_cash;
SET @phone            = '01012345678';
SET @amount           = 5000.00;
SET @institution_type = 'College';
SET @institution_name = 'Cairo University';
SET @student_id       = '20231234';

SET @fee         = ROUND(@amount * 0.01, 2);
SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
UPDATE customers SET balance = balance - (@amount + @fee) WHERE customer_id = @customer_id;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'TUITION', @amount, @fee);
SET @transaction_id = LAST_INSERT_ID();
INSERT INTO tuition_payments (transaction_id, type, institution_type, institution_name, student_id)
VALUES (@transaction_id, 'TUITION', @institution_type, @institution_name, @student_id);
UPDATE zilo_account SET balance = balance + @fee WHERE account_id = 1;
COMMIT;

SELECT @ref AS reference, @amount AS amount, @fee AS fee;
```

A school payment too, by Mona:

```sql
USE zilo_cash;
SET @phone            = '01198765432';
SET @amount           = 800.00;
SET @institution_type = 'School';
SET @institution_name = 'Nile Language School';
SET @student_id       = 'S-5521';

SET @fee         = ROUND(@amount * 0.01, 2);
SET @customer_id = (SELECT customer_id FROM customers WHERE phone = @phone AND is_active = TRUE);
SET @ref         = (SELECT CONCAT('ZL', LPAD(COUNT(*) + 1, 6, '0')) FROM transactions);

START TRANSACTION;
UPDATE customers SET balance = balance - (@amount + @fee) WHERE customer_id = @customer_id;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES (@ref, @customer_id, 'TUITION', @amount, @fee);
SET @transaction_id = LAST_INSERT_ID();
INSERT INTO tuition_payments (transaction_id, type, institution_type, institution_name, student_id)
VALUES (@transaction_id, 'TUITION', @institution_type, @institution_name, @student_id);
UPDATE zilo_account SET balance = balance + @fee WHERE account_id = 1;
COMMIT;
```

### Q15. Transaction history of one customer

```sql
USE zilo_cash;
SET @phone = '01012345678';

SELECT ref_id, type, amount, fee, details, created_at
FROM transaction_details
WHERE customer_phone = @phone
ORDER BY transaction_id;
```

### Q16. Delete my account (soft delete)

```sql
USE zilo_cash;
SET @phone = '01234567890';

UPDATE customers SET is_active = FALSE WHERE phone = @phone;

SELECT name, phone, is_active FROM customers WHERE phone = @phone;
```

### Q17. Admin login

```sql
USE zilo_cash;
SET @username = 'admin';
SET @password = 'admin123';

-- 1 row = login OK
SELECT admin_id, username
FROM admins
WHERE username = @username
  AND password_hash = SHA2(@password, 256);
```

### Q18. Admin: view customers (name, phone, balance, credit)

```sql
USE zilo_cash;

SELECT name, phone, balance, credit
FROM customers
WHERE is_active = TRUE
ORDER BY name;
```

### Q19. Admin: view all transactions

```sql
USE zilo_cash;

SELECT ref_id, customer_name, customer_phone, type, amount, fee, details, created_at
FROM transaction_details
ORDER BY transaction_id;
```

### Q20. Admin: Zilo profit

```sql
USE zilo_cash;

SELECT name, balance AS profit FROM zilo_account WHERE account_id = 1;
```

---

## Part 5 — More queries (search, joins, subqueries, add / edit / delete)

```sql
USE zilo_cash;

-- Q21. Every table, all rows
SELECT * FROM customers;
SELECT * FROM admins;
SELECT * FROM zilo_account;
SELECT * FROM companies;
SELECT * FROM bills;
SELECT * FROM transactions;
SELECT * FROM transfers;
SELECT * FROM bill_payments;
SELECT * FROM tuition_payments;
SELECT * FROM mobile_recharges;

-- Q22. Search customers by name (contains "m")
SELECT name, phone, balance
FROM customers
WHERE name LIKE '%m%';

-- Q23. Deleted (inactive) customers
SELECT name, phone, balance
FROM customers
WHERE is_active = FALSE;

-- Q24. The 5 most recent transactions
SELECT ref_id, customer_name, type, amount, created_at
FROM transaction_details
ORDER BY transaction_id DESC
LIMIT 5;

-- Q25. Transactions between two dates (today)
SELECT ref_id, customer_name, type, amount
FROM transaction_details
WHERE created_at BETWEEN CURDATE() AND CURDATE() + INTERVAL 1 DAY;

-- Q26. Transactions bigger than 1000 EGP
SELECT ref_id, customer_name, type, amount
FROM transaction_details
WHERE amount > 1000
ORDER BY amount DESC;

-- Q27. All money transfers: who sent, who received (customers joined twice)
SELECT t.ref_id,
       s.name AS sender,   s.phone AS sender_phone,
       r.name AS receiver, r.phone AS receiver_phone,
       t.amount, t.fee, t.created_at
FROM transfers tr
JOIN transactions t ON t.transaction_id = tr.transaction_id
JOIN customers s    ON s.customer_id    = t.customer_id
JOIN customers r    ON r.customer_id    = tr.receiver_id;

-- Q28. Money received by one customer
SET @phone = '01198765432';
SELECT t.ref_id, s.name AS from_customer, t.amount, t.created_at
FROM transfers tr
JOIN transactions t ON t.transaction_id = tr.transaction_id
JOIN customers s    ON s.customer_id    = t.customer_id
JOIN customers r    ON r.customer_id    = tr.receiver_id
WHERE r.phone = @phone;

-- Q29. All bills with their company
SELECT b.bill_id, c.name AS company, c.category, b.account_number, b.amount, b.status, b.paid_at
FROM bills b
JOIN companies c ON c.company_id = b.company_id
ORDER BY c.name;

-- Q30. Unpaid bills linked to a customer's phone (electricity / water / gas)
SET @phone = '01012345678';
SELECT c.name AS company, b.amount
FROM bills b
JOIN companies c ON c.company_id = b.company_id
WHERE c.uses_phone = TRUE
  AND b.account_number = @phone
  AND b.status = 'UNPAID';

-- Q31. Paid bills: who paid them and with which reference
SELECT co.name AS company, b.account_number, b.amount, cu.name AS paid_by, t.ref_id, b.paid_at
FROM bill_payments bp
JOIN bills b         ON b.bill_id         = bp.bill_id
JOIN companies co    ON co.company_id     = b.company_id
JOIN transactions t  ON t.transaction_id  = bp.transaction_id
JOIN customers cu    ON cu.customer_id    = t.customer_id;

-- Q32. Tuition payments with student details
SELECT t.ref_id, c.name AS paid_by, tp.institution_type, tp.institution_name, tp.student_id, t.amount
FROM tuition_payments tp
JOIN transactions t ON t.transaction_id = tp.transaction_id
JOIN customers c    ON c.customer_id    = t.customer_id;

-- Q33. Mobile recharges: paid vs credit received vs tax
SELECT t.ref_id, c.name, t.amount AS paid, mr.credit_added, t.amount - mr.credit_added AS tax
FROM mobile_recharges mr
JOIN transactions t ON t.transaction_id = mr.transaction_id
JOIN customers c    ON c.customer_id    = t.customer_id;

-- Q34. Customers who never made a transaction (LEFT JOIN ... IS NULL)
SELECT c.name, c.phone
FROM customers c
LEFT JOIN transactions t ON t.customer_id = c.customer_id
WHERE t.transaction_id IS NULL;

-- Q35. Customers who paid at least one bill (IN + subquery)
SELECT name, phone
FROM customers
WHERE customer_id IN (SELECT customer_id FROM transactions WHERE type = 'BILL');

-- Q36. Customers who received money (EXISTS)
SELECT c.name, c.phone
FROM customers c
WHERE EXISTS (SELECT 1 FROM transfers tr WHERE tr.receiver_id = c.customer_id);

-- Q37. Customers with a balance above the average (subquery)
SELECT name, balance
FROM customers
WHERE balance > (SELECT AVG(balance) FROM customers);

-- Q38. Statement of one customer: money in and money out (UNION ALL)
SET @phone = '01198765432';
SELECT t.ref_id, 'IN' AS direction, t.amount - t.fee AS money, 'Cash in' AS details, t.created_at
FROM transactions t JOIN customers c ON c.customer_id = t.customer_id
WHERE c.phone = @phone AND t.type = 'CASH_IN'
UNION ALL
SELECT t.ref_id, 'IN', t.amount, CONCAT('From ', s.name), t.created_at
FROM transfers tr
JOIN transactions t ON t.transaction_id = tr.transaction_id
JOIN customers s    ON s.customer_id    = t.customer_id
JOIN customers r    ON r.customer_id    = tr.receiver_id
WHERE r.phone = @phone
UNION ALL
SELECT t.ref_id, 'OUT', -(t.amount + t.fee), t.type, t.created_at
FROM transactions t JOIN customers c ON c.customer_id = t.customer_id
WHERE c.phone = @phone AND t.type <> 'CASH_IN'
ORDER BY created_at, ref_id;

-- Q39. Search a transaction by reference ID
SELECT * FROM transaction_details WHERE ref_id = 'ZL000004';

-- Q40. Add a new company (no code change needed)
INSERT INTO companies (name, category, id_label, uses_phone)
VALUES ('Alexandria Water', 'Water', 'Phone number', TRUE);

-- Q41. Edit a company
UPDATE companies SET id_label = 'Mobile number' WHERE name = 'Alexandria Water';

-- Q42. Delete a company that has no bills
DELETE FROM companies WHERE name = 'Alexandria Water';

-- Q43. Edit a customer's name
UPDATE customers SET name = 'Ahmed Ali' WHERE phone = '01012345678';
```

---

## Part 6 — Aggregation queries (COUNT, SUM, AVG, MIN, MAX, GROUP BY, HAVING)

```sql
USE zilo_cash;

-- Q44. Customer counts: total, active, deleted
SELECT COUNT(*)                AS total_customers,
       SUM(is_active = TRUE)   AS active,
       SUM(is_active = FALSE)  AS deleted
FROM customers;

-- Q45. Money held in all wallets (active customers)
SELECT SUM(balance) AS total_balance,
       AVG(balance) AS average_balance,
       MIN(balance) AS lowest_balance,
       MAX(balance) AS highest_balance,
       SUM(credit)  AS total_credit
FROM customers
WHERE is_active = TRUE;

-- Q46. Zilo profit calculated from the fees
SELECT SUM(fee) AS total_fees, COUNT(*) AS transactions_count, AVG(fee) AS average_fee
FROM transactions;

-- Q47. Count, total and average per transaction type, with a grand total row
SELECT IF(GROUPING(type), 'ALL TYPES', type) AS type,
       COUNT(*)              AS how_many,
       SUM(amount)           AS total_amount,
       ROUND(AVG(amount), 2) AS average_amount,
       SUM(fee)              AS total_fees
FROM transactions
GROUP BY type WITH ROLLUP;

-- Q48. Zilo profit per type (where does the money come from?)
SELECT type,
       SUM(fee) AS profit,
       ROUND(100 * SUM(fee) / (SELECT SUM(fee) FROM transactions), 1) AS percent_of_profit
FROM transactions
GROUP BY type
ORDER BY profit DESC;

-- Q49. Per customer: number of transactions, total moved, fees paid (customers with 0 included)
SELECT c.name, c.phone,
       COUNT(t.transaction_id)     AS transactions_count,
       COALESCE(SUM(t.amount), 0)  AS total_amount,
       COALESCE(SUM(t.fee), 0)     AS fees_paid
FROM customers c
LEFT JOIN transactions t ON t.customer_id = c.customer_id
GROUP BY c.customer_id, c.name, c.phone
ORDER BY total_amount DESC;

-- Q50. Customers with more than 3 transactions (HAVING)
SELECT c.name, COUNT(*) AS transactions_count
FROM customers c
JOIN transactions t ON t.customer_id = c.customer_id
GROUP BY c.customer_id, c.name
HAVING COUNT(*) > 3;

-- Q51. Top 3 customers by money spent (everything except cash in)
SELECT c.name, SUM(t.amount + t.fee) AS total_spent
FROM customers c
JOIN transactions t ON t.customer_id = c.customer_id
WHERE t.type <> 'CASH_IN'
GROUP BY c.customer_id, c.name
ORDER BY total_spent DESC
LIMIT 3;

-- Q52. Money sent and received per customer
SELECT c.name,
       COALESCE((SELECT SUM(t.amount)
                 FROM transactions t
                 WHERE t.customer_id = c.customer_id AND t.type = 'SEND'), 0) AS total_sent,
       COALESCE((SELECT SUM(t.amount)
                 FROM transfers tr
                 JOIN transactions t ON t.transaction_id = tr.transaction_id
                 WHERE tr.receiver_id = c.customer_id), 0)                   AS total_received
FROM customers c;

-- Q53. Bills per company: count, paid, unpaid, totals (conditional SUM)
SELECT c.name AS company,
       COUNT(b.bill_id)                                       AS bills,
       SUM(b.status = 'PAID')                                 AS paid,
       SUM(b.status = 'UNPAID')                               AS unpaid,
       SUM(b.status = 'NO_BILL')                              AS no_bill,
       COALESCE(SUM(CASE WHEN b.status = 'PAID'   THEN b.amount END), 0) AS paid_amount,
       COALESCE(SUM(CASE WHEN b.status = 'UNPAID' THEN b.amount END), 0) AS unpaid_amount
FROM companies c
LEFT JOIN bills b ON b.company_id = c.company_id
GROUP BY c.company_id, c.name;

-- Q54. Bills per category
SELECT c.category, COUNT(b.bill_id) AS bills, COALESCE(SUM(b.amount), 0) AS total_amount
FROM companies c
LEFT JOIN bills b ON b.company_id = c.company_id
GROUP BY c.category;

-- Q55. Tuition: total per institution type and per institution
SELECT tp.institution_type, tp.institution_name,
       COUNT(*) AS payments, SUM(t.amount) AS total_paid
FROM tuition_payments tp
JOIN transactions t ON t.transaction_id = tp.transaction_id
GROUP BY tp.institution_type, tp.institution_name WITH ROLLUP;

-- Q56. Mobile recharge totals: paid, credit given, tax kept
SELECT COUNT(*)                          AS recharges,
       SUM(t.amount)                     AS total_paid,
       SUM(mr.credit_added)              AS total_credit,
       SUM(t.amount - mr.credit_added)   AS total_tax
FROM mobile_recharges mr
JOIN transactions t ON t.transaction_id = mr.transaction_id;

-- Q57. Daily report: transactions, volume and profit per day
SELECT DATE(created_at) AS day,
       COUNT(*)         AS transactions_count,
       SUM(amount)      AS volume,
       SUM(fee)         AS profit
FROM transactions
GROUP BY DATE(created_at)
ORDER BY day;

-- Q58. Monthly report
SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
       COUNT(*)    AS transactions_count,
       SUM(amount) AS volume,
       SUM(fee)    AS profit
FROM transactions
GROUP BY DATE_FORMAT(created_at, '%Y-%m')
ORDER BY month;

-- Q59. Biggest transaction of each type (correlated subquery)
SELECT t.type, t.ref_id, t.amount
FROM transactions t
WHERE t.amount = (SELECT MAX(t2.amount) FROM transactions t2 WHERE t2.type = t.type)
ORDER BY t.type;

-- Q60. Rank customers by balance (window function)
SELECT name, balance,
       RANK() OVER (ORDER BY balance DESC) AS balance_rank
FROM customers
WHERE is_active = TRUE;

-- Q61. Zilo profit growing over time (running total)
SELECT ref_id, type, fee,
       SUM(fee) OVER (ORDER BY transaction_id) AS profit_so_far
FROM transactions;
```

---

## Part 7 — Integrity checks (everything should return 0 rows or "OK")

```sql
USE zilo_cash;

-- Q62. Typed transactions that are missing their detail row (should be 0 rows)
SELECT t.ref_id, t.type
FROM transactions t
LEFT JOIN transfers tr        ON tr.transaction_id = t.transaction_id
LEFT JOIN bill_payments bp    ON bp.transaction_id = t.transaction_id
LEFT JOIN tuition_payments tp ON tp.transaction_id = t.transaction_id
LEFT JOIN mobile_recharges mr ON mr.transaction_id = t.transaction_id
WHERE (t.type = 'SEND'     AND tr.transaction_id IS NULL)
   OR (t.type = 'BILL'     AND bp.transaction_id IS NULL)
   OR (t.type = 'TUITION'  AND tp.transaction_id IS NULL)
   OR (t.type = 'RECHARGE' AND mr.transaction_id IS NULL);

-- Q63. Zilo balance equals the sum of all fees (should say OK)
SELECT z.balance AS zilo_balance,
       (SELECT COALESCE(SUM(fee), 0) FROM transactions WHERE zilo_account_id = z.account_id) AS sum_of_fees,
       IF(z.balance = (SELECT COALESCE(SUM(fee), 0) FROM transactions WHERE zilo_account_id = z.account_id),
          'OK', 'MISMATCH') AS check_result
FROM zilo_account z;

-- Q64. Every customer's balance equals what their transactions add up to (should be 0 rows)
SELECT c.name, c.balance AS stored_balance, x.calculated_balance
FROM customers c
JOIN (
    SELECT c2.customer_id,
           COALESCE((SELECT SUM(CASE WHEN t.type = 'CASH_IN' THEN t.amount - t.fee
                                     ELSE -(t.amount + t.fee) END)
                     FROM transactions t WHERE t.customer_id = c2.customer_id), 0)
         + COALESCE((SELECT SUM(t.amount)
                     FROM transfers tr JOIN transactions t ON t.transaction_id = tr.transaction_id
                     WHERE tr.receiver_id = c2.customer_id), 0) AS calculated_balance
    FROM customers c2
) x ON x.customer_id = c.customer_id
WHERE c.balance <> x.calculated_balance;

-- Q65. Bills marked PAID without a payment, or paid but not marked PAID (should be 0 rows)
SELECT b.bill_id, b.status, bp.transaction_id
FROM bills b
LEFT JOIN bill_payments bp ON bp.bill_id = b.bill_id
WHERE (b.status = 'PAID' AND bp.transaction_id IS NULL)
   OR (b.status <> 'PAID' AND bp.transaction_id IS NOT NULL);

-- Q66. Bill payments whose amount doesn't match the bill (should be 0 rows)
SELECT t.ref_id, t.amount AS paid, b.amount AS bill_amount
FROM bill_payments bp
JOIN transactions t ON t.transaction_id = bp.transaction_id
JOIN bills b        ON b.bill_id        = bp.bill_id
WHERE t.amount <> b.amount;
```

---

## Part 8 — Constraint tests (these are SUPPOSED to fail)

Run each block **alone**. Each one shows a rule the database protects. The expected error is in the comment.

```sql
-- Q67. A SEND transaction can't get a bill_payments row
-- Expected: Error 1452 "Cannot add or update a child row: a foreign key constraint fails"
USE zilo_cash;
INSERT INTO bill_payments (transaction_id, type, bill_id)
VALUES ((SELECT transaction_id FROM transactions WHERE type = 'SEND' LIMIT 1), 'BILL',
        (SELECT bill_id FROM bills WHERE status = 'UNPAID' LIMIT 1));
```

```sql
-- Q68. A detail table only accepts its own type
-- Expected: Error 3819 "Check constraint 'chk_bill_payments_type' is violated"
USE zilo_cash;
INSERT INTO bill_payments (transaction_id, type, bill_id)
VALUES ((SELECT transaction_id FROM transactions WHERE type = 'SEND' LIMIT 1), 'SEND',
        (SELECT bill_id FROM bills WHERE status = 'UNPAID' LIMIT 1));
```

```sql
-- Q69. Balance can't go below zero (not enough money)
-- Expected: Error 3819 "Check constraint 'chk_customers_balance' is violated"
USE zilo_cash;
UPDATE customers SET balance = balance - 1000000 WHERE phone = '01012345678';
```

```sql
-- Q70. Two customers can't have the same phone
-- Expected: Error 1062 "Duplicate entry '01012345678' for key 'customers.uq_customers_phone'"
USE zilo_cash;
INSERT INTO customers (name, phone, pin_hash) VALUES ('Copy', '01012345678', SHA2('0000', 256));
```

```sql
-- Q71. A customer with transactions can't be hard-deleted (use soft delete, Q16)
-- Expected: Error 1451 "Cannot delete or update a parent row: a foreign key constraint fails"
USE zilo_cash;
DELETE FROM customers WHERE phone = '01012345678';
```

```sql
-- Q72. A bill can be paid only once
-- Expected: Error 1062 "Duplicate entry ... for key 'bill_payments.uq_bill_payments_bill'"
-- After the error, run ROLLBACK; to cancel the test transaction.
USE zilo_cash;
SET @paid_bill = (SELECT bill_id FROM bill_payments LIMIT 1);
START TRANSACTION;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES ('ZL999999', (SELECT customer_id FROM customers WHERE phone = '01012345678'), 'BILL', 179.00, 1.79);
INSERT INTO bill_payments (transaction_id, type, bill_id)
VALUES (LAST_INSERT_ID(), 'BILL', @paid_bill);
```

```sql
ROLLBACK;
```

```sql
-- Q73. A company with bills can't be deleted
-- Expected: Error 1451 "Cannot delete or update a parent row: a foreign key constraint fails"
USE zilo_cash;
DELETE FROM companies WHERE name = 'WE Internet';
```

```sql
-- Q74. Amount must be greater than zero
-- Expected: Error 3819 "Check constraint 'chk_transactions_amount' is violated"
USE zilo_cash;
INSERT INTO transactions (ref_id, customer_id, type, amount, fee)
VALUES ('ZL999998', (SELECT customer_id FROM customers WHERE phone = '01012345678'), 'CASH_IN', 0, 0);
```
