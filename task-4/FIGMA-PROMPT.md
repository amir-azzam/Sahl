# Zilo-Cash – Figma prompts

4 prompts, each one complete on its own (paste one at a time):

| # | Who | Device |
|---|-----|--------|
| 1 | Customer | Mobile app |
| 2 | Customer | Desktop app |
| 3 | Admin | Desktop app |
| 4 | Admin | Mobile app |

Do 1 first. For 2, 3 and 4, add this line at the top if they are in the same Figma file:
"Reuse the existing Zilo-Cash colours, text styles and components."

---

## Prompt 1 – Customer mobile app

```
Design a native mobile app (iOS/Android) for "Zilo-Cash", an Egyptian e-wallet (money in EGP).
Frames: Phone 390x844 (main), small phone 360x780, tablet 834x1194.
It must feel like a real phone app, not a website: status bar, bottom tab bar,
bottom sheets, big thumb-friendly buttons.

THEME – THE SKY
- Dark mode is the default = night sky: navy-to-indigo gradient (#0B1026 → #1B2250),
  a few soft tiny stars. No moon.
- Light mode = day sky: soft blue gradient (#7EC8F2 → #DFF3FF), clean, no clouds.
- Sun/moon toggle in Profile switches it. Make every screen in both modes.
- The sky is only the background. Content sits on frosted glass cards:
  dark = #151B3D 80% + blur with white text; light = white 85% + blur with navy text #0B1026.
- Accent: warm gold #FFC857 (primary buttons, balance). Success #3DDC97,
  error #FF6B6B, warning #FFB020. Text contrast WCAG AA in both modes.
- Font Inter. Sizes: balance 32, title 24, body 16, caption 13.
- 8px grid, 16px card corners, 48px minimum tap targets.
- Components with dark/light variants: Button (primary, secondary, danger, disabled),
  Input, 4-digit PIN boxes, Card, List row, Bottom tab bar, Top bar, Toast,
  Bottom sheet, Empty state, Status badge.

SCREENS
1. Welcome – logo, line "Your money, under the same sky.", Login / Create account.
2. Create account – name, phone (11 digits, starts with 01), 4-digit PIN, confirm PIN.
   Inline field errors (e.g. "An account with this phone already exists").
3. Login – phone + 4-digit PIN boxes with a number keypad.
4. Home – greeting, balance card (gold number, eye icon to hide), mobile credit small
   under it. 6 big action tiles (icon + label) in a 3x2 grid: Cash in, Cash out,
   Send money, Pay bill, Tuition, Mobile recharge. "Recent activity" (last 5) + "See all".
5. Cash in / Cash out – amount with quick chips (100, 200, 500), live
   "Fee 1%: X EGP" and "Total: Y EGP".
6. Send money – receiver phone, amount, fee preview.
7. Pay bill – step 1 pick company (grouped: electricity, water, gas, internet, telecom);
   step 2 enter bill ID (label changes per company, e.g. "Meter number", or phone for
   telecom); step 3 "Bill found" card with amount, then pay. Also "Already paid" state.
8. Tuition – tabs Schools / Colleges, pick one, student ID, amount, fee preview.
9. Mobile recharge – phone (pre-filled with own number), amount chips.
10. Confirm bottom sheet (every payment) – to, amount, fee, total, then 4-digit PIN.
11. Success – green check, amount, reference "ZL000123", Done / Share receipt.
    Failure – "Not enough balance" with a "Cash in" button.
12. History – transactions with type icon, name, date, amount (+ green in, − out),
    filter chips by type. Tap row = receipt sheet.
13. Profile – name, phone, theme toggle, Change PIN (old, new), Logout,
    "Delete account" in red at the bottom with a warning sheet.

NAVIGATION: bottom tab bar with 4 tabs: Home, History, Pay, Profile.
Tablet: same tabs, content in 2 columns.

UX RULES
- One main action per screen; primary button at the bottom in the thumb zone.
- Always show fee and total BEFORE the PIN.
- Every list has an empty state and a loading skeleton.
- Errors say what happened and how to fix it, in plain words.
- Icons always with text labels. Max 6 actions on Home. Lots of space, calm look.
```

