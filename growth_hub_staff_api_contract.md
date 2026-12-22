# Growth Hub – staff console API contract

Base: `/staff/growth/`. Same auth, console header and envelope as the other staff
endpoints. Every write is recorded in the staff audit log; actions marked **reason**
require `{"reason": "..."}` (3+ characters).

## How it works (one paragraph)

Every 5 minutes a background job reads completed transactions (bank transfers, P2P,
bills, virtual-card creation/funding) and records each once. It also notices when one
is later failed, reversed or refunded. Those records drive referral qualification,
cashback campaigns, challenges, leaderboards and milestone badges. Rewards are created
within the campaign budget (the budget is locked while a reward is created, so it
can't be overspent), approved automatically or held for review, then credited to the
customer's reward balance (cashback wallet) with a unique reference. A reversal takes
back only what is still in the reward balance; the rest is recorded as `unrecovered`.
The main wallet is never touched.

## Permissions

| Area | Permission codenames (app `growth`) |
|---|---|
| Campaigns | `view_campaign`, `add_campaign`, `change_campaign`, `delete_campaign`, `approve_campaign` (approve, reject, cancel, finalise leaderboard) |
| Rewards | `view_reward`, `change_reward` (approve, reject, retry), `reverse_reward` |
| Referrals | `view_referral`, `change_referral` |
| Badges | `view_badge`, `add_badge`, `change_badge` (also award/revoke), `delete_badge` |
| Issues | `view_growthissue`, `change_growthissue` |
| Customers | `view_reward` (read), `change_growthprofile` (suspend/unsuspend) |
| Overview | `view_campaign` |

## Settings (Settings page, "Business Tiers & Limits")

| Key | Default | Meaning |
|---|---|---|
| `GROWTH_HUB_ENABLED` | true | Off stops all processing, rewards and new codes |
| `GROWTH_REFERRAL_APPLY_DAYS` | 7 | Days after sign-up a code can still be applied |
| `GROWTH_SELF_APPROVAL_LIMIT` | 0 | Budget up to which a creator may approve their own campaign (0 = never) |
| `GROWTH_REWARDS_PER_DAY_REVIEW` | 5 | Rewards in 24h after which a customer's next rewards need review (0 = off) |

---

## Campaigns – `campaigns/`

`GET campaigns/?kind=&status=&category=&search=&live=true&start_date=&end_date=` (paginated)
`GET campaigns/{id}/`
`POST campaigns/` – creates a **draft**
`PATCH campaigns/{id}/` – drafts freely (a campaign awaiting approval goes back to draft);
approved/paused campaigns may only change `description`, `terms`, `owner_department`,
`ends_at`, `budget`, `max_participants`. Budget can't go below what's already committed.
`DELETE campaigns/{id}/` – drafts with no rewards only.

Body:

```json
{
  "name": "Airtime Week", "objective": "Grow airtime usage", "description": "", "terms": "...",
  "kind": "cashback",                 // referral | cashback | challenge | leaderboard
  "category": "airtime",              // referral, transaction, airtime, data, bill_payment, onboarding,
                                      // reactivation, product_adoption, seasonal, engagement, loyalty
  "starts_at": "2026-12-22T00:00:00+01:00", "ends_at": "2026-12-29T00:00:00+01:00",
  "budget": "500000", "max_participants": null, "requires_opt_in": false,
  "auto_approve_rewards": true,       // false: every reward waits for staff approval
  "settlement_days": 2,               // hold before crediting (time to catch reversals)
  "owner_department": "Growth",
  "eligibility": { "min_tier": "tier1", "min_account_age_days": 0,
                   "new_customers_only": false, "dormant_days": null },
  "rules": { ... by kind ... }
}
```

`rules` by kind (validated; errors name the field, e.g. `rules.max_reward`):

- **referral** – `tiers` `[{"from":1,"to":5,"amount":200},{"from":6,"to":null,"amount":300}]`
  (contiguous; the last may be open-ended), `referee_reward`, `referee_min_tier` (tier1),
  `qualifying_categories` ([] = any), `min_transaction_amount`, `qualify_within_days` (30),
  `max_referrals_per_referrer`, `max_referrer_amount_per_month`, `max_referrer_rewards_per_day`.
  Only one referral programme should be live at a time; the earliest-started live one is used.
- **cashback** – `categories` (required), `min_amount`, `reward_type` (`fixed`|`percent`),
  `reward_value`, `max_reward` (**required for percent**), `min_reward`,
  `max_rewards_per_customer` (1), `max_amount_per_customer`, `first_time_only`.
- **challenge** – `metric` (`transactions`|`amount`|`distinct_categories`|`referrals`|
  `consecutive_months`), `target`, `categories`, `min_amount`, `period`
  (`campaign`|`daily`|`weekly`|`monthly`), `max_completions` (1), `reward_amount`,
  `badge_code` (at least one of the two).
- **leaderboard** – `metric` (`referrals`|`challenges_completed`|`transactions`; ranking by
  value alone is refused), `points` (referrals: `{"registered":1,"verified":2,"qualified":5}`;
  others `{"each":1}`), `categories`, `min_amount`, `challenge_campaign_ids`, `min_score`,
  `prizes` `[{"rank_from":1,"rank_to":1,"amount":5000,"badge_code":""}]` (required).

Transaction categories: `bank_transfer`, `p2p_transfer`, `airtime`, `data`, `electricity`,
`cable_tv`, `internet`, `betting`, `education`, `other_bill`, `card_funding`.

The budget must cover at least one reward (e.g. the sum of all leaderboard prizes).

### Workflow

| Action | From | To | Notes |
|---|---|---|---|
| `POST {id}/submit/` | draft | pending_approval | |
| `POST {id}/approve/` `{"note"}` | pending_approval | approved | 403 if you created it and budget > self-approval limit |
| `POST {id}/reject/` **reason** | pending_approval | draft | reason saved as `review_note` |
| `POST {id}/pause/` **reason** | approved | paused | nothing earned while paused |
| `POST {id}/resume/` | paused | approved | |
| `POST {id}/end/` **reason** | approved/paused | ended | `ends_at` set to now; earned rewards kept |
| `POST {id}/cancel/` **reason** `{"keep_pending_rewards": false}` | any but ended | cancelled | uncredited rewards rejected unless kept |

Campaigns past `ends_at` end automatically.

### Reporting and participants

`GET campaigns/{id}/report/`:

```json
{ "budget": 500000, "committed": 120400, "budget_left": 379600, "budget_used_pct": 24.08,
  "paid_total": 98000, "unrecovered_total": 0,
  "rewards_by_status": { "CREDITED": {"count": 490, "amount": 98000}, ... },
  "participants": 812, "disqualified": 3, "customers_rewarded": 470,
  "cost_per_rewarded_customer": 208.51, "flagged_rewards": 6,
  "referrals": { "by_status": {...}, "total": 0, "successful": 0, "conversion_pct": null,
                 "cost_per_successful": null },                    // referral programmes
  "completions": 0, "completion_rate_pct": null,                    // challenges
  "qualifying_transactions": 0, "qualifying_value": 0 }             // cashback
```

`GET campaigns/{id}/participants/?status=` (paginated)
`POST campaigns/{id}/disqualify/` **reason** `{"user_id": 123}` – uncredited rewards in the campaign are rejected
`POST campaigns/{id}/reinstate/` `{"user_id": 123}`

### Leaderboards

`GET campaigns/{id}/leaderboard/` – live standings (top 500, real names, with the prize each
rank would win) or, once finalised, the saved results with each winner's reward.
`POST campaigns/{id}/finalize/` – after `ends_at`. Saves the ranking and creates winner
rewards as **PENDING** (validate winners, then approve them in `rewards/`). Prize badges
are awarded at once. Can't be repeated.

Ties: earlier time reaching the score wins, then more qualifying events.

---

## Rewards – `rewards/`

`GET rewards/?status=&kind=&campaign_id=&user_id=&review_required=true&flagged=true&failed=true&search=REF&start_date=&end_date=` (paginated)

```json
{ "id": 21, "reference": "GRW261220D3F68A8BF2", "customer": {"id": 9, "name": "...", "phone_number": "..."},
  "campaign": 3, "campaign_name": "...", "kind": "referrer", "amount": 200.00, "status": "PENDING",
  "description": "...", "activity": 55, "referral": 7, "completion": null,
  "review_required": true, "risk_flags": ["shared_device"], "available_at": "...",
  "approved_by": null, "approved_at": null, "credited_at": null, "settlement_attempts": 0,
  "settlement_error": "", "reversed_at": null, "recovered_amount": 0, "unrecovered_amount": 0,
  "status_reason": "", "created_at": "...", "updated_at": "..." }
```

- `POST rewards/{id}/approve/` – PENDING → APPROVED; credited now, or at `available_at`.
- `POST rewards/{id}/reject/` **reason** – PENDING/APPROVED → REJECTED.
- `POST rewards/{id}/reverse/` **reason** (`reverse_reward`) – CREDITED → REVERSED. It takes
  back up to the reward balance. `recovered_amount`/`unrecovered_amount` show the split. An
  uncredited reward is rejected instead.
- `POST rewards/{id}/retry/` – credit an APPROVED, due reward whose crediting failed.

Staff can't act on their own rewards (staff aren't eligible anyway).

