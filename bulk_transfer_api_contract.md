# Bulk Transfers API Contract

The contract for bulk transfers in the customer app. A customer saves a **group** of recipients, **without amounts**. The amounts are entered each time they pay: a payment now, or a scheduled payment (one-time or recurring). A group can have **several scheduled payments at once**, each with its own recipients and amounts.

> **Changed (Dec 2026):** members no longer have an `amount`; `quote/` is now `POST` and takes the amounts; `pay/` takes the amounts; `schedule/` (one per group) is replaced by `schedules/` (any number per group). See [§13](#13-changes-from-the-previous-version). [Section 12](#12-single-transfers-fee-stamp-duty-and-the-fee-endpoint) covers the related changes to single transfers and the new transfer fee endpoint.

- **Base path:** `/api/v2/bulk-transfers/`
- **Auth:** every endpoint needs the customer's JWT: `Authorization: Bearer <access_token>`
- **Format:** JSON request and response bodies.
- **Money:** naira, as JSON **numbers** with up to 2 decimal places (for example `5020.5`).
- **Dates:** `YYYY-MM-DD`. **Timestamps:** ISO 8601 with offset. The server's time zone is Africa/Lagos (`+01:00`).

---

## Contents

1. [How bulk transfers work](#1-how-bulk-transfers-work)
2. [Conventions](#2-conventions)
3. [Groups](#3-groups)
4. [Members](#4-members)
5. [Quote](#5-quote)
6. [Pay now](#6-pay-now)
7. [Schedules](#7-schedules)
8. [Payment history (runs)](#8-payment-history-runs)
9. [Objects](#9-objects)
10. [Enumerations](#10-enumerations)
11. [Error messages](#11-error-messages)
12. [Single transfers: fee, stamp duty and the fee endpoint](#12-single-transfers-fee-stamp-duty-and-the-fee-endpoint)
13. [Changes from the previous version](#13-changes-from-the-previous-version)

---

## 1. How bulk transfers work

- **A group is a list of recipients.** Create it first, with no amounts. Amounts are chosen when paying: one amount for everyone, or an amount for each chosen member (see [Choosing amounts](#51-choosing-amounts)).
- **One transfer per recipient.** 9PSB has no bulk endpoint, so each member is sent as an ordinary bank transfer with its own `transaction_id`. It shows in the customer's transaction history like any other transfer.
- **All or nothing at the start.** Before anything is sent, the whole group is checked against the customer's balance, including every charge, and against their tier limits. If any check fails, nobody is paid and nothing is debited.
- **Each transfer can still fail on its own.** A member's bank can reject a transfer. That member's full debit, charges included, is refunded automatically, and the payment ends as `partially_completed`.
- **Charges per member:**

  | Charge | Default | Applies |
  |---|---|---|
  | Fee | ₦20 | Every member |
  | Stamp duty | ₦50 | Members paid ₦10,000 or more |

  There is no VAT. Staff can change these values. Always show the figures from [Quote](#5-quote) rather than working them out in the app.
- **Account names come from the bank.** When a member is added, the account is checked with the bank, and the name the bank returns is saved. Any name the app sends is ignored.
- **Scheduled payments.** A group can have any number of them at a time, for example a monthly salary and a one-off bonus. Each pays once at a set time or repeats daily, weekly or monthly, with its own recipients and amounts. Each one checks the balance and limits again when it comes due; if the balance doesn't cover it then, that payment is recorded as `failed` and the schedule moves on.

---

## 2. Conventions

### 2.1 Response envelope

**Success:**

```json
{ "message": "Transfer group created", "data": { } }
```

`data` is left out when there is nothing to return.

**Error:**

```json
{ "message": "Insufficient balance. This payment needs ₦22,140.00 including fees and stamp duty; your balance is ₦9,000.00.", "errors": "Bad request" }
```

Show `message` to the customer. It is written for them. `errors` gives no extra detail, so don't rely on it.

### 2.2 Status codes

| Code | Meaning |
|---|---|
| `200` | OK |
| `201` | Created (group, members, scheduled payment) |
| `202` | Payment accepted and being sent ([Pay now](#6-pay-now)) |
| `400` | Validation, business-rule, PIN, balance or limit error. See `message` |
| `401` | Missing or expired token |
| `404` | The group, member, schedule or run doesn't exist or isn't the customer's |
| `409` | This payment was already made (same `X-Request-Key`) |

### 2.3 Pagination

List endpoints take `?page=` (from 1) and `?page_size=` (default 10). Their `data` is:

```json
{
  "count": 23,
  "currentPage": 1,
  "totalPages": 3,
  "nextPage": 2,
  "previousPage": null,
  "data": [ ]
}
```

---

## 3. Groups

### 3.1 List groups

`GET /api/v2/bulk-transfers/groups/`

Lists the customer's groups, newest first and paginated. Each item is a [Group](#91-group).

### 3.2 Create a group

`POST /api/v2/bulk-transfers/groups/`

Members can be added now, later through [Members](#4-members), or both. Members have no amount.

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string ≤ 100 | yes | Must be unique among the customer's groups |
| `narration` | string ≤ 100 | no | Narration on every transfer. Default: `Bulk transfer: <name>` |
| `members` | array of [MemberInput](#41-add-members) | no | Each one is checked with the bank, as in §4.1 |

```json
{
  "name": "Staff salaries",
  "narration": "December salary",
  "members": [
    { "alias": "Ada", "account_number": "0123456789", "bank_code": "000013", "bank_name": "GTBank" },
    { "alias": "Tunde", "account_number": "9876543210", "bank_code": "000014", "bank_name": "Access Bank" }
  ]
}
```

**201** `"Transfer group created"`. `data` is the new [Group](#91-group).

If any member fails, for example an account the bank can't verify, the group isn't created and the error names the account.

### 3.3 Get a group

`GET /api/v2/bulk-transfers/groups/{id}/`

**200**. `data` is a [Group](#91-group). Returns **404** if the group isn't the customer's.

### 3.4 Rename or change the narration

`PATCH /api/v2/bulk-transfers/groups/{id}/`

| Field | Type | Notes |
|---|---|---|
| `name` | string ≤ 100 | Optional |
| `narration` | string ≤ 100 | Optional |

**200** `"Transfer group updated"`. `data` is the [Group](#91-group).

### 3.5 Delete a group

`DELETE /api/v2/bulk-transfers/groups/{id}/`

Deleting a group also cancels all its scheduled payments. Its payment history is kept and can still be seen through [`/runs/`](#82-all-payments).

**200** `"Transfer group deleted"`.

---

## 4. Members

### 4.1 Add members

`POST /api/v2/bulk-transfers/groups/{id}/members/`

The body is **one member object, or an array of them**. Adding is all or nothing: if one member fails, none are added.

**MemberInput**

| Field | Type | Required | Notes |
|---|---|---|---|
| `account_number` | string | yes | Exactly 10 digits |
| `bank_code` | string ≤ 20 | yes | From the bank list |
| `bank_name` | string ≤ 100 | yes | For display |
| `alias` | string ≤ 60 | no | The customer's label, for example "Ada (driver)" |
| `account_name` | string | no | **Ignored.** The bank's name for the account is saved |

The server rejects a member when:

- the account is the customer's own account;
- the same account and bank is already in the group, or appears twice in the request;
- the group would go over 10 members (staff can change this limit);
- the bank can't verify the account.

**201** `"Members added"`. `data` is an array of the new [Members](#92-member).

### 4.2 Update a member

`PATCH /api/v2/bulk-transfers/groups/{id}/members/{member_id}/`

| Field | Type | Notes |
|---|---|---|
| `alias` | string ≤ 60 | Optional |
| `is_active` | boolean | Optional. Inactive members stay in the group but can't be chosen for a payment, and scheduled payments skip them |

The account number and bank can't be changed. Remove the member and add them again.

**200** `"Member updated"`. `data` is the [Member](#92-member).

### 4.3 Remove a member

`DELETE /api/v2/bulk-transfers/groups/{id}/members/{member_id}/`

**200** `"Member removed"`. Past payments to the member stay in the history. The member is also taken off every scheduled payment of the group; the others in those schedules are still paid.

---

## 5. Quote

`POST /api/v2/bulk-transfers/groups/{id}/quote/`

Shows what a payment would cost and whether the customer can pay it now. Call it before the confirm screen, for paying now and for a scheduled payment. The body says who gets paid and how much, as in [§5.1](#51-choosing-amounts).

### 5.1 Choosing amounts

`quote/`, `pay/` and `schedules/` take the amounts in one of two ways. Send **one** of them:

| Field | Type | Meaning |
|---|---|---|
| `amount` | number | The same amount to **every active member** |
| `recipients` | array of `{ "member_id": int, "amount": number }` | Only these members, each with their own amount. Each must be an active member of this group, once |

Each amount must be at least ₦10,000 (staff can change this), and a payment goes to at most 10 recipients.

```json
{ "amount": 15000 }
```

```json
{ "recipients": [ { "member_id": 31, "amount": 10000 }, { "member_id": 32, "amount": 12000 } ] }
```

### 5.2 Response

**200** `"Bulk transfer quote"`

```json
{
  "message": "Bulk transfer quote",
  "data": {
    "members": [
      { "member_id": 31, "alias": "Ada", "account_name": "ADA OBI", "account_number": "0123456789",
        "bank_name": "GTBank", "amount": 10000.0, "fee": 20.0, "stamp_duty": 50.0, "total": 10070.0 },
      { "member_id": 32, "alias": "Tunde", "account_name": "BABATUNDE ALAO", "account_number": "9876543210",
        "bank_name": "Access Bank", "amount": 12000.0, "fee": 20.0, "stamp_duty": 50.0, "total": 12070.0 }
    ],
    "member_count": 2,
    "totals": { "amount": 22000.0, "fee": 40.0, "stamp_duty": 100.0, "total": 22140.0 },
    "balance": 25000.0,
    "sufficient_balance": true,
    "shortfall": 0.0,
    "within_limits": true,
    "limit_error": null,
    "can_pay": true
  }
}
```

| Field | Meaning |
|---|---|
| `totals.total` | The amount that will be debited |
| `balance` | The customer's available balance now |
| `shortfall` | How much more the customer needs; `0` when the balance is enough |
| `within_limits` / `limit_error` | Whether the payment fits the customer's tier limits (each transfer within the single limit, all of them within what's left of today's limit). When it doesn't, `limit_error` is the message to show |
| `can_pay` | `true` only when the balance is enough and the limits allow it |

A quote is a snapshot, not a reservation. [Pay now](#6-pay-now) checks everything again, and so does every scheduled payment when it comes due.

---

## 6. Pay now

`POST /api/v2/bulk-transfers/groups/{id}/pay/`

Pays the chosen members now, with the amounts in the request.

**Headers**

| Header | Required | Notes |
|---|---|---|
| `X-Request-Key` | yes | A new unique value (for example a UUID) for each payment the customer confirms. **Reuse the same value when retrying the same request** after a timeout. The server pays it only once and answers a repeat with **409** |

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `transaction_pin` | string | yes | |
| `amount` or `recipients` | | yes | Who gets paid and how much: [§5.1](#51-choosing-amounts) |
| `narration` | string ≤ 100 | no | For this payment only. Default: the group's narration |

```json
{ "transaction_pin": "1234",
  "recipients": [ { "member_id": 31, "amount": 10000 }, { "member_id": 32, "amount": 12000 } ] }
```

**202** `"Bulk transfer is being processed"`. `data` is a [Run](#93-run) with `items`, with every item `processing`. The customer gets a push notification when the transfers start and another when the whole run finishes.

Track progress with [`GET /runs/{id}/`](#83-one-payment). Each item's `status` moves from `processing` to `completed`, `failed` or `reversed`, and the run's status follows.

**Errors:** a wrong PIN, insufficient balance, a tier limit, a restricted or locked account, a missing or invalid amount, a member who isn't active in the group, or a missing `X-Request-Key` all return **400**, and nothing is debited. A repeated `X-Request-Key` returns **409**. See [§11](#11-error-messages).

---

## 7. Schedules

A **scheduled payment** pays some of a group's members, with amounts chosen when it is set up, once at a set time or repeatedly. A group can have **any number** of them at the same time, one-time and recurring together. Each is independent: cancelling one leaves the others.

### 7.1 Add a scheduled payment

`POST /api/v2/bulk-transfers/groups/{id}/schedules/`

| Field | Type | Required | Notes |
|---|---|---|---|
| `type` | `one_time` \| `recurring` | yes | |
| `start_at` | timestamp | yes | When the first (or only) payment goes out. Must be in the future |
| `frequency` | `daily` \| `weekly` \| `monthly` | for `recurring` | |
| `end_type` | `until_cancelled` \| `on_date` \| `after_count` | no | For `recurring` only. Default `until_cancelled` (`on_date` if only `end_date` is sent) |
| `end_date` | date | for `on_date` | The last day a payment can go out, inclusive, in Lagos time. On or after the start date |
| `max_occurrences` | integer 1–120 | for `after_count` | The number of payments before the schedule ends |
| `amount` or `recipients` | | yes | Who gets paid and how much, every time: [§5.1](#51-choosing-amounts) |
| `narration` | string ≤ 100 | no | Default: the group's narration |
| `transaction_pin` | string | yes | The customer authorises all the payments of this schedule with their PIN once, here |

The fields that don't apply to the chosen `end_type` are ignored and saved as `null`. The balance is **not** checked here; it is checked when each payment comes due (show a [quote](#5-quote) first if you want to warn the customer).

**₦15,000 to everyone, once:**

```json
{ "type": "one_time", "start_at": "2027-01-31T09:00:00+01:00", "amount": 15000, "transaction_pin": "1234" }
```

**Monthly salaries, different amounts, until cancelled:**

```json
{ "type": "recurring", "frequency": "monthly", "start_at": "2027-01-31T09:00:00+01:00",
  "end_type": "until_cancelled",
  "recipients": [ { "member_id": 31, "amount": 150000 }, { "member_id": 32, "amount": 120000 } ],
  "transaction_pin": "1234" }
```

**Every week until a date:**

```json
{ "type": "recurring", "frequency": "weekly", "start_at": "2027-01-04T08:00:00+01:00",
  "end_type": "on_date", "end_date": "2027-06-30", "amount": 10000, "transaction_pin": "1234" }
```

**Every month, 6 payments:**

```json
{ "type": "recurring", "frequency": "monthly", "start_at": "2027-01-25T09:00:00+01:00",
  "end_type": "after_count", "max_occurrences": 6, "amount": 20000, "transaction_pin": "1234" }
```

**201** `"Payment scheduled"`. `data` is the new [Schedule](#94-schedule).

### 7.2 List a group's scheduled payments

`GET /api/v2/bulk-transfers/groups/{id}/schedules/`

Paginated. Active ones first (soonest first), then cancelled, then completed. Each item is a [Schedule](#94-schedule).

### 7.3 All scheduled payments

`GET /api/v2/bulk-transfers/schedules/` lists the customer's scheduled payments across all groups (deleted groups left out). `?status=active` gives only upcoming ones, for an "Upcoming payments" screen. `GET /api/v2/bulk-transfers/schedules/{id}/` returns one.

### 7.4 One scheduled payment, or cancel it

`GET /api/v2/bulk-transfers/groups/{id}/schedules/{schedule_id}/`: **200** `"Scheduled payment"`, a [Schedule](#94-schedule).

`DELETE /api/v2/bulk-transfers/groups/{id}/schedules/{schedule_id}/`: **200** `"Schedule cancelled"`, the [Schedule](#94-schedule) with `status: "cancelled"`. No PIN is needed. The group's other scheduled payments carry on.

A scheduled payment can't be edited. To change the amounts or the dates, cancel it and add a new one.

### 7.5 How scheduled payments behave

- **Timing.** The server checks for due payments every 5 minutes, so a payment goes out within about 5 minutes after its time.
- **Several due at once.** Each is paid on its own, one after the other. If the balance covers the first but not the second, the second one fails.
- **Repeat dates** are counted from `start_at`. A monthly schedule starting on the 31st pays on the last day of shorter months (28 Feb, 30 Apr) and on the 31st when the month has one.
- **Checked again each time.** Balance, charges and tier limits are checked when each payment comes due.
- **If the balance doesn't cover it** (or a limit stops it), that payment is recorded as a [Run](#93-run) with `status: "failed"` and a `failure_reason`, nothing is debited, and the customer gets a push notification. The schedule's `last_run` shows it. A recurring schedule stays `active` and moves on to the next date; there is no retry.
- **Members.** A member removed from the group is taken off the schedule. A member made inactive is skipped while inactive. If nobody is left to pay, the payment fails with a `failure_reason`.
- **Missed dates are skipped.** If the server was down when a payment was due, the dates it missed are not paid later in a burst.
- **Counting for `after_count`.** Every payment that comes due counts, including one that failed for lack of funds. A date skipped because the server was down doesn't count.
- **When it ends.** A `one_time` schedule ends after its payment, even a failed one. `on_date` ends once the next date would be after `end_date`, and `after_count` ends after `max_occurrences` payments. `status` becomes `completed` and `next_run_at` becomes `null`.
- Deleting the group cancels all its scheduled payments.

---

## 8. Payment history (runs)

A **run** is one payment of a group, whether paid now or by a scheduled payment (`schedule` gives its id).

### 8.1 One group's payments

`GET /api/v2/bulk-transfers/groups/{id}/runs/`

Paginated, newest first. Each item is a [Run](#93-run) with `items: null`.

### 8.2 All payments

`GET /api/v2/bulk-transfers/runs/`

Every run of every group the customer has, deleted groups included. Paginated, newest first, with `items: null`.

### 8.3 One payment

`GET /api/v2/bulk-transfers/runs/{id}/`

**200**. `data` is a [Run](#93-run) with `items`: one entry per member, each with its own status and `transaction_id`. Poll this endpoint while the run is `processing`.

---

## 9. Objects

### 9.1 Group

```json
{
  "id": 12,
  "name": "Staff salaries",
  "narration": "December salary",
  "member_count": 2,
  "members": [ { "...": "Member" } ],
  "active_schedules": 2,
  "created_at": "2026-12-03T10:15:00+01:00",
  "updated_at": "2026-12-03T10:20:00+01:00"
}
```

- `member_count` counts **active** members only. `members` lists all of them, active and inactive.
- `active_schedules` is how many of the group's scheduled payments are still `active`. List them with [`schedules/`](#72-list-a-groups-scheduled-payments).

### 9.2 Member

```json
{
  "id": 31,
  "alias": "Ada",
  "account_name": "ADA OBI",
  "account_number": "0123456789",
  "bank_code": "000013",
  "bank_name": "GTBank",
  "is_active": true,
  "verified_at": "2026-12-03T10:15:00+01:00",
  "created_at": "2026-12-03T10:15:00+01:00"
}
```

### 9.3 Run

```json
{
  "id": 88,
  "group": 12,
  "group_name": "Staff salaries",
  "schedule": 7,
  "trigger": "scheduled",
  "status": "partially_completed",
  "scheduled_for": "2027-01-25T09:00:00+01:00",
  "failure_reason": "",
  "member_count": 2,
  "amount_total": 22000.0,
  "fee_total": 40.0,
  "stamp_duty_total": 100.0,
  "grand_total": 22140.0,
  "created_at": "2027-01-25T09:02:11+01:00",
  "completed_at": "2027-01-25T09:04:40+01:00",
  "items": [
    { "id": 140, "alias": "Ada", "account_name": "ADA OBI", "account_number": "0123456789", "bank_name": "GTBank",
      "amount": 10000.0, "fee": 20.0, "stamp_duty": 50.0, "total": 10070.0,
      "status": "completed", "transaction_id": "TRF27012509021100001" },
    { "id": 141, "alias": "Tunde", "account_name": "BABATUNDE ALAO", "account_number": "9876543210", "bank_name": "Access Bank",
      "amount": 12000.0, "fee": 20.0, "stamp_duty": 50.0, "total": 12070.0,
      "status": "reversed", "transaction_id": "TRF27012509021100002" }
  ]
}
```

- `items` holds a snapshot of each member as they were paid. Later edits to the group don't change it. It is `null` in lists.
- A `failed` scheduled run that never started (for example, insufficient balance) has `failure_reason` set, `member_count: 0`, zero totals and no items.
- `grand_total` is what was debited when the run started. Money for `failed` or `reversed` items is refunded to the balance.
- `scheduled_for` and `schedule` are `null` for `manual` runs.

### 9.4 Schedule

```json
{
  "id": 7,
  "group": 12,
  "group_name": "Staff salaries",
  "type": "recurring",
  "frequency": "monthly",
  "start_at": "2027-01-25T09:00:00+01:00",
  "end_type": "after_count",
  "end_date": null,
  "max_occurrences": 6,
  "remaining_occurrences": 4,
  "narration": "",
  "status": "active",
  "next_run_at": "2027-03-25T09:00:00+01:00",
  "occurrences_run": 2,
  "recipients": [
    { "member_id": 31, "alias": "Ada", "account_name": "ADA OBI", "account_number": "0123456789",
      "bank_name": "GTBank", "is_active": true, "amount": 150000.0 },
    { "member_id": 32, "alias": "Tunde", "account_name": "BABATUNDE ALAO", "account_number": "9876543210",
      "bank_name": "Access Bank", "is_active": true, "amount": 120000.0 }
  ],
  "amount_total": 270000.0,
  "last_run": {
    "id": 90, "status": "failed", "failure_reason": "Insufficient balance. This payment needs ₦270,140.00 ...",
    "scheduled_for": "2027-02-25T09:00:00+01:00", "grand_total": 0.0, "created_at": "2027-02-25T09:02:00+01:00"
  },
  "created_at": "2027-01-10T14:00:00+01:00",
  "cancelled_at": null
}
```

- `amount_total` is what each payment sends, before charges, counting active recipients only.
- `remaining_occurrences` is a number only for `after_count`, and `null` otherwise.
- `last_run` is `null` until the first payment comes due. Its `status` can still be `processing` while the transfers go out.
- `next_run_at` is `null` once the schedule is `completed` or `cancelled`.

---

## 10. Enumerations

| Name | Values |
|---|---|
| Schedule `type` | `one_time`, `recurring` |
| Schedule `status` | `active`, `completed` (one-time paid, or the end reached), `cancelled` |
| `frequency` | `daily`, `weekly`, `monthly` |
| `end_type` | `until_cancelled`, `on_date`, `after_count` |
| Run `trigger` | `manual` (paid now), `scheduled` |
| Run `status` | `processing`, `completed` (every item completed), `partially_completed` (some completed), `failed` (none completed, or the run could not start) |
| Item `status` | `pending`, `processing`, `completed`, `failed`, `reversed` |

---

## 11. Error messages

Each of these returns **400** unless a different status is shown. Amounts and limits in the messages follow the current settings.

| When | `message` |
|---|---|
| Group not found | `Group not found` (404) |
| Member not found | `Member not found` (404) |
| Run not found | `Run not found` (404) |
| Schedule not found | `Schedule not found` (404) |
| Duplicate group name | `You already have a group with this name` |
| Own account added | `You cannot add your own account to a group` |
| Account already in the group | `Account 0123456789 is already in this group` |
| Account the bank can't verify | `Account 0123456789 could not be verified` or `Account details could not be verified.` |
| Bank check unavailable | `Bank verification service is temporarily unavailable. Please try again later.` |
| Amount too small | `Each amount must be at least ₦10,000.00` |
| Too many members | `A group can have at most 10 members` |
| No amount sent | `Enter an amount, or an amount for each recipient` |
| Both `amount` and `recipients` sent | `Send either amount or recipients, not both` |
| Member not in the group, or inactive | `Member 31 is not an active member of this group` |
| Member listed twice | `Member 31 appears more than once` |
| Too many recipients | `A payment can go to at most 10 recipients` |
| No `X-Request-Key` | `X-Request-Key header is required` |
| Wrong PIN | `Incorrect transaction pin. Please try again.` |
| PIN tries used up | `Incorrect transaction PIN. Maximum tries exceeded. ...` (the account is restricted) |
| Restricted account | `Your account is restricted. Please contact support.` |
| Outgoing transfers locked | `Your account is temporarily locked for outgoing transactions.` |
| No active members (`amount` sent) | `This group has no active members to pay` |
| Scheduled payment with nobody left | `There is no one to pay: the recipients were removed or deactivated` (on the failed run) |
| Not enough money | `Insufficient balance. This payment needs ₦X including fees and stamp duty; your balance is ₦Y.` |
| Over the single limit | `2 transfer(s) are above your single transfer limit of ₦X. Upgrade your account to send more.` |
| Over the daily limit | `This would exceed your daily limit of ₦X. You can still spend ₦Y today.` |
| No KYC tier | `Your account has no transfer limit yet. Please complete your KYC verification to start sending money.` |
| Same `X-Request-Key` again | `This payment has already been made` (409) |
| Start time in the past | `The start time must be in the future` |
| `on_date` without a date | `Required when the schedule ends on a date` |
| End date before the start date | `The end date must be on or after the start date` |
| `after_count` without a count | `Required when the schedule ends after a number of payments` |
| Count too high | `A schedule can make at most 120 payments` |
| Unexpected server error | `Unable to process bulk transfer, please try again` |

---

## 12. Single transfers: fee, stamp duty and the fee endpoint

This section covers the single transfer to another bank and the new fee endpoint. These rules apply to v2 and v1.

### 12.1 Charges on a single transfer

| Charge | Amount | When it is debited |
|---|---|---|
| Fee | ₦20 (9PSB's ₦10.75 plus our ₦9.25) | With the transfer |
| Stamp duty | ₦50, on transfers of ₦10,000 or more | With the transfer |

Everything is debited at once when the customer sends. For example, a ₦10,000 transfer debits ₦10,070 (₦10,000 + ₦20 fee + ₦50 stamp duty).

- **The server sets the fee and the stamp duty.** `charges_fee` is no longer part of the request. If the app sends it, it is ignored.
- **The balance must cover the whole amount before anything goes to 9PSB.** If it doesn't, the transfer is refused with `400`, nothing is debited, and nothing is sent to 9PSB.
- **A failed or reversed transfer refunds everything, stamp duty included.**
- The stamp duty is also recorded against the transfer, so the app can show it ([§12.4](#124-stamp-duty-in-the-transaction-history)).

### 12.2 Transfer fee

`GET /api/v2/transfer/fee/?amount=10000`

Shows what a transfer will cost and whether the customer's balance covers it. Call it on the amount screen, before asking for the PIN.

**Auth:** customer JWT. **Query:** `amount` (number, required; `0` or more).

**200** `"Transfer fee"`

```json
{
  "message": "Transfer fee",
  "data": {
    "amount": 10000.0,
    "fee": 20.0,
    "stamp_duty": 50.0,
    "total": 10070.0,
    "min_amount": 100.0,
    "available_balance": 40000.0,
    "sufficient_balance": true
  }
}
```

| Field | Meaning |
|---|---|
| `fee` | Our fee. Show this; don't hard-code ₦20 |
| `stamp_duty` | ₦50 from ₦10,000; `0` below |
| `total` | What is debited when the customer sends: `amount` + `fee` + `stamp_duty` |
| `min_amount` | The smallest amount allowed |
| `available_balance` | The customer's available balance now |
| `sufficient_balance` | `true` when `available_balance` ≥ `total`. When `false`, block the send button |

**400** `Invalid amount` when `amount` isn't a number of 0 or more.

The response is a snapshot. The transfer endpoint checks everything again.

### 12.3 Send a transfer

`POST /api/v2/transfer/transfer-to-other-banks/`

**Headers**

| Header | Required | Notes |
|---|---|---|
| `Authorization` | yes | `Bearer <access_token>` |
| `App-Version-Code` | yes | Must match the server's current app version code |
| `X-Request-Key` | yes | A new unique value for each transfer the customer confirms; reuse it only when retrying the same request |

**Body**

```json
{
  "receiver_bank_code": "000013",
  "receiver_bank_name": "GTBank",
  "receiver_account_number": "0123456789",
  "receiver_name": "JOHN DOE",
  "amount": 10000,
  "narration": "Rent",
  "transaction_pin": "1234"
}
```

`narration` is optional. The device-location fields the app already sends are unchanged. **Don't send `charges_fee`.**

**202** `"Transfer is being processed"`

```json
{ "message": "Transfer is being processed", "data": { "transaction_id": "TRF26112312044426933" } }
```

**Errors (400), new or changed**

| When | `message` |
|---|---|
| Amount 0 or less | `Amount must be greater than 0.` |
| Amount below the minimum | `The minimum transfer is ₦100.00.` |
| Balance too low (fee and stamp duty included) | `Insufficient balance. This transfer needs ₦10,070.00 (₦10,000.00 + ₦20.00 fee + ₦50.00 stamp duty); your available balance is ₦10,000.00.` |

### 12.4 Stamp duty in the transaction history

The transfer's history entry shows the whole debit, with the stamp duty broken out:

```json
{
  "transaction_id": "TRF26112312044426933",
  "amount": 10000.0,
  "fee": 20.0,
  "stamp_duty": 50.0,
  "total_amount": 10070.0,
  "charges": [
    { "transaction_id": "STD26112312044427001", "charge_type": "stamp_duty", "amount": 50.0, "status": "completed" }
  ],
  "transaction_type": "transfer",
  "status": "completed"
}
```

The stamp duty is part of the transfer's ₦10,070 debit, so the default history list doesn't show it as a separate entry; that would count it twice. To list stamp duty records on their own, use `GET /transaction/transfer/histories/?transaction-types=charge`:

```json
{
  "transaction_id": "STD26112312044427001",
  "parent_transaction_id": "TRF26112312044426933",
  "charge_type": "stamp_duty",
  "amount": 50.0,
  "fee": 0.0,
  "total_amount": 50.0,
  "receiver_name": "JOHN DOE",
  "receiver_account_number": "0123456789",
  "receiver_bank": "GTBank",
  "transfer_amount": 10000.0,
  "transfer_total_amount": 10070.0,
  "transaction_type": "charge",
  "transaction_category": "charge",
  "type": "debit",
  "status": "completed",
  "narration": "Stamp duty on transfer TRF26112312044426933 to JOHN DOE",
  "timestamp": "2026-11-23T12:04:44+01:00"
}
```

- `parent_transaction_id` is the transfer the stamp duty is for.
- `status` follows the transfer: `processing` or `pending` while it's in flight, `completed` when it succeeds, `reversed` when it failed or was reversed (the ₦50 was refunded with it).
- `GET /transaction/transfer/histories/{transaction_id}/` also works with a stamp duty record's `STD...` id.
- Bulk transfer payments record their stamp duty the same way.

---

## 13. Changes from the previous version

| Before | Now |
|---|---|
| Each member had an `amount` | Members have no amount. `amount` sent when adding a member is ignored; it is gone from the Member object, and `PATCH` no longer takes it |
| `GET groups/{id}/quote/` | `POST groups/{id}/quote/` with `amount` or `recipients` |
| `pay/` paid every active member their saved amount | `pay/` needs `amount` or `recipients`, and takes an optional `narration` |
| One schedule per group: `POST`/`DELETE groups/{id}/schedule/` | Any number: `GET`/`POST groups/{id}/schedules/`, `GET`/`DELETE groups/{id}/schedules/{schedule_id}/`, and `GET schedules/` across groups |
| Group had a `schedule` object | Group has `active_schedules`; each schedule is a [Schedule](#94-schedule) object |
| — | Run has `schedule` (the schedule that made it, or `null`) |

