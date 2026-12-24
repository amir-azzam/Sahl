# Zilo-Cash – Figma prompts for the showcase

Three prompts. Each one works on its own, so paste one at a time.

| # | What | Who | Frames | Modes |
|---|------|-----|--------|-------|
| 1 | iPhone app | Customer | Phone 390×844 | Dark + Light |
| 2 | User website | Customer | Desktop 1440×900 and phone web 390×844 | Dark + Light |
| 3 | Admin website | Admin | Desktop 1440×900 only (PC only) | Dark only |

No tablet frames. No admin mobile app: admins only use the website on a PC.

**How to use (Figma Professional):**
1. Paste prompt 1 into **Figma Make** (or First Draft in a Design file).
2. In the **same file**, paste prompts 2 and 3 and add this line at the top: *"Reuse the Zilo-Cash colours, text styles and components already in this file."*
3. Then turn the colours into **Variables** with 2 modes (Dark, Light), so one switch changes every screen. Professional lets you do this.

---

## Prompt 1 – iPhone app

```
Design a native iPhone app for "Zilo-Cash", an Egyptian e-wallet (all money in EGP).
Frame: iPhone 390x844 only (no tablet). Real phone app feel: iOS status bar,
bottom tab bar, bottom sheets, big thumb-friendly buttons pinned at the bottom.

THEME – "CAIRO STONE & GOLD" (make every screen in BOTH modes, as Figma variable modes "Dark" and "Light")
- Flat, solid backgrounds. No gradients, no sky, no stars, no glass blur.
- Dark (default): background #131312 (warm basalt), cards #1E1D1B, fields #191816,
  border #32302B, text #F5F2EA, soft text #B5AFA4, accent text #F2BD49.
- Light: background #F2EFE7 (limestone), cards #FFFFFF with a very soft shadow
  (0 2px 8px rgba(28,26,23,0.05)), border #DDD7C9, text #1C1A17, soft text #5C564D, accent text #825400.
- Brand gold #F7C55A (primary buttons). Text on gold #131312.
  Success #34D399 (dark) / #15803D (light). Error #F87171 (dark) / #B91C1C (light).
- Balance card = the hero, in stone colours (no blue): dark mode #29261F with gold #F7C55A numbers,
  labels #C9C1B2; light mode limestone #E7DFCC with deep-gold #6B4500 numbers, labels #5C564D.
  1px gold border (28% dark, 45% light).
- Icon tiles: 34px rounded squares, dark #2A2824 with #F2BD49 icon, light #EEE7D6 with #825400 icon.
  Incoming money uses a green tile with a down-left arrow.
- Font: SF Pro. Sizes: balance 34 bold, page title 26 bold, section 18 bold, body 16,
  label 14 semibold, caption 13. Eyebrows: 13 bold, uppercase, 1px letter spacing, gold.
- Corners: cards 18, buttons 16, inputs 14, chips 12. Buttons 52 high. 16px side margins.
- Line icons (2px stroke, rounded), SF Symbols style.
- Logo: gold rounded square with a navy "Z" that has a short bar through its middle.

COMPONENTS (with Dark and Light variants)
Primary button (gold), Secondary button (card colour + border), Danger button (soft red),
Disabled button (dark field colour, soft grey text, NOT faded gold), Text field,
4 PIN boxes (48x48, active box has gold border), Amount chips (100/200/500),
Segment picker, List row (icon tile + title + subtitle + amount), Nav row with chevron,
Summary card (Amount / Fee 1% / Total in gold), Status badge (green "Completed"),
Bottom tab bar (Home, History, Pay, Profile; active = gold with pill behind icon),
Bottom sheet (rounded 24 top, grab handle), Error banner, Toast, Empty state.

SCREENS
1. Welcome: small sun/moon toggle top right; centre picture = gold coin with the Z
   and two thin gold orbit rings + a few dots; eyebrow "ZILO-CASH / EGYPT";
   title "Your money, simple and safe."; subtitle "Send, pay and manage your
   Egyptian pounds in one wallet."; bottom buttons "Login" (gold) and "Create account".
2. Login: back chevron + "Login"; eyebrow "SECURE ACCESS"; "Welcome back";
   Mobile number field; 4 PIN boxes (the phone's number pad opens);
   Login button pinned at bottom (disabled style until filled).
3. Create account: Full name, Mobile number (hint "11 digits, starting with 01."),
   PIN, Confirm PIN, error state "The two PINs don't match.".
4. Home: logo + "Zilo-Cash"; "Hi, Nour"; stone balance card (see theme) with "Available balance", eye "Hide" toggle,
   "12,450.75 EGP" big in gold, "Mobile credit · 85.40 EGP"; 3x2 grid of action tiles
   (Cash in, Cash out, Send money, Pay bill, Tuition, Mobile recharge);
   "Recent activity" + "See all >"; card with 5 rows, e.g.
   Cash in · Today, 5:25 PM · +2,000.00 EGP (green)
   Omar Hassan · Sent · Today, 3:00 PM · −353.50 EGP
   Electricity bill · Yesterday · −416.73 EGP
   Mariam Adel · Received · Yesterday · +500.00 EGP (green, incoming arrow)
   Mobile recharge · 13 Dec · −101.00 EGP
   Outgoing amounts include the 1% fee. Tab bar at bottom.
5. Home with balance hidden ("•••••• EGP").
6. History: eyebrow "WALLET ACTIVITY"; "Your transactions"; segments
   All / Money in / Money out / Bills; full list; plus an empty state.
7. Receipt bottom sheet: "Transaction receipt", green "Completed" badge, name + date,
   card with To / Amount / Fee 1% / Total (gold) / Reference ZC-48190,
   "Share receipt" gold button.
8. Pay tab: eyebrow "WALLET SERVICES"; "What are you paying for?"; card with nav rows
   Pay bill (Utilities and internet), Tuition (Schools and colleges),
   Mobile recharge (Top up your mobile credit).
9. Cash in: amount field "Amount (EGP)", chips 100/200/500, summary card
   (Amount / Fee 1% / Total), Continue button.
10. Cash out: same, plus warning banner "That's more than your balance (…)".
11. Send money: receiver number field, green badge with the found name "Omar Hassan",
    amount + chips + summary.
12. Confirm bottom sheet: "Confirm transfer", summary with To row, "Enter your 4-digit PIN",
    4 PIN boxes, gold "Confirm payment" button with lock icon; also a "Wrong PIN." error state.
13. Success: green check, badge "Payment complete", "Payment successful",
    "To Omar Hassan", amount big in gold, "Reference ZC-48321", buttons Done + Share receipt.
14. Failure: red warning, badge "Payment failed", "Not enough balance",
    "Add money to your wallet, then try the payment again.", button Cash in.
15. Pay bill step 1: 3-step progress bar; billers list with category icons
    (bolt electricity, drop water, flame gas, wifi internet, phone mobile).
16. Pay bill step 2: electricity uses the wallet phone number (locked field);
    internet asks for "Landline number"; button "Find bill".
17. Pay bill step 3: "Bill found" summary + "Pay 416.73 EGP"; and "Already paid" state
    with "Back to billers".
18. Tuition: segment Schools / Colleges, picker row "Choose…" opening a sheet of
    universities, Student ID field, amount + summary.
19. Mobile recharge: own number locked, chips 50/100/200, extra row
    "Credit you get (70%)".
20. Profile: avatar circle with initials "NA", name + phone card; rows:
    Dark mode (toggle switch), Change PIN, Log out; small red "Delete account"
    text action at the bottom.
21. Change PIN: Current PIN, New PIN, Confirm new PIN.
22. Log out sheet and Delete account sheet (needs PIN).

Prototype: connect Welcome -> Login -> Home -> Send money -> Confirm sheet -> Success,
and tab bar navigation. Use smart animate for sheets sliding up.
Accessibility: WCAG AA contrast in both modes, 44px minimum tap targets.
```

