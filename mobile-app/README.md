# Zilo-Cash iPhone app

SwiftUI app for Zilo-Cash customers, built from the Figma screens in `design/`.
It talks to the Django API in `task-3/`.

- "Cairo Stone & Gold" theme: dark mode (default) and light mode, switched from Profile.
- Screens: welcome, login, create account, home, cash in, cash out, send money,
  pay bill (3 steps), tuition, mobile recharge, PIN confirm, success / failure,
  history with filters, receipt, profile, change PIN, delete account.
- Every payment shows amount, 1% fee and total before the PIN.

## Run it on your iPhone

1. Start the API so the phone can reach it (same Wi-Fi as the PC):

   ```bash
   cd task-3
   .venv/bin/python manage.py runserver 0.0.0.0:8000
   ```

2. Plug in the iPhone, unlock it, tap "Trust", then:

   ```bash
   cd mobile-app/ZiloCash
   PATH="$HOME/.local/share/swiftly/bin:$PATH" xtool dev run --usb
   ```

3. First launch: on the iPhone go to Settings → General → VPN & Device Management
   and trust the developer app. Allow "Local Network" when the app asks.

4. If the PC's Wi-Fi address changes, tap the gear on the welcome screen and set
   `http://<PC address>:8000` (find it with `ip -4 addr`).

## Files (`ZiloCash/Sources/ZiloCash/`)

| File | What it holds |
|------|---------------|
| `ZiloCashApp.swift` | App start, logged in / logged out switch |
| `Store.swift` | Shared state: login token, profile, theme, tabs, transactions |
| `API.swift` | Calls to the Django API and the JSON models |
| `Theme.swift` | Dark/light colours, flat background, money and date formatting |
| `Components.swift` | Buttons, cards, inputs, PIN boxes, keypad, sheets |
| `AuthViews.swift` | Welcome, login, create account, server address |
| `HomeViews.swift` | Tab bar, Home, Pay |
| `PaymentViews.swift` | Cash in/out, send, recharge, tuition, pay bill, confirm, result |
| `HistoryViews.swift` | History list, filters, receipt |
| `ProfileViews.swift` | Profile, change PIN, delete account |
