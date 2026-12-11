# Virtual Cards — Staff API Contract

Staff management of the virtual cards described in the README ("Virtual card API").
This covers cards, cardholders, card products, card pricing settings, and the
payments behind card creation, funding and withdrawal.

All responses use the standard envelope:
- Success: `{"message": str, "data": ...}`
- Error: `{"message": str, "errors": ...}`

Paginated lists return `data = {count, currentPage, totalPages, nextPage, previousPage, data: [...]}` and take `?page=`.

## Access

**Superadmin** can use every endpoint. **Admin users** need the permission shown on each endpoint, granted in Roles / Permissions. Anyone else gets `401` or `403`.

| Permission | Allows |
|---|---|
| `cards.view_card` | Overview, card list, card detail, card transactions |
| `cards.change_card` | Freeze, unfreeze, block, unblock |
| `cards.view_cardholder` | Cardholders |
| `cards.view_cardtype` | List card products, read card settings |
| `cards.add_cardtype` | Create card products |
| `cards.change_cardtype` | Edit card products, change card settings |
| `cards.delete_cardtype` | Delete card products |
| `cards.view_cardpayment` | List and read card payments |
| `cards.change_cardpayment` | Re-check a payment with the issuer, settle a stuck payment |

Every change is written to the staff audit log:
- `FREEZE_CARD`, `UNFREEZE_CARD`, `BLOCK_CARD`, `UNBLOCK_CARD`
- `CREATE_CARD_PRODUCT`, `UPDATE_CARD_PRODUCT`, `DELETE_CARD_PRODUCT`
- `UPDATE_CARD_SETTINGS`
- `REQUERY_CARD_PAYMENT`, `RESOLVE_CARD_PAYMENT`

### Live and test cards

Every list shows the cards for the mode this server issues in (`USE_LIVE_CARD`). Add `?livemode=true`, `?livemode=false` or `?livemode=all` to change that.

### Units

- **Card limits** are in minor units: `500000` means $5,000.00. Each object also has a `limit_display`.
- **Card product fees and top-ups** are in minor units, as stored (cents or kobo).
- **Payment amounts** are decimal strings in major units: `amount` is in the card currency, and `wallet_total` is in NGN.
- **Full card numbers are never returned**, only `masked_number`.

---

## Cards — `/staff/cards/`

### `GET /staff/cards/overview/` · `view_card`

```json
{
  "cards": {
    "total": 120, "active": 98, "frozen": 9, "blocked": 3, "deleted": 10,
    "by_currency": {"USD": 80, "NGN": 30}
  },
  "cardholders": 104,
  "payments": {
    "processing": 2,
    "processing_over_30_minutes": 1,
    "failed_last_30_days": 4,
    "succeeded_last_30_days": {
      "create": {"count": 25, "wallet_ngn": "200000.00"},
      "fund": {"count": 60, "wallet_ngn": "4500000.00"},
      "unload": {"count": 12, "wallet_ngn": "300000.00"}
    }
  },
  "products_active": 3
}
```

### `GET /staff/cards/` · `view_card`

| Query | Meaning |
|---|---|
| `search` | Customer name, email or phone, last 4 digits, card id, or alias |
| `currency` | `USD` or `NGN` |
| `state` | `active`, `frozen`, `blocked`, `deleted`, or `inactive` |
| `user` | Customer id |
| `livemode` | See "Live and test cards" |

Each row looks like this:

```json
{
  "card_id": "card_abc", "alias": "Shopping",
  "user": {"id": 42, "name": "Ada Obi", "email": "ada@example.com", "phone_number": "+2348030000000"},
  "masked_number": "**** **** **** 4242", "brand": "Mastercard", "card_type": "virtual",
  "currency": "USD", "limit": 500000, "limit_display": "$5,000.00",
  "state": "active", "is_frozen": false, "blocked_due_to_fraud": false,
  "blocked_for_multiple_failures": false, "balance": "12.50",
  "livemode": true, "created_at": "2026-12-01T10:00:00Z"
}
```

### `GET /staff/cards/{card_id}/` · `view_card`

Returns the row above, plus these fields:
- `expiry`
- `cardholder`: `{cardholder_id, kyc_status, is_active}`
- `fraud_reason`, `failure_count`, `delete_reason`
- `billing_address`, `appearance`
- `available_balance`, `book_balance`, `updated_at`
- `recent_payments`: the last 10 payments

