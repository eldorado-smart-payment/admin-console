# Account migration API (staff dashboard)

9PSB will not delete customer wallets. Instead, each customer is moved to a
static virtual account:

1. Outbound transfers are paused for the customer while their account moves.
2. The 9PSB wallet balance is checked against the ledger.
3. A virtual account is created and becomes the customer's account number.
4. The whole wallet balance is transferred to the operational account. The
   customer's balance in the app does not change.
5. The old wallet is suspended, so it can no longer receive money.
6. The account is released, and the customer gets an email and a push with
   the new account number.

Money sent to the old number before it was suspended is still credited to
the customer, then moved off the old wallet automatically.

All endpoints are under `/staff/account-migrations/` and use the usual staff
JWT (`Authorization: Bearer <token>`). Responses use the usual envelope:

- Success: `{"message": "...", "data": ...}`
- Error: `{"message": "...", "errors": ...}`. Show `message` to the user.
  `errors` carries details where noted below; otherwise it is `"Bad request"`.

Lists are paginated with `page` and `page_size`. Their `data` is
`{"count", "currentPage", "totalPages", "nextPage", "previousPage", "data": [rows]}`.

The examples below show only the `data` part of the response.

## Endpoints

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/staff/account-migrations/summary/` | view | Counts, switches, open run |
| GET | `/staff/account-migrations/` | view | Customers (filters, CSV) |
| GET | `/staff/account-migrations/migrated/` | view | Migrated customers with their old account number |
| GET | `/staff/account-migrations/{user_id}/` | view | One customer, with steps and transfers |
| GET | `/staff/account-migrations/{user_id}/wallet/` | view | Live 9PSB balance of the old wallet |
| POST | `/staff/account-migrations/{user_id}/migrate/` | single | Dry run, step by step, or full migration |
| POST | `/staff/account-migrations/{user_id}/resolve/` | single | Retry, mark completed, release |
| POST | `/staff/account-migrations/{user_id}/sweep/` | single | Empty and suspend an old wallet |
| POST | `/staff/account-migrations/{user_id}/rollback/` | superuser | Put the customer back on the wallet |
| GET | `/staff/account-migrations/settings/` | view | Switches |
| PATCH | `/staff/account-migrations/settings/` | bulk | Turn switches on or off |
| POST | `/staff/account-migrations/upgrade-notices/` | bulk | Ask old-app customers to update |
| POST | `/staff/account-migrations/runs/preview/` | bulk | Who a run would migrate |
| POST | `/staff/account-migrations/runs/` | bulk | Start a run |
| GET | `/staff/account-migrations/runs/` | view | Runs |
| GET | `/staff/account-migrations/runs/{id}/` | view | One run's progress |
| POST | `/staff/account-migrations/runs/{id}/pause/` | bulk | Pause |
| POST | `/staff/account-migrations/runs/{id}/resume/` | bulk | Resume |
| POST | `/staff/account-migrations/runs/{id}/cancel/` | bulk | Cancel |
| POST | `/staff/account-migrations/runs/{id}/retry-failed/` | bulk | New run with this run's failed customers |
| GET | `/staff/account-migrations/runs/{id}/customers/` | view | Customers in a run |

view = `accounts.view_accountmigration`, single = `accounts.migrate_single_account`,
bulk = `accounts.run_bulk_account_migration`.

## Status codes

| Code | Meaning |
|---|---|
| 200 / 201 / 202 | Done / run started / notices queued |
| 400 | Invalid input, or a `confirm` value is missing or wrong. Read `message`. |
| 401 / 403 | Not signed in, or missing the permission |
| 404 | Customer or run not found |
| 409 | Busy: another attempt for this customer is running, another run is open, or the run is in the wrong state |
| 422 | The migration stopped. `message` says why, and `errors` holds the customer's `migration` when there is one. |

## Permissions

| Permission (assign from Roles / Admin users) | Allows |
|---|---|
| `accounts.view_accountmigration` | summary, customers, one customer, live wallet balance, runs, settings (read) |
| `accounts.migrate_single_account` | migrate one customer (dry run or step by step), retry, resolve, release, sweep |
| `accounts.run_bulk_account_migration` | batch runs, upgrade notices, on/off switches |
| superuser only | rollback |

Superusers can do everything.

## Switches

| Setting | Default | Meaning |
|---|---|---|
| `ACCOUNT_MIGRATION_ENABLED` | off | Master switch. When off, no migrations run (staff, batch runs or sign-ins). Turning it off pauses any running batch run. |
| `ACCOUNT_MIGRATION_ON_LOGIN` | off | When on (and the master switch is on), a customer is migrated in the background when they sign in on the new app (v2). |
| `ACCOUNT_MIGRATION_BALANCE_TOLERANCE` | 1.00 | Largest difference in naira between the wallet and the ledger that a migration accepts. A larger difference holds the customer for review. Editable on the Config page. |
| `ACCOUNT_MIGRATION_ACTIVE_DAYS` | 90 | A customer counts as using an app if they signed in on it within this many days. Editable on the Config page. |

### GET `/settings/`
```json
{"enabled": false, "on_login": false, "balance_tolerance": "1.00", "active_days": 90}
```

### PATCH `/settings/`
Needs `run_bulk_account_migration`. Body: any of `{"enabled": true, "on_login": true}`. Returns the new settings.

## Who gets migrated, and when

- **Existing customers on a 9PSB wallet:** they are migrated when they sign
  in on the new app (v2), while both `enabled` and `on_login` are on. Staff
  can also migrate them one at a time or in batch runs.
- **New customers on the new app:** they get a static virtual account when
  their KYC (liveness) is approved, and they are marked as migrated at that
  moment. There is nothing to move and no email is sent. Customers created
  this way before this change are marked the next time they sign in on the
  new app, even while the switches are off, because no money moves.
- A KYC approval never replaces an existing 9PSB wallet number. Those
  customers are moved by the migration instead.

## Suggested rollout

1. Turn on `enabled` only (leave `on_login` off).
2. Pick one test customer. Call `migrate` with `dry_run`, then step by step
   with `stop_after` (`virtual_account`, `move_funds`, …), checking the
   9PSB portal after each step. Then call it once more without `stop_after`
   to finish.
3. Run a small batch: `scope=user_ids` with a handful of customers, or `scope=v2_active` with `limit: 20`.
4. Turn on `on_login` so customers on the new app move when they sign in.
5. Send upgrade notices to customers who only use the old app (v1).
6. Run batches for `v2_active`, then `dormant`, then `all`.

## Values

`migration.status`
- `pending`: not started, or released by staff
- `in_progress`: running, or stopped on purpose with `stop_after`
- `completed`
- `needs_review`: stopped and needs someone to look at it. Either the
  balances did not match (nothing was changed), or 9PSB did not confirm a
  transfer.
- `failed`: an error. Retrying continues from the step that failed.
- `rolled_back`

`migration.step`: the last step that finished. One of `preflight`, `lock`,
`snapshot`, `balance_check`, `virtual_account`, `move_funds`, `suspend_wallet`,
`verify_empty`, `finalize`, `notify`.

`app`: which app the customer uses, based on sign-ins within
`ACCOUNT_MIGRATION_ACTIVE_DAYS`:
- `v2`: has signed in on the new app
- `v1`: has signed in only on the old app
- `dormant`: neither

## Overview

### GET `/summary/`
```json
{
  "settings": {"enabled": true, "on_login": false, "balance_tolerance": "1.00", "active_days": 90},
  "accounts": 12840,
  "migrated": 310,
  "migrated_by_how": {"migration": 268, "old_endpoint": 42, "new_account": 0},
  "not_migrated": 12530,
  "not_migrated_by_app": {"v2": 4100, "v1": 2900, "dormant": 5530},
  "migrated_unverified": 42,
  "by_status": {"pending": 0, "in_progress": 1, "completed": 268, "needs_review": 3, "failed": 2, "rolled_back": 0},
  "moved_total": "18450320.55",
  "open_run": null
}
```
`migrated_unverified`: customers marked as migrated by the old in-app
endpoint, whose old wallet was never emptied or suspended. Use `sweep` on
each one.

### GET `/`
List of customers, paginated (`page`, `page_size`). Query parameters:
- `state`: `not_migrated`, `migrated`, `migrated_unverified`, `pending`, `in_progress`, `needs_review`, `failed` or `rolled_back`
- `app`: `v2`, `v1` or `dormant`
- `search`: name, email, phone, or account number (current or old)
- `run`: run id
- `format=csv`: download every matching row as CSV instead of JSON

Row:
```json
{
  "user_id": 5012,
  "name": "Ada Obi",
  "email": "ada@example.com",
  "phone_number": "+2348012345678",
  "app": "v2",
  "account_type": "virtual",
  "account_number": "9900005012",
  "bank_name": "9PSB",
  "wallet_status": "SUSPENDED",
  "outbound_locked": false,
  "lock_reason": null,
  "migrated": true,
  "date_migrated": "2026-12-07T10:12:03Z",
  "legacy_account_number": "1100005012",
  "migration": {
    "status": "completed", "step": "finalize", "trigger": "login", "run_id": null,
    "legacy_account_number": "1100005012", "virtual_account_number": "9900005012",
    "had_virtual_account": false,
    "wallet_balance_before": "5000.00", "ledger_balance_before": "5000.00", "moved_amount": "5000.00",
    "wallet_suspended": true, "attempts": 1, "last_error": "",
    "started_at": "...", "completed_at": "...", "notified_at": "...", "updated_at": "..."
  }
}
```
`legacy_account_number` is the customer's 9PSB wallet number. For a
customer who is not migrated yet, it is their current account number. It is
`null` for customers who only ever had a virtual account. `migration` is
`null` for customers who have not been tried yet.

### GET `/migrated/`
Customers on the virtual account, with their old (9PSB wallet) account
number. Paginated. Query parameters:
- `how`:
  - `migration`: moved by this flow
  - `old_endpoint`: moved by the old in-app endpoint; the old wallet has not been swept (use `sweep`)
  - `new_account`: only ever had a virtual account, so there is no old number
- `search`: name, email, phone, or account number (new or old)
- `from`, `to`: date migrated, `YYYY-MM-DD`
- `format=csv`: download every matching row

Rows are sorted by newest migration first.
```json
{
  "user_id": 5012,
  "name": "Ada Obi",
  "email": "ada@example.com",
  "phone_number": "+2348012345678",
  "account_number": "9900005012",
  "account_name": "Ada Obi",
  "bank_name": "9PSB",
  "legacy_account_number": "1100005012",
  "date_migrated": "2026-12-07T10:12:03Z",
  "how": "migration",
  "trigger": "login",
  "moved_amount": "5000.00",
  "legacy_wallet_suspended": true,
  "notified_at": "2026-12-07T10:12:05Z"
}
```
`legacy_account_number` is `null` for `new_account` customers. `trigger`,
`moved_amount` and `notified_at` are `null` when the customer was not moved
by this flow.

### GET `/{user_id}/`
Returns the row above. `migration` also includes `moves` (every transfer off
the old wallet, with its 9PSB reference and status), `log` (every step with
its time and result), `legacy_account_name`, `legacy_bank_name`,
`previous_account_type`, `review_note`, `reviewed_by`, `reviewed_at` and
`initiated_by`. The response also includes `ledger_balance` at the top level.

### GET `/{user_id}/wallet/`
Calls 9PSB for the current balance of the customer's old wallet.
```json
{"legacy_account_number": "1100005012", "wallet_balance": "0.00", "ledger_balance": "5000.00", "error": null}
```

## One customer

### POST `/{user_id}/migrate/`
Body:
- `{"dry_run": true}`: changes nothing. Calls 9PSB once for the wallet balance.
  ```json
  {"can_migrate": true, "account_number": "1100005012", "legacy_account_number": "1100005012",
   "had_virtual_account": false, "will_create_virtual_account": true, "ledger_balance": "5000.00",
   "wallet_balance": "5000.00", "difference": "0.00", "balance_matches": true, "will_notify": true,
   "switch_enabled": true, "blockers": []}
  ```
- `{"confirm": "<the customer's current account number>"}` runs the migration.
- Add `"stop_after": "<step>"` to stop after that step, for testing. The
  customer stays locked until a later call finishes the migration. Send the
  same request without `stop_after` (or with a later step) to continue. A step
  that has already finished is never run again.

200 returns the customer, with the full `migration`. 422 means the migration
stopped: `message` says why, and `errors` has the full `migration`. 409 means
another attempt for this customer is still running.

### POST `/{user_id}/resolve/`
Body: `{"action": "...", "note": "..."}`. A note is required for every action except `retry`.
- `retry`: continue from where the migration stopped. This also restarts a rolled-back migration.
- `mark_completed`: you have checked on 9PSB that the old wallet is empty
  (for example, a transfer 9PSB had not confirmed did go through). This
  finishes the migration without calling 9PSB.
- `release`: unlock a customer whose account number has not changed yet.
  Their migration goes back to `pending`.

### POST `/{user_id}/sweep/`
For customers already on a virtual account (`migrated_unverified`): moves
whatever is in the old wallet and suspends it. Returns the amount moved and
the `migration`.

### POST `/{user_id}/rollback/` (superusers only)
Body: `{"confirm": "ROLLBACK", "note": "..."}`. Returns the money to the
wallet (no fee), turns the wallet back on and restores the old account
number. This is refused if the customer has made any transaction since the
migration started.

## Batch runs

A run fixes its list of customers when it starts. It then migrates
`per_minute` customers each minute. Only one run can be open (running or
paused) at a time. Customers in `needs_review`, `in_progress` or
`rolled_back` are never included in a run.

A run pauses itself when:
- 5 customers fail in a row
- more than 5% of customers have failed (checked from the 20th customer on)
- `ACCOUNT_MIGRATION_ENABLED` is switched off

### POST `/runs/preview/`
Body:
- `scope`: `v2_active`, `v1_only`, `dormant`, `all` or `user_ids`
- `user_ids`: a list of user ids, only with `scope: "user_ids"`
- `limit`: optional
- `per_minute`: 1–300, default 30

Changes nothing.
```json
{"scope": "all", "total": 12530, "per_minute": 30, "estimated_minutes": 418,
 "confirm_text": "MIGRATE 12530", "sample": [{"id": 1, "email": "...", "first_name": "...", "last_name": "..."}],
 "switch_enabled": true, "open_run": null}