---

## Prompt 2 – Website (desktop + phone web)

```
Design the responsive website for "Zilo-Cash", an Egyptian e-wallet (money in EGP).
It is the same product and the same look as the Zilo-Cash iPhone app.
Frames: Desktop 1440x900 and Phone web 390x844. No tablet.

THEME – same as the app, "Cairo Stone & Gold" (variable modes "Dark" default and "Light"):
- Flat solid backgrounds, no sky, no stars, no glass.
- Dark: background #131312, cards #1E1D1B, border #32302B, text #F5F2EA, soft text #B5AFA4, accent text #F2BD49.
- Light: background #F2EFE7, white cards with a very soft shadow, border #DDD7C9, text #1C1A17,
  soft text #5C564D, accent text #825400.
- Gold #F7C55A for primary buttons; text on gold #131312.
- Success #34D399 / #15803D, error #F87171 / #B91C1C.
- Balance card in stone colours (no blue): dark #29261F with gold #F7C55A numbers; light limestone
  #E7DFCC with deep-gold #6B4500 numbers; 1px gold border.
- Font Inter (web). Corners: cards 18, buttons 16, inputs 14. Line icons, 2px stroke.
- Logo: gold rounded square with a navy "Z" with a bar through its middle.

DESKTOP LAYOUT (1440x900)
- Left sidebar 248px (card colour, border on the right): logo + "Zilo-Cash"; nav items Home, History, Pay, Profile
  (active item = pill background, gold text); at the bottom a "Light mode / Dark mode"
  toggle and a user card (avatar "NA", Nour Ahmed, 010 1234 5678).
- Content area max 1200px, 48px side padding. Small page label at top ("Home").
- Dialogs are centred over the content area (not the whole window) with a dark scrim.

DESKTOP SCREENS
1. Welcome (split screen): left half = big hero (gold coin with Z and two orbit rings,
   eyebrow "ZILO-CASH / EGYPT", headline 44px "Your money, simple and safe.",
   subtitle); right half = "Get started" with Login and Create account buttons,
   sun/moon toggle top right.
2. Login (split screen): same left hero; right form 380px wide: eyebrow "SECURE ACCESS",
   "Welcome back", Mobile number, 4 PIN boxes, dashed pill "Fill in the demo account",
   Login button, then "New to Zilo-Cash? Create account" link.
3. Create account (split screen) with "Already have a wallet? Log in".
4. Home dashboard: "Hi, Nour"; two columns.
   Left (wider): stone balance card (see theme) with
   "Available balance", "Hide" eye toggle, "12,450.75 EGP" 48px gold,
   "Mobile credit · 85.40 EGP"; 3x2 grid of big action tiles (112px high):
   Cash in, Cash out, Send money, Pay bill, Tuition, Mobile recharge;
   "Last 30 days" card: Money in +2,500.00 EGP (green), Money out −6,415.12 EGP,
   Fees paid 63.52 EGP, "8 transactions".
   Right: "Recent activity" + "See all >", card with 8 rows (icon tile, title,
   "Sent · Today, 3:00 PM", amount right-aligned; incoming in green with a down-left arrow).
5. History: centred column 640px, eyebrow "WALLET ACTIVITY", "Your transactions",
   segments All / Money in / Money out / Bills, full list.
6. History with "Transaction receipt" dialog open (Completed badge, To / Amount /
   Fee 1% / Total gold / Reference, Share receipt button).
7. Send money (centred 640px column): receiver number, found-name badge, amount,
   chips, summary card, Continue; then "Confirm transfer" dialog with PIN boxes
   and "Confirm payment".
8. Payment successful page and Not enough balance page.
9. Pay: services list; Pay bill 3-step flow (billers list, account step, bill found).
10. Profile: avatar card, rows (dark mode toggle switch, Change PIN, Log out), small
    "Delete account" danger action.
11. Every desktop screen also in Light mode (at least Welcome, Home, History).

PHONE WEB (390x844)
Same screens as the iPhone app: no sidebar, bottom tab bar (Home, History, Pay, Profile),
bottom sheets instead of dialogs, buttons pinned at the bottom, 3x2 action grid,
5 recent rows on Home. Make Welcome, Login, Home (dark + light), History,
Send + Confirm sheet, Success and Profile.

Prototype: Login -> Home -> Send money -> Confirm -> Success on desktop,
sidebar navigation, and the Dark/Light toggle switching variable modes.
Accessibility: WCAG AA contrast in both modes, visible gold focus rings on desktop.
```

