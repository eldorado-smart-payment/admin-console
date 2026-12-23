"use client";

/** Create or edit a card product. Money is typed in dollars or naira and sent in cents or kobo. */
import { useState } from "react";
import { fieldErrors } from "@/components/ads/parts";
import { forbidden } from "@/components/cards/parts";
import { Chips } from "@/components/hubs/parts";
import { Alert, Field, Modal, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import {
  CARD_CURRENCIES, createCardProduct, formatCardMoney, fromMinor, toMinor, updateCardProduct, type CardProduct, type CardProductInput,
} from "@/lib/cardsApi";

/** The products the contract asks for, with its default fees. */
export const STARTER_PRODUCTS: (Pick<CardProductInput, "name" | "currency" | "card_limit" | "creation_fee" | "subsequent_creation_fee" | "initial_topup_amount"> & { label: string })[] = [
  { label: "USD $5,000", name: "USD Virtual Mastercard", currency: "USD", card_limit: 500000, creation_fee: "500", subsequent_creation_fee: "500", initial_topup_amount: "500" },
  { label: "USD $10,000", name: "USD Virtual Mastercard", currency: "USD", card_limit: 1000000, creation_fee: "500", subsequent_creation_fee: "500", initial_topup_amount: "500" },
  { label: "NGN ₦1,000,000", name: "NGN Virtual Card", currency: "NGN", card_limit: 100000000, creation_fee: "0", subsequent_creation_fee: "0", initial_topup_amount: "0" },
];

type Form = {
  name: string;
  key: string;
  currency: string;
  limit: string;
  creation_fee: string;
  subsequent_creation_fee: string;
  initial_topup_amount: string;
  minimum_topup_amount: string;
  topup_fee_percentage: string;
  withdrawal_fee_percentage: string;
  transaction_fee_percentage: string;
  foreign_transaction_fee_percentage: string;
  issuer: string;
  type: string;
  is_active: boolean;
};

const major = (minor: unknown) => {
  const n = fromMinor(minor);
  return n === null ? "" : String(n);
};
const suggestKey = (currency: string, limit: string) => {
  const minor = toMinor(limit);
  return currency && minor !== null ? `virtual-${currency.toLowerCase()}-${minor}` : "";
};
const MONEY = ["creation_fee", "subsequent_creation_fee", "initial_topup_amount", "minimum_topup_amount"] as const;
const PERCENT = ["topup_fee_percentage", "withdrawal_fee_percentage", "transaction_fee_percentage", "foreign_transaction_fee_percentage"] as const;
/** "1.00" → "1"; blank stays blank. */
const pct = (v: unknown) => (v === null || v === undefined || v === "" ? "" : String(Number(v)));

export function ProductForm({ product, existing, onClose, onSaved }: {
  product: CardProduct | null;
  /** Other products, to offer only the starters not made yet. */
  existing: CardProduct[];
  onClose: () => void;
  onSaved: (p: CardProduct, message: string) => void;
}) {
  const editing = !!product;
  const [initial] = useState<Form>(() => ({
    name: product?.name ?? "",
    key: product?.key ?? "",
    currency: product?.currency ?? "USD",
    limit: major(product?.card_limit),
    creation_fee: major(product?.creation_fee),
    subsequent_creation_fee: major(product?.subsequent_creation_fee),
    initial_topup_amount: major(product?.initial_topup_amount),
    minimum_topup_amount: major(product?.minimum_topup_amount),
    topup_fee_percentage: pct(product?.topup_fee_percentage),
    withdrawal_fee_percentage: pct(product?.withdrawal_fee_percentage),
    transaction_fee_percentage: pct(product?.transaction_fee_percentage),
    foreign_transaction_fee_percentage: pct(product?.foreign_transaction_fee_percentage),
    issuer: product?.issuer ?? "Bridgecard",
    type: product?.type ?? "virtual",
    is_active: product?.is_active ?? true,
  }));
  const [form, setForm] = useState(initial);
  const [keyTouched, setKeyTouched] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => {
      const next = { ...f, [k]: v };
      if (!keyTouched && (k === "currency" || k === "limit")) next.key = suggestKey(next.currency, next.limit);
      return next;
    });
    const field = k === "limit" ? "card_limit" : k;
    setErrors((e) => ({ ...e, [field]: "" }));
  };

  const starters = STARTER_PRODUCTS.filter((s) => !existing.some((p) => p.currency === s.currency && Number(p.card_limit) === s.card_limit));
  const applyStarter = (label: string) => {
    const s = STARTER_PRODUCTS.find((x) => x.label === label);
    if (!s) return;
    setKeyTouched(false);
    setForm((f) => ({
      ...f,
      name: s.name,
      currency: s.currency,
      limit: major(s.card_limit),
      key: suggestKey(s.currency, major(s.card_limit)),
      creation_fee: major(s.creation_fee),
      subsequent_creation_fee: major(s.subsequent_creation_fee),
      initial_topup_amount: major(s.initial_topup_amount),
    }));
  };

  const local: Record<string, string> = {};
  if (!form.name.trim()) local.name = "Give the product a name.";
  if (!form.key.trim()) local.key = "A unique key is required.";
  const limitMinor = toMinor(form.limit);
  if (limitMinor === null || limitMinor <= 0) local.card_limit = "Enter the card limit.";
  for (const k of MONEY) {
    const v = toMinor(form[k] || "0");
    if (v === null) local[k] = "Enter an amount.";
    else if (v < 0) local[k] = "Can't be negative.";
  }
  for (const k of PERCENT) {
    const v = Number(form[k] || "0");
    if (!Number.isFinite(v)) local[k] = "Enter a percentage.";
    else if (v < 0) local[k] = "Can't be negative.";
    else if (v > 100) local[k] = "Can't be over 100%.";
  }
  const shown = { ...local, ...Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) };
  const invalid = Object.keys(local).length > 0;
  const dirty = !editing || (Object.keys(initial) as (keyof Form)[]).some((k) => form[k] !== initial[k]);

  const body = (): CardProductInput => ({
    name: form.name.trim(),
    key: form.key.trim(),
    currency: form.currency,
    card_limit: limitMinor ?? 0,
    creation_fee: String(toMinor(form.creation_fee || "0") ?? 0),
    subsequent_creation_fee: String(toMinor(form.subsequent_creation_fee || "0") ?? 0),
    initial_topup_amount: String(toMinor(form.initial_topup_amount || "0") ?? 0),
    minimum_topup_amount: String(toMinor(form.minimum_topup_amount || "0") ?? 0),
    topup_fee_percentage: Number(form.topup_fee_percentage || "0").toFixed(2),
    withdrawal_fee_percentage: Number(form.withdrawal_fee_percentage || "0").toFixed(2),
    transaction_fee_percentage: Number(form.transaction_fee_percentage || "0").toFixed(2),
    foreign_transaction_fee_percentage: Number(form.foreign_transaction_fee_percentage || "0").toFixed(2),
    issuer: form.issuer.trim() || null,
    type: form.type.trim() || null,
    is_active: form.is_active,
  });

  const save = async () => {
    if (invalid) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const full = body();
    const changed: Partial<CardProductInput> = {};
    if (product) {
      const map: Record<keyof Form, keyof CardProductInput> = {
        name: "name", key: "key", currency: "currency", limit: "card_limit", creation_fee: "creation_fee", subsequent_creation_fee: "subsequent_creation_fee",
        initial_topup_amount: "initial_topup_amount", minimum_topup_amount: "minimum_topup_amount",
        topup_fee_percentage: "topup_fee_percentage", withdrawal_fee_percentage: "withdrawal_fee_percentage",
        transaction_fee_percentage: "transaction_fee_percentage", foreign_transaction_fee_percentage: "foreign_transaction_fee_percentage",
        issuer: "issuer", type: "type", is_active: "is_active",
      };
      for (const k of Object.keys(map) as (keyof Form)[]) {
        if (form[k] !== initial[k]) Object.assign(changed, { [map[k]]: full[map[k]] });
      }
    }
    const request = product ? () => updateCardProduct(product.id, changed) : () => createCardProduct(full);
    let res: Awaited<ReturnType<typeof createCardProduct>> | null = null;
    let failure: unknown = null;
    try {
      res = await request();
    } catch (err) {
      failure = err;
    }
    setBusy(false);
    if (res) {
      onSaved(res.data, res.message || (editing ? "Card product updated" : "Card product created"));
      return;
    }
    const fields = fieldErrors(failure);
    setErrors(fields);
    setError(
      forbidden(failure)
        ? `You don't have permission to ${editing ? "edit" : "create"} card products.`
        : Object.keys(fields).length
          ? fields.non_field_errors || "Check the highlighted fields."
          : errorMessage(failure, "Couldn't save the card product"),
    );
  };

  const err = (k: string) => (shown[k] ? <p className="text-[11px] text-error mt-0.5">{shown[k]}</p> : null);
  const money = (k: (typeof MONEY)[number], label: string, hint: string) => (
    <Field label={`${label} (${form.currency})`} hint={`${hint} Stored as ${toMinor(form[k] || "0") ?? "?"} ${form.currency === "NGN" ? "kobo" : "cents"}.`}>
      <input className={inputCls} type="number" min="0" step="0.01" value={form[k]} onChange={(e) => set(k, e.target.value)} placeholder="0.00" />
      {err(k)}
    </Field>
  );

  const percent = (k: (typeof PERCENT)[number], label: string, hint: string) => (
    <Field label={`${label} (%)`} hint={hint}>
      <input className={inputCls} type="number" min="0" max="100" step="0.01" value={form[k]} onChange={(e) => set(k, e.target.value)} placeholder="0" />
      {err(k)}
    </Field>
  );

  return (
    <Modal
      wide
      title={editing ? `Edit “${product.name}”` : "New card product"}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || invalid || !dirty}>
            {busy ? "Saving…" : editing ? "Save changes" : "Create product"}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-body-sm">
        {error && <Alert tone="error">{error}</Alert>}
        {!editing && starters.length > 0 && (
          <div className="space-y-1">
            <p className="text-[10px] font-bold text-outline uppercase">Start from</p>
            <Chips label="Start from" value="" onChange={applyStarter} options={starters.map((s) => ({ value: s.label, label: s.label }))} />
          </div>
        )}
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Name">
            <input className={inputCls} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="USD Virtual Mastercard" />
            {err("name")}
          </Field>
          <Field label="Key" hint="Unique. Suggested from the currency and limit.">
            <input
              className={`${inputCls} font-mono`}
              value={form.key}
              onChange={(e) => {
                setKeyTouched(true);
                set("key", e.target.value);
              }}
              placeholder="virtual-usd-500000"
            />
            {err("key")}
          </Field>
          <Field label="Currency">
            <select className={inputCls} value={form.currency} onChange={(e) => set("currency", e.target.value)}>
              {CARD_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {err("currency")}
          </Field>
          <Field
            label={`Card limit (${form.currency})`}
            hint={limitMinor ? `${formatCardMoney(limitMinor / 100, form.currency)}, stored as ${limitMinor}. Only one active product per currency and limit.` : "Only one active product per currency and limit."}
          >
            <input className={inputCls} type="number" min="0" step="0.01" value={form.limit} onChange={(e) => set("limit", e.target.value)} placeholder="5000" />
            {err("card_limit")}
          </Field>
          {money("creation_fee", "Creation fee", "Charged for the customer's first card.")}
          {money("subsequent_creation_fee", "Later creation fee", "Charged for each card after the first.")}
          {money("initial_topup_amount", "Initial top-up", "Loaded onto the card when it's created.")}
          {money("minimum_topup_amount", "Minimum top-up", "The smallest amount a customer can fund.")}
          {percent("topup_fee_percentage", "Funding fee", "Of each amount funded.")}
          {percent("withdrawal_fee_percentage", "Withdrawal fee", "Of each amount withdrawn to the wallet.")}
          {percent("transaction_fee_percentage", "Spending fee", "Of each card purchase.")}
          {percent("foreign_transaction_fee_percentage", "Foreign spending fee", "Of each purchase in another currency.")}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Issuer">
              <input className={inputCls} value={form.issuer} onChange={(e) => set("issuer", e.target.value)} />
              {err("issuer")}
            </Field>
            <Field label="Type">
              <input className={inputCls} value={form.type} onChange={(e) => set("type", e.target.value)} />
              {err("type")}
            </Field>
          </div>
        </div>
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" className="mt-1" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} />
          <span>
            <b>Active</b>
            <span className="block text-[12px] text-on-surface-variant">
              Customers see it only while it&apos;s active and its limit is in the offered limits under Pricing settings.
            </span>
          </span>
        </label>
        {err("is_active")}
      </div>
    </Modal>
  );
}
