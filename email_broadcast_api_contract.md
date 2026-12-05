# Email broadcasts: API contract

For the dashboard (Next.js). Staff design an email in an email builder, preview it, send themselves a test, then send it to every customer.

- Base path: `/staff/broadcasts/`
- Auth: staff JWT, `Authorization: Bearer <access_token>`
- Responses use the usual envelope: `{"message": "...", "data": ...}`. Errors add `"errors"`.
- Lists use the usual pagination: `{count, currentPage, totalPages, nextPage, previousPage, data}`. Query: `page`, `page_size`.

## 1. How it fits together

1. Use any email builder that exports **finished HTML**. [Unlayer](https://github.com/unlayer/react-email-editor) (`react-email-editor`) is a good fit: its `exportHtml` returns both `html` and `design`.
2. Save both: `html` is what gets sent, and `design` is the builder's own JSON, so the email can be reopened in the editor. The server stores `design` as-is and never reads it.
3. Upload images through `POST /staff/broadcasts/images/` and use the returned URL in the builder.
4. Preview with `POST /staff/broadcasts/preview/`. The server returns the **exact** HTML customers will get: cleaned, with the unsubscribe footer, and filled in with your details.
5. Send a test to yourself, then send.
6. Follow it: progress and sending speed while it goes out, then delivery, bounces, opens, clicks and unsubscribes ([§6](#6-tracking-and-insight)).

### What the server does to the HTML

Email clients block anything that runs code, so the server cleans every email before preview and send. These are removed:

- `<script>`, `<iframe>`, `<object>`, `<embed>`, `<svg>`, and forms (`<form>`, `<input>`, `<button>`; text inside buttons is kept);
- event handlers (`onclick`, `onload`, …);
- links that aren't `https:`, `http:`, `mailto:` or `tel:`;
- images that aren't `https:`;
- CSS that runs code or loads other files (`expression()`, `javascript:`, `@import`, non-https `url()`);
- HTML comments, including Outlook-only `<!--[if mso]>` blocks.

The preview lists everything that was removed in `warnings`, so show them to the person designing the email.

Kept: tables, text, headings, lists, links, images, inline `style`, `class`, `<style>` blocks (including `@media` for mobile), and classic attributes such as `width`, `align`, `bgcolor`.

### Placeholders

Write these anywhere in the text or in a link; each recipient gets their own value.

| Placeholder | Value |
|---|---|
| `{{name}}` | Full name, e.g. `Ada Obi` (`there` when unknown) |
| `{{first_name}}` | First name, e.g. `Ada` |
| `{{email}}` | Their email address |
| `{{unsubscribe_url}}` | Their personal link to the web app's unsubscribe page ([§5](#5-unsubscribe-page-web-app)), e.g. `https://console.eldoradosp.com/unsubscribe?token=eyJ1Ijo…` |

If the design has no `{{unsubscribe_url}}`, the server adds a small footer with an unsubscribe link. Each email also carries the headers Gmail and Yahoo require for their own "Unsubscribe" button.

## 2. Permissions

| Permission | Allows |
|---|---|
| `misc.view_broadcast` | List, read, preview a saved broadcast, recipients, stats, timeline, summary |
| `misc.add_broadcast` | Create, preview unsaved HTML, upload images |
| `misc.change_broadcast` | Edit a draft, send a test |
| `misc.delete_broadcast` | Delete a draft |
| `misc.send_broadcast` | Send, cancel, retry failed emails |

Without the permission: `403`.

## 3. Statuses

| `status` | Meaning |
|---|---|
| `draft` | Being designed. Can be edited, tested, deleted, sent |
| `sending` | Going out. Can be cancelled. `sent_count` / `failed_count` grow as it goes |
| `sent` | Finished |
| `cancelled` | Stopped. Emails already sent stay sent |

Retrying failed emails ([4.11](#411-retry-failed-emails)) puts a `sent` broadcast back to `sending` until they're done.

Only a draft can be edited or deleted. A broadcast is sent once.

## 4. Endpoints

### 4.1 Create a draft

`POST /staff/broadcasts/`

```json
{
  "subject": "December offers",
  "preheader": "2% back on every bill this month",
  "html": "<!DOCTYPE html><html>…exported by the builder…</html>",
  "design": { "counters": {}, "body": { "rows": [] } }
}
```

| Field | Required | Notes |
|---|---|---|
| `subject` | yes | Up to 200 characters. Line breaks are turned into spaces |
| `preheader` | no | Inbox preview text shown beside the subject; up to 255 characters |
| `html` | no while drafting | The builder's HTML; at most 512 KB |
| `design` | no | The builder's JSON, any shape |

**201** `"Broadcast saved"`: the broadcast, as in [4.3](#43-read-one).

### 4.2 List

`GET /staff/broadcasts/?status=draft&search=december`

**200** `"Broadcasts"`, paginated. Items don't include `html` or `design`:

```json
{
  "id": 7,
  "subject": "December offers",
  "preheader": "2% back on every bill this month",
  "status": "sending",
  "total_recipients": 18250,
  "sent_count": 4200,
  "failed_count": 3,
  "created_by": { "id": 12, "name": "Ada Obi", "email": "ada@eldoradosp.com" },
  "sent_by": { "id": 12, "name": "Ada Obi", "email": "ada@eldoradosp.com" },
  "created_at": "2026-12-04T09:00:00+01:00",
  "updated_at": "2026-12-04T10:02:11+01:00",
  "send_started_at": "2026-12-04T10:00:00+01:00",
  "finished_at": null,
  "cancelled_at": null
}
```

Use these counts for a progress bar in the list. For the broadcast's own page, use [stats](#61-stats).

### 4.3 Read one

`GET /staff/broadcasts/{id}/`

**200** `"Broadcast"`: the list fields plus `html` and `design`. Pass `design` to the builder's `loadDesign` to keep editing.

### 4.4 Edit a draft

`PATCH /staff/broadcasts/{id}/`: any of `subject`, `preheader`, `html`, `design`.

**200** `"Broadcast saved"`. **409** `Only a draft can be edited`.

Saving on every builder change is fine. A debounce of a second or two is enough.

### 4.5 Delete a draft

`DELETE /staff/broadcasts/{id}/`: **200** `"Broadcast deleted"`. **409** `Only a draft can be deleted`.

### 4.6 Preview unsaved HTML

`POST /staff/broadcasts/preview/`

```json
{ "subject": "December offers", "preheader": "2% back…", "html": "<!DOCTYPE html>…" }
```

**200** `"Preview"`

```json
{
  "subject": "December offers",
  "html": "<!DOCTYPE html><html lang=\"en\">…cleaned, filled in with your details…</html>",
  "text": "Hi Ada, …",
  "size_bytes": 48211,
  "warnings": [
    "Removed content email clients don't allow: <script>.",
    "1 image(s) have no alt text. Many inboxes block images until the reader allows them, so add a short description."
  ],
  "placeholders": ["{{name}}", "{{first_name}}", "{{email}}", "{{unsubscribe_url}}"]
}
```

- Show `html` in a sandboxed iframe: `<iframe sandbox="" srcDoc={html} />`. Keep `sandbox` empty (no `allow-scripts`). Offer a 600 px "desktop" and a 375 px "mobile" width.
- `text` is the plain-text version sent alongside the HTML.
- Show `warnings` next to the preview. They don't block sending.
- Possible warnings: removed content, removed script handlers, non-https links or images, removed Outlook code, images without alt text, unknown placeholders, an email over Gmail's 102 KB limit (Gmail hides the rest behind "View entire message"), and an empty email.

`GET /staff/broadcasts/{id}/preview/` previews a saved broadcast in the same shape. For a broadcast already sent, it is exactly what went out.

### 4.7 Upload an image

`POST /staff/broadcasts/images/`, `multipart/form-data`, field `image`.

**201** `"Image uploaded"`

```json
{ "url": "https://…/media/email-assets/3f9c…e1.png", "width": 1200, "height": 400, "size": 184220 }
```

- PNG, JPEG, GIF or WebP; at most 5 MB.
- **400** `That file isn't an image we can use. Upload a PNG, JPEG, GIF or WebP.` or `Images can be at most 5 MB.`
- **502** when storage fails; try again.

With Unlayer, plug it in as the image upload callback:

```js
editor.registerCallback("image", async (file, done) => {
  const form = new FormData();
  form.append("image", file.attachments[0]);
  const res = await fetch(`${API}/staff/broadcasts/images/`, {
    method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form,
  });
  const body = await res.json();
  if (!res.ok) return alert(body.message);
  done({ progress: 100, url: body.data.url });
});
```

Keep images light: a 1200 × 400 banner under 200 KB. Images make up most of an email's size.

### 4.8 Send a test

`POST /staff/broadcasts/{id}/test/`

```json
{ "emails": ["ada@eldoradosp.com"] }
```

`emails` is optional (default: your own address); 1 to 5 addresses. The subject is prefixed with `[TEST]`, and placeholders use your details.

**200** `"Test email sent"`: `{"results": [{"email": "ada@eldoradosp.com", "sent": true}]}`

**400** for invalid addresses or more than 5. **502** when no test email could be sent; `errors.results` has the reason per address.

### 4.9 Send

`POST /staff/broadcasts/{id}/send/`

```json
{ "confirm_subject": "December offers" }
```

This goes to every active customer who hasn't unsubscribed, so the person sending must type the subject exactly. Show a confirmation dialog with a text box.

**202** `"Broadcast is being sent"`: the broadcast with `status: "sending"`.

| Status | `message` |
|---|---|
| 400 | `Type the broadcast's subject in confirm_subject to send it` |
| 400 | `The email has no content yet` |
| 409 | `This broadcast is already sending` (or `sent`, `cancelled`). A broadcast is only ever sent once |

Emails go out at about 10 per second; 18,000 customers take about 30 minutes. The email is frozen when you press send: later edits are impossible, and a later change to the cleaning rules doesn't affect it.

### 4.10 Cancel

`POST /staff/broadcasts/{id}/cancel/`: **200** `"Broadcast cancelled"`. **409** unless it is `sending`.

Emails not yet sent are marked `skipped`.

### 4.11 Retry failed emails

`POST /staff/broadcasts/{id}/retry-failed/`

Sends again to the recipients whose email failed (for example when SES throttled us). The broadcast goes back to `sending` until they're done.

**200** `"Retrying 3 failed email(s)"`: `{"retried": 3}`. **400** `No failed emails to retry`. **409** unless the broadcast is `sent` or `sending`.

Bounces are not retried: a bounced email reached the recipient's mail server, which refused it.

### 4.12 Recipients

`GET /staff/broadcasts/{id}/recipients/?status=sent&delivery=opened&search=ada`

| Query | Values |
|---|---|
| `status` | `pending`, `sent`, `failed`, `skipped` |
| `delivery` | `delivered`, `opened`, `clicked`, `bounced`, `complained`, `delayed`, `rejected`, `no_report` |
| `search` | Part of an email address |

**200** `"Broadcast recipients"`, paginated:

```json
{
  "id": 1,
  "email": "ada@example.com",
  "name": "Ada Obi",
  "status": "sent",
  "error": "",
  "sent_at": "2026-12-04T10:00:03+01:00",
  "delivery_status": "delivered",
  "delivered_at": "2026-12-04T10:00:05+01:00",
  "bounce_type": "",
  "bounced_at": null,
  "complained_at": null,
  "opened_at": "2026-12-04T10:12:40+01:00",
  "open_count": 3,
  "clicked_at": "2026-12-04T10:13:02+01:00",
  "click_count": 1,
  "last_event_at": "2026-12-04T10:13:03+01:00"
}
```

- `status` is about **sending**: `sent` means Amazon SES accepted the email; `failed` means SES refused it (`error` says why); `skipped` means unsubscribed after sending began, or cancelled.
- `delivery_status` is what happened **after** SES accepted it. It is empty until a report arrives (see [§6](#6-tracking-and-insight)):

| `delivery_status` | Meaning |
|---|---|
| `delivered` | The recipient's mail server accepted it. It may still be in spam; that isn't reported |
| `delayed` | The recipient's server is slow or busy; SES keeps retrying |
| `bounced` | Refused. `bounce_type` `permanent`: the address doesn't exist, and the customer is taken off broadcasts. `transient`: e.g. mailbox full. `error` has the server's reason |
| `complained` | The customer marked it as spam, and is taken off broadcasts |
| `rejected` | SES refused to send it (e.g. it detected a virus) |

## 5. Unsubscribe page (web app)

Every broadcast links to the web app's unsubscribe page, with the customer's personal token:

```
https://console.eldoradosp.com/unsubscribe?token=eyJ1IjoxMjMsImIiOjd9:1vR3xY:Qm9...
```

The link comes from `{{unsubscribe_url}}`, or the footer the server adds. Build this page in the web app. It must be **public**: no login, since customers open it from their inbox. The address is set on the backend (`BROADCAST_UNSUBSCRIBE_URL`), so tell the backend team if the route changes.

### 5.1 What the page does

1. Read `token` from the query string. If it's missing, show "This link isn't valid".
2. `GET /misc/email/unsubscribe/?token=…` to show who is unsubscribing and their current state.
3. Show an **Unsubscribe** button. Don't unsubscribe when the page loads: mail scanners and link previews open links automatically, and would unsubscribe people who never clicked.
4. On click: `POST /misc/email/unsubscribe/` with `{"token": "…"}`.
5. Then show "You're unsubscribed", with a **Subscribe again** button: `DELETE /misc/email/unsubscribe/` with `{"token": "…"}`.

Tell the customer that account emails (receipts, security codes) still come.

```tsx
// app/unsubscribe/page.tsx (sketch)
const API = process.env.NEXT_PUBLIC_API_URL; // e.g. https://finance.eldoradosp.com

async function call(method: "GET" | "POST" | "DELETE", token: string) {
  const res = await fetch(
    method === "GET" ? `${API}/misc/email/unsubscribe/?token=${encodeURIComponent(token)}` : `${API}/misc/email/unsubscribe/`,
    { method, headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify({ token }) },
  );
  const body = await res.json();
  if (!res.ok) throw new Error(body.message);
  return body.data as { email: string; subscribed: boolean; unsubscribed_at: string | null };
}
```

No `Authorization` header: the token is the credential. Pass it as it came, URL-encoded in the query string and unchanged in the JSON body.

### 5.2 Read the state

`GET /misc/email/unsubscribe/?token=<token>`

**200** `"Subscription"`

```json
{ "email": "a***@example.com", "subscribed": true, "unsubscribed_at": null }
```

`email` is masked on purpose; it lets the customer see which address this is about.

### 5.3 Unsubscribe

`POST /misc/email/unsubscribe/`

```json
{ "token": "eyJ1IjoxMjMsImIiOjd9:1vR3xY:Qm9..." }
```

**200** `"You're unsubscribed"`

```json
{ "email": "a***@example.com", "subscribed": false, "unsubscribed_at": "2026-12-05T09:14:02+01:00" }
```

Calling it again is fine and returns the same.

### 5.4 Subscribe again

`DELETE /misc/email/unsubscribe/` with the same body.

**200** `"You're subscribed again"`: `{"email": "a***@example.com", "subscribed": true, "unsubscribed_at": null}`

### 5.5 Errors

**404** for every endpoint when the token is missing, altered or not ours:

```json
{ "message": "This unsubscribe link isn't valid. Use the link in the latest email we sent you.", "errors": "Bad request" }
```

Show `message` as it is.

Tokens don't expire, so a link in an old email keeps working.

### 5.6 The inbox's own Unsubscribe button

Gmail, Yahoo and Apple Mail show their own "Unsubscribe" button next to the sender. That button posts straight to the API (`POST /misc/email/unsubscribe/{token}/`, set in the email's `List-Unsubscribe` header) and never opens the web app. There's nothing to build for it. If someone opens that address in a browser, they're redirected to the web app's page.

### 5.7 Other ways people leave the list

- An address that doesn't exist (hard bounce) is taken off automatically.
- A customer who marks a broadcast as spam is taken off automatically.
- Staff can see everyone who unsubscribed in Django admin under **Broadcast opt outs**; deleting a row resubscribes that customer.
- Counts by source are in the summary ([§6.3](#63-summary-across-broadcasts)): `link` is this page, `one_click` is the inbox button.

## 6. Tracking and insight

### What can be known

| Question | Field | Needs SES events |
|---|---|---|
| Was it sent? | `status`, `sent_at` | no |
| Did it arrive? | `delivery_status` `delivered` / `bounced` / `delayed` | yes |
| Did they open it? | `opened_at`, `open_count` | yes (open tracking) |
| Did they click? | `clicked_at`, `click_count`, top links | yes (click tracking) |
| Did they unsubscribe? | unsubscribe counts | no |

SES events are turned on by the backend team (`SES_CONFIGURATION_SET`, `SES_EVENTS_TOPIC_ARN`). `events_enabled` in the stats tells you whether they're on. When it's `false`, hide the delivery and engagement figures rather than showing zeros.

Things to keep in mind when showing the numbers:

- **Opens are approximate.** An open is counted when the email's images load. Apple Mail loads them for every email, so some opens are not real. Other inboxes block images, so some real opens are missed. Clicks are reliable.
- **Reports arrive over time.** Delivery reports usually arrive within seconds or minutes. Opens and clicks keep coming for days.
- **"Delivered" doesn't mean the inbox.** The email may still have landed in spam; mail servers don't report that.
- **The health figures:** keep the bounce rate under 5% and the complaint rate under 0.1%. Above these, AWS may pause sending for the whole account, receipts and OTPs included. Show a warning when either is close.

### 6.1 Stats

`GET /staff/broadcasts/{id}/stats/`

Poll every 5 seconds while `status` is `sending`. After that, it's enough to fetch it when the page opens.

**200** `"Broadcast stats"`

```json
{
  "status": "sending",
  "events_enabled": true,
  "recipients": { "total": 18250, "pending": 9050, "sent": 9180, "failed": 20, "skipped": 0 },
  "progress": { "processed": 9200, "percent": 50.4, "preparing_recipients": false },
  "speed": {
    "configured_per_second": 10.0,
    "last_minute": 598,
    "per_minute_last_5_minutes": 600.0,
    "average_per_minute": 596.3,
    "eta_seconds": 905,
    "started_at": "2026-12-04T10:00:00+01:00",
    "first_sent_at": "2026-12-04T10:00:04+01:00",
    "last_sent_at": "2026-12-04T10:15:22+01:00",
    "finished_at": null,
    "duration_seconds": 925
  },
  "stuck": {
    "stalled": false,
    "last_activity_at": "2026-12-04T10:15:22+01:00",
    "stalled_for_seconds": 0,
    "pending": 0,
    "failed": 20,
    "delayed": 4,
    "no_delivery_report": 12
  },
  "delivery": { "delivered": 9010, "bounced": 61, "hard_bounced": 55, "soft_bounced": 6, "complained": 2, "rejected": 0, "delayed": 4 },
  "engagement": { "opened": 2950, "clicked": 410, "opens": 4720, "clicks": 530, "unsubscribed": 14 },
  "rates": {
    "delivery_rate": 98.1,
    "bounce_rate": 0.7,
    "complaint_rate": 0.0,
    "open_rate": 32.7,
    "click_rate": 4.6,
    "click_to_open_rate": 13.9,
    "unsubscribe_rate": 0.2,
    "failure_rate": 0.2
  },
  "top_errors": [{ "error": "Maximum sending rate exceeded.", "count": 20 }],
  "top_links": [{ "link": "https://eldoradosp.com/promo", "clicks": 480, "unique_clicks": 395 }]
}
```

**`recipients` and `progress`**
- `progress.percent` is `processed` (sent + failed + skipped) out of `total`.
- While `preparing_recipients` is `true`, the server is still building the recipient list; show "Preparing…".

**`speed`**
- `configured_per_second` is the target rate.
- `last_minute` is the number of emails sent in the last 60 seconds.
- `per_minute_last_5_minutes` is the current speed.
- `average_per_minute` is the speed over the whole send.
- `eta_seconds` is the estimated time left at the current speed; `null` when nothing is left.

**`stuck`**: what needs attention.
- `stalled: true`: the broadcast is `sending` but nothing has gone out for over 10 minutes. The server restarts stalled broadcasts every 5 minutes. Show "Sending paused, resuming automatically", with `stalled_for_seconds`. `pending` is how many emails are waiting.
- `failed`: SES refused these emails. See `top_errors`, and offer [retry](#411-retry-failed-emails).
- `delayed`: recipients' servers are slow; SES keeps retrying for up to a few hours.
- `no_delivery_report`: emails accepted over 30 minutes ago with no report yet. A few is normal. `null` when SES events are off.

**`rates`** are percentages, or `null` when there's nothing to divide by.

| Rate | Formula |
|---|---|
| `delivery_rate`, `bounce_rate` | Out of `sent` |
| `open_rate`, `click_rate`, `complaint_rate`, `unsubscribe_rate` | Out of `delivered` |
| `click_to_open_rate` | `clicked` out of `opened` |
| `failure_rate` | `failed` out of `sent` + `failed` |

**`engagement`**: `opened` and `clicked` count people; `opens` and `clicks` count every open and every click.

### 6.2 Timeline

`GET /staff/broadcasts/{id}/timeline/?interval=minute`

Emails sent, and first opens and first clicks, per minute or hour, for a chart. `interval` is `minute` or `hour`. Without it, `minute` is used for a send of up to 3 hours, `hour` otherwise.

**200** `"Broadcast timeline"`

```json
{
  "interval": "minute",
  "points": [
    { "at": "2026-12-04T10:00:00+01:00", "sent": 596, "opened": 12, "clicked": 1 },
    { "at": "2026-12-04T10:01:00+01:00", "sent": 600, "opened": 40, "clicked": 5 }
  ],
  "truncated": false
}
```

Minutes with no activity are left out; fill them with zeros on the chart. At most 240 points are returned (`truncated: true` when there were more); switch to `hour`.

### 6.3 Summary across broadcasts

`GET /staff/broadcasts/summary/?days=30`

For the broadcasts landing page. `days` is 1 to 365.

**200** `"Broadcast summary"`

```json
{
  "days": 30,
  "broadcasts": { "sent": 4, "sending": 0, "cancelled": 0, "drafts": 2 },
  "emails": {
    "sent": 72400, "delivered": 71100, "bounced": 410, "complained": 9, "opened": 22800, "clicked": 3100,
    "delivery_rate": 98.2, "bounce_rate": 0.6, "open_rate": 32.1, "click_rate": 4.4
  },
  "audience": {
    "subscribed": 18190,
    "unsubscribed": 233,
    "unsubscribed_in_period": 61,
    "unsubscribed_by_source": { "link": 120, "one_click": 50, "bounce": 55, "complaint": 8 }
  },
  "events_enabled": true
}
```

- `audience.subscribed` is who the next broadcast would go to.
- `unsubscribed_by_source` breaks down every unsubscribe ever:
  - `link`: the unsubscribe page.
  - `one_click`: the inbox's own button.
  - `bounce`: the address doesn't exist.
  - `complaint`: marked as spam.
  - `staff`: removed by staff.