---

## Prompt 2 – Customer desktop app

```
Design a native desktop app (Windows/macOS) for "Zilo-Cash", an Egyptian e-wallet
(money in EGP). Frames: window 1440x900 (main) and small window 1024x700.
It must feel like a real installed desktop app, NOT a website: app window with title bar
and window controls, left sidebar, no browser bar, no hero banner, no website footer.
Use dialogs/modals and side panels instead of new pages. Show hover states and
keyboard shortcut hints (e.g. Ctrl+N new payment, Ctrl+F search).

THEME – THE SKY
- Dark mode is the default = night sky: navy-to-indigo gradient (#0B1026 → #1B2250),
  a few soft tiny stars. No moon.
- Light mode = day sky: soft blue gradient (#7EC8F2 → #DFF3FF), clean, no clouds.
- Sun/moon toggle at the bottom of the sidebar. Make every screen in both modes.
- The sky is only the background. Content sits on frosted glass panels:
  dark = #151B3D 80% + blur with white text; light = white 85% + blur with navy text #0B1026.
- Accent: warm gold #FFC857 (primary buttons, balance). Success #3DDC97,
  error #FF6B6B, warning #FFB020. Text contrast WCAG AA in both modes.
- Font Inter. Sizes: balance 36, title 24, body 15, caption 13.
- 8px grid, 12px corners, 40px button height.
- Components with dark/light variants: Button, Input, PIN boxes, Panel, Table row,
  Sidebar item, Modal, Side panel, Toast, Empty state, Status badge, Tooltip.

LAYOUT
- Left sidebar (always visible): logo, Home, Pay, History, Profile, then theme toggle
  and Logout at the bottom. Active item in gold.
- Main area uses the wide screen: 2-3 columns, not one long column.

SCREENS
1. Welcome / Login – split window: left side big sky illustration with logo and
   "Your money, under the same sky."; right side login form (phone + 4-digit PIN)
   and "Create account" link.
2. Create account – same split layout: name, phone (11 digits, starts with 01),
   PIN, confirm PIN, inline errors.
3. Home – left column: balance card (gold, eye icon), mobile credit, 6 action tiles
   (Cash in, Cash out, Send money, Pay bill, Tuition, Mobile recharge).
   Right column: recent activity table (last 8) with "See all".
4. Each action (cash in/out, send, recharge, tuition) opens a centred modal:
   form on the left, live summary on the right (amount, fee 1%, total).
   Then PIN step inside the same modal.
5. Pay bill modal – 3 steps with a stepper at the top: Company → Bill ID → Confirm.
   Companies grouped by category; bill ID label changes per company;
   "Bill found" card with amount; "Already paid" state.
6. Tuition modal – Schools / Colleges tabs, student ID, amount, fee summary.
7. Success – modal with green check, amount, reference "ZL000123",
   Done / Print receipt. Failure – "Not enough balance" with "Cash in" button.
8. History – full table: reference, type (icon + label), to/from, date, amount
   (+ green / − red). Filters by type and date range, search box.
   Click a row = receipt opens in a right side panel.
9. Profile – two panels: account info (name, phone, theme) and Security
   (change PIN, logout, "Delete account" in red with a confirm modal).

UX RULES
- Show fee and total BEFORE the PIN, always.
- Hover, focus and pressed states on everything clickable; visible keyboard focus.
- Empty states and loading skeletons for tables.
- Errors in plain words next to the field.
- Calm, clean, lots of space, max 6 actions on Home.
```

---

## Prompt 3 – Admin desktop app

