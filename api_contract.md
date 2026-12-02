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
7. [Finance audit: reports](#7-finance-audit-reports)
8. [Finance audit: bills by biller type](#8-finance-audit-bills-by-biller-type)
9. [Finance audit: Interswitch](#9-finance-audit-interswitch)
10. [Finance audit: 9PSB live data](#10-finance-audit-9psb-live-data)
11. [Finance audit: wallet credit and debit](#11-finance-audit-wallet-credit-and-debit)
12. [Finance audit: journal, settlements, exceptions, fee schedules](#12-finance-audit-journal-settlements-exceptions-fee-schedules)
13. [Banks](#13-banks)
14. [Audit logs](#14-audit-logs)
15. [Configuration](#15-configuration)
16. [Providers](#16-providers)
17. [Other staff endpoints](#17-other-staff-endpoints)
18. [Enumerations](#18-enumerations)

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

## 7. Finance audit: reports

Base: `/staff/finance-audit/`. Every finance audit endpoint requires:

- **Reads:** `finance_audit.view_financial_audit` (or `manage_financial_audit`);
- **Writes:** `finance_audit.manage_financial_audit`, except the wallet adjustments in [§11](#11-finance-audit-wallet-credit-and-debit).

Superadmins can always call them. For how the figures are calculated, see [finance_audit/README.md](../finance_audit/README.md).

### `GET reports/summary/` (Export)

| Query | Meaning |
|---|---|
| `from`, `to` | Date range |
| `provider` | `9psb` \| `flutterwave` \| `interswitch` |
| `channel` | See [§14](#18-enumerations) |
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

In each row, `category` is the biller type. The rates are percentages of `total_spent`:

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

Covers card top-ups processed through Interswitch.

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

These endpoints are unchanged apart from two additions to the journal: the `category` and `biller` fields, and the `category` filter.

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
| Amounts | `gross_amount`, `customer_fee`, `provider_cost`, `provider_cost_source`, `scheduled_cost`, `provider_commission`, `stamp_duty`, `vat`, `cashback_cost`, `agent_commission`, `net_profit` |
| State | `status`, `settlement_status`, `settled_amount`, `settled_at` |
| Time | `occurred_at`, `completed_at`, `created_at`, `updated_at` |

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

## 17. Other staff endpoints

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

## 18. Enumerations

| Name | Values |
|---|---|
| Provider | `9psb`, `flutterwave`, `interswitch` |
| Channel | `interbank_transfer`, `p2p`, `va_inflow`, `wallet_inflow`, `bill_airtime`, `bill_data`, `bill_other`, `card_topup_local`, `card_topup_intl`, `refund`, `manual_adjustment` |
| Direction | `inflow`, `outflow`, `internal` |
| Entry status | `pending`, `completed`, `reversed`, `failed` |
| Settlement status | `unsettled`, `settled`, `mismatch`, `not_applicable` |
| Cost source | `settlement`, `response`, `schedule`, `unknown` |
| Exception type | `missing_internal`, `missing_provider`, `amount_mismatch`, `fee_mismatch`, `stuck_pending`, `balance_variance` |
| Exception status | `open`, `resolved`, `ignored` |
| Adjustment type | `credit`, `debit` |
| Adjustment status | `pending`, `processing`, `completed`, `failed`, `unknown` |
| Admin profile role | `CTO`, `COO`, `CFO`, `CMO` |
| Department | `technology`, `operations`, `finance`, `marketing` |