Add `?live=true` to also read the balance from the issuer. The result goes in `issuer_balance`. If the issuer can't be reached, you get `{"error": "..."}` there.

### `GET /staff/cards/{card_id}/transactions/` · `view_card`

Paginated history from issuer webhooks. Filter with `?type=` set to `DEBIT`, `CREDIT`, `FEE`, `REFUND`, `REVERSAL`, `UNLOAD` or `DECLINED`.

### Changing a card's status · `change_card`

All four actions take a JSON body `{"reason": "..."}`. The reason is required (`400` without it).

| Endpoint | Effect |
|---|---|
| `POST /staff/cards/{card_id}/freeze/` | Freezes the card at the issuer. The customer can unfreeze it in the app. |
| `POST /staff/cards/{card_id}/unfreeze/` | Unfreezes the card at the issuer. `409` if the card is blocked: unblock it first. |
| `POST /staff/cards/{card_id}/block/` | Freezes the card at the issuer and marks it blocked (`fraud_reason` = the reason). The customer can't unfreeze it. |
| `POST /staff/cards/{card_id}/unblock/` | Clears the block and the failure counter. The card stays frozen until it is unfrozen. |

Freeze and unfreeze also notify the customer by push notification.

Errors:
- `409`: the card is deleted.
- `502`: the issuer refused or couldn't be reached. Nothing changed.

### Card pricing settings · `GET` needs `view_cardtype` · `PATCH` needs `change_cardtype`

`GET /staff/cards/settings/` returns one row per setting:

```json
[
  {
    "key": "CARD_USD_TO_NGN_RATE", "value": "1600", "default": "1600", "overridden": false,
    "help": "USD-to-NGN rate used to convert card funding/spend amounts.",
    "rule": "A number of 0 or more, e.g. 3.7"
  }
]
```

The settings:
- **Exchange rate:** `CARD_USD_TO_NGN_RATE`
- **Offered limits:** `CARD_USD_LIMITS`, `CARD_NGN_LIMITS`. A product is only offered to customers if its limit is in this list.
- **Creation fees and top-ups:** `CARD_{USD|NGN}_CREATION_FEE`, `CARD_{USD|NGN}_SUBSEQUENT_CREATION_FEE`, `CARD_{USD|NGN}_INITIAL_TOPUP_AMOUNT`
- **Other:** `CARD_UNFREEZE_FEE_NGN`, `MAX_CARDS_PER_USER`, `MAX_FAILURES_FOR_BLOCK`, `MAX_FAILURES_FOR_DELETE`
- **Fee rules:** `CARD_{USD|NGN}_{DEPOSIT|WITHDRAWAL|TRANSACTION|FAILED_TRANSACTION}_FEE_MODE`, which is `fixed` or `percent`. The matching `..._FEE_VALUE` is an amount in the card currency (for `fixed`) or a percentage (for `percent`). When these aren't set, the card product's own fee fields apply.

`PATCH /staff/cards/settings/` changes several settings at once. Send `null` for a key to reset it to its default.

```json
{
  "values": {
    "CARD_USD_TO_NGN_RATE": "1550",
    "CARD_USD_DEPOSIT_FEE_MODE": "percent",
    "CARD_USD_DEPOSIT_FEE_VALUE": "1.5",
    "CARD_NGN_WITHDRAWAL_FEE_MODE": null
  }
}
```

All values are checked before any is saved:
- If any value is invalid, nothing is saved. You get `400` with `errors` keyed by setting.
- Keys that aren't card settings are rejected.
- Changes take effect on the next request.

---

## Cardholders — `/staff/cards/cardholders/` · `view_cardholder`

- **`GET /staff/cards/cardholders/`** takes `search` (name, email or phone), `kyc_status` and `livemode`. Each row has `cardholder_id`, `user`, `kyc_status`, `is_active`, `verification_error`, `livemode`, `card_count` and `created_at`.
- **`GET /staff/cards/cardholders/{cardholder_id}/`** returns the same fields plus `cards`.

---

## Card products — `/staff/cards/products/`

These are the products customers choose from in `GET /api/cards/options/`.