```
Design a native desktop admin app (Windows/macOS) for "Zilo-Cash", an Egyptian e-wallet.
Frames: window 1440x900 (main) and small window 1024x700.
It must feel like an installed desktop app, NOT a website: window title bar,
left sidebar, tables, right side panels and modals, hover states, keyboard hints.

GOAL: as simple as possible. The admin finds anything in 2 clicks, and every list
page looks the same so they learn it once.

THEME – THE SKY
- Dark mode default = night sky (#0B1026 → #1B2250, soft stars, no moon).
- Light mode = day sky (#7EC8F2 → #DFF3FF, clean, no clouds). Sun/moon toggle in the sidebar.
- Content on frosted glass panels: dark #151B3D 80% + blur white text;
  light white 85% + blur navy text #0B1026. Tables must be very readable (solid
  enough panel, row dividers, zebra rows).
- Accent gold #FFC857, success #3DDC97, error #FF6B6B, warning #FFB020. WCAG AA.
- Font Inter, body 15, table text 14. 8px grid, 12px corners.

LAYOUT
- Sidebar with 7 items (icon + label): Dashboard, Customers, Transactions, Bills,
  Companies, Schools & Colleges, Logout. Theme toggle at the bottom. Active item gold.
- Top of each page: title, search box, filters, gold "Add" button on the right.

SCREENS
1. Admin login – username + password, one button.
2. Dashboard – 4 stat cards: Zilo profit (total fees), Total customers,
   Transactions today, Unpaid bills. Bar chart "Transactions per day (last 7 days)".
   Latest 5 transactions.
3. Customers – table: name, phone, balance, credit, status (Active green / Deleted grey),
   joined date. Search name/phone, filter Active / Deleted. Click a row = right side
   panel with details, last transactions and ONE big switch "Account active"
   (turning off asks "Are you sure?").
4. Transactions – read-only table: reference ID, type (icon + label), customer, amount,
   fee, date. Filter chips by type (Cash in, Cash out, Send money, Bill, Tuition,
   Mobile recharge), date range, search by reference.
5. Bills – table: company, bill ID, amount, status (Paid / Unpaid). "Add bill" side panel:
   company dropdown, bill ID, amount.
6. Companies – table: name, category, ID label (e.g. "Meter number"),
   uses phone yes/no. Add / edit in a side panel.
7. Schools & Colleges – table: name, type (School / College). Add / edit in a side panel.

UX RULES
- Same table pattern everywhere: search, filters, Add button, pagination.
- Add/edit always in a right side panel, never a new page.
- Destructive actions red with "Are you sure?". Toast after every save.
- Large readable text, clear badges, no clutter, max 7 menu items.
```

---

## Prompt 4 – Admin mobile app

```
Design the mobile version of the "Zilo-Cash" admin app (Egyptian e-wallet).
Frames: Phone 390x844 (main) and tablet 834x1194.
Real phone app feel: status bar, bottom tab bar, bottom sheets, big tap targets.
Goal: quick checks and quick actions on the go, as simple as possible.

THEME – THE SKY
- Dark mode default = night sky (#0B1026 → #1B2250, soft stars, no moon).
- Light mode = day sky (#7EC8F2 → #DFF3FF, clean, no clouds). Sun/moon toggle in "More".
- Frosted glass cards: dark #151B3D 80% + blur white text; light white 85% + blur
  navy text #0B1026. Gold accent #FFC857, success #3DDC97, error #FF6B6B. WCAG AA.
- Font Inter, body 16. 8px grid, 16px corners, 48px tap targets.

NAVIGATION: bottom tab bar with 4 tabs: Dashboard, Customers, Transactions, More.
"More" holds: Bills, Companies, Schools & Colleges, theme toggle, Logout.

SCREENS
1. Admin login – username + password.
2. Dashboard – 4 stat cards in a 2x2 grid (Zilo profit, Customers, Transactions today,
   Unpaid bills), small 7-day bar chart, latest 5 transactions.
3. Customers – search bar, Active / Deleted filter chips, list of cards (name, phone,
   balance, status badge). Tap = detail screen with a big "Account active" switch
   (confirm sheet when turning off).
4. Transactions – filter chips by type, list cards (reference, type icon, customer,
   amount, date). Tap = detail sheet.
5. Bills, Companies, Schools & Colleges – same pattern: search, list cards,
   floating gold "+" button to add; add/edit opens a bottom sheet form.

UX RULES
- Tables become stacked cards. Same list pattern on every page.
- Destructive actions red with a confirm sheet. Toast after every save.
- One main action per screen, in the thumb zone.
```