---

## Prompt 3 – Admin website (PC only, dark only)

```
Design the admin website for "Zilo-Cash", an Egyptian e-wallet (money in EGP).
It is used only on a computer by Zilo staff. Frame: Desktop 1440x900 only.
No mobile or tablet frames. DARK MODE ONLY, no light mode, no theme toggle.
Make it as simple as possible: one sidebar, one table pattern on every page,
details and forms open in a side panel on the right (no page jumps).

THEME (same brand as the customer app)
- Theme "Cairo Stone & Gold", dark only: flat background #131312 (warm basalt), sidebar #1A1917,
  cards #1E1D1B, border #32302B, row dividers #2A2824, corners 18. No gradients, no stars, no glass.
- Text #F5F2EA, soft text #B5AFA4, muted #8F887C. Fields #191816 with #32302B border, corners 12.
- Gold #F2BD49 for primary buttons, active nav item text and key numbers (Zilo profit).
- Status badges: green #34D399 on 15% green ("Active", "Paid", "Completed"),
  red #F87171 on 16% red ("Off"), amber #FFC36B on 15% amber ("Unpaid").
- Font Inter. Page title 28 bold, eyebrow 12 bold uppercase gold, table header 12 bold uppercase muted,
  body 14-15. Line icons 2px stroke. Numbers right-aligned with tabular figures.
- Logo: gold rounded square with a navy "Z" with a bar through its middle, plus the word
  "Zilo-Cash" and a small gold "ADMIN" label.

LAYOUT
- Sidebar 248px (#1A1917): logo; nav with icons: Dashboard, Customers, Transactions,
  Bills (amber count badge "41"), Companies, Schools & colleges, Settings.
  Active item = #2E2B26 pill with gold text. Bottom: staff card (avatar "A", "admin", "Staff", log-out icon).
- Content: 40px padding, max 1360px. Each page starts with eyebrow + title + one-line
  description, and the main action button (gold) on the right.
- Every list page: search field (with magnifier) + filter segments, then a card table
  with rows 56px high, hover highlight, and a pager at the bottom
  ("70 results · page 1 of 5", Previous / Next).
- Side panel: 460px from the right over a dark scrim, title + close X, info block,
  actions at the bottom.

SCREENS
1. Login: centred card 420px: logo, "Admin login", "Use your Django staff account.",
   Username, Password, gold "Log in", small collapsible "Server: http://127.0.0.1:8000".
   Also an error state "Wrong username or password, or not an admin."
2. Dashboard: 4 KPI cards (icon tile + label + big number + small line):
   Customers 36 (34 active) · Money in wallets 184,250.40 EGP (+ 1,320.55 EGP mobile credit) ·
   Zilo profit (fees) 2,714.90 EGP in gold (164 transactions in total) ·
   Today 9 transactions (6,420.00 EGP moved · 64.20 EGP fees).
   Row 2: gold bar chart "Money moved, last 14 days" (EGP per day) and
   "Transactions by type" horizontal bars (Cash in 52, Send money 41, Bill 29,
   Cash out 18, Mobile recharge 14, Tuition 10).
   Row 3: "Latest transactions" table (type badge with icon, customer + "to Mariam Adel",
   amount) with "See all >", and an "Unpaid bills" card (41, 12,890.75 EGP in total,
   buttons "Add a bill" and "Manage bills").
3. Customers: search "Search name or phone", segments All / Active / Off;
   columns Customer, Phone (monospace, "010 1234 5678"), Balance, Credit, Status.
4. Customer side panel: name + phone, info block (Balance in gold, Mobile credit,
   Status, Customer ID), "Recent transactions" mini list (green +amounts for money in),
   red "Turn account off" button with the note "The customer is logged out and can't
   use the app until you turn it back on." Also the "Turn account on" (green) version.
5. Transactions: search "Sender phone or reference", type dropdown (All, Cash in, Cash out,
   Send money, Bill, Tuition, Mobile recharge); columns Type, Customer, Reference
   (monospace ZL000164), Time, Amount, Fee.
6. Transaction side panel: Completed badge, Reference, Customer, Receiver, Details,
   Amount, Fee (Zilo profit), Total in gold, note "Transactions are a money record,
   so they can't be edited or deleted."
7. Bills: "Add bill" gold button; segments All / Unpaid / Paid; columns Company
   (name + category), Bill ID, Amount, Status (Unpaid amber / Paid green).
8. Bill side panel (add + edit versions): Company dropdown, Bill ID with hint
   ("This company uses the customer's phone number (11 digits)."), Amount,
   Paid checkbox, gold Save, red "Delete bill".
9. Companies: columns Company, Category badge, Customer enters ("Their phone number"
   or "Landline number"); side panel with Name, Category, ID label,
   checkbox "Use the customer's phone number as the ID".
10. Schools & colleges: segments All / Schools / Colleges; columns Name, Type;
    side panel with Name and Type (School / College).
11. Settings: Server address field + Save; card "Need more?" with
    "Open Django admin >" button; red "Log out".
12. States: table loading skeleton rows, empty table ("Nothing found."),
    error ("Can't reach the server at http://127.0.0.1:8000. Is Django running?"),
    toast bottom-right ("Bill added"), confirm dialog "Turn off Salma Tarek's account?".

Prototype: Login -> Dashboard; sidebar navigation; clicking a table row opens its side panel;
"Add bill" opens the empty bill panel.
Accessibility: WCAG AA contrast, visible gold focus rings, 40px+ click targets.
```