| Endpoint | Permission |
|---|---|
| `GET /staff/cards/products/?currency=&is_active=true\|false` | `view_cardtype` |
| `GET /staff/cards/products/{id}/` | `view_cardtype` |
| `POST /staff/cards/products/` | `add_cardtype` |
| `PATCH` or `PUT /staff/cards/products/{id}/` | `change_cardtype` |
| `DELETE /staff/cards/products/{id}/` | `delete_cardtype` |

```json
{
  "name": "USD Virtual Mastercard", "key": "virtual-usd-500000",
  "currency": "USD", "card_limit": 500000,
  "creation_fee": "500", "subsequent_creation_fee": "500", "initial_topup_amount": "500",
  "issuer": "Bridgecard", "type": "virtual", "is_active": true
}
```

Rules:
- `currency` must be `USD` or `NGN`.
- `key` is required and must be unique.
- Only one active product is allowed per currency and limit.
- Amounts can't be negative.

The response also includes these fields:
- `limit_display`
- `offered`: whether customers see the product. It must be active, and its limit must be in `CARD_{currency}_LIMITS`.

`DELETE` returns `409 {"cards_in_use": n}` while customers hold cards on that currency and limit. Deactivate the product instead with `PATCH {"is_active": false}`.

> The production `cards_cardtype` table is currently empty. Create the products here: USD $5,000 (`500000`), USD $10,000 (`1000000`) and NGN ₦1,000,000 (`100000000`). The README's defaults are a $5 creation fee and $5 initial top-up for USD, and no fee for NGN.

---

## Card payments — `/staff/cards/payments/`

Every card creation, funding (`fund`) and withdrawal (`unload`) is a payment. If the issuer's answer is unclear, the payment stays `processing` until it is reconciled.

### `GET /staff/cards/payments/` · `view_cardpayment`

| Query | Meaning |
|---|---|
| `kind` | `create`, `fund`, or `unload` |
| `status` | `processing`, `succeeded`, or `failed` |
| `user` | Customer id |
| `card` | Card id |
| `search` | Reference, customer email or phone |
| `older_than` | Minutes. `?status=processing&older_than=30` lists stuck payments |
| `livemode` | See "Live and test cards" |

```json
{
  "reference": "9f2c…", "kind": "fund", "status": "processing",
  "user": {"id": 42, "name": "Ada Obi", "email": "ada@example.com", "phone_number": "+2348030000000"},
  "card_id": "card_abc", "amount": "5.00", "card_currency": "USD",
  "fee": "0.00", "exchange_rate": "1600",
  "wallet_total": "8000.00", "wallet_direction": "debit",
  "provider_reference": "bc_tx_123", "livemode": true,
  "created_at": "2026-12-11T09:00:00Z"
}
```

### `GET /staff/cards/payments/{reference}/` · `view_cardpayment`

Returns the row above plus the full `quote`.

### `POST /staff/cards/payments/{reference}/requery/` · `change_cardpayment`

Asks the issuer about the payment. It doesn't change anything.

- **Funding or withdrawal:** `issuer.transaction_status` holds the issuer's status.
- **Card creation:** the response says whether the issuer knows the card id it returned. If it never returned one, there's a note saying so.

### `POST /staff/cards/payments/{reference}/resolve/` · `change_cardpayment`

Settles a payment that is still `processing`. Only use this once the issuer's outcome is certain.

```json
{
  "outcome": "failed",
  "confirm": "<the payment reference>",
  "reason": "Issuer confirmed the funding failed",
  "provider_card_id": "card_abc"
}
```

`provider_card_id` is only needed when a creation is marked succeeded. If it's omitted, the id the issuer returned is used.

| Outcome | Kind | Effect on the wallet |
|---|---|---|
| `failed` | `create`, `fund` | NGN wallet refunded (`wallet_total`) |
| `failed` | `unload` | No change (nothing was credited) |
| `succeeded` | `unload` | NGN wallet credited (`wallet_total`) |
| `succeeded` | `create` | Card record created and activated, customer notified |
| `succeeded` | `fund` | No change (already debited) |

Errors:
- `400`: wrong `confirm`, or missing `outcome` or `reason`.
- `400`: `provider_card_id` is missing when marking a creation as succeeded.
- `409`: the payment is already settled. A payment can only be settled once, so a wallet is never refunded or credited twice.
