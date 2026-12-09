# Staff API Contract

The contract for the staff (admin dashboard) API: sign-in, admin users, roles and permissions, and the finance audit. A short index of the other staff endpoints is at the end.

- **Base path:** `/staff/`
- **Format:** JSON request and response bodies, except where an endpoint says multipart.
- **Money:** amounts are JSON **numbers** with 2 decimal places (for example `1500.0`), not strings.
- **Dates:** `YYYY-MM-DD`. **Timestamps:** ISO 8601 with offset.

---

## Contents

1. [Conventions](#1-conventions)
2. [Access control](#2-access-control)
3. [Sign-in](#3-sign-in)
4. [Admin users](#4-admin-users)
5. [Roles](#5-roles)
6. [Permission catalogue](#6-permission-catalogue)
7. [Finance audit: reports, economics and hubs](#7-finance-audit-reports-economics-and-hubs)
8. [Finance audit: bills by biller type](#8-finance-audit-bills-by-biller-type)
9. [Finance audit: Interswitch](#9-finance-audit-interswitch)
10. [Finance audit: 9PSB live data](#10-finance-audit-9psb-live-data)
11. [Finance audit: wallet credit and debit](#11-finance-audit-wallet-credit-and-debit)
12. [Finance audit: journal, settlements, exceptions, fee schedules](#12-finance-audit-journal-settlements-exceptions-fee-schedules)
13. [Banks](#13-banks)
14. [Audit logs](#14-audit-logs)
15. [Configuration](#15-configuration)
16. [Providers](#16-providers)
17. [Account tiers](#17-account-tiers)
18. [Other staff endpoints](#18-other-staff-endpoints)
19. [Enumerations](#19-enumerations)
20. [Cashback Hub](#20-cashback-hub)
21. [Bulk Transfer Hub](#21-bulk-transfer-hub)

---

## 1. Conventions

### 1.1 Authentication

Every endpoint needs a JWT access token unless it is marked **Public**:

```
Authorization: Bearer <access_token>
```

You get the token from [§3](#3-sign-in).

### 1.2 Response envelope

**Success:**

```json
{ "message": "Admin user invited. ...", "data": { } }
```

`data` is left out when there is nothing to return.

**Error raised by an endpoint's own checks:**

```json
{ "message": "Date range is limited to 366 days", "errors": "Bad request" }
```

`errors` carries detail when there is some (for example, the adjustment record on a failed wallet credit).

**Validation, permission and authentication errors** use the global handler, which returns only a message:

```json
{ "message": "You do not have permission to perform this action." }
```

For field validation errors, `message` is the string form of the field-error map.

### 1.3 Pagination

List endpoints accept `page` (default 1) and `page_size` (default 10). `data` then has this shape:

```json
{
  "count": 42,
  "currentPage": 1,
  "totalPages": 5,
  "nextPage": 2,
  "previousPage": null,
  "data": [ ]
}
```

### 1.4 Exports

Endpoints marked **Export** accept `export=csv` or `export=xlsx` and return a file download instead of JSON:

- CSV is streamed and has no row limit.
- XLSX stops at 200,000 rows and adds a note on the last row when it truncates.
- Files are named `<name>-<YYYY-MM-DD>.<ext>`.

### 1.5 Date ranges

Finance endpoints take `from` and `to` (inclusive, local calendar days).

- **Default:** month to date.
- **Limit:** 366 days. 9PSB live data is limited to 92 days.
- An invalid range returns `400`.

### 1.6 Status codes

| Code | Meaning |
|---|---|
| 200 | OK |
| 201 | Created (for a wallet adjustment: completed) |
| 202 | Accepted, but not finished yet (a queued pull, or an unconfirmed wallet adjustment) |
| 400 | Validation error, or a request refused by a business rule |
| 401 | No token, or an invalid token |
| 403 | Signed in, but not allowed (see [§2](#2-access-control)) |
| 404 | Not found |
| 405 | Method not allowed (for example `PUT` where only `PATCH` is supported) |
| 429 | Rate limited (`set-password`) |
| 502 | 9PSB failed or rejected the request |

---

## 2. Access control

### 2.1 Who can call an endpoint

An endpoint protected by **`Perm: x`** lets a request through only if one of these is true:

- **Superadmin:** the user is an active superuser. Superadmins can call everything.
- **Admin user with the permission:** all of these must hold:
  - the user is active and has `is_staff = true`;
  - the user has an `AdminUser` profile with `is_active = true` and `is_suspended = false`;
  - the user holds permission `x`, either directly or through a role.

A staff account that has no `AdminUser` profile, or whose profile is suspended, gets `403` on these endpoints.

### 2.2 The superadmin and Django admin

- **There is only ever one superadmin.** This is enforced by a database constraint and by `User.save()`. It can't be created or granted through this API or through Django admin; it is set up only by `manage.py setup_superuser`, from `SUPERUSER_EMAIL` and `SUPERUSER_PASSWORD`.
- **Only the superadmin can open Django admin (`/admin/`).** Other staff use this API.
- **Django admin can't create users,** and it can't delete the superadmin or change their superuser, staff or active status.

### 2.3 Limits on granting access

These rules stop an admin from giving out more access than they have. They apply to all admin-user and role endpoints:

1. **Only what you hold.** An admin who is not a superuser can grant only permissions they hold themselves. This covers granting directly, assigning a role (all of the role's permissions count), and editing a role's permission list. Removing a permission or role also requires holding it.
2. **Not yourself.** An admin who is not a superuser cannot change their own roles or permissions, and cannot suspend or deactivate their own account.
3. **Not a superuser.** Only a superuser can change a superuser account.

Any breach returns `403` with a message that names the missing permissions, for example:

```json
{ "message": "You can't grant permissions you don't have: finance_audit.adjust_provider_wallet" }
```

### 2.4 Audit trail

Every create, update and delete request (`POST`, `PUT`, `PATCH`, `DELETE`) that a signed-in user makes to `/staff/…` or to Django admin (`/admin/…`) is recorded in the audit log (`misc.LogEntry`). This includes requests that fail.

- **Detailed entries.** Endpoints that record their own entry (for example `INVITE_ADMIN_USER`, `WALLET_CREDIT`, `REFRESH_BANK_LIST`) keep doing so. Those requests are not recorded a second time.
- **Every other write** gets an entry named `CREATE_REQUEST`, `UPDATE_REQUEST`, `DELETE_REQUEST` or `ACTION_REQUEST` (custom endpoints, admin bulk actions). It points at the affected model and id, and its `data` holds `source` (`staff_api` / `django_admin`), `method`, `path`, `view`, `status_code`, `succeeded`, `query`, `body`, `request_id` and `ip`.
- **Secrets are masked** as `"***"`: passwords, tokens, OTPs, PINs and CSRF tokens. Large values are truncated. Uploaded files are recorded by name and size only.
- **It never slows or fails a request.** Entries are queued to Celery after the database commit, and are only written by a worker. If the broker is unavailable, the entry goes to the application log (`event=staff.audit.queue_failed`) instead, and the response is unaffected.
- **No entry is made** for anonymous requests, or for read requests (`GET`, `HEAD`, `OPTIONS`).

### 2.5 Permissions used by this API

| Permission | Allows |
|---|---|
| `misc.view_logentry` | Read the audit log (`/staff/logs/`) |
| `kyc.view_userkycinfo` / `kyc.change_userkycinfo` | View account tiers and customers' usage / downgrade a customer's tier (`/staff/tiers/`) |
| `config.view_provider_status` | View providers, their configuration status and balances (`/staff/providers/`) |
| `config.view_configsetting` / `config.change_configsetting` | View / change dashboard-editable settings (`/staff/config/`) |
| `transaction.view_bank` / `transaction.change_bank` | View the bank list / flush the cache and resync from 9PSB |
| `staff.view_adminuser` | List and view admin users |
| `staff.add_adminuser` | Invite admin users, and resend invitations |
| `staff.change_adminuser` | Update admin users; assign their roles and permissions; add or remove role members |
| `staff.delete_adminuser` | Delete `AdminUser` profiles (legacy `admin-user-permissions` endpoint only) |
| `auth.view_group` / `auth.add_group` / `auth.change_group` / `auth.delete_group` | View, create, edit and delete roles |
| `auth.view_permission` | Read the permission catalogue |
| `finance_audit.view_financial_audit` | Read every finance audit endpoint, including 9PSB live data |
| `finance_audit.manage_financial_audit` | Finance audit writes: settlement upload, pull and reconcile; resolving exceptions; fee schedules |
| `finance_audit.adjust_provider_wallet` | Credit and debit customer wallets at 9PSB, and requery those adjustments |
| `finance_audit.view_bill_payment_audit` | Read the bill payment audit (`finance-audit/bills/…`) **only** |
| `accounts.view_cashbackledgerentry` | Read the Cashback Hub (`/staff/cashback/`) |
| `bulk_transfer.view_bulktransferrun` | Read the Bulk Transfer Hub (`/staff/bulk-transfers/`) |
| `finance_audit.manage_bill_payment_audit` | Bill payment audit writes: pull bill settlements, resolve bill exceptions, refresh the biller catalogue. Includes read access to the bill audit. |

`manage_financial_audit` also grants read access to the finance audit. `adjust_provider_wallet` does **not** grant read access, so grant it together with `view_financial_audit`.

The bill payment permissions are scoped to `finance-audit/bills/…`: a user with only `view_bill_payment_audit` gets `403` on every other finance audit endpoint. The general finance audit permissions also work on the bill audit (`view_financial_audit` reads it; `manage_financial_audit` can make its writes). The superadmin can call every endpoint in this contract.

---

## 3. Sign-in

Signing in has two steps: email and password, then a one-time code sent by email. These endpoints already existed; the only change is that an admin whose profile is suspended or inactive is now refused at the first step.

### `POST /staff/users/login/` (Public)

```json
{ "email": "ada@eldoradosp.com", "password": "..." }
```

| Status | When |
|---|---|
| 200 | `{"message": "OTP sent to your email. Please verify to complete login."}` |
| 400 | Invalid email, or an email domain that is not allowed |
| 401 | The user is not staff |
| 403 | Wrong password, account locked, or **admin profile suspended or inactive** |
| 404 | No such user |

### `POST /staff/users/verify-login-otp/` (Public)

Body: `{"otp_code": "123456"}`. Returns `access_token`, `refresh_token` and the user's profile.

### `POST /staff/users/resend-login-otp/` (Public)

Body: `{"email": "..."}`.

---

## 4. Admin users

A new admin is **invited**. The account is created without a password, and an email with a single-use link is sent. The invitee sets their own password from the link and then signs in normally.

```
superadmin / admin with staff.add_adminuser
      │  POST /staff/admin/
      ▼
account created (staff, no password) ──► email: "Set your password" link
                                                 │
                                                 ▼
     dashboard page {STAFF_SET_PASSWORD_URL}?uid=…&token=…
                                                 │  POST /staff/admin/set-password/
                                                 ▼
                       password set, link stops working ──► "account active" email
```

### 4.1 Admin user object

`GET` list items use this shape. The detail view also includes `effective_permissions`.

```json
{
  "id": 17,
  "email": "ada@eldoradosp.com",
  "username": "ada",
  "first_name": "Ada",
  "last_name": "Obi",
  "phone_number": "+2348000000000",
  "is_active": true,
  "is_superuser": false,
  "invitation_pending": false,
  "last_login": "2026-12-01T09:12:44+01:00",
  "date_joined": "2026-11-28T10:00:00+01:00",
  "profile": {
    "role": "CFO",
    "label": "Head of Finance",
    "departments": ["finance"],
    "is_active": true,
    "is_suspended": false,
    "is_on_leave": false,
    "created_at": "...",
    "updated_at": "..."
  },
  "roles": [{ "id": 3, "name": "Finance read" }],
  "permissions": ["finance_audit.view_financial_audit"],
  "effective_permissions": ["finance_audit.view_financial_audit", "staff.view_adminuser"]
}
```

| Field | Meaning |
|---|---|
| `invitation_pending` | `true` until the invitee sets a password. |
| `permissions` | Permissions granted **directly** to the user. |
| `effective_permissions` | Detail view only: direct permissions plus those from roles. |

### 4.2 `GET /staff/admin/`

**Perm:** `staff.view_adminuser`. Paginated.

| Query | Meaning |
|---|---|
| `search` | Matches email, first or last name, or username |
| `is_active` | `true` / `false` |
| `role` | Profile role: `CTO`, `COO`, `CFO`, `CMO` |
| `group` | Role (group) id |
| `invitation_pending` | `true` / `false` |

### 4.3 `GET /staff/admin/{id}/`

**Perm:** `staff.view_adminuser`. Returns the admin user object with `effective_permissions`.

### 4.4 `POST /staff/admin/`: invite an admin user

**Perm:** `staff.add_adminuser`

```json
{
  "email": "ada@eldoradosp.com",
  "first_name": "Ada",
  "last_name": "Obi",
  "phone_number": "+2348000000000",
  "role": "CFO",
  "label": "Head of Finance",
  "departments": ["finance"],
  "roles": [3],
  "permissions": ["finance_audit.view_financial_audit"]
}
```

| Field | Required | Rules |
|---|---|---|
| `email` | yes | Unique (case-insensitive). The domain must be in `VALID_EMAIL_DOMAINS`, because staff sign-in rejects any other domain. |
| `first_name`, `last_name` | yes | |
| `phone_number` | no | Unique if given |
| `role` | no | `CTO` \| `COO` \| `CFO` \| `CMO` |
| `label` | no | Free text, for example a job title |
| `departments` | no | Any of `technology`, `operations`, `finance`, `marketing` |
| `roles` | no | Role (group) ids. Subject to [§2.2](#23-limits-on-granting-access). |
| `permissions` | no | `"app_label.codename"` strings or permission ids. Subject to [§2.2](#23-limits-on-granting-access). |

**201** returns the admin user object with `invitation_pending: true`. The invitation email is queued after the database commit.

**Errors:**

| Status | Cause |
|---|---|
| 400 | Duplicate email or phone, a domain that is not allowed, or an unknown permission |
| 403 | Missing `staff.add_adminuser`, or an attempt to grant permissions the inviter doesn't hold |

> This endpoint previously accepted `password` and `password2`. It no longer does: admins always set their own password.

**The invitation email**

- Subject: *"You've been invited to the Eldorado admin dashboard"*.
- Contains a **Set your password** button that links to `{STAFF_SET_PASSWORD_URL}?uid=<uid>&token=<token>`.
- `STAFF_SET_PASSWORD_URL` is a runtime setting. When it is empty, the link uses `FRONTEND_URL` + `staff/set-password`.
- The link expires after `PASSWORD_RESET_TIMEOUT` (Django's default is 3 days) or once a password is set, whichever comes first.

### 4.5 `POST /staff/admin/set-password/` (Public)

The dashboard's set-password page reads `uid` and `token` from its URL and posts them here together with the new password.

```json
{
  "uid": "MTc",
  "token": "c1x2y3-abcdef0123456789",
  "password": "Str0ng-Passw0rd!",
  "confirm_password": "Str0ng-Passw0rd!"
}
```

| Status | When |
|---|---|
| 200 | `{"message": "Password set. You can now sign in."}`. A confirmation email is sent, and the link stops working. |
| 400 | The link is invalid or expired, the passwords don't match, or the password fails Django's password validators |
| 429 | More than 10 attempts per hour from the same IP |

The endpoint sends no `Authorization` header. A used or expired link always returns the same error message: *"This link is invalid or has expired. Ask an administrator to resend your invitation."*

### 4.6 `POST /staff/admin/{id}/resend-invite/`

**Perm:** `staff.add_adminuser`. No body. Sends a new link; earlier links stay valid until they expire.

| Status | When |
|---|---|
| 200 | `{"message": "Invitation sent"}` |
| 400 | The admin has already set a password, or is deactivated |

### 4.7 `PATCH /staff/admin/{id}/`

**Perm:** `staff.change_adminuser`. Send any subset of these fields:

```json
{
  "first_name": "Ada",
  "last_name": "Obi",
  "phone_number": "+234...",
  "role": "CFO",
  "label": "Head of Finance",
  "departments": ["finance", "operations"],
  "is_active": true,
  "is_suspended": false,
  "is_on_leave": false
}
```

| Field | Effect |
|---|---|
| `is_active: false` | Deactivates both the user and the profile. The admin can no longer sign in or call the API. |
| `is_suspended: true` | Keeps the account but blocks sign-in and every endpoint protected by `Perm:`. |
| `departments` | Replaces the whole department list. |

`PUT` returns 405. Changing yourself or a superuser follows [§2.2](#23-limits-on-granting-access).

### 4.8 `POST /staff/admin/{id}/roles/`: assign roles

**Perm:** `staff.change_adminuser`

```json
{ "roles": [3, 5], "mode": "set" }
```

| `mode` | Effect |
|---|---|
| `set` (default) | Replaces the user's roles with this list. |
| `add` | Adds these roles. |
| `remove` | Removes these roles. |

Returns `200` with the updated admin user object.

For `set`, the [§2.2](#23-limits-on-granting-access) check covers the permissions of both the new roles and the roles being dropped.

### 4.9 `POST /staff/admin/{id}/permissions/`: grant permissions directly

**Perm:** `staff.change_adminuser`

```json
{ "permissions": ["finance_audit.view_financial_audit", 412], "mode": "add" }
```

`mode` works the same way as for roles. Returns `200` with the updated admin user object. An unknown permission returns `400`.

### 4.10 Legacy: `/staff/admin-user-permissions/`

Full CRUD on `AdminUser` profiles, including the `view_permissions` JSON field, plus `GET view-permission-suggestion/`. Previously this endpoint was **superuser only**. It now accepts superadmins or admin users with permissions:

| Action | Permission |
|---|---|
| Read | `staff.view_adminuser` |
| Create | `staff.add_adminuser` |
| Update | `staff.change_adminuser` |
| Delete | `staff.delete_adminuser` |

Prefer §4.2–4.9 for anything new.

---

## 5. Roles

A role is a Django group: a named set of permissions. An admin user gets every permission of every role they belong to.

> This replaces the old `/staff/groups/` route, which exposed no working endpoints.

### Role object

```json
{
  "id": 3,
  "name": "Finance read",
  "permission_list": ["finance_audit.view_financial_audit"],
  "member_count": 4
}
```

The detail view adds `members: [{id, email, first_name, last_name}]`.

| Method & path | Permission | Body / query | Response |
|---|---|---|---|
| `GET /staff/roles/` | `auth.view_group` | `search` | Paginated role objects |
| `GET /staff/roles/{id}/` | `auth.view_group` | | Role object with `members` |
| `POST /staff/roles/` | `auth.add_group` | `{"name": "Finance read", "permissions": ["finance_audit.view_financial_audit"]}` | 201, role object |
| `PATCH /staff/roles/{id}/` | `auth.change_group` | `{"name"?, "permissions"?}`. `permissions` **replaces** the whole list. | 200, role object |
| `DELETE /staff/roles/{id}/` | `auth.delete_group` | | 200. Returns 400 while the role still has members. |
| `POST /staff/roles/{id}/members/` | `staff.change_adminuser` | `{"user_ids": [17, 18], "mode": "add" \| "remove"}` | 200, role object with `members` |

Rules:

- Role names are unique (case-insensitive).
- Granting a permission through a role follows [§2.2](#23-limits-on-granting-access).
- Replacing or deleting a role also requires holding the permissions the role currently has.
- Adding or removing members requires holding all of the role's permissions, and follows the self and superuser rules.

**Suggested starting roles:**

| Role | Permissions |
|---|---|
| Finance – read | `finance_audit.view_financial_audit` |
| Finance – operations | `finance_audit.view_financial_audit`, `finance_audit.manage_financial_audit` |
| Finance – wallet adjustments | `finance_audit.view_financial_audit`, `finance_audit.adjust_provider_wallet` |
| Admin managers | `staff.view_adminuser`, `staff.add_adminuser`, `staff.change_adminuser`, `auth.view_group`, `auth.view_permission` |

---

## 6. Permission catalogue

### `GET /staff/permissions/`

**Perm:** `auth.view_permission`. Paginated (use `page_size` to fetch more per page).

| Query | Meaning |
|---|---|
| `app_label` | For example `finance_audit`, `staff`, `auth` |
| `search` | Matches codename or name |

```json
{
  "id": 412,
  "permission": "finance_audit.view_financial_audit",
  "name": "Can view financial audit reports",
  "codename": "view_financial_audit",
  "app_label": "finance_audit",
  "model": "movemententry"
}
```

Use `permission` (or `id`) in the `permissions` lists of §4 and §5.

---

## 7. Finance audit: reports, economics and hubs

Base: `/staff/finance-audit/`. Every finance audit endpoint requires:

- **Reads:** `finance_audit.view_financial_audit` (or `manage_financial_audit`);
- **Writes:** `finance_audit.manage_financial_audit`, except the wallet adjustments in [§11](#11-finance-audit-wallet-credit-and-debit).

Superadmins can always call them. For how the figures are calculated, see [finance_audit/README.md](README.md).

### `GET reports/summary/` (Export)

| Query | Meaning |
|---|---|
| `from`, `to` | Date range |
| `provider` | `9psb` \| `flutterwave` \| `interswitch` |
| `channel` | See [§14](#19-enumerations) |
| `direction` | `inflow` \| `outflow` \| `internal` |
| `group_by` | `provider` \| `channel` \| `direction` \| `account_role` \| `day` \| `month` |

```json
{
  "totals": {
    "count": 1820, "gross": 48200000.0, "inflow": 30100000.0, "outflow": 18000000.0, "internal": 100000.0,
    "net_inflow": 12100000.0,
    "customer_fee": 91000.0, "provider_commission": 41000.0, "revenue": 132000.0,
    "provider_cost": 52000.0, "gross_profit": 80000.0,
    "cashback_cost": 3000.0, "agent_commission": 0.0, "net_profit": 77000.0,
    "stamp_duty": 12000.0, "vat": 3900.0,
    "settled_amount": 47000000.0, "unsettled_amount": 1200000.0, "unsettled_count": 14,
    "pending_count": 3, "pending_amount": 15000.0,
    "reversed_count": 9, "reversed_amount": 54000.0, "unknown_cost_count": 0
  },
  "breakdown": [ { "provider": "9psb", "channel": "interbank_transfer", "count": 900, "...": "same metrics" } ],
  "period": { "from": "2026-12-01", "to": "2026-12-01" }
}
```

Results are cached for 5 minutes.

### `GET reports/trend/` (Export)

Query: `from`, `to`, `provider`. Returns the daily summary rows, one per `(date, provider, channel, direction)`.

### `GET reports/remittance/` (Export)

What 9PSB remits to our **merchant settlement account** (`PSB_MERCHANT_SETTLEMENT_ACCOUNT`), day by day. Every completed transfer sent through 9PSB (bank transfers, bulk transfers, P2P through 9PSB) carries Eldorado's ₦9.25, which 9PSB pays into that account. For each day it shows:

- **Due:** from the journal: completed transfers × ₦9.25;
- **Received:** the credits on the settlement account's 9PSB statement;
- **The account's balance before and after the day.**

The account side is read from 9PSB every night at 00:10 for the day before, or on demand with [`POST reports/remittance/capture/`](#post-reportsremittancecapture). Until a day is captured its `remittance.status` is `not_captured`.

| Query | Meaning |
|---|---|
| `from`, `to` | Date range (default month to date) |
| `export` | `csv` \| `xlsx`: one row per day |

```json
{
  "period": { "from": "2026-12-07", "to": "2026-12-07" },
  "settlement_account": "1100000001",
  "rates": { "transfer_fee": 20.0, "provider_fee": 10.75, "eldorado_fee": 9.25,
             "stamp_duty": 50.0, "stamp_duty_threshold": 10000.0 },
  "totals": { "...": "the day fields below, summed", "received": 1100.75, "variance": -9.25,
              "days_captured": 1, "days_short": 1, "days_over": 0 },
  "opening_balance": 45200.0,
  "closing_balance": 46300.75,
  "days": [
    {
      "date": "2026-12-07",
      "count": 120,
      "with_stamp_duty_count": 41,
      "amount": 1850000.0,
      "customer_paid": 1854450.0,
      "customer_fee": 2400.0,
      "provider_fee": 1290.0,
      "eldorado_fee": 1110.0,
      "stamp_duty": 2050.0,
      "remittance_due": 1110.0,
      "provider_fee_mismatch_count": 0,
      "by_channel": [
        { "channel": "interbank_transfer", "count": 118, "remittance_due": 1091.5, "...": "same fields" },
        { "channel": "p2p", "count": 2, "remittance_due": 18.5, "...": "same fields" }
      ],
      "remittance": {
        "due": 1110.0,
        "received": 1100.75,
        "fee_credits_count": 119,
        "variance": -9.25,
        "status": "short"
      },
      "settlement_account": {
        "number": "1100000001",
        "status": "captured",
        "error": null,
        "opening_balance": 45200.0,
        "closing_balance": 46300.75,
        "credits_count": 119, "credits_amount": 1100.75,
        "fee_credits_count": 119, "fee_credits_amount": 1100.75,
        "debits_count": 0, "debits_amount": 0.0,
        "statement_truncated": false,
        "continuity_gap": 0.0,
        "captured_at": "2026-12-08T00:10:04+01:00"
      }
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `count` | Completed 9PSB transfers that day (bank, bulk, and P2P through 9PSB; P2P on our own ledger is left out). |
| `with_stamp_duty_count` | How many of them were ₦10,000 or more and paid ₦50 stamp duty. |
| `customer_fee` / `provider_fee` / `eldorado_fee` | The fees: ₦20 each = 9PSB's ₦10.75 + Eldorado's ₦9.25. |
| `stamp_duty` | Taken by 9PSB for the government. Not part of the remittance. |
| `remittance_due` | What 9PSB owes the settlement account for the day. |
| `provider_fee_mismatch_count` | Transfers where 9PSB's own response reported a charge other than ₦10.75. Above 0: check with 9PSB. |
| `remittance.received` | Everything credited to the settlement account that day (statement). `null` until captured. |
| `remittance.fee_credits_count` | Credits of exactly ₦9.25: one per transfer remitted. Compare with `count`. |
| `remittance.variance` | `received − due`. |
| `remittance.status` | `matched` (within 1 kobo), `short` (less came in), `over` (more came in), `not_captured`. |
| `settlement_account.opening_balance` / `closing_balance` | The account's balance at the start and end of the day: before and after the day's remittances. `closing = opening + credits − debits`. |
| `settlement_account.debits_*` | Money taken out of the account that day, for example a sweep. |
| `settlement_account.continuity_gap` | `opening_balance − the day before's closing_balance`, when the day before was captured. Should be 0; anything else is money the statements don't show. |
| `settlement_account.statement_truncated` | The statement hit 9PSB's 10,000-row limit: figures may be low. |
| `settlement_account.status` / `error` | `failed` with 9PSB's error when the statement or balance couldn't be read. |
| `opening_balance` / `closing_balance` (top level) | The first day's opening and the last day's closing, when captured. |

A transfer counts on the day it was made, and 9PSB credits each ₦9.25 as the transfer completes. A transfer made just before midnight can be credited after it, so a small `short` one day and `over` the next can be timing, not a loss.

### `POST reports/remittance/capture/`

Reads the settlement account's 9PSB statement and balance for one day now, and stores them. Needs `finance_audit.manage_financial_audit`.

```json
{ "date": "2026-12-07" }
```

`date` defaults to yesterday. Today gives the balance so far. Capturing a day again replaces it. The closing balance is the live balance less everything that moved after the day, so a day can be captured late.

**200** `"Settlement account captured"`. `data` is that day's row, as in `reports/remittance/`. **400** for a bad or future date, or when `PSB_MERCHANT_SETTLEMENT_ACCOUNT` isn't set. **502** when 9PSB couldn't be read; the day is stored with `status: "failed"` and the error.

### `GET reports/float-position/`

Returns the latest balances held at providers compared with what we owe customers:

```json
{
  "provider_balances": [
    { "provider": "9psb", "account_role": "operational", "account_number": "11000...", "balance": 5000000.0, "taken_at": "..." }
  ],
  "provider_total": 7200000.0,
  "customer_liability": {
    "wallet_ledger_balance": 6900000.0,
    "pending_debits": 20000.0,
    "cashback_balance": 80000.0,
    "total": 6980000.0
  },
  "variance": 220000.0
}
```

### `GET reports/economics/` (Export)

The money on each product line, split by provider: **what the customer paid**, **what the provider charged**, and **what Eldorado kept**. This is the main source for the three hubs in [Building the hubs](#building-the-hubs).

| Query | Meaning |
|---|---|
| `from`, `to` | Date range |
| `provider` | Restrict to one provider: `9psb` \| `flutterwave` \| `interswitch` |

Every section has the same **economics row**:

```json
{
  "count": 900,
  "amount": 9000000.0,
  "customer_paid": 9063000.0,
  "customer_fee": 18000.0,
  "provider_fee": 9675.0,
  "eldorado_fee": 8325.0,
  "remittance_due": 8325.0,
  "provider_commission": 0.0,
  "eldorado_commission": 8325.0,
  "vat_on_provider_fee": 0.0,
  "eldorado_after_provider_fee": 8325.0,
  "stamp_duty": 45000.0,
  "cashback_cost": 0.0,
  "agent_commission": 0.0,
  "net_profit": 8325.0,
  "eldorado_margin_rate": 0.09,
  "provider_fee_rate": 0.11,
  "pending_count": 2, "pending_amount": 20000.0,
  "failed_count": 7, "failed_amount": 61000.0,
  "unknown_provider_fee_count": 0
}
```

| Field | Meaning |
|---|---|
| `count` | Completed transactions. All money fields count completed transactions only. |
| `amount` | Transaction value: the amount sent, the bill's face value, or the amount charged to the card. |
| `customer_paid` | Everything the customer parted with. Transfers and bills: `amount + customer_fee + stamp_duty`. Card top-ups: the card charge (the fee comes out of it). Wallet funding: the amount sent in. |
| `customer_fee` | The whole fee the customer was charged. A bank transfer: **₦20**. |
| `provider_fee` | What the provider charged. **Bank transfers: 9PSB's fixed ₦10.75 each** (setting `PSB_TRANSFER_PROVIDER_FEE`), whatever 9PSB's response or statement says; a different figure from 9PSB raises a `fee_mismatch` exception. Others: the provider's settlement where there is one, then its response, then the fee schedule. |
| `eldorado_fee` | Eldorado's share of the fee: `customer_fee − provider_fee`. A bank transfer: **₦20 − ₦10.75 = ₦9.25**. |
| `remittance_due` | What the provider owes us. **9PSB:** ₦9.25 per completed transfer (setting `PSB_MERCHANT_FEE`), paid into our settlement account; see [`reports/remittance/`](#get-reportsremittance-export). **Flutterwave bills:** the bill commission, which Flutterwave settles to us. |
| `provider_commission` | What the provider paid Eldorado, for example commission on airtime. **Flutterwave bills:** the biller item's `default_commission` % of the amount, taken when the bill was paid (EKEDC at 0.3%: ₦5,000 → ₦15), unless Flutterwave's own response gives a figure. **9PSB bills:** the Schedule 1 rates in the fee schedule. |
| `eldorado_commission` | Eldorado's gross take: `eldorado_fee + provider_commission`. |
| `vat_on_provider_fee` | VAT on the provider fee per the fee schedule. Shown separately; it is **not** deducted in `net_profit`. |
| `eldorado_after_provider_fee` | Same as `eldorado_commission` (`eldorado_fee` is already after the provider fee). Kept for older screens. |
| `stamp_duty` | **₦50 on each transfer of ₦10,000 or more.** Collected from the customer and taken by 9PSB for the government: not Eldorado's money, and not part of the remittance. |
| `cashback_cost` | Cashback Eldorado gave away (bills). |
| `agent_commission` | Commission paid to POS agents (transfers). |
| `net_profit` | `eldorado_commission − cashback_cost − agent_commission` |
| `eldorado_margin_rate` | `net_profit ÷ amount`, as a percentage. `null` when `amount` is 0. |
| `provider_fee_rate` | `provider_fee ÷ amount`, as a percentage. `null` when `amount` is 0. |
| `pending_*`, `failed_*` | Pending, and failed or reversed, transactions. They carry no fees or profit. |
| `unknown_provider_fee_count` | Completed transactions with no known provider fee. Above 0, `provider_fee` is understated: add a fee schedule ([§12](#12-finance-audit-journal-settlements-exceptions-fee-schedules)). |

**Response:**

```json
{
  "totals": { "...": "economics row" },
  "by_product": [
    { "product": "transfers", "...": "economics row" },
    { "product": "bills", "...": "economics row" },
    { "product": "card_topups", "...": "economics row" },
    { "product": "wallet_funding", "...": "economics row" },
    { "product": "other", "...": "economics row" }
  ],
  "transfers": {
    "totals": { "...": "economics row" },
    "interbank": {
      "totals": { "...": "economics row" },
      "by_provider": [ { "provider": "9psb", "...": "economics row" } ]
    },
    "p2p": {
      "totals": { "...": "economics row" },
      "by_route": [
        { "route": "9psb", "...": "economics row" },
        { "route": "internal_ledger", "...": "economics row" }
      ]
    }
  },
  "bills": {
    "totals": { "...": "economics row" },
    "by_provider": [
      {
        "provider": "flutterwave",
        "totals": { "...": "economics row" },
        "biller_types": [
          { "biller_type": "AIRTIME", "...": "economics row" },
          { "biller_type": "ELECTRICITY", "...": "economics row" }
        ]
      },
      { "provider": "9psb", "totals": { }, "biller_types": [ ] }
    ]
  },
  "card_topups": {
    "totals": { "...": "economics row" },
    "by_provider": [
      {
        "provider": "interswitch",
        "totals": { "...": "economics row" },
        "card_types": [
          { "card_type": "VERVE", "...": "economics row" },
          { "card_type": "VISA", "...": "economics row" },
          { "card_type": "MASTERCARD", "...": "economics row" }
        ]
      }
    ]
  },
  "wallet_funding": {
    "totals": { "...": "economics row" },
    "by_channel": [ { "channel": "va_inflow", "...": "economics row" } ]
  },
  "other": {
    "totals": { "...": "economics row" },
    "by_channel": [ { "channel": "refund", "...": "economics row" } ]
  },
  "lines": [
    { "product": "bills", "channel": "bill_airtime", "provider": "flutterwave", "category": "AIRTIME", "...": "economics row" }
  ],
  "period": { "from": "2026-12-01", "to": "2026-12-31" }
}
```

- A provider, route, biller type or card type with no transactions in the period is left out, not returned with zeros.
- P2P `route`: `9psb` means the money moved at 9PSB. `internal_ledger` means both users are ours and only our books changed, so there is no provider fee.
- Card `card_type` is the scheme detected from the card number: `VERVE`, `VISA`, `MASTERCARD`, `AMEX`, `DISCOVER`, `CARD` (scheme not recognised), or `UNKNOWN` (no card number was recorded).
- `lines` is the finest level, one row per channel, provider and category. The export contains these rows.

Results are cached for 5 minutes.

### Building the hubs

Each hub is a dashboard over one area of the business. They all use the same date picker (`from`, `to`; see [§1.5](#15-date-ranges)) and show the same three headline figures from the economics row: **Customer paid** (`customer_paid`), **Provider fee** (`provider_fee`) and **Eldorado commission** (`eldorado_commission`), with **Net profit** (`net_profit`) beside them.

#### Bill Hub

Bill payments, separated by provider (`9psb`, `flutterwave`) and then by biller type.

| Screen | Endpoint | Use |
|---|---|---|
| Headline cards | `GET reports/economics/` → `bills.totals` | Customer paid, provider fee, Eldorado commission, net profit |
| One tab per provider | `GET reports/economics/` → `bills.by_provider[]` | `totals` for the tab header; `biller_types[]` for the table under it |
| Provider comparison | `GET bills/summary/` → `comparison[]` | Rates per biller type and `best_provider` |
| Billers table | `GET bills/billers/?provider=…` | Per-biller figures, largest first |
| Transactions | `GET bills/transactions/?provider=…&biller_type=…` | Each bill: `customer_paid`, `customer_fee`, `provider_cost`, `provider_commission`, `remittance_due`, `cashback_cost`, `net_profit` |
| Transaction detail | `GET bills/transactions/{id}/` | Plus settlement lines and exceptions |
| Exceptions | `GET bills/exceptions/?provider=…` | Reconciliation problems to resolve |

##### Flutterwave bill commission

Each Flutterwave biller item has a `default_commission`: a **percentage** of the bill amount that Flutterwave settles to Eldorado. It comes from Flutterwave's `billers/{biller_code}/items`.

```
provider_commission = amount × default_commission ÷ 100   (rounded half-up to kobo)
remittance_due      = provider_commission
```

| Bill | `default_commission` | `provider_commission` / `remittance_due` |
|---|---|---|
| EKEDC prepaid (`BIL111`), ₦5,000 | 0.3 | ₦15.00 |
| EKEDC prepaid (`BIL111`), ₦1,234 | 0.3 | ₦3.70 |

- The rate is saved on the bill when it is paid. If Flutterwave changes the rate later, bills already paid keep the old rate.
- If Flutterwave's payment response gives a commission figure itself, that figure is used instead of the rate.
- Only completed bills earn commission. Pending and failed bills show `0`.
- The item's `fee` and `commission_on_fee` fields are **not** used.
- Bills paid before this change have no saved rate, so they show whatever Flutterwave's response gave, usually `0`. Running `backfill_movement_entries --from <date>` doesn't change this, because there is no rate to apply.
- Don't confuse this with `commission_rate` in [`bills/summary/`](#8-finance-audit-bills-by-biller-type). That one is a ratio, `provider_commission ÷ total_spent`, across many bills.

> **Permissions.** `reports/economics/` needs `view_financial_audit`. Staff with only `view_bill_payment_audit` can call the `bills/` endpoints but get `403` on `reports/economics/`. For them, take the headline figures from `bills/summary/` → `by_provider[]`, which also carries `customer_paid`. Hide the economics cards when the call returns `403`.

#### Card Top-up Hub (Interswitch)

Wallet top-ups paid by card through Interswitch, separated by card type.

| Screen | Endpoint | Use |
|---|---|---|
| Headline cards | `GET reports/economics/?provider=interswitch` → `card_topups.totals` | Customer paid (the card charge), Interswitch fee, Eldorado commission, net profit |
| By card type | `GET reports/economics/?provider=interswitch` → `card_topups.by_provider[0].card_types[]` | Verve / Visa / Mastercard side by side. Interswitch's fee differs by scheme. |
| Settlement position | `GET interswitch/summary/` | `remitted_to_customers`, `expected_settlement`, `settled_amount`, `settlement_variance`, `retained_after_remittance`, `open_exceptions` |
| Daily chart | `GET interswitch/summary/?group_by=day` → `breakdown[]` | One point per day |
| Transactions | `GET interswitch/transactions/` | Each top-up with `remitted_to_customer` and `expected_settlement` |
| Transactions for one card type | `GET transactions/?provider=interswitch&category=VISA` | Journal entries ([§12](#12-finance-audit-journal-settlements-exceptions-fee-schedules)) |
| Exceptions | `GET exceptions/?provider=interswitch` | |

On a card top-up, **customer paid = card charge**. Eldorado's fee is taken out of it, and the rest is credited to the wallet: `remitted_to_customer = customer_paid − customer_fee`.

#### Transfers Hub (9PSB)

Interbank transfers and P2P transfers through 9PSB.

| Screen | Endpoint | Use |
|---|---|---|
| Headline cards | `GET reports/economics/?provider=9psb` → `transfers.totals` | Customer paid, fees (`customer_fee`) split into 9PSB (`provider_fee`) and Eldorado (`eldorado_fee`), net profit. Show `stamp_duty` as its own card: it is collected for government, not earned. |
| Interbank vs P2P | `transfers.interbank.totals` and `transfers.p2p.totals` | Two columns |
| P2P routes | `transfers.p2p.by_route[]` | `9psb` (moved at 9PSB, has a provider fee) vs `internal_ledger` (our books only, no provider fee) |
| Interbank transactions | `GET transactions/?channel=interbank_transfer` | Each transfer: `customer_paid`, `customer_fee` (₦20), `provider_cost` (₦10.75), `eldorado_fee` (₦9.25), `remittance_due` (₦9.25), `stamp_duty`, `reported_provider_fee` (9PSB's own figure), `agent_commission`, `net_profit` |
| P2P transactions | `GET transactions/?channel=p2p&category=9psb` or `&category=internal_ledger` | |
| Transaction detail | `GET transactions/{id}/` | `source_record` has the recipient: `receiver_bank`, `receiver_account_number`, `receiver_name` |
| 9PSB statement | `GET ninepsb/transactions/` | 9PSB's own rows; `matched_entry_id: null` marks one we have no record of |
| 9PSB balance | `GET ninepsb/balance/` | Live float |
| Exceptions | `GET exceptions/?provider=9psb` | |

On a bank transfer:

| | ₦10,000 transfer | ₦5,000 transfer |
|---|---|---|
| Amount sent | 10,000.00 | 5,000.00 |
| Fee (`customer_fee`) | 20.00 | 20.00 |
| · 9PSB's charge (`provider_fee`) | 10.75 | 10.75 |
| · Eldorado's share (`eldorado_fee`), remitted by 9PSB (`remittance_due`) | 9.25 | 9.25 |
| Stamp duty (`stamp_duty`), taken by 9PSB for the government | 50.00 | 0.00 |
| **Customer paid** (`customer_paid`) | **10,070.00** | **5,020.00** |

| Screen | Endpoint | Use |
|---|---|---|
| Daily remittance | `GET reports/remittance/` | Per day: transfers, the fee split, stamp duty, what 9PSB owes us, what reached the settlement account, and its balance before and after |

---

## 8. Finance audit: bills by biller type

### `GET reports/bills/` (Export)

Bill payments grouped by biller type, showing what customers spent and what we earned.

| Query | Meaning |
|---|---|
| `from`, `to` | Date range |
| `provider` | `9psb` \| `flutterwave` |
| `category` | Restrict to one biller type, for example `AIRTIME` (case-insensitive) |
| `group_by` | `category` (default) \| `biller` (biller type + biller) \| `provider` (provider + biller type) \| `day` (day + biller type) |

```json
{
  "totals": { "count": 5400, "total_spent": 9800000.0, "...": "same fields as a breakdown row" },
  "breakdown": [
    {
      "category": "AIRTIME",
      "count": 4100,
      "total_spent": 4200000.0,
      "customer_paid": 4200000.0,
      "customer_fee": 0.0,
      "provider_commission": 126000.0,
      "revenue": 126000.0,
      "provider_cost": 0.0,
      "gross_profit": 126000.0,
      "cashback_cost": 21000.0,
      "net_profit": 105000.0,
      "pending_count": 2, "pending_amount": 1500.0,
      "failed_count": 30, "failed_amount": 22000.0,
      "unknown_cost_count": 0
    },
    { "category": "ELECTRICITY", "count": 600, "total_spent": 4100000.0, "...": "..." }
  ],
  "period": { "from": "2026-12-01", "to": "2026-12-31" }
}
```

| Field | Meaning |
|---|---|
| `category` | The biller type: the bill's `bill_type`, falling back to its `category`, upper-cased. For example `AIRTIME`, `DATA`, `ELECTRICITY`, `CABLE`. |
| `total_spent` | Face value of **completed** bills, which is the amount customers spent. |
| `customer_paid` | What customers were debited: `total_spent` plus our fee. |
| `revenue` | `customer_fee + provider_commission` |
| `gross_profit` | `revenue − provider_cost` |
| `net_profit` | `gross_profit − cashback_cost` |
| `failed_*`, `pending_*` | Bills that failed, were reversed, or are pending. These carry no fees or profit. |

---

### Bill payment audit: `bills/`

A full audit of bill payments by **provider** (`9psb`, `flutterwave`) and **biller type**.

| Access | Permission (any one of) |
|---|---|
| Read | `view_bill_payment_audit`, `manage_bill_payment_audit`, `view_financial_audit`, `manage_financial_audit` |
| Write | `manage_bill_payment_audit`, `manage_financial_audit` |

The superadmin can do both.

**Biller types** are the same for both providers, so they can be compared: `AIRTIME`, `DATA`, `ELECTRICITY`, `CABLE_TV`, `INTERNET`, `BETTING`, `EDUCATION`, `TRANSPORT`, `GOVERNMENT`, `WATER`, `OTHER`, `UNCATEGORISED`.

- **Flutterwave:** Flutterwave's category code is mapped onto these types (for example `UTILITYBILLS` → `ELECTRICITY`, `CABLEBILLS` → `CABLE_TV`).
- **9PSB:** 9PSB bills record only the biller id, so their type and biller name come from the **biller catalogue**. The catalogue is loaded from 9PSB weekly and on demand (`refresh-billers/`). Until a biller appears in it, its bills are `UNCATEGORISED`. A wrong type can be corrected in Django admin; corrections survive later refreshes.

Common query parameters: `from`, `to` (see [§1.5](#15-date-ranges)), `provider`, `biller_type`, `biller` (name contains). An unknown provider or biller type returns `400`.

#### `GET bills/summary/` (Export)

```json
{
  "totals": { "count": 5400, "total_spent": 9800000.0, "...": "same fields as a matrix row" },
  "by_provider": [ { "provider": "9psb", "...": "..." } ],
  "by_biller_type": [ { "category": "ELECTRICITY", "...": "..." } ],
  "matrix": [
    {
      "provider": "flutterwave",
      "category": "ELECTRICITY",
      "count": 640,
      "total_spent": 5200000.0,
      "customer_paid": 5200000.0,
      "customer_fee": 0.0,
      "provider_commission": 72800.0,
      "revenue": 72800.0,
      "provider_cost": 0.0,
      "gross_profit": 72800.0,
      "cashback_cost": 4100.0,
      "net_profit": 68700.0,
      "commission_rate": 1.4,
      "cost_rate": 0.0,
      "net_margin_rate": 1.32,
      "failure_rate": 2.1,
      "average_bill": 8125.0,
      "settled_count": 630, "settled_amount": 5120000.0,
      "unsettled_count": 10, "unsettled_amount": 80000.0, "mismatch_count": 0,
      "pending_count": 1, "pending_amount": 5000.0,
      "failed_count": 14, "failed_amount": 90000.0,
      "unknown_cost_count": 0
    }
  ],
  "comparison": [
    {
      "biller_type": "ELECTRICITY",
      "providers": [
        { "provider": "9psb", "count": 900, "total_spent": 7000000.0, "net_profit": 70000.0,
          "commission_rate": 1.0, "cost_rate": 0.0, "net_margin_rate": 1.0, "failure_rate": 0.8 },
        { "provider": "flutterwave", "...": "..." }
      ],
      "best_provider": "flutterwave"
    }
  ],
  "open_exceptions": [ { "provider": "flutterwave", "type": "missing_provider", "count": 3 } ],
  "uncategorised_count": 0,
  "period": { "from": "2026-12-01", "to": "2026-12-31" }
}
```

In each row, `category` is the biller type, and `customer_paid` is what customers were debited (`total_spent` plus our fee). The rates are percentages of `total_spent`:

| Rate | Calculation |
|---|---|
| `commission_rate` | `provider_commission ÷ total_spent` |
| `cost_rate` | `provider_cost ÷ total_spent` |
| `net_margin_rate` | `net_profit ÷ total_spent` |
| `failure_rate` | `failed ÷ (completed + failed)` |

A rate is `null` when nothing was spent.

`best_provider` is the provider with the highest net margin for that biller type. Ties go to the provider with fewer failures. It is `null` when only one provider handled that type.

The export contains the `matrix` rows.

#### `GET bills/billers/` (Export)

One row per provider, biller type and biller, with the same fields as a matrix row plus `biller`, largest `total_spent` first.

#### `GET bills/transactions/` (Export)

Paginated.

| Extra query | Meaning |
|---|---|
| `status` | Entry status |
| `settlement_status` | Settlement status |
| `reference` | Our reference or the provider's |
| `min_amount`, `max_amount` | Bill amount range |

Each item is a journal entry ([§12](#12-finance-audit-journal-settlements-exceptions-fee-schedules)) with these extra fields:

| Field | Meaning |
|---|---|
| `biller_type` | The bill's biller type |
| `customer_account` | The phone number, meter number or smartcard the bill was paid for |
| `biller_code` | The provider's biller id or category code |
| `cashback_used` | Cashback the customer spent on this bill |

#### `GET bills/transactions/{id}/`

One bill, plus its `settlement_lines` and `exceptions`.

#### `GET bills/exceptions/` (Export)

Reconciliation exceptions on bill payments. This includes Flutterwave report lines we have no record of.

| Query | Meaning |
|---|---|
| `status` | Default `open` |
| `type` | Exception type |
| `provider` | `9psb` \| `flutterwave` |

#### `POST bills/exceptions/{id}/resolve/` (Write)

Body: `{"status": "resolved" | "ignored", "resolution_note": "..."}`. Logged as `RESOLVE_BILL_EXCEPTION`.

#### `POST bills/pull/` (Write)

Body: `{"settlement_date"?: "YYYY-MM-DD", "providers"?: ["flutterwave", "9psb"]}`. Defaults: yesterday, and both providers.

Queues the settlement pull and reconciliation for those providers. Returns `202` with `task_id`. Any other provider returns `400`.

#### `GET bills/catalogue/`

Paginated. Known billers: `provider`, `biller_code`, `biller_name`, `provider_category`, `biller_type`, `type_locked`, `updated_at`.

| Query | Meaning |
|---|---|
| `provider` | `9psb` \| `flutterwave` |
| `biller_type` | One of the biller types above |
| `search` | Matches the biller name, biller code or the provider's category |

#### `GET bills/biller-types/`

Every biller type as `{value, label}`, for dropdowns.

#### `POST bills/refresh-billers/` (Write)

Queues a reload of 9PSB's biller catalogue, then re-categorises existing 9PSB bills. Returns `202` with `task_id`. This also runs automatically every Sunday at 02:15.

## 9. Finance audit: Interswitch

Covers card top-ups processed through Interswitch. For the split by card type, and the same figures named as in the other hubs, see `reports/economics/` and the [Card Top-up Hub](#card-top-up-hub-interswitch).

### `GET interswitch/summary/` (Export)

Query: `from`, `to`, `group_by=day` (optional).

```json
{
  "totals": {
    "count": 320,
    "gross_collected": 15000000.0,
    "customer_fee": 300000.0,
    "remitted_to_customers": 14700000.0,
    "provider_fees": 225000.0,
    "expected_settlement": 14775000.0,
    "settled_count": 300,
    "settled_amount": 13900000.0,
    "settled_gross": 14100000.0,
    "settled_provider_fees": 200000.0,
    "settlement_variance": 0.0,
    "retained_after_remittance": -800000.0,
    "unsettled_count": 20,
    "unsettled_amount": 900000.0,
    "pending_count": 2, "pending_amount": 20000.0,
    "failed_count": 11, "failed_amount": 120000.0,
    "net_profit": 75000.0,
    "provider_fee_sources": { "settlement": 300, "response": 20 },
    "open_exceptions": { "missing_provider": 3 }
  },
  "breakdown": [ { "period": "2026-12-01", "...": "same fields except provider_fee_sources and open_exceptions" } ],
  "period": { "from": "2026-12-01", "to": "2026-12-31" }
}
```

| Field | Meaning |
|---|---|
| `gross_collected` | Total charged to customers' cards (completed top-ups). |
| `customer_fee` | Our card-funding service fee. |
| `remitted_to_customers` | Total credited to customers' wallets (`gross − our fee`). |
| `provider_fees` | What Interswitch charged us. The actual settlement figure is used where one exists, then the fee from Interswitch's response, then the fee schedule. |
| `provider_fee_sources` | How many fees came from each of those sources. |
| `expected_settlement` | What Interswitch should pay us: `gross_collected − provider_fees`. |
| `settled_amount` / `settled_count` | What Interswitch has confirmed settling. |
| `settlement_variance` | For settled top-ups only: `settled_amount − (settled_gross − settled_provider_fees)`. It should be 0; any other value means Interswitch paid a different amount than its fee implies. |
| `retained_after_remittance` | `settled_amount − remitted_to_customers`. A negative value means we have credited customers with more than Interswitch has settled so far. |
| `unsettled_*` | Completed top-ups that are not yet settled or that had a mismatch. |
| `open_exceptions` | Open reconciliation exceptions for Interswitch, counted by type. |

### `GET interswitch/transactions/` (Export)

Paginated. Each card top-up with its full figures.

| Query | Meaning |
|---|---|
| `from`, `to` | Date range |
| `status` | `pending` \| `completed` \| `reversed` \| `failed` |
| `settlement_status` | `unsettled` \| `settled` \| `mismatch` \| `not_applicable` |
| `reference` | Our reference or the Interswitch payment reference |

Each item is a journal entry ([§12](#12-finance-audit-journal-settlements-exceptions-fee-schedules)) with two extra fields:

```json
{
  "id": 9012,
  "our_reference": "TRF26120110301234567",
  "provider_reference": "FBN|WEB|...",
  "status": "completed",
  "gross_amount": 10000.0,
  "customer_fee": 200.0,
  "remitted_to_customer": 9800.0,
  "provider_cost": 150.0,
  "provider_cost_source": "settlement",
  "expected_settlement": 9850.0,
  "settlement_status": "settled",
  "settled_amount": 9850.0,
  "settled_at": "2026-12-02T01:31:00+01:00",
  "net_profit": 50.0
}
```

---

## 10. Finance audit: 9PSB live data

These endpoints read from 9PSB on every request. Nothing is stored. If 9PSB fails, the response is `502` with `{"message": "9PSB request failed: ..."}`.

The `account` query parameter accepts:

| Value | Account |
|---|---|
| `operational` (default) | `PSB_ACCOUNT_NUMBER` |
| `merchant` | `PSB_MERCHANT_SETTLEMENT_ACCOUNT` |
| A 6–20 digit number | Any 9PSB wallet, for example a customer's |

### `GET ninepsb/transactions/` (Export)

The account statement from 9PSB `wallet_transaction_history`.

| Query | Meaning |
|---|---|
| `account` | See above |
| `from`, `to` | Default today. Maximum 92 days. |
| `limit` | Number of items to request from 9PSB. Default 500, maximum 10,000. |

```json
{
  "account": { "number": "1100000009", "role": "operational" },
  "period": { "from": "2026-12-01", "to": "2026-12-01" },
  "count": 2,
  "limit": 500,
  "truncated": false,
  "totals": {
    "credit_count": 1, "credit_amount": 75.0,
    "debit_count": 1, "debit_amount": 500.0,
    "fees": 0.0,
    "unmatched_count": 1
  },
  "transactions": [
    {
      "provider_reference": "X1",
      "our_reference": "TRF00000000000000123",
      "session_id": "",
      "direction": "outflow",
      "amount": 500.0,
      "fee": 0.0,
      "txn_date": "2026-12-01T10:00:00+01:00",
      "matched_entry_id": 812
    }
  ],
  "raw": [ { "...": "9PSB's rows exactly as returned" } ],
  "parse_error": null
}
```

| Field | Meaning |
|---|---|
| `transactions` | 9PSB's rows normalised: direction worked out from debit/credit, and our reference read from the narration when it isn't a separate field. |
| `matched_entry_id` | The id of our journal entry for that row, or `null` if we have no record of it. An unmatched row is worth investigating. |
| `truncated` | `true` when 9PSB returned exactly `limit` rows, so there may be more. Raise `limit` or narrow the dates. |
| `parse_error` | Set when the rows couldn't be normalised. `raw` is still returned. |

The export contains the normalised `transactions` rows.

### `GET ninepsb/balance/`

Query: `account`. Returns the live balance from 9PSB `wallet_enquiry`:

```json
{
  "account": { "number": "1100000009", "role": "operational" },
  "available_balance": 5000000.0,
  "ledger_balance": 5000000.0,
  "name": "ELDORADO OPS",
  "status": "ACTIVE",
  "raw": { }
}
```

---

## 11. Finance audit: wallet credit and debit

These endpoints move real money through 9PSB's `credit_wallet` (our float → customer wallet) and `debit_wallet` (customer wallet → our float).

**Permissions:**

- **Reads** need `finance_audit.view_financial_audit`.
- **`credit`, `debit` and `requery`** need `finance_audit.adjust_provider_wallet`. Admins with only `manage_financial_audit` get `403`.

### 11.1 `POST wallet-adjustments/credit/` and `POST wallet-adjustments/debit/`

```json
{
  "account_number": "1100000001",
  "amount": 250.00,
  "reason": "Refund for failed airtime BIL261201...",
  "update_ledger": true,
  "idempotency_key": "6a1c1d1e-3f0a-4b8e-9d1b-1f2e3d4c5b6a"
}
```

| Field | Rules |
|---|---|
| `account_number` | 6–20 digits; the 9PSB wallet account. |
| `amount` | Greater than 0, with 2 decimal places. |
| `reason` | 10–2000 characters. Stored on the record and in the staff audit log. |
| `update_ledger` | **Required, with no default.** `true` also posts the same amount to the customer's in-app ledger once 9PSB confirms. `false` adjusts only the 9PSB wallet, for example to correct the provider side when our ledger is already right. |
| `idempotency_key` | 8–128 characters. Generate a new one for every new adjustment (a UUID is fine) and **reuse it on retries**. |

**What the server does:**

1. If `idempotency_key` has been used before, it returns the original adjustment with `200` and does nothing else.
2. If `update_ledger` is `true`:
   - the account must belong to a customer (`400` otherwise);
   - for a debit, the customer's in-app available balance must cover the amount (`400` otherwise). In both cases 9PSB is not called.
3. It records the adjustment, then calls 9PSB credit or debit.
4. It requeries 9PSB. Only a confirmed success marks the adjustment `completed`. If 9PSB has not finished yet, the adjustment stays `processing`; only a later `requery` can conclude that it `failed`.
5. If the adjustment is `completed` and `update_ledger` is `true`, it posts the ledger entry (transaction type `manual_credit` or `manual_debit`).

**Responses:**

| Status | Adjustment `status` | Meaning |
|---|---|---|
| 201 | `completed` | 9PSB confirmed. The ledger was updated if requested. |
| 202 | `processing` or `unknown` | 9PSB accepted but hasn't confirmed, or didn't answer. **Do not resend.** Call `requery`. |
| 200 | (any) | Duplicate `idempotency_key`: the original adjustment is returned. |
| 400 | (none created) | Validation failed, an unknown owner with `update_ledger` set, or an insufficient in-app balance for a debit |
| 403 | | Missing `finance_audit.adjust_provider_wallet` |
| 502 | `failed` | 9PSB rejected the request. The adjustment is in `errors`, and `message` is 9PSB's reason. |

**Adjustment object** (also returned by the list and detail endpoints):

```json
{
  "id": 41,
  "type": "credit",
  "status": "completed",
  "user": 1203,
  "user_email": "customer@example.com",
  "account_number": "1100000001",
  "amount": 250.0,
  "transaction_id": "ADJ26120114301299123",
  "reason": "Refund for failed airtime BIL261201...",
  "update_ledger": true,
  "ledger_updated": true,
  "provider_response": { },
  "confirmation_response": { },
  "error": "",
  "requested_by": 17,
  "requested_by_email": "ada@eldoradosp.com",
  "created_at": "...",
  "updated_at": "...",
  "completed_at": "..."
}
```

`error` is also set when 9PSB completed but the ledger post failed. In that case `status` is `completed` and `ledger_updated` is `false`, and `requery` retries the ledger post.

> 9PSB's `credit_wallet` call includes our standard merchant fee split (`PSB_MERCHANT_FEE`, default ₦9.25), so a credit also moves that fee to our fee account at 9PSB. `debit_wallet` charges no fee.

### 11.2 `POST wallet-adjustments/{id}/requery/`

**Perm:** `finance_audit.adjust_provider_wallet`. No body.

Asks 9PSB for the adjustment's current status and moves it to `completed`, `failed` or `processing`. It also completes a ledger post that failed earlier. It **never** resends the credit or debit. Returns `200` with the adjustment object.

### 11.3 `GET wallet-adjustments/` and `GET wallet-adjustments/{id}/`

Paginated.

| Filter | Values |
|---|---|
| `type` | `credit` \| `debit` |
| `status` | `pending` \| `processing` \| `completed` \| `failed` \| `unknown` |
| `account_number` | |
| `user` | User id |
| `requested_by` | Staff user id |
| `update_ledger` | `true` / `false` |

Completed adjustments also appear in the journal (`transactions/?channel=manual_adjustment`), so 9PSB statement lines for them reconcile instead of being reported as missing.

---

## 12. Finance audit: journal, settlements, exceptions, fee schedules

The journal has one entry per transaction that touches a provider. Every hub's transaction list is built on it.

### Journal: `transactions/`

| Method & path | Notes |
|---|---|
| `GET transactions/` (Export) | Filters: `provider`, `channel`, `category` (case-insensitive), `direction`, `status`, `settlement_status`, `account_role`, `provider_cost_source`, `kind`, `user`, `date_from`, `date_to`, `min_amount`, `max_amount`, `reference` |
| `GET transactions/{id}/` | Adds `source_record`, `settlement_lines` and `exceptions` |

Entry fields:

| Group | Fields |
|---|---|
| Identity | `id`, `source_type`, `source_object_id`, `kind` |
| Classification | `provider`, `account_role`, `channel`, `category`, `biller`, `direction` |
| Customer | `user`, `user_email` |
| References | `our_reference`, `provider_reference`, `session_id` |
| Amounts | `gross_amount`, `customer_paid`, `customer_fee`, `provider_cost`, `eldorado_fee` (`customer_fee − provider_cost`), `remittance_due`, `reported_provider_fee` (the provider's own figure), `provider_cost_source`, `scheduled_cost`, `provider_commission`, `stamp_duty`, `vat`, `cashback_cost`, `agent_commission`, `net_profit` |
| State | `status`, `settlement_status`, `settled_amount`, `settled_at` |
| Time | `occurred_at`, `completed_at`, `created_at`, `updated_at` |

`category` depends on the channel:

| Channel | `category` |
|---|---|
| `bill_*` | Biller type, for example `AIRTIME` |
| `card_topup_*` | Card type (see [§19](#19-enumerations)) |
| `p2p` | Route: `9psb` or `internal_ledger` |
| `manual_adjustment` | `credit` or `debit` |
| Others | Empty |

`customer_paid` is defined as in [`reports/economics/`](#get-reportseconomics-export). Entries created before this field existed show `0` until the journal is re-synced.

### Settlements, exceptions and fee schedules

| Method & path | Permission | Notes |
|---|---|---|
| `GET settlements/` | view | Filters: `provider`, `source`, `status`, `settlement_date` |
| `GET settlements/{id}/` (Export) | view | Lines are paginated. Filter: `match_status`. |
| `POST settlements/upload/` | manage | Multipart: `provider`, `settlement_date`, `file` (.csv/.xlsx, up to 20 MB), `column_map` (JSON, optional), `reconcile` (default true). Returns 201. |
| `POST settlements/{id}/reconcile/` | manage | Returns match statistics |
| `POST settlements/pull/` | manage | `{"settlement_date"?, "providers"?: [...]}`. Returns 202 with `task_id`. |
| `GET exceptions/` (Export) | view | Filters: `type`, `provider`, `status`, `reference`, `date_from`, `date_to` |
| `GET exceptions/{id}/` | view | |
| `POST exceptions/{id}/resolve/` | manage | `{"status": "resolved" \| "ignored", "resolution_note": "..."}` |
| `GET fee-schedules/` | view | Filters: `provider`, `service`, `is_commission` |
| `GET fee-schedules/{id}/` | view | |
| `POST fee-schedules/` | manage | Creates a rate and ends the previous open rate for the same band |
| `PATCH fee-schedules/{id}/` | manage | Only `effective_to` and `note` can change |

**Per-biller rates.** A fee schedule row can carry `biller_match`: comma-separated keywords, for example `"ikeja, ikedc"`. The row then applies only to transactions whose biller name contains one of the keywords as whole words. When several rows match, the one with the longest matching keyword wins, so `"waec registration"` beats `"waec"`. A row with an empty `biller_match` applies to every biller that no keyword row matches.

9PSB's bill commission rates (Schedule 1) are loaded this way, one commission row per biller. Each row's `note` starts with `9PSB Schedule 1:`. List them with `GET fee-schedules/?provider=9psb&is_commission=true`.

---

## 13. Banks

The bank list the app shows for transfers comes from 9PSB. It is stored in the `Bank` table and cached for 60 days. Bank sync no longer adds logos: existing `image_url` values are left as they are, and new banks get none.

### `GET /staff/banks/`

**Perm:** `transaction.view_bank`. Query: `search` (name or code). Returns the cached list, exactly as the app sees it:

```json
{
  "count": 2,
  "banks": [
    {
      "id": 1,
      "name": "Access Bank",
      "code": "044",
      "nipBankCode": "000014",
      "ussdTemplate": null,
      "baseUssdCode": null,
      "transferUssdTemplate": null,
      "bankId": null,
      "image_url": null
    }
  ]
}
```

### `POST /staff/banks/refresh/`

**Perm:** `transaction.change_bank`. No body. This endpoint:

1. flushes the cached bank list;
2. fetches 9PSB's bank list (`get_bank_list`);
3. creates new banks and updates the name and NIBSS code of existing ones, matching on bank code. Banks that 9PSB no longer lists are kept.

The next app request rebuilds the cache from the updated table.

| Status | Body / meaning |
|---|---|
| 200 | `{"created": 3, "updated": 410, "skipped": 0, "total": 413}`. `skipped` counts rows without a name or code. |
| 403 | Missing `transaction.change_bank` |
| 409 | Another refresh is already running (a lock is held for up to 5 minutes) |
| 502 | 9PSB failed. The cache **was** flushed, so the app keeps serving the existing banks from the database. |

The CLI equivalent is `python manage.py sync_banks [--dry-run]`.

## 14. Audit logs

Read-only access to the audit trail described in [§2.4](#24-audit-trail).

**Perm:** `misc.view_logentry`, or superadmin.

Entries can't be created, changed or deleted, either through the API (`POST`, `PATCH` and `DELETE` return 405) or in Django admin.

### `GET /staff/logs/` (Export)

Paginated, newest first.

| Query | Meaning |
|---|---|
| `user` | Id of the admin who acted |
| `user_email` | Contains (case-insensitive) |
| `action` | Exact match, case-insensitive. For example `WALLET_CREDIT` or `UPDATE_REQUEST`. |
| `model` | `app_label.model`, for example `auth.group` or `finance_audit.walletadjustment` |
| `object_id` | Id of the affected object (use with `model`) |
| `source` | `staff_api` \| `django_admin` (middleware entries only) |
| `succeeded` | `true` \| `false` (middleware entries only) |
| `date_from`, `date_to` | `YYYY-MM-DD`, inclusive |
| `search` | Matches the action, the user's email, the request path or the view name |

```json
{
  "id": 9812,
  "timestamp": "2026-12-01T14:03:11+01:00",
  "user": { "id": 17, "email": "ada@eldoradosp.com", "name": "Ada Obi" },
  "action": "UPDATE_REQUEST",
  "model": "auth.group",
  "object_id": 3,
  "data": {
    "source": "staff_api",
    "method": "PATCH",
    "path": "/staff/roles/3/",
    "view": "RoleViewSet.partial_update",
    "status_code": 403,
    "succeeded": false,
    "query": null,
    "body": { "permissions": ["finance_audit.adjust_provider_wallet"] },
    "request_id": "c0ffee...",
    "ip": "102.89.1.10"
  }
}
```

The shape of `data` depends on the action. Middleware entries have the fields shown above; entries written by a specific endpoint carry that endpoint's own details (for example `{"from": [...], "to": [...]}` for role changes).

The export (CSV or XLSX) has these columns: `id`, `timestamp`, `user_id`, `user_email`, `action`, `model`, `object_id`, `data`.

### `GET /staff/logs/{id}/`

Returns one entry.

### `GET /staff/logs/actions/`

Returns every distinct action name, for a filter dropdown.

## 15. Configuration

The settings that admins may change without a deploy:

| Group | Settings |
|---|---|
| Business | Fees and rates, card limits, KYC tier limits, finance audit thresholds, the app version code |
| Email | Branding and support details, the sender address (`EMAIL_SENDER`) and sender name (`EMAIL_FROM_NAME`), the SES region |
| Messaging | Provider order (`MESSAGING_PROVIDERS`, plus `_SMS` / `_WHATSAPP` overrides), failover cooldown, default country code, Twilio SMS and WhatsApp numbers, Termii and EBulkSMS URLs, each provider's timeout |
| Interswitch | Auth URL, card payments URL, bills URL |
| Callback URLs | `FLUTTERWAVE_BILLCALLBACK_URL`, `SMILED_ID_DEFAULT_CALLBACK`, `SMILE_ID_NUMBER_CALLBACK` |
| AWS storage | Bucket and region, **read-only** (see below) |

**Perm:** `config.view_configsetting` to read, `config.change_configsetting` to change, or superadmin.

**Only allowlisted settings exist here.** Every other setting returns `404` as if it didn't exist. The allowlist is `config/staff_editable.py`.

**Keys, secrets, ids and SIDs are never shown and never editable.** This covers every key ending in `_KEY`, `_SECRET`, `_TOKEN`, `_PASSWORD`, `_AUTH`, `_ID` or `_SID`, for example `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `INTERSWITCH_CLIENT_ID`, `INTERSWITCH_SECRET_KEY`, the Interswitch public key parts, the AWS access keys, and the Termii and EBulkSMS sender ids. This is enforced in code even if one of them is added to the allowlist by mistake.

These stay in the server environment as well:

| Setting | Why it's kept out |
|---|---|
| `INTERSWITCH_MERCHANT_CODE`, `FLUTTERWAVE_SUBACCOUNT_ID` | They decide who receives the money |
| `FRONTEND_URL`, `STAFF_SET_PASSWORD_URL` | They're the targets of password links |
| `VALID_EMAIL_DOMAINS` | It controls who can become staff |
| 9PSB URLs, and anything that needs a restart | |

**Where URLs may point.** An edited URL can't send credentials or customer data elsewhere:

- **Provider URLs must stay on the provider's domain:** Interswitch on `interswitchng.com`, `interswitch.com` or `isw.la`; Termii on `termii.com`; EBulkSMS on `ebulksms.com`. Changing an Interswitch URL also clears the cached Interswitch token.
- **Callback URLs must be on one of our own hosts:** a host in `ALLOWED_HOSTS`, or one of our email domains.
- **`EMAIL_SENDER` must be on one of our email domains,** and must be verified in AWS SES.
- **All URLs must use `https://`.**

**Read-only settings.** `AWS_STORAGE_BUCKET_NAME` and `AWS_S3_REGION_NAME` are read from the environment once, when the server starts, and decide where every media file is stored. They are listed with `"editable": false`; `PATCH` and `reset` on them return `400`.

**No provider webhook URLs here.** Webhook URLs for 9PSB, Interswitch and Bridgecard are registered in each provider's own dashboard, not in our configuration; only their signing secrets are ours, and those stay in the environment.

**Precedence.** A value saved here overrides the environment. `reset` removes the override, so the environment value applies again, or the built-in default if the environment has none. Changes take effect on the next request; there is no restart.

### Setting object

```json
{
  "key": "CHARGING_FEE",
  "category": "Payments",
  "type": "string",
  "description": "",
  "format": "A number of 0 or more, e.g. 3.7",
  "value": "4.5",
  "source": "database",
  "default": "3.7",
  "overridden": true,
  "editable": true,
  "updated_at": "2026-12-01T15:20:00+01:00"
}
```

| Field | Meaning |
|---|---|
| `value` | The value the app is using right now, typed: integer settings are numbers, list settings are arrays, everything else is a string. |
| `source` | `database` (set here), `environment` (.env) or `default` (built-in). |
| `format` | What `PATCH` accepts for this setting. |
| `editable` | `false` for read-only settings (the AWS storage settings). |

### `GET /staff/config/`

**Perm:** `config.view_configsetting`. Not paginated (the list is short).

| Query | Meaning |
|---|---|
| `category` | For example `Payments` or `Business Tiers & Limits` |
| `search` | Matches the key or the description |

Returns `{"count", "categories": [...], "settings": [setting, ...]}`.

### `GET /staff/config/{key}/`

**Perm:** `config.view_configsetting`. Returns one setting object, or `404` if the setting is unknown or not editable.

### `PATCH /staff/config/{key}/`

**Perm:** `config.change_configsetting`

```json
{ "value": "4.5" }
```

`value` can be sent as a JSON number, a string or, for list settings, an array. It is checked against the setting's `format`:

| Format | Accepts |
|---|---|
| Number | 0 or more, for example `3.7` (fees, rates, amounts) |
| Number list | For example `[500000, 1000000]` or `"500000,1000000"` (card limits) |
| Whole number | 0 or more (tier limits, counts, days and hours) |
| Whole number or `unlimited` | Tier 3 inflow and balance limits |
| URL | `https://` only (email images and links) |
| Email | A valid address (support emails) |
| Text | Up to 500 characters |
| Phone | International format, for example `+2348012345678` (a `whatsapp:` prefix is accepted and removed) |
| Provider order | Registered provider names, each at most once: `ebulksms`, `termii`, `twilio` |
| Timeout | 1 to 120 seconds |
| Country code | 1 to 3 digits, for example `234` |
| AWS region | For example `eu-north-1` |
| Provider URL | `https://` on that provider's domain |
| Callback URL | `https://` on one of our hosts |
| Sender email | An address on one of our email domains |

Returns `200` with the updated setting object, `400` with a message when the value is invalid or `value` is missing, and `404` for a key that isn't editable. The change is written to the audit log as `UPDATE_CONFIG_SETTING`, with the old and new values.

### `POST /staff/config/{key}/reset/`

**Perm:** `config.change_configsetting`. No body.

Removes the override and returns the setting object with its new `source` (`environment` or `default`). It is logged as `RESET_CONFIG_SETTING`. Resetting a setting that has no override does nothing and returns `200`.

## 16. Providers

Every third-party service the app uses: what it's for, whether it's configured, recent activity and, where the provider offers one, our live balance.

**Perm:** `config.view_provider_status`, or superadmin. Read-only.

**What is never shown.** API keys, secrets, tokens, client ids and SIDs, in any form:

- Credentials appear only as `configured: true/false`.
- Bank account numbers are masked (`****9999`).
- A failed balance check reports only a generic reason, such as *"Could not reach the provider"* or *"Provider returned HTTP 401"*. Some providers carry the API key in the request URL, and a raw error would repeat it.

### Providers covered

| `key` | Provider | Used for | Balance |
|---|---|---|---|
| `9psb` | 9PSB | Wallets and virtual accounts, transfers, P2P, funding inflows, airtime, data and bills, KYC tier upgrades, bank list | Operational and merchant account balances (available and ledger) |
| `flutterwave` | Flutterwave | Bill payments | NGN balance |
| `interswitch` | Interswitch | Card top-ups | None. Interswitch settles to our bank account; see [§9](#9-finance-audit-interswitch). |
| `bridgecard` | Bridgecard | Virtual cards | Card issuing wallet |
| `smile_id` | Smile ID | BVN and NIN verification, selfie and document checks | None (no API; see the Smile ID portal) |
| `twilio` | Twilio | SMS and WhatsApp OTPs and notifications | Account balance |
| `termii` | Termii | SMS (failover) | SMS balance |
| `ebulksms` | eBulkSMS | SMS and WhatsApp (failover) | SMS units |
| `aws_ses` | AWS SES | All email | Remaining 24-hour sending quota |
| `aws_s3` | AWS S3 | Media and statements | None |
| `expo` | Expo | Push notifications | None |
| `google_maps` | Google Maps | Address geocoding for proof of address | None |
| `ip_location` | IP location | Login and transaction risk checks | None |
| `globus` | Globus Bank | Integrated but **not in use** | None |
| `resend` | Resend | **Not integrated**; email uses AWS SES | None |

### Provider object

```json
{
  "key": "twilio",
  "name": "Twilio",
  "category": "Messaging",
  "used_for": ["SMS and WhatsApp OTPs and notifications (first in the default failover order)"],
  "in_use": true,
  "configured": true,
  "dashboard_url": "https://console.twilio.com",
  "balance": {
    "status": "live",
    "checked_at": "2026-12-02T10:00:00+01:00",
    "accounts": [ { "label": "Account balance", "currency": "USD", "available": 12.5 } ]
  },
  "messaging": { "position_in_failover": 1, "in_cooldown": false }
}
```

| Field | Meaning |
|---|---|
| `balance.status` | `live` (just read from the provider), `cached` (read within the last 5 minutes), `unavailable` (the check failed; `error` gives a safe reason) or `not_supported` (no balance API; `note` explains) |
| `balance.accounts[]` | `label`, `currency` and `available`. Some providers add `ledger`; 9PSB adds `account` (masked); SES adds `used` and `limit`. |
| `messaging` | SMS and WhatsApp providers only. `position_in_failover` is the provider's place in the current order, or `null` if it isn't in the order. `in_cooldown: true` means it failed recently and is being skipped. |

### `GET /staff/providers/`

| Query | Meaning |
|---|---|
| `category` | For example `Messaging` or `Payments` |
| `in_use` | `true` \| `false` |
| `refresh` | `true` re-reads balances from the providers |

Returns `{"count", "categories", "alerts", "providers": [...]}`.

`alerts` lists anything needing attention, as `{provider, level: "error" | "warning", message}`: a provider in use without credentials, a balance that couldn't be read, or a messaging provider in cooldown.

Balances are cached for 5 minutes. A provider that hasn't been checked yet is read live, and all providers are checked in parallel, with 10 seconds each at most. Even with `refresh=true`, a balance less than a minute old is reused, so provider APIs aren't hammered.

### `GET /staff/providers/{key}/`

One provider. It adds:

- `settings`: its non-secret configuration (the keys editable in [§15](#15-configuration));
- `activity`: for 9PSB, Flutterwave and Interswitch, the last 30 days from the finance audit (`count`, `volume`, `failed`, `pending`, `last_transaction_at`);
- `alerts` for this provider.

Query: `refresh=true`. An unknown key returns `404`.

## 17. Account tiers

Customer limits follow the CBN three-tiered KYC framework for wallets. The figures are config values (`TIER_<n>_*` in [§15](#15-configuration)), so compliance can adjust them without a deploy.

| Tier | Single transfer | Daily debits | Max balance | Single inflow | KYC needed |
|---|---|---|---|---|---|
| `tier0` | 0 | 0 | 0 | 0 | KYC not started: can't send money |
| `tier1` | ₦50,000 | ₦50,000 | ₦300,000 | ₦50,000 | Name, date of birth, gender, phone; BVN or NIN |
| `tier2` | ₦100,000 | ₦200,000 | ₦500,000 | ₦100,000 | Tier 1, plus BVN **and** NIN verified, plus a selfie |
| `tier3` | ₦5,000,000 | ₦5,000,000 | unlimited | unlimited | Tier 2, plus a verified address and a government ID |

Each tier also has single and daily **airtime** and **betting** limits.

### How limits are applied

| Limit | Rule |
|---|---|
| Daily debits | Covers **all** outgoing money: bank transfers, P2P and bill payments. Transfers still pending or processing count, so several quick transfers can't each slip under the limit. "Today" is the Lagos calendar day. |
| Single transfer | Bank and P2P transfers |
| Airtime / betting | Their own single and daily sub-limits, inside the daily debit limit |
| Balance cap | When a credit takes the balance over the tier's cap, outgoing payments are locked until the customer upgrades or the balance falls. An upgrade (or downgrade) re-applies the cap immediately. A lock set for any other reason is never touched by this. |

Limits are checked once before the transfer starts, for a quick answer, and again while the sender's account is locked, so two simultaneous requests can't both pass.

Customers see the real limits and today's usage at `GET /auth/users/limit/` and `GET /auth/users/transaction-limit/`. The old fields are kept, and the [tier summary](#get-stafftiersusersuser_id) fields are added.

**Perm:** reads need `kyc.view_userkycinfo`; writes need `kyc.change_userkycinfo`. Superadmin can do both.

### `GET /staff/tiers/`

Every tier's `limits` (naira as strings; `null` = unlimited), `requirements`, the number of `customers` on it, and `locked_for_balance_cap` (how many accounts are currently locked for exceeding their cap).

### `GET /staff/tiers/users/{user_id}/`

```json
{
  "tier": "tier1",
  "limits": {
    "tier": "tier1", "single_transfer": "50000", "daily_transfer": "50000", "max_balance": "300000",
    "single_inflow": "50000", "single_airtime": "10000", "daily_airtime": "100000",
    "single_betting": "10000", "daily_betting": "100000"
  },
  "requirements": ["Name, date of birth, gender and phone number", "BVN or NIN"],
  "next_tier": "tier2",
  "next_tier_requirements": ["Tier 1", "BVN and NIN verified", "Selfie (liveness) check"],
  "used_today": { "transfers": "30000.00", "bills": "2000.00", "total": "32000.00", "airtime": "2000.00", "betting": "0.00" },
  "remaining_today": { "transfers": "18000.00", "airtime": "98000.00", "betting": "100000.00" },
  "user": { "id": 1203, "email": "customer@example.com", "name": "Ada Obi" },
  "account": { "balance": "120000.00", "balance_cap": "300000", "over_cap": false, "outbound_locked": false, "lock_reason": null }
}
```

`remaining_today.transfers` is what is left of the daily debit limit. Returns `404` for an unknown customer.

### `POST /staff/tiers/users/{user_id}/downgrade/`

Body: `{"tier": "tier0" | "tier1" | "tier2", "reason": "..."}`. The reason must be at least 10 characters.

Lowers the customer's tier, for example when documents are found to be invalid. The new limits and balance cap apply immediately. It is logged as `DOWNGRADE_ACCOUNT_TIER`, with the reason.

- Upgrades are not possible here; they go through KYC verification.
- A target that isn't lower than the current tier returns `400`.
- The customer's tier at 9PSB is **not** changed.

### `POST /staff/tiers/users/{user_id}/refresh/`

Clears the customer's cached tier and re-checks the balance-cap lock. Use it after correcting KYC data directly.

### `GET /staff/tiers/locked-accounts/`

Paginated. Customers whose outgoing payments are locked for exceeding their tier's balance cap, largest balance first: `user_id`, `email`, `tier`, `balance`, `balance_cap`.

## 18. Other staff endpoints

These existed before this change and keep their current behaviour. Unless stated otherwise they need **any active staff user** (`IsStaffUser`). They are listed here for completeness; their request and response bodies are defined by the serializers in `staff/serializers.py`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/staff/users/all-users/` | Customer list and summary |
| GET, POST | `/staff/users/security-questions/` | Security questions |
| GET, PATCH | `/staff/users/security-questions/{id}/` | One security question |
| PATCH | `/staff/users/user-account-detail/{id}/status/` | Change a wallet's account status |
| GET | `/staff/users/user-detail/{id}/` | Customer detail |
| PATCH | `/staff/users/user-detail/{id}/restriction/` | Restrict or unrestrict a customer |
| GET | `/staff/users/user-detail/{id}/ledger/` | Customer ledger |
| POST | `/staff/users/wallet-details/{id}/from-partnering-bank/` | Fetch wallet details from 9PSB |
| POST | `/staff/users/reconcile-user-wallet/` | Recompute one customer's cached balance |
| POST, PATCH | `/staff/users/reconcile-all-wallet/` | Recompute every cached balance |
| GET | `/staff/transactions/histories/` | Transaction history (search and filters) |
| GET | `/staff/transactions/histories/{transaction_id}/` | One transaction |
| POST | `/staff/transactions/check-processing-status/{transaction_id}/` | Requery a stuck transfer |
| POST | `/staff/transactions/check-reversed-status-confirmation/{transaction_id}/` | Confirm a reversal |
| GET | `/staff/transactions/statement/` | Customer statement |
| GET | `/staff/transactions/daily-transfer-summary/` | Daily transfer summary |
| GET | `/staff/transactions/disputes/` | Disputes |
| GET | `/staff/transactions/disputes/{id}/` | One dispute |
| PATCH | `/staff/transactions/disputes/{id}/open/` | Reopen a dispute |
| PATCH | `/staff/transactions/disputes/{id}/close/` | Close a dispute |
| POST | `/staff/transactions/refund-failed-transaction/` | Refund a failed transfer |
| GET | `/staff/transactions/refunds/` | Refunds |
| GET | `/staff/transactions/refunds/{id}/` | One refund |
| GET | `/staff/transactions/payment-links/` | Payment links |
| GET, PATCH, DELETE | `/staff/transactions/payment-links/{id}/` | One payment link |
| GET | `/staff/health/health/` | Service health |
| GET, PATCH, DELETE … | `/staff/user-kyc-management/` | KYC records (ModelViewSet) |

**Charges in `/staff/transactions/histories/`.** Every row names its charges, so nothing is hidden inside `fee` or `total_amount`:

| Field | Meaning |
|---|---|
| `fee` | The whole fee charged: `provider_fee + eldorado_fee` |
| `provider_fee` | The provider's part of that fee. Bank transfer: 9PSB's ₦10.75. Card top-up: Interswitch's charge, once confirmed. P2P, bills and account inflows: 0 (no provider share comes out of the customer's fee) |
| `eldorado_fee` | Eldorado's part. Bank transfer: ₦9.25 |
| `stamp_duty` | ₦50 on a bank transfer of ₦10,000 or more, else 0. Charged on top of the fee |

On a bank transfer, `total_amount = amount + fee + stamp_duty`: ₦10,000 + ₦20 (₦10.75 + ₦9.25) + ₦50 = ₦10,070. The customer's own history (`/transaction/transfer/histories/`) has the same four fields.
| GET | `/staff/user-kyc-management/{id}/proof-of-address/` | |
| POST | `/staff/user-kyc-management/{id}/verify-user-address/` | |
| POST | `/staff/user-kyc-management/{id}/submit-to-ninepsb-tier2/` | |
| POST | `/staff/user-kyc-management/{id}/submit-to-ninepsb-tier3/` | |
| POST | `/staff/user-kyc-management/{id}/send-email/` | |
| PATCH | `/staff/user-kyc-management/{id}/update-meta-address-status/` | |
| PATCH | `/staff/user-kyc-management/{id}/manual-tier2-upgrade/` | Multipart |
| PATCH | `/staff/user-kyc-management/{id}/upload-address-certificate/` | Multipart |
| … | `/staff/all-invoices/`, `/staff/all-invoice-payments/`, `/staff/webhooks/` | Invoices, invoice payments and webhook records |

---

## 19. Enumerations

| Name | Values |
|---|---|
| Provider | `9psb`, `flutterwave`, `interswitch` |
| Channel | `interbank_transfer`, `p2p`, `va_inflow`, `wallet_inflow`, `bill_airtime`, `bill_data`, `bill_other`, `card_topup_local`, `card_topup_intl`, `refund`, `manual_adjustment` |
| Direction | `inflow`, `outflow`, `internal` |
| Entry status | `pending`, `completed`, `reversed`, `failed` |
| Settlement status | `unsettled`, `settled`, `mismatch`, `not_applicable` |
| Cost source | `fixed` (9PSB's ₦10.75 per bank transfer), `settlement`, `response`, `schedule`, `unknown`, `none` (no provider involved, e.g. internal-ledger P2P) |
| Remittance status | `matched`, `short`, `over`, `not_captured` |
| Settlement account day status | `captured`, `failed` |
| Product (economics) | `transfers`, `bills`, `card_topups`, `wallet_funding`, `other` |
| P2P route | `9psb`, `internal_ledger` |
| Card type | `VERVE`, `VISA`, `MASTERCARD`, `AMEX`, `DISCOVER`, `CARD` (scheme not recognised), `UNKNOWN` (no card number recorded) |
| Exception type | `missing_internal`, `missing_provider`, `amount_mismatch`, `fee_mismatch`, `stuck_pending`, `balance_variance` |
| Exception status | `open`, `resolved`, `ignored` |
| Adjustment type | `credit`, `debit` |
| Adjustment status | `pending`, `processing`, `completed`, `failed`, `unknown` |
| Admin profile role | `CTO`, `COO`, `CFO`, `CMO` |
| Department | `technology`, `operations`, `finance`, `marketing` |
| Cashback entry type | `earn`, `spend`, `refund`, `earn_reversal` |
| Bulk transfer run status | `processing`, `completed`, `partially_completed`, `failed` |
| Bulk transfer trigger | `manual`, `scheduled` |
| Bulk schedule `status` | `active`, `completed`, `cancelled` |
| Bulk schedule `schedule_type` | `one_time`, `recurring` |
| Bulk schedule `frequency` | `daily`, `weekly`, `monthly`, or empty (one-time) |
| Bulk schedule `end_type` | `until_cancelled`, `on_date` (see `end_date`), `after_count` (see `max_occurrences`), or empty (one-time) |

---

## 20. Cashback Hub

Which transactions earned customers cashback, how much, and where it went. Read-only.

- **Base:** `/staff/cashback/`
- **Permission:** `accounts.view_cashbackledgerentry` (superadmin always)
- **Dates:** `from`, `to` as in [§1.5](#15-date-ranges), applied to when the cashback moved.

Every change to a customer's cashback balance is one **entry**:

| `entry_type` | Meaning |
|---|---|
| `earn` | Cashback awarded for a completed transaction: `percentage` of `calculation_base` (the part paid from the main wallet). |
| `spend` | Cashback used to pay for a transaction. |
| `refund` | Spent cashback given back because that transaction failed. |
| `earn_reversal` | Awarded cashback taken back because its transaction was reversed. `unrecovered_amount` is the part the customer had already spent, so it couldn't be taken back. |

`transaction_type` says what kind of transaction it was, and `source_transaction_id` is that transaction's ID. Today only **bill payments** award or use cashback (`transaction_type: "bill_payment"`). Rates are configured for card funding and interbank transfers, but nothing awards them yet; see `awarding` in the summary.

### 20.1 `GET summary/`

```json
{
  "period": { "from": "2026-12-01", "to": "2026-12-31" },
  "totals": {
    "earned": 184000.0, "earned_count": 9120,
    "spent": 120500.0, "spent_count": 2210,
    "refunded": 900.0,
    "reversed": 3100.0, "unrecovered": 400.0,
    "net_awarded": 180900.0,
    "customers": 4310
  },
  "by_transaction_type": [ { "transaction_type": "bill_payment", "...": "same fields as totals" } ],
  "outstanding_balance": 512000.0,
  "customers_with_balance": 6100,
  "rates": { "bill_payment": 2.0, "card_funding": 0.0, "inter_bank_transfer": 0.0 },
  "awarding": ["bill_payment"]
}
```

| Field | Meaning |
|---|---|
| `net_awarded` | `earned − reversed`: cashback given that stayed given. |
| `customers` | Customers with any cashback movement in the period. |
| `outstanding_balance` | Cashback all customers hold **now**, whatever the dates. This is what Eldorado owes in cashback. |
| `rates` | Current percentage per transaction type. |

### 20.2 `GET entries/` (Export)

Paginated, newest first. Each entry includes the transaction behind it.

| Query | Meaning |
|---|---|
| `from`, `to` | Date range |
| `entry_type` | `earn` \| `spend` \| `refund` \| `earn_reversal` |
| `transaction_type` | e.g. `bill_payment` |
| `user` | Customer id |
| `user_email` | Customer email contains |
| `reference` | Exact `source_transaction_id` |

```json
{
  "id": 8812,
  "created_at": "2026-12-03T10:14:00+01:00",
  "user": { "id": 1203, "email": "ada@example.com", "name": "Ada Obi" },
  "entry_type": "earn",
  "transaction_type": "bill_payment",
  "source_transaction_id": "BIL26120310140012",
  "amount": 20.0,
  "percentage": 2.0,
  "calculation_base": 1000.0,
  "balance_before": 0.0,
  "balance_after": 20.0,
  "unrecovered_amount": 0.0,
  "source": {
    "type": "bill_payment",
    "status": "completed",
    "amount": 1000.0,
    "bill_type": "AIRTIME",
    "biller": "MTN",
    "account_number": "08030000000",
    "created_at": "2026-12-03T10:13:41+01:00"
  }
}
```

`source` is `null` when the transaction can't be found.

### 20.3 `GET customers/` (Export)

Paginated. One row per customer with a cashback wallet: current balance, and what they earned and used in the period. Biggest earners first.

| Query | Meaning |
|---|---|
| `from`, `to` | Period for `earned`, `spent`, `refunded`, `reversed` |
| `user_email` | Email contains |
| `has_balance=true` | Only customers holding cashback now |
| `active=true` | Only customers who earned in the period |

```json
{
  "user_id": 1203, "user_email": "ada@example.com", "user_name": "Ada Obi",
  "balance": 15.0, "earned": 20.0, "earned_count": 1,
  "spent": 5.0, "refunded": 0.0, "reversed": 0.0, "unrecovered": 0.0
}
```

To see one customer's history, call `entries/?user={user_id}`.

---

## 21. Bulk Transfer Hub

Customers' **transfer groups** (saved recipients, with no amounts), their **scheduled payments** (any number per group, one-time or recurring, each with its own recipients and amounts) and the bulk transfer **runs** that pay them. Read-only.

- **Base:** `/staff/bulk-transfers/`
- **Permission:** `bulk_transfer.view_bulktransferrun` (superadmin always)
- **Dates:** `from`, `to` as in [§1.5](#15-date-ranges), applied to when the run started.

Each recipient in a run is an **item**, paid by its own bank transfer. An item's `status` is that transfer's status. An item whose transfer was never created counts as `failed`.

| Run `status` | Meaning |
|---|---|
| `processing` | Some transfers are still going |
| `completed` | Every recipient was paid |
| `partially_completed` | Some were paid, some failed |
| `failed` | Nobody was paid |

Run `trigger`: `manual` (paid now) or `scheduled`. A scheduled run has `schedule_id`. A scheduled payment the balance couldn't cover is a `failed` run with a `failure_reason`, no items and zero totals.

### 21.1 `GET summary/`

```json
{
  "period": { "from": "2026-12-01", "to": "2026-12-31" },
  "runs": {
    "runs": 340, "customers": 120, "recipients": 5100,
    "amount_total": 41000000.0, "fee_total": 102000.0, "vat_total": 0.0,
    "stamp_duty_total": 98000.0, "grand_total": 41200000.0
  },
  "runs_by_status": { "completed": 320, "partially_completed": 15, "failed": 5 },
  "runs_by_trigger": { "manual": 210, "scheduled": 130 },
  "items": { "completed": 5020, "pending": 0, "failed": 80, "amount_completed": 40300000.0 },
  "groups": { "total": 410, "with_active_schedule": 95, "owners": 260 },
  "schedules": { "active": 130, "one_time": 20, "recurring": 110, "due_next_24h": 14 }
}
```

`groups` and `schedules` are counts as things are now, whatever the dates.

### 21.2 `GET runs/` (Export)

Paginated, newest first.

| Query | Meaning |
|---|---|
| `from`, `to` | Date range |
| `status` | Run status |
| `trigger` | `manual` \| `scheduled` |
| `user` / `user_email` | Customer id / email contains |
| `group` | Group id |
| `schedule` | Schedule id |

```json
{
  "id": 77,
  "created_at": "2026-12-05T09:00:02+01:00",
  "completed_at": "2026-12-05T09:01:40+01:00",
  "status": "partially_completed",
  "trigger": "scheduled",
  "schedule_id": 7,
  "scheduled_for": "2026-12-05T09:00:00+01:00",
  "failure_reason": "",
  "user_id": 1203, "user_email": "payer@example.com", "user_name": "Bola Ade",
  "group_id": 12, "group_name": "Salaries",
  "member_count": 3,
  "amount_total": 3000.0, "fee_total": 60.0, "vat_total": 0.0, "stamp_duty_total": 0.0, "grand_total": 3060.0,
  "items_completed": 1, "items_pending": 0, "items_failed": 2,
  "amount_completed": 1000.0, "amount_failed": 2000.0
}
```

### 21.3 `GET runs/{id}/`

The run, plus `items`: every recipient and the transfer that paid them.

```json
{
  "...": "run fields as above",
  "items": [
    {
      "id": 501, "alias": "Tunde", "account_name": "TUNDE BELLO", "account_number": "3000000001",
      "bank_name": "GTBank", "bank_code": "058",
      "amount": 1000.0, "fee": 20.0, "vat": 0.0, "stamp_duty": 0.0, "total": 1020.0,
      "status": "completed",
      "transaction_id": "TRF26120509000012",
      "provider_reference": "PSB123",
      "provider_fee": 10.75
    }
  ]
}
```

`transaction_id` and `provider_reference` are `null` when the transfer was never created. To open the transfer itself, use `GET /staff/transactions/histories/{transaction_id}/`.

### 21.4 `GET groups/` (Export)

Paginated, newest first. Deleted groups are left out.

| Query | Meaning |
|---|---|
| `user` / `user_email` | Owner id / email contains |
| `scheduled` | `true`: has an active scheduled payment; `false`: has none |
| `search` | Group name contains |

```json
{
  "id": 12, "name": "Salaries", "created_at": "...",
  "user_id": 1203, "user_email": "payer@example.com", "user_name": "Bola Ade",
  "active_members": 3, "active_schedules": 2,
  "next_run_at": "2027-01-05T09:00:00+01:00",
  "run_count": 4, "last_run_at": "2026-12-05T09:00:02+01:00"
}
```

`next_run_at` is the soonest payment among the group's active schedules, or `null`.

### 21.5 `GET groups/{id}/`

The group, plus:

- `narration`;
- `members`: `id`, `alias`, `account_name`, `account_number`, `bank_name`, `bank_code`, `is_active`, `verified_at`, `created_at` (members have no amount);
- `schedules`: every scheduled payment of the group, active first, as in [21.6](#216-get-schedules-export), each with `recipients`;
- `recent_runs`: its 20 latest runs, as in [21.2](#212-get-runs-export).

### 21.6 `GET schedules/` (Export)

Scheduled payments across customers, soonest first (ended ones last). Schedules of deleted groups are left out.

| Query | Meaning |
|---|---|
| `status` | `active` \| `completed` \| `cancelled` |
| `type` | `one_time` \| `recurring` |
| `user` / `user_email` | Customer id / email contains |
| `group` | Group id |

```json
{
  "id": 7, "created_at": "2026-11-20T10:00:00+01:00",
  "status": "active", "schedule_type": "recurring", "frequency": "monthly",
  "start_at": "2026-11-25T09:00:00+01:00", "end_type": "after_count", "end_date": null, "max_occurrences": 6,
  "occurrences_run": 2, "next_run_at": "2027-01-25T09:00:00+01:00", "cancelled_at": null, "narration": "",
  "user_id": 1203, "user_email": "payer@example.com", "user_name": "Bola Ade",
  "group_id": 12, "group_name": "Salaries",
  "recipient_count": 3, "amount_total": 270000.0,
  "last_run_id": 90, "last_run_status": "failed",
  "last_run_failure_reason": "Insufficient balance. This payment needs ₦270,060.00 ..."
}
```

`recipient_count` and `amount_total` (each payment, before charges) count active recipients only. `last_run_*` are `null` until the first payment comes due.

### 21.7 `GET schedules/{id}/`

The schedule as above, plus `recipients` (`member_id`, `amount`, `alias`, `account_name`, `account_number`, `bank_name`, `is_active`) and `runs` (its 50 latest runs, as in [21.2](#212-get-runs-export)). **404** `"Schedule not found"`.