Risk flags: `shared_device`, `shared_ip` (referee signed up from a device/IP the referrer
used in the last 90 days), `many_rewards_today` (velocity). A referral where both accounts
have the same NIN is rejected outright (`same_identity`).

---

## Referrals – `referrals/`

`GET referrals/?status=&referrer_id=&referee_id=&campaign_id=&flagged=true&code=&start_date=&end_date=` (paginated)
`GET referrals/{id}/` – includes its `rewards`
`POST referrals/{id}/reject/` **reason** – rejects the referral and reverses/rejects its rewards

---

## Badges – `badges/`

`GET badges/` (with `holders` count), `GET/PATCH/DELETE badges/{id}/`, `POST badges/`

```json
{ "code": "referral-champion", "name": "Referral Champion", "description": "10 successful referrals",
  "recognition": "Referral Champion", "icon_url": "https://...", "benefits": "",
  "metric": "qualified_referrals",   // manual | successful_transactions | qualified_referrals |
                                     // challenges_completed | active_months
  "threshold": 10, "is_active": false, "sort_order": 4 }
```

Ten starter badges are installed **inactive**; review and switch them on. Automatic
badges are awarded when the metric reaches the threshold, and withdrawn if a reversal
takes the customer back below it. A badge that has been awarded can't be deleted;
deactivate it.