```

### POST `/runs/`
Same body as `preview`, plus `"confirm": "MIGRATE <total>"`. Use the
`confirm_text` from the preview. Returns 201 with the run. Returns 400 if
`confirm` is wrong (`errors` holds the preview). Returns 409 if another run is
open or the master switch is off.

### GET `/runs/` (query: `status`) and GET `/runs/{id}/`
```json
{"id": 3, "status": "running", "scope": "v2_active", "per_minute": 30, "total": 4100, "processed": 820,
 "remaining": 3280, "completed": 801, "failed": 4, "needs_review": 9, "skipped": 6, "moved_total": "2310450.10",
 "progress_percent": 20.0, "pause_reason": "", "created_by": "ops@eldoradosp.com",
 "started_at": "...", "finished_at": null, "last_tick_at": "..."}
```
`status`: `running`, `paused`, `completed` or `cancelled`. Poll this endpoint every 10–30 seconds while a run is open.

### POST `/runs/{id}/pause/`, `/runs/{id}/resume/`, `/runs/{id}/cancel/`
Return the run. Each returns 409 if the run is in the wrong state.

### POST `/runs/{id}/retry-failed/`
Starts a new run with this run's customers whose migration is `failed`.

### GET `/runs/{id}/customers/` (query: `status`)
Customers in this run, in the same row format as `GET /`.

## Old app (v1)

### POST `/upgrade-notices/`
Needs `run_bulk_account_migration`. Sends an email and/or push to customers
who use only the old app and have not been migrated, asking them to update
the app. Body: `{"channels": ["email", "push"], "limit": 1000, "dry_run": true}`.
Each customer gets at most one notice a day. Returns 202 with
`{"customers": n, "channels": [...]}`.

After a customer is migrated, the old app's bank-transfer endpoint
(`POST /transaction/transfer/transfer-to-other-banks/`) answers `426` with "Your account has moved to a new account number. Please update the
Eldorado app to keep sending money."

## Mobile app (v2)

`POST /api/v2/auth/account/migration/to/virtual/` (the existing endpoint) now runs
the same migration. It needs `ACCOUNT_MIGRATION_ENABLED`. On success, `data`
is `{"status", "account_number", "account_name", "bank_name"}`.
