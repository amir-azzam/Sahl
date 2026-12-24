# Handoff: Zilo-Cash (all folders)

**Generated**: 2026-12-22 15:58 EET
**Branch**: `main`. **Git state updated**: 2026-12-24, all project folders are now committed and pushed (`070b18e`)
**More context**: `context/` (chat summaries and saved memory). This handoff wins where they disagree.
**Status**: In progress. Everything builds. The newest iPhone change is not on the phone yet.
**Replaces**: the handoff of 2026-11-29, archived at `task-1/HANDOFF.md` (task 1 and early task 2 only, partly out of date)

## Contents

1. [Read this first](#1-read-this-first)
2. [Goal and big picture](#2-goal-and-big-picture)
3. [Run everything](#3-run-everything)
4. [Business rules](#4-business-rules)
5. [Folder by folder](#5-folder-by-folder): task-1, task-2, task-3, task-4, task-5, mobile-app, trial-website
6. [API contract](#6-api-contract)
7. [Design system](#7-design-system)
8. [Not yet done](#8-not-yet-done)
9. [Failed approaches](#9-failed-approaches-dont-repeat-these)
10. [Key decisions](#10-key-decisions)
11. [Edge cases](#11-edge-cases-and-error-handling)
12. [Testing](#12-testing-what-was-checked-and-what-was-not)
13. [Resume instructions](#13-resume-instructions)
14. [Warnings](#14-warnings)

---

## 1. Read this first

### Rules from the user

| Rule | Detail |
|---|---|
| **Never commit or push** | The user does both. Only do it if asked. |
| **Do not change `task-3/` without asking** | "don't change anything in the Task 3 APIs." The admin additions (section 5, task-3) were approved later. Anything more needs a new yes. |
| **`trial-website/` customer site stays on demo data** | "dont connect the trial user-website". The React site in `task-5/` is the connected one. |
| **The real database is look-only in tests** | Use a temporary database or mocked replies for anything that writes. |
| **Do not stop the user's servers** | Ports 8000, 8765 and 5173 are theirs. Stop only processes you started, by PID. |
| **Never ask for or handle passwords** | The user types their Apple ID password, 2FA code and admin password themselves. |
| **Keep code simple** | "no fancy code, no over engineering". No extra libraries. |
| **Explain simply** | Short, everyday words, one analogy, one tiny example. |
| **Explanation files stay out of git** | See `.gitignore` below. |
| **No blue or navy** | The user rejected a blue balance card. |
| **Admin is a PC website, dark only** | No admin mobile app and no tablet designs. |
| **"Don't implement until I tell you" is strict** | Answer the question and wait. |

### What is happening right now

- The user is about to send **more UX changes for the React customer site**: "grouping", "expanding", "things are not looking easy on the eye". They said "I will tell you the new things". **Wait for them. Do not guess.**
- The iPhone app's new PIN-protected balance is built but **not installed or seen on a phone**. An Apple device was visible over USB when this file was written, so it can probably be installed now.

### Git state

Since 2026-12-24 everything is on GitHub (private repo `amir-azzam/et3Project`): `mobile-app/`, `task-4/`, `task-5/`, `trial-website/` and the staff API in `task-3/`. This file and `context/` are committed too, so other tools can read them.

Ignored by git: `EXPLANATION.md`, `SQL-EXPLANATION.md`, `task-1/HANDOFF.md`, `TASK-3-REPORT.md`, `.venv/`, `__pycache__/`, `*.pyc`, `code-guide/`, `.hillclimb/`, `task-5/ARCHITECTURE.md`, `task-5/api-guide/`. `mobile-app/ZiloCash/` and `task-5/` also have their own `.gitignore`.

---

## 2. Goal and big picture

A student project: **Zilo-Cash**, an Egyptian mobile wallet like Vodafone Cash. It is built in steps and shown to a supervisor.

```text
task-1  terminal app (Python, JSON file)
  └─ task-2  database design on paper (MySQL)
       └─ task-3  real backend: Django API + PostgreSQL ◄── everything live talks to this
            ├── task-5/      React customer site + React admin panel   (the current websites)
            ├── mobile-app/  SwiftUI iPhone app
            └── trial-website/admin/   old plain-JS admin panel
trial-website/   old plain-JS customer site, demo data only, not connected
task-4/          Figma prompts (text only)
```

| Folder | What | Data | State |
|---|---|---|---|
| `task-1/` | Terminal app, Python OOP | `accounts.json` | Done |
| `task-2/` | Diagrams, normalization, MySQL script | None | Done |
| `task-3/` | Django 4.2 + DRF + dynamic-rest | PostgreSQL `zilo_cash` | Done, 40 tests pass |
| `task-4/` | Figma prompts | None | Done |
| `task-5/` | React 19 + Vite 7, two sites | Real API | Working, UX changes coming |
| `mobile-app/` | SwiftUI, built on Fedora with xtool | Real API | Working, newest change not installed |
| `trial-website/` | Plain HTML/JS | Customer: demo. Admin: real API | Kept as a reference |

`.hillclimb/` (ignored) holds the design-judging history. Only `config.md` and `rounds.md` are worth reading.

---

## 3. Run everything

Machine: Fedora 43, Node 22, Python 3.12 inside `task-3/.venv`, PostgreSQL on 5432.

```bash
# 1. Backend. Needed by task-5, the iPhone app and the old admin panel.
cd task-3 && .venv/bin/python manage.py runserver 0.0.0.0:8000

# 2. React sites
cd task-5 && npm install && npm run dev

# 3. Old websites
cd trial-website && python3 -m http.server 8765

# 4. Terminal app
cd task-1 && python3 main.py
```

| Open | URL |
|---|---|
| React customer site | `http://localhost:5173/` |
| React admin panel | `http://localhost:5173/admin/` |
| Swagger | `http://localhost:8000/api/docs/` |
| ReDoc | `http://localhost:8000/api/redoc/` |
| Django admin | `http://localhost:8000/admin/` |
| Old customer site | `http://localhost:8765/` |
| Old admin panel | `http://localhost:8765/admin/`, or `http://localhost:8765/trial-website/admin/` if the server was started in the project root |

Check what is already running first: `ss -ltnp | grep -E ':(8000|8765|5173|5432)\b'`. When this was written, the user already had all four up.

Vite listens on `localhost` only. To open the React site from another device: `npm run dev -- --host`, then use the PC's address. The site then calls port 8000 on that same address.

### Development logins (from `task-3/README.md` and `seed.py`)

| Where | Login |
|---|---|
| Customer | `01012345678` / PIN `1234` (Ahmed) |
| Customer | `01198765432` / PIN `4321` (Mona) |
| Other seeded customers | PIN = last 4 digits of the phone |
| Django staff | `admin` / `admin123` in a fresh seed. The user also has their own staff account. |
| Task 1 admin | `admin` / `admin` (the archived handoff says `admin123`, which is out of date) |
| PostgreSQL | database `zilo_cash`, user `zilo`, password `zilo`, `localhost:5432` |

The real database has changed since seeding, so a listed PIN may no longer work.

---

## 4. Business rules

The same in every version. The live source is `task-3/zilo/wallet.py` and `models.py`.

| Rule | Value |
|---|---|
| Fee | 1% of every operation, 2 decimals, half up. Goes to the "Zilo" account. |
| Cash in | Deposit first, then the fee is taken from it: 100 in gives +99. It can never fail for balance. |
| Cash out, send, pay | Customer pays amount + fee in one step |
| Send money | Receiver gets the full amount. The sender pays the fee. |
| Mobile recharge | 70% becomes credit: pay 100, get 70 |
| Reference | `ZL000001`, `ZL000002`, ... |
| Phone | 11 digits, starts with `01`, unique forever |
| PIN | Exactly 4 digits, stored hashed |
| Bills | Electricity, water and gas use the customer's own phone. Internet uses a typed landline. |
| Delete account | Soft delete (`is_active = False`). The phone cannot be registered again. |

---

## 5. Folder by folder

### task-1: terminal app

| File | What |
|---|---|
| `main.py` (560 lines) | The whole app, standard library only |
| `accounts.json` | The user's data. **Never test on it. Copy it first.** |
| `EXPLANATION.md` | Explains every class. The user wants it updated with every change to `main.py`. |

```python
class Account                         # name, private __balance; deposit(), withdraw()
class Customer(Account)               # phone, __pin_hash (SHA-256), credit
class Transaction                     # ref_id, kind, phone, amount, fee, details, receiver, time
class Company                         # name, category, id_label, uses_phone
class Payment                         # after_payment(customer) hook
class BillPayment(Payment); class TuitionPayment(Payment); class MobileRecharge(Payment)
class Storage                         # load() / save() the JSON file
class Wallet                          # all the rules. FEE_RATE = 0.01, NO_BILL_CHANCE = 0.3
class Admin                           # hard-coded admin / admin
class App                             # menus. An action that returns True closes its menu
```

- Bills here are **random on the first check** (30% none, otherwise 50–600 EGP) and stay until paid. In task 3 the admin adds bills.
- To test: copy the folder to a scratch directory and pipe input. The first line must be `1` (Customer) or `2` (Admin).

### task-2: database design

| File | What |
|---|---|
| `DATABASE-DIAGRAMS.md` | Visual Paradigm prompts, design decisions, physical ERD, data dictionary |
| `NORMALIZATION.md` | UNF to BCNF |
| `SQL-CODE.md` | Full MySQL 8 script: schema, seed, view, Q4–Q74, integrity checks, tests that should fail |
| `SQL-EXPLANATION.md` | Simple explanation (ignored by git) |
| `*.png` | The diagrams |

Ten tables: `customers`, `admins`, `zilo_account`, `companies`, `bills`, `transactions`, `transfers`, `bill_payments`, `tuition_payments`, `mobile_recharges`.

**The chosen design is "version A". Do not redesign it.** `transactions` has `UNIQUE (transaction_id, type)`. Each detail table has its own `type`, locked by a `CHECK`, and points back with the pair:

```sql
CONSTRAINT chk_transfers_type CHECK (type = 'SEND'),
CONSTRAINT fk_transfers_transaction FOREIGN KEY (transaction_id, type)
    REFERENCES transactions (transaction_id, type) ON DELETE RESTRICT
```

So a `SEND` transaction can never get a bill row. `transactions.zilo_account_id` also points at `zilo_account`. The user said to ignore the older ERD images; the Markdown is the source of truth.

**Task 2 is not what runs.** Task 3 uses PostgreSQL tables made by Django (`zilo_customer`, `zilo_transaction`, ...). The names differ, and task 3 adds an institutions table.

### task-3: the backend

| File | What |
|---|---|
| `zilo/models.py` | Task 1 classes as Django models |
| `zilo/wallet.py` | **All money rules.** Views only read the request and call this. |
| `zilo/views.py` | Part 1: one small view per action. Part 2: dynamic-rest lists. |
| `zilo/serializers.py` | Input checks and JSON output |
| `zilo/permissions.py` | `IsCustomer`, `IsStaffOrReadOnly` |
| `zilo/admin.py` | Django admin. Balances and transactions are read-only there. |
| `zilo/schema.py` | Swagger setup |
| `zilo/admin_api.py` | Staff login, logout, stats, turn a customer on or off |
| `zilo/cors.py` | Lets browsers on other ports call `/api/`, only while `DEBUG` is on |
| `zilo/tests.py`, `tests_admin.py` | 34 + 6 tests |
| `zilo/management/commands/seed.py` | Demo data. **`--reset` deletes all Zilo data.** |
| `zilo/migrations/0002_institution.py` | Written by hand to keep old tuition data. Do not regenerate it. |
| `code-guide/`, `EXPLANATION.md`, `TASK-3-REPORT.md` | Explanations (ignored by git) |

Model tree (multi-table inheritance: one row in each table of the chain):

```text
Account ── Customer          Customer.user is a Django User (username = phone, password = PIN)
Transaction ── Payment ── BillPayment | TuitionPayment | MobileRecharge
Company ──< Bill             one bill per (company, bill_id)
Institution                  School or College
```

Every money method has this shape:

```python
@db.atomic                                  # all or nothing
def cash_out(self, customer, amount):
    zilo = self.get_zilo(lock=True)         # lock Zilo FIRST: serialises money and ref_ids
    customer = self.lock(customer)          # then re-read and lock the customer
    fee = self.charge(zilo, customer, amount)
    return self.record(Transaction(kind=Transaction.CASH_OUT), customer, amount, fee, "Cash out")
```

- **Keep the lock order.** `ref_id` is `Transaction.objects.count() + 1`, which is only safe because Zilo's row is locked and transactions are never deleted.
- `Wallet` raises `ValueError("...")`. `WalletView.handle_exception` turns it into `400 {"detail": "..."}`. Both the website and the app compare the exact text **`"Not enough balance."`**, so do not reword it.
- **A customer has two on/off switches**: `customer.is_active` and `customer.user.is_active`. They must match. `admin.py`, `admin_api.py` and `delete_account` all update both.
- Read-only counts at the time of writing: 37 customers (36 active), 168 transactions, 42 unpaid bills, 2 staff users, Zilo profit 4132.33 EGP.
- Environment overrides: `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`.
- **Python 3.12 is required.** dynamic-rest 2.3.0 needs Django 4.2, which crashes on Python 3.14.

### task-4: Figma prompts

| File | Use it? |
|---|---|
| `FIGMA-PROMPT-SHOWCASE.md` | **Yes.** iPhone app, user website, admin website, in the current theme |
| `FIGMA-PROMPT.md` | **No.** Old. It still includes an admin mobile app the user rejected. |

The showcase prompt says "no glass blur". That was written before Liquid Glass was added, so update it if the user wants Figma to match the current look.

### task-5: the React websites (current focus)

React 19 and Vite 7. No router, state library or CSS library, on purpose. Two pages in one project (`vite.config.js`).

```text
task-5/
├── index.html, admin/index.html      the two pages
├── ARCHITECTURE.md, api-guide/       explanations for the user (ignored by git)
└── src/
    ├── shared/     icons.jsx, useLoad.js
    ├── customer/   App, AuthScreens, MainScreens, FlowScreens, Sheets, ui, helpers, api, styles.css
    └── admin/      App, Login, Dashboard, Lists, Panels, Settings, ui, helpers, api, admin.css
```

#### Customer site

`App.jsx` holds everything and passes one `app` object to every screen:

```js
const app = {
  user, txns,                          // from Django. user.balance and user.credit are Numbers
  outcome, day, toggleTheme,
  hideBalance, setHideBalance, historyFilter, setHistoryFilter,
  loggedIn, startSession, endSession, go, notify, shareReceipt, pay, sheet, setSheet,
};
```

- **Pages** come from the hash: `#/send` opens `Send`. The tables are `AUTH_PAGES` and `APP_PAGES` in `App.jsx`.
- **Glass panels** open with `app.setSheet({ type, ... })`. Types: `confirm`, `showBalance`, `receipt`, `places`, `logout`, `delete`.
- **All URLs live in `src/customer/api.js`.** Screens call named functions and never write a URL.
- The wallet reloads after login and on **every page change**. That is intentional.
- The token is in `sessionStorage` (`zc-token`), the theme in `localStorage` (`zc-day`).
- The server is port 8000 on the page's own host. Override it with `VITE_API_URL=http://... npm run dev`.

A payment:

```js
// 1. A screen calls askToConfirm(app, { title, to, amount, fee?, send: () => api.cashIn(amount) })
// 2. ConfirmSheet asks for the PIN and calls app.pay(request, pin)
async function pay(request, pin) {
  await api.checkPin(wallet.user.phone, pin);   // POST login/ : the money URLs take no PIN
  const receipt = await request.send();         // now the money moves
  ...                                           // then go("done")
}
```

If the server gives no answer after `send`, the customer is told to check History before paying again, because the money may already have moved. Keep that message.

**Home order, asked for by the user:** "Hey, name" → full-width balance → six boxes (one row on PC, 3 columns on phone) → "Last 30 days" → Recent activity.

**Balance:** hidden after every login and refresh. Show needs the PIN; Hide does not. Profile and the "more than your balance" warning follow the same rule.

#### Admin panel

- `src/admin/api.js`: `api(path, { method, body })` and `getList(name, params)`. Token in `sessionStorage` (`zc-admin-token`), server address in `localStorage` (`zc-admin-server`, changed in Settings).
- `ListPage` in `Lists.jsx` runs all five lists. `EditForm` in `Panels.jsx` runs every add, edit and delete form.
- Below 860 px it shows "Open on a computer". It has no glass.

### mobile-app: the iPhone app

`mobile-app/ZiloCash/` is a Swift package built on Linux with **xtool 1.26.0** (no Mac). iOS 17+, bundle ID `com.amirazzam.zilocash`.

| File in `Sources/ZiloCash/` | What |
|---|---|
| `Store.swift` | `AppStore`: token, profile, theme, tabs, transactions, hidden balance |
| `API.swift` | `APIClient` and the JSON models |
| `Theme.swift` | Colors (`Palette`), money and date formatting |
| `Components.swift` | Buttons, inputs, PIN boxes, sheets, **the glass helpers** |
| `HomeViews.swift` | Tab bar, Home, `ShowBalanceSheet`, Pay |
| `PaymentViews.swift` | All payment flows, `ConfirmSheet`, result screen |
| `AuthViews.swift`, `HistoryViews.swift`, `ProfileViews.swift`, `ZiloCashApp.swift` | The rest |

```bash
cd mobile-app/ZiloCash
export PATH="$HOME/.local/bin:$HOME/.local/share/swiftly/bin:$PATH"
xtool dev build        # compile only
xtool dev run --usb    # compile and install. iPhone plugged in and unlocked
```

- **Newest change, not installed:** `balanceHidden` in `AppStore` starts `true` and is reset by `clearSession()`. `showBalance(pin:)` checks the PIN. `balanceText(_:)` returns the dots or the amount. Use it for every balance on screen. `tooMuchMessage` hides the number in warnings.
- The app still says "Hi" and has no "Last 30 days" box. The user was asked whether they want the website's order there too and has not answered.
- **Server address:** the code default is `http://192.168.100.23:8000`, which is out of date. Change it in the app with the gear on the welcome screen. Known addresses: home `192.168.100.169`, office `192.168.0.103`, phone hotspot `172.20.10.2`. Check with `ip -4 -br addr`.
- **Free Apple ID:** the app stops opening after 7 days. Install it again.
- `mobile-app/design/` has 512 images of the **old sky theme**. They are history, not the current look.

### trial-website: the old websites

Plain HTML, CSS and JavaScript with no build step. `task-5/` replaced both sites; this folder is the reference for how they looked.

| Part | Data |
|---|---|
| `index.html`, `app.js`, `data.js`, `icons.js`, `styles.css` | Demo data in the browser. Login `01012345678` / `1234`. |
| `admin/` | The real Django API |

Its README says to serve on port 8000. That clashes with Django, so use 8765.

---

## 6. API contract

Base: `http://localhost:8000/api/`. Header: `Authorization: Token <key>`. Money is **text** in JSON (`"350.00"`).

| Method and URL | Body | Who |
|---|---|---|
| `POST register/` | `name, phone, pin` | Anyone |
| `POST login/` | `phone, pin` | Anyone |
| `POST logout/` | None | Customer |
| `GET me/` | None | Customer |
| `POST me/pin/` | `old_pin, new_pin` | Customer |
| `POST me/delete/` | `pin` | Customer |
| `GET me/history/` | None | Customer |
| `POST cash-in/`, `cash-out/`, `recharge/` | `amount` | Customer |
| `POST send/` | `receiver_phone, amount` | Customer |
| `POST tuition/` | `institution` (id), `student_id, amount` | Customer |
| `POST check-bill/`, `pay-bill/` | `company` (id), `bill_id` (internet only) | Customer |
| `GET zilo/profit/` | None | Staff |
| `POST staff/login/` | `username, password` | Anyone; staff accounts only succeed |
| `POST staff/logout/`, `GET staff/stats/` | None | Staff |
| `POST staff/customers/<id>/active/` | `is_active` | Staff |
| `customers/`, `transactions/`, `bill-payments/`, `tuition-payments/`, `mobile-recharges/` | Read-only lists | Staff see all, customers see their own |
| `companies/`, `institutions/` | List, add, edit, delete | Everyone reads, staff writes |
| `bills/` | List, add, edit, delete | Staff |

```json
// POST login/  → 200
{ "token": "abc123", "customer": { "id": 1, "name": "Ahmed Hassan", "phone": "01012345678", "balance": "350.00", "credit": "70.00" } }

// POST send/  → 201. Every money URL answers with this receipt
{ "ref_id": "ZL000146", "kind": "Send money", "amount": "50.00", "fee": "0.50",
  "details": "To Mona Adel (01198765432)", "time": "2026-12-22T15:34:00+02:00", "balance": "4105.84" }

// GET transactions/?include[]=customer.*&include[]=receiver.*&sort[]=-time&per_page=100&page=1
{ "transactions": [ { "id": 9, "ref_id": "ZL000009", "customer": 1, "receiver": 2, "...": "..." } ],
  "customers": [ { "id": 1, "name": "...", "phone": "..." } ],
  "meta": { "total_pages": 1, "...": "..." } }

// Errors → 400
{ "detail": "Wrong PIN." }      // a wallet rule said no
{ "amount": ["..."] }           // a field failed its check
```

- `kind` is one of: `Cash in`, `Cash out`, `Send money`, `Bill`, `Tuition`, `Mobile recharge`.
- `check-bill/` answers `amount: "0.00"` when there is no bill. That is not an error.
- List options: `filter{field}=`, `filter{field.gte}=`, `filter{field.icontains}=`, `sort[]=-field`, `include[]=relation.*`, `page`, `per_page` (100 at most).

---

## 7. Design system

Theme: **"Cairo Stone & Gold"**, chosen by the user on 2026-12-16. It replaced a day/night sky theme. Slogan: "Your money, simple and safe."

| Token | Dark (default) | Light |
|---|---|---|
| Background | `#131312` | `#F2EFE7` |
| Card | `#1E1D1B` | `#FFFFFF` |
| Border | `#32302B` | `#DDD7C9` |
| Text | `#F5F2EA` | `#1C1A17` |
| Soft text | `#B5AFA4` | `#5C564D` |
| Accent text | `#F2BD49` | `#825400` |
| Balance card | `#29261F`, number `#F7C55A` | `#E7DFCC`, number `#6B4500` |
| Main button | `#F7C55A` with `#131312` text | Same |
| Success / error | `#34D399` / `#F87171` | `#15803D` / `#B91C1C` |

Sources: `task-5/src/customer/styles.css` (top of the file) and `mobile-app/ZiloCash/Sources/ZiloCash/Theme.swift`. The light-mode class is still called `body.day`, from the old theme.

**Liquid Glass goes only on the floating layer**: tab bar, sheets, round buttons, desktop sidebar. Cards, lists, fields and money stay solid so they are easy to read.

| Where | How |
|---|---|
| iPhone, iOS 26+ | Apple's real `.glassEffect()` through `liquidGlass()` in `Components.swift` |
| Older iPhones | Frosted material |
| Websites | CSS imitation: `backdrop-filter: blur(18px) saturate(170%)`, bright edge, soft gold glow behind. Search "Liquid Glass" in `styles.css`. |
| Admin | None |

On a PC the sidebar's glass is hard to notice, because little passes behind it. The user was offered a stronger, floating sidebar and has not answered.

---

## 8. Not yet done

- [ ] **Install the new balance change on the iPhone** and try it (section 13, step 2)
- [ ] **The user's next UX changes for the React customer site.** Wait for the list.

**Questions the user has not answered**

- [ ] On the React Home page, "the last transaction that they did" was built as the "Last 30 days" box. Did they mean one box with only the latest transaction?
- [ ] Add the new Home order and "Last 30 days" to the iPhone app?
- [ ] Make the glass stronger on PC?
- [ ] Hide the balance again when the iPhone app goes to the background?
- [ ] Make the current home address the iPhone app's default?
- [ ] Logo ideas? Glass on the admin panel?
- [ ] Should the API itself demand the PIN for payments? (Needs a task-3 change.)

**Gaps found while writing this file, not yet raised with the user**

- [ ] The iPhone app loads only the newest **100** transactions (`transactions()` in `API.swift` asks for one page). The website loads every page.
- [ ] If the server's answer is lost during a payment, the iPhone app only says "Can't reach the server" (`ConfirmSheet`). The money may already have moved, so the customer could pay twice. The website warns about this; the app does not.
- [ ] The root `README.md` covers only tasks 1–3, and both READMEs say 34 tests. There are now 40.
- [ ] `task-4/FIGMA-PROMPT-SHOWCASE.md` does not mention Liquid Glass.

---

## 9. Failed approaches (don't repeat these)

### Processes and tools

- **`pkill -f "http.server 8765"` killed the user's own server.** Another `pkill -f` killed the agent's own shell. Use a different port (5196, 5197 and 8791–8797 were used for tests) and `kill <pid>` for what you started.
- **A test server on port 8000 blocked the user** ("That port is already in use"). Never leave one there.
- **Asking with a popup question tool was rejected in the early sessions**, though it was accepted later. If unsure, ask in plain chat.
- **Editing before the user finished their sentence** was rejected. They often add details mid-turn.
- **The design documents flipped between versions 3 times** because the request was unclear. When unclear, ask "A or B?" before overwriting.

### iPhone and xtool

- **xtool login: missing `X-Apple-I-MD-M`.** Cause: old ticket data, not the office network (that first diagnosis was wrong). Fix: move the old ticket files aside, then log in again. Backups are in `~/.config/xtool-backup-*`.
- **xtool login: `HTTP 503` from `gsa.apple.com/grandslam/GsService2`.** Fixed by updating to 1.26.0. The old version is at `~/.local/bin/xtool-1.25.1.bak`.
- **`xtool auth logout` as a "fix"** only removed a working login. Do not suggest it.
- **`! command`** works only at the Claude Code prompt. In a normal terminal it silently skips the command.
- **The bottom bar could not be tapped.** The code let the content cover it. The bar is now last in the `ZStack` with `zIndex(1)`, and the content gets a 100-point bottom margin. Do not move it back into the content.
- **A custom on-screen number pad** showed together with the system keyboard. The user had it removed. Use the system number pad.
- **A balance check on Cash in** was wrong. Cash in never needs balance.

### Task 3

- **Django 4.2 on Python 3.14**: the admin pages crash. Use 3.12.
- **The automatic migration for institutions** would have dropped the school names. It was written by hand with a data copy.
- **Syncing `is_active` only on the Customers page** left customers half off, because the user edits the Users page too. Both directions are now synced.
- **PostgreSQL `ident` login** fails for DBeaver and Django. Use password login (`task-3/README.md`, section 1).

### Task 2

- **`COLLATE utf8mb4_unicode_ci`** gave `ERROR 1267 Illegal mix of collations`. It was removed.
- **A short `ENUM` in the detail tables** silently mismatched the parent. Use the full 6-value `ENUM` plus a `CHECK`.

### Websites

- **Codex's first versions of both React sites were rejected**: lines up to 2,948 characters, missing chart, missing panels, lost icons. Its report said nothing was missing. The code was rewritten by hand. If you delegate, check the result yourself.
- **React without Vite** was tried at the user's request, then dropped. The user said "ok add vite back".
- **`const top` in the old `admin.js`** clashed with `window.top`. It is now `pageTop`.
- **Design judging:** the Nvidia model gave no usable verdicts, and Gemini ran out of quota. The user ended the climb and kept round 2. Do not restart it unasked.
- **Starting Gemini with `--yolo`** and **creating a database token for the admin user** were both blocked by the permission system. Do not work around either.

---

## 10. Key decisions

| Decision | Why |
|---|---|
| PostgreSQL in task 3, although task 2 is MySQL | Task 3 runs on PostgreSQL; task 2 stays as the paper design |
| All money logic in `wallet.py` | One place for the rules; views stay tiny |
| Zilo's row is locked first in every money operation | Prevents double spending and duplicate `ref_id`s |
| PIN stored as a Django user password | Free secure hashing, and DRF tokens work |
| Soft delete only | Old transactions still point to the customer |
| `api.js` is the only file with customer URLs | Easy to explain and to change |
| Hash pages instead of a router | One less library |
| The PIN is checked through `login/` before paying | The money URLs take no PIN, and task 3 is not to be changed |
| Balance hidden by default, PIN to show | The user's request, on both website and app |
| Glass only on floating parts | Money must stay easy to read |
| `trial-website/` kept | Reference, and the user's fallback for the demo |

---

## 11. Edge cases and error handling

| Situation | What happens |
|---|---|
| Not enough balance | `400`, nothing changes. Website and app show the "failed" result screen. |
| Two payments at the same moment | The second waits for the lock, then re-checks the balance |
| Double click on Confirm | The button is disabled while waiting |
| Server off | "Can't reach the server" and "Try again" |
| No answer after paying (website) | "Check your History before you pay again" |
| Token no longer valid | `401`: back to the welcome page |
| **Logout on the website** | **Also logs that customer out of the iPhone app.** Django keeps one token per customer. |
| Admin turns a customer off | Token deleted, logged out everywhere |
| Send to an unknown phone | `400 "No account with this phone number."`. The name cannot be looked up before sending. |
| Paid bill | "No bill" until the admin edits the amount and unticks paid |
| Many wrong PINs | **Not handled.** There is no attempt limit. |

### Security limits

These are fine for a local demo and must be fixed before any real use:

- The API moves money with only a token. The PIN check is done by the website and the app, so someone holding a token can skip it.
- With 4-digit PINs and no attempt limit, a PIN can be guessed.
- `DEBUG` is on by default, which also allows any host and any website origin.
- The secret key and database password have development defaults in the code.
- The iPhone app uses plain `http://` and stores its token in `UserDefaults`, not the Keychain.
- Tokens never expire.

---

## 12. Testing: what was checked and what was not

**Run while writing this file**

| Check | Result |
|---|---|
| `manage.py test zilo` | 40 tests, OK, 8 seconds |
| `manage.py makemigrations --check --dry-run` | No changes detected |
| `npm run build` in `task-5` | Passes |

**Checked earlier in this session**

| Check | Result |
|---|---|
| React customer site, full browser run on a temporary database | 0 failures: login errors, hidden balance, all six services, bills, PIN change, register, delete, dead token, server off |
| React admin with mocked replies | 42 passed, 0 failures |
| React admin on the real database, read-only | Every page loaded with no errors |
| iPhone app `xtool dev build` | No errors |

**Not checked**

- The iPhone PIN sheet on a real device, including its height with the keyboard open
- The user has not confirmed the gap between Recent activity and the bottom bar
- Save and Delete in the admin panel against the real database
- The React sites have no automated tests in the repo

**How to test the customer site without touching real data**

```bash
cd task-3
PGPASSWORD=zilo createdb -h localhost -U zilo zilo_web_test
export DB_NAME=zilo_web_test                      # this terminal only
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed
.venv/bin/python manage.py runserver 8791
# In a second terminal:
cd task-5 && VITE_API_URL=http://localhost:8791 npm run dev -- --port 5196
# When finished, stop both servers, then:
PGPASSWORD=zilo dropdb -h localhost -U zilo zilo_web_test
```

Check `echo $DB_NAME` before running `migrate` or `seed`. Keep Playwright scripts outside the repo. Playwright itself is at `~/.npm/_npx/e41f203b7505f1fb/node_modules/playwright`; if that is gone, use `npx playwright`.

---

## 13. Resume instructions

1. **Check the state.**
   ```bash
   cd ~/Documents/et3-project-1
   git status -sb
   ss -ltnp | grep -E ':(8000|8765|5173|5432)\b'
   ```
   - Expected: the changes listed in section 1, and PostgreSQL on 5432.
   - If 8000 is missing: ask the user to start Django, or start it and tell them.

2. **Install the iPhone change**, once the user says the phone is plugged in and unlocked.
   ```bash
   lsusb | grep -i apple
   cd mobile-app/ZiloCash
   PATH="$HOME/.local/bin:$HOME/.local/share/swiftly/bin:$PATH" xtool dev run --usb
   ```
   - Expected: "Build complete!", then the app is installed.
   - If the login is refused: the user logs in again themselves. See section 9.
   - If the app cannot reach the server: check the PC's address with `ip -4 -br addr` and set it with the gear on the welcome screen. Django must run on `0.0.0.0:8000`.

   Then ask the user to try:

   | Step | Expected |
   |---|---|
   | Open the app | Balance and mobile credit show as dots |
   | Show, wrong PIN | An error, still hidden |
   | Show, right PIN | The balance appears, on Profile too |
   | Hide | Dots again, with no PIN |
   | Cash out more than the balance while hidden | The warning has no number in it |

   If the PIN sheet is cut off, change the heights 260 and 330 in `ShowBalanceSheet` (`HomeViews.swift`).

3. **When the user sends the UX changes**, start here:

   | To change | Open |
   |---|---|
   | Home layout or order | `Home` in `task-5/src/customer/MainScreens.jsx` |
   | Transaction lists | `TxnList` and `TxnRow` in `task-5/src/customer/ui.jsx` |
   | Payment screens | `task-5/src/customer/FlowScreens.jsx` |
   | Pop-up panels | `task-5/src/customer/Sheets.jsx` |
   | Colors, spacing, glass | `task-5/src/customer/styles.css` |

4. **After each change:** run `npm run build`, look at it in a browser at 390 px and 1440 px wide, in dark and light mode, then update `ARCHITECTURE.md` or `api-guide/` if files or URLs changed.

5. **Ask** whether the same change should go to the iPhone app. Do not assume it.

---

## 14. Warnings

- **`python manage.py seed --reset` wipes the real wallet data.** Never run it on `zilo_cash`.
- **Changing an API reply breaks two clients** (React and Swift), and Swift is strict about field types.
- **`fee` in `task-5/src/customer/helpers.js` only shows the fee.** The real one is `FEE_RATE` in `wallet.py`. The Swift app has its own copy too. Change all three together.
- **CORS works only while `DEBUG` is on.** With `DJANGO_DEBUG=0`, the websites cannot call the API from another port, and `ALLOWED_HOSTS` blocks the phone.
- **Editor warnings** about duplicate text or unused `request` and `queryset` are known and left on purpose.
- **"Sky", "stars" and "day"** in class names are leftovers from the old theme. They are not bugs.
- **Do not edit** `task-5/dist/`, `task-5/node_modules/`, `mobile-app/ZiloCash/.build/` or `mobile-app/ZiloCash/xtool/`. They are generated.
- **Keep the user's email, phone number and Apple ID** out of files, commits and requests to outside services.

### Where to read more

| Topic | File |
|---|---|
| React code map | `task-5/ARCHITECTURE.md` |
| How frontend and backend talk | `task-5/api-guide/README.md`, `API-URLS.md`, `EXAMPLE-SEND-MONEY.md` |
| Django, file by file | `task-3/code-guide/` |
| Phone, API and database, explained simply | `mobile-app/EXPLANATION.md` |
| Database reasoning | `task-2/DATABASE-DIAGRAMS.md` section 0, `task-2/NORMALIZATION.md` |
| Design judging history | `.hillclimb/rounds.md` |
