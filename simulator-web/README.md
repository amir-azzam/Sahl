# Sahl bank and ATM simulator

A website for the person who gives the demo. It plays the bank, the Sahl ATM and the
customer's phone. Customers never see it. The wallet does not link to it.

## Start

The API, the wallet and this site each need their own terminal. Run them from the project root.

```bash
# API, port 8012, on its own demo database (never the real zilo_cash database)
# First time only: createdb -h localhost -U zilo sahl_demo
cd task-3 && export DB_NAME=sahl_demo PRIVATE_KYC_ROOT="$HOME/sahl-demo-kyc" SIMULATORS_ENABLED=1 &&
  .venv/bin/python manage.py migrate && .venv/bin/python manage.py runserver 127.0.0.1:8012

# wallet and admin, port 5183
cd task-5 && VITE_API_URL=http://localhost:8012 npm run dev -- --port 5183 --strictPort

# this site, port 5184
cd simulator-web && npm install && VITE_API_URL=http://localhost:8012 npm run dev
```

Without `VITE_API_URL` the site calls port 8000 of the same computer.
`PRIVATE_KYC_ROOT` keeps the demo ID photos out of the project folder. The API allows both
addresses (CORS) while `DJANGO_DEBUG` is on. To fill the demo database, run
`python manage.py seed` once with the same three variables. See `task-3/README.md`.

## Demo

1. Open the wallet on 5183 and this site on 5184, side by side. Sign the phone in with the demo customer.
2. Turn auto-accept off. In the wallet, deposit 500.00. The wallet shows "Pending bank approval",
   and the request appears here within 2 seconds.
3. Approve it. The wallet shows +495.00 within 3 seconds, and the phone shows the SMS.
4. Deposit again and decline it. The balance does not change.
5. Open Cardless ATM, withdraw 100.00, read the code on the phone and type it. The receipt prints.
6. Turn auto-accept on again.
