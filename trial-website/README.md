# Zilo-Cash trial website

The web version of the Zilo-Cash wallet. It has the same "Cairo Stone & Gold" design (dark + light mode) as the iPhone app (`mobile-app/`), and it has a phone layout and a desktop layout.

It runs on **demo data**, so it works with no server or database. It follows the same rules as the Django API (task-3): a 1% fee on everything, cash in never fails for balance, and mobile recharge gives 70% as credit.

## Run it

```bash
cd trial-website
python3 -m http.server 8000
```

Open http://localhost:8000. You can also just double-click `index.html`.

**Demo login:** `01012345678`, PIN `1234` (type it in; there is no hint on screen).

## What to show

| Screen | How |
|---|---|
| Welcome / Login / Create account | Start page |
| Home: balance, 6 actions, recent activity | After login |
| Send money → confirm with PIN → success | Home → Send money, number `01198765432` (Omar) |
| Pay bill in 3 steps | Pay → Pay bill → North Cairo Electricity |
| Tuition, Mobile recharge, Cash in / out | Home actions |
| History with filters + receipt | History tab, tap a row |
| Light / dark mode | Light/Dark button (sidebar on desktop, Profile on phone) |
| Phone vs desktop | Make the browser window narrow or wide |

Handy links: `#/home?as=demo` (skip login) and `?theme=day`.

## Files

| File | What it does |
|---|---|
| `index.html` | The page shell |
| `styles.css` | All colours (dark + light), the phone layout and the desktop layout (900px and wider) |
| `app.js` | Pages, payment flows, PIN boxes, sheets, stars |
| `data.js` | Demo user, transactions, billers, schools |
| `icons.js` | Line icons and the Z logo |

---

# Admin panel (`admin/`)

A custom admin website (dark mode only) that uses the **real Django database** through the task-3 API.

## Run it

1. Start Django (task-3):
   ```bash
   cd task-3 && source .venv/bin/activate
   python manage.py runserver 0.0.0.0:8000
   ```
2. Serve this folder on another port and open the panel:
   ```bash
   cd trial-website && python3 -m http.server 8765
   ```
   Open http://localhost:8765/admin/
3. Log in with a Django **staff** account (the same one you use at `/admin/`).

## Pages

| Page | What the admin can do |
|---|---|
| Dashboard | Customers, money in wallets, Zilo profit, today, 14-day chart, types, latest transactions, unpaid bills |
| Customers | Search, filter active/off, open a customer, see their transactions, turn the account off/on |
| Transactions | Search by phone or reference, filter by type, open details (read-only) |
| Bills | Add, edit amount, mark paid/unpaid, delete |
| Companies | Add, edit, delete billers |
| Schools & colleges | Add, edit, delete |
| Settings | Server address, link to the Django admin, log out |

## What was added in task-3 for it

- `zilo/admin_api.py`: staff login/logout, dashboard stats, turn a customer on/off (`/api/staff/...`)
- `zilo/cors.py`: lets the panel call the API from port 8765 (development only, when DEBUG is on)
- `zilo/tests_admin.py`: 6 tests
- 5 lines in `zilo/urls.py` and 3 lines in `zilo_cash/settings.py`

Everything else (customers, transactions, bills, companies, schools) uses the API endpoints that already existed.