`GET badges/{id}/holders/?active=true` (paginated)
`POST badges/{id}/award/` `{"user_id": 123, "note": "..."}` – badge must be active
`POST badges/{id}/revoke/` **reason** `{"user_id": 123}`

---

## Issues – `issues/`

`GET issues/?status=&type=&user_id=&campaign_id=&start_date=&end_date=` (paginated), `GET issues/{id}/`
`PATCH issues/{id}/` `{"status": "in_review"|"resolved"|"rejected"|"open", "resolution": "..."}` –
resolution required to resolve/reject; the customer is notified.

---

## Customers – `customers/{user_id}/`

`GET customers/{id}/` – Growth Hub profile, referral code, who referred them, referral
stats, reward totals, badges, participation count, open issues.
`POST customers/{id}/suspend/` **reason** – suspends Growth Hub privileges: their code stops
working, they can't join or earn, and approved-but-uncredited rewards go back to review.
`POST customers/{id}/unsuspend/` **reason**

---

## Overview – `overview/?start_date=&end_date=`

Referral funnel (by status, KYC completion %, conversion %, cost per successful referral,
flagged), rewards by status and paid by kind, awaiting review, failed settlements,
unrecovered total, live campaigns with budget committed, campaigns awaiting approval,
challenges completed, participants, badges awarded, open issues, suspended customers.
