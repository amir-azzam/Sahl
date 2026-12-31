# Sahl: Task 3 (Django + DRF + dynamic-rest)

The `main.py` wallet as a web API:

- **Django ORM models** made from the OOP classes (`zilo/models.py`)
- **Django admin** for the Sahl admin (`/admin/`)
- **One API endpoint per action** (cash in, send, pay bill, ...)
- **dynamic-rest** list endpoints with filtering, sorting, include/exclude, paging
- **Swagger / ReDoc docs** on localhost
- **PostgreSQL** database
- **National ID check**, a pretend bank, ATM and phone for demos

The database and the Django project keep their old names (`zilo_cash`, `zilo`).


---

## 1. PostgreSQL (one time)

```bash
sudo dnf install -y postgresql-server postgresql
sudo postgresql-setup --initdb          # says "not empty" if already done: fine
```

Allow password login over TCP. Fedora uses `ident` by default, which DBeaver
and Django can't use:

```bash
sudo sed -i -E 's/^(host\s.*)\s(ident|peer)$/\1 scram-sha-256/' /var/lib/pgsql/data/pg_hba.conf
sudo systemctl enable --now postgresql
sudo systemctl restart postgresql
```

Create the user and the database (development password `zilo`):

```bash
sudo -u postgres psql -c "CREATE ROLE zilo LOGIN PASSWORD 'zilo' CREATEDB;" \
                      -c "CREATE DATABASE zilo_cash OWNER zilo;"
```

`CREATEDB` lets `python manage.py test` create its own temporary test database.

### DBeaver

New connection → PostgreSQL → Host `localhost`, Port `5432`,
Database `zilo_cash`, Username `zilo`, Password `zilo`.
Tables are under `zilo_cash → Schemas → public → Tables` (`zilo_customer`,
`zilo_transaction`, ...).

---

## 2. Python environment

> **Use Python 3.12, not 3.14.** dynamic-rest only works with Django 4.2, and
> Django 4.2 breaks on Python 3.14 (the admin pages crash). `uv` (already
> installed) downloads Python 3.12 for this folder only.

```bash
cd task-3
uv venv -p 3.12 .venv
source .venv/bin/activate
uv pip install -r requirements.txt
```

---

## 3. Create the tables and the demo data

```bash
python manage.py migrate        # creates all tables in PostgreSQL
python manage.py seed           # 30 customers, 5 companies, 6 schools/colleges, bills, 150 transactions
SIMULATORS_ENABLED=1 python manage.py runserver
```

`SIMULATORS_ENABLED=1` is only for development and demos. It opens public endpoints that
create money and that list customer names and phone numbers, without a login. Never use it on a
public server or with real data.

`python manage.py seed --reset` deletes the wallet data and seeds it again.

On a database that already has customers, `migrate` gives each of them 7 days from that moment
to upload a National ID. After that they can only withdraw, receive money and use a card that
they already have.

