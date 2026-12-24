---
name: db-design-version-a
description: "Chosen MySQL design for Zilo-Cash is \"version A\" (fixes for type/detail match + zilo FK); ignore the old ERD PNGs"
metadata:
  node_type: memory
  type: project
  originSessionId: 2de865a9-b84d-46f9-9c86-f21ea1ecd5bf
  modified: 2026-11-30T13:03:31.398Z
---

On 2026-11-30 the user chose design **A** for the Zilo-Cash MySQL schema (in DATABASE-DIAGRAMS.md and NORMALIZATION.md):
- detail tables (transfers, bill_payments, tuition_payments, mobile_recharges) have a `type` column locked by CHECK plus a composite FK `(transaction_id, type)` → `transactions` which has `UNIQUE (transaction_id, type)`; ON DELETE RESTRICT
- `transactions.zilo_account_id` FK → `zilo_account`
- "every typed transaction has its detail row" is enforced by the app (one DB transaction) + a check query

**Why:** user pasted a critique of 3 schema gaps and wants the design to fix them. User said "forget my ERD PNG": the old ERD1-3 PNGs are outdated, not the source of truth.

**How to apply:** build schema.sql from version A. When the user's intent flips or is ambiguous, ask "A or B" in plain chat before overwriting docs (we flipped 3 times).
