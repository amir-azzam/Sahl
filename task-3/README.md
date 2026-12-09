# Zilo-Cash — Task 3 (Django + DRF + dynamic-rest)

The `main.py` wallet as a web API:

- **Django ORM models** made from the OOP classes (`zilo/models.py`)
- **Django admin** for the Zilo admin (`/admin/`)
- **One API endpoint per action** (cash in, send, pay bill, ...)
- **dynamic-rest** list endpoints with filtering, sorting, include/exclude, paging
- **Swagger / ReDoc docs** on localhost
- **PostgreSQL** database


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
python manage.py seed           # 30 customers, 5 companies, 6 schools/colleges, bills, 145 transactions
python manage.py runserver
```

`python manage.py seed --reset` deletes the Zilo data and seeds it again.

| Who | Login |
|---|---|
| Admin (Django admin + staff endpoints) | `admin` / `admin123` |
| Ahmed Hassan | `01012345678` / PIN `1234` |
| Mona Adel | `01198765432` / PIN `4321` |
| Omar Khaled | soft-deleted (can't log in), like the SQL task |
| Everyone else | phone / PIN = last 4 digits of the phone (Sara `01555555555` / `5555`) |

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
python manage.py test zilo -v 2   # 34 tests, prints each one as it runs
```

---

## Endpoints

| Action (main.py menu) | Method + URL | Body |
|---|---|---|
| Create account | `POST /api/register/` | `name, phone, pin` |
| Log in | `POST /api/login/` | `phone, pin` → `token` |
| Log out | `POST /api/logout/` | – |
| Check balance | `GET /api/me/` | – |
| Change PIN | `POST /api/me/pin/` | `old_pin, new_pin` |
| Delete account | `POST /api/me/delete/` | `pin` |
| History | `GET /api/me/history/` | – |
| Cash in | `POST /api/cash-in/` | `amount` |
| Cash out | `POST /api/cash-out/` | `amount` |
| Send money | `POST /api/send/` | `receiver_phone, amount` |
| Recharge mobile credit | `POST /api/recharge/` | `amount` |
| Pay tuition | `POST /api/tuition/` | `institution` (id), `student_id, amount` |
| Check bill | `POST /api/check-bill/` | `company` (id), `bill_id` (landline only) |
| Pay bill | `POST /api/pay-bill/` | same as check bill |
| Zilo profit (staff) | `GET /api/zilo/profit/` | – |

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