| Who | Login |
|---|---|
| Admin (Django admin + staff endpoints) | `admin` / `admin123` |
| Ahmed Hassan | `01012345678` / PIN `1234` |
| Mona Adel | `01198765432` / PIN `4321` |
| Omar Khaled | soft-deleted (can't log in), like the SQL task |
| Everyone else | phone / PIN = last 4 digits of the phone (Sara `01555555555` / `5555`) |

Everyone's National ID is approved, except these:

| Who | Phone | State |
|---|---|---|
| Sara Mahmoud | `01555555555` | in the 7 days |
| Youssef Ibrahim | `01011122233` | being checked |
| Nour El-Din Samir | `01122233344` | rejected |
| Hana Mostafa | `01233344455` | past the deadline |
| Karim Fathy | `01544455566` | paused by staff |

The seed also puts 50,000 EGP in the Sahl ATM and leaves 2 bank deposits waiting.

---

## 4. Open it

| URL | What |
|---|---|
| http://localhost:8000/api/docs/ | **Swagger**: every endpoint, "Try it out" |
| http://localhost:8000/api/redoc/ | ReDoc: same docs, easier to read |
| http://localhost:8000/api/ | DRF browsable API (list endpoints) |
| http://localhost:8000/admin/ | Django admin |

### Try it in Swagger

1. `POST /api/login/` → Try it out → `{"phone": "01012345678", "pin": "1234"}` → Execute.
2. Copy the `token` from the response.
3. Click **Authorize** (top right) → type `Token <paste token>` → Authorize.
4. Now every endpoint runs as Ahmed. For staff endpoints, log in at `/admin/`
   as admin in the same browser (session login works too).

---

## 5. Run the tests

```bash
python manage.py test zilo -v 2                      # 262 tests, prints each one as it runs
python manage.py test zilo --parallel 8 --noinput    # faster
```

---

## 6. Demo with all the programs

Port 8012 keeps the demo apart from a server that you already run on port 8000.

```bash
# in task-3 (development and demos only)
export SIMULATORS_ENABLED=1
python manage.py runserver 0.0.0.0:8012

# in task-5: wallet (/) and admin (/admin/)
VITE_API_URL=http://localhost:8012 npx vite --port 5183 --strictPort

# in simulator-web: the bank, ATM and SMS operator portal, port 5184
VITE_API_URL=http://localhost:8012 npm run dev
```

The website changes and `simulator-web` are later steps of the same phase.

ID photos are saved in `private_kyc/`. Set `PRIVATE_KYC_ROOT` to use another folder. Keep it
outside any folder that a web server sends out.

**Turn auto-accept on before you start the API without simulators.** Otherwise deposits wait
and nobody can decide them.

---

## Endpoints

| Action (main.py menu) | Method + URL | Body |
|---|---|---|
| Create account | `POST /api/register/` | `name, phone, pin` |
| Log in | `POST /api/login/` | `phone, pin` → `token` |
| Log out | `POST /api/logout/` | – |
| Check balance | `GET /api/me/` | – |
| Change PIN | `POST /api/me/pin/` | `old_pin, new_pin` |
| Delete account | `POST /api/me/delete/` | `pin` (refused while the wallet or a live card has money) |
| History | `GET /api/me/history/` | – |
| Cash in (bank deposit) | `POST /api/cash-in/` | `amount` (201 done, or 202 waiting for the bank) |
| My deposits | `GET /api/deposits/` | – |
| Cash out | `POST /api/cash-out/` | `amount` |
| Send money | `POST /api/send/` | `receiver_phone, amount` |
| Recharge mobile credit | `POST /api/recharge/` | `amount` |
| Pay tuition | `POST /api/tuition/` | `institution` (id), `student_id, amount` |
| Check bill | `POST /api/check-bill/` | `company` (id), `bill_id` (landline only) |
| Pay bill | `POST /api/pay-bill/` | same as check bill |
| Sahl profit (staff) | `GET /api/zilo/profit/` | – |

`login/` allows 20 tries a minute from one address.

### National ID check

Until staff approve the ID, a new customer can withdraw and receive money, but cannot deposit,
send, pay, make a card or ask for money. Those answer 403. Customers from before this check have
7 days with the full wallet.

| Action | Method + URL | Body |
|---|---|---|
| My ID status | `GET /api/kyc/` | – |
| Upload my ID | `POST /api/kyc/submissions/` | multipart: `national_id_number, full_legal_name, front_image, back_image` (optional). PNG, JPEG or WEBP, 5 MB each |
| One photo (owner and staff) | `GET /api/kyc/submissions/<id>/file/front/` or `back/` | – |
| Uploads (staff) | `GET /api/staff/kyc/?status=pending&page=1` | – |
| Approve or reject (staff) | `POST /api/staff/kyc/<id>/review/` | `decision` (`approve` or `reject`), `note` |
| Pause a customer (staff) | `POST /api/staff/customers/<id>/kyc-pause/` | `is_paused` |
| ATM cash (staff) | `GET /api/staff/atm-pool/` | – |
| Add ATM cash (staff) | `POST /api/staff/atm-pool/fund/` | `amount` |

`/api/transactions/?customer_phone=010` (or `phone=`) lists what a phone number sent or
received. The first digits are enough.

### Pretend ATM, bank and phone

All of these answer 404 unless `SIMULATORS_ENABLED=1`.

| Action | Method + URL | Body |
|---|---|---|
| ATM cash | `GET /api/simulator/atm/status/` | – |
| Ask for a code | `POST /api/simulator/atm/request-otp/` | `phone, amount` |
| Withdraw | `POST /api/simulator/atm/withdraw/` | `request_id, code` |
| Put cash in | `POST /api/simulator/deposit/` | `phone, amount` |
| Auto-accept deposits | `GET`, `POST /api/simulator/bank/config/` | `auto_approve_deposits` |
| Deposits at the bank | `GET /api/simulator/bank/deposits/` | – |
| Approve or decline | `POST /api/simulator/bank/deposits/<id>/approve/` or `decline/` | – |
| My text messages (customer token) | `GET /api/simulator/sms/` | – |
| Mark as read (customer token) | `POST /api/simulator/sms/<id>/read/`, `read-all/` | – |

A code works once, for 5 minutes, for one amount. The third wrong try cancels it.

### 24-hour card

A pretend debit card that works for 24 hours. The wallet pays the limit + 1% fee.
What was not spent comes back to the wallet when the card ends. The fee does not.
Example: a 1,000 EGP card costs 1,010. You spend 300. 700 comes back.

| Action | Method + URL | Body |
|---|---|---|
| My card | `GET /api/card/` | – |
| Make a card | `POST /api/card/` | `limit` (50 to 5,000), `pin` |
| Show number and CVV | `POST /api/card/reveal/` | `pin` |
| Freeze / unfreeze | `POST /api/card/freeze/`, `/unfreeze/` | – |
| End it now | `POST /api/card/end/` | – |
| Pretend shop | `POST /api/card/test-purchase/` | `number, expiry (MM/YY), cvv, shop, amount` |

An old card is closed the next time its owner uses the API. To close all of them
at once: `python manage.py end_cards`.

### Friends

Both people must say yes. Until then, a stranger's name is partly hidden ("Ka•••• Fa••••").

| Action | Method + URL | Body |
|---|---|---|
| Who has this number? | `POST /api/people/lookup/` | `phone` (30 a minute) |
| Which contacts have a wallet? | `POST /api/people/contacts/` | `phones` (list, 10 calls a minute) |
| My friends and requests | `GET /api/friends/` | – |
| Send a friend request | `POST /api/friends/add/` | `phone` |
| Accept, decline, cancel, remove, block, unblock | `POST /api/friends/<person id>/accept/` ... | – |
| One friend | `GET /api/friends/<person id>/` | – |
| Money requests | `GET /api/money-requests/` | – |
| Ask a friend for money | `POST /api/money-requests/` | `phone, amount, note` |
| Pay / decline / cancel a money request | `POST /api/money-requests/<id>/pay/` ... | `pin` (only to pay) |

| List (dynamic-rest) | Who |
|---|---|
| `/api/customers/` | staff: all, customer: only themself |
| `/api/companies/` | everyone reads, staff writes |
| `/api/institutions/` | schools and colleges: everyone reads, staff writes |
| `/api/bills/` | staff only (full CRUD) |
| `/api/transactions/` | staff: all, customer: sent + received |
| `/api/bill-payments/`, `/api/tuition-payments/`, `/api/mobile-recharges/` | same as transactions |

Filtering examples:

```
/api/transactions/?filter{kind}=Cash out&sort[]=-amount
/api/transactions/?filter{amount.gte}=500&filter{time.gte}=2026-11-01
/api/transactions/?filter{-kind}=Cash in&include[]=receiver.*&per_page=5
/api/customers/?filter{name.icontains}=ahmed&sort[]=-balance
/api/bill-payments/?filter{company.category}=Electricity&include[]=company.*
/api/tuition-payments/?filter{institution.kind}=College&include[]=institution.*
/api/institutions/?filter{kind}=School
```
