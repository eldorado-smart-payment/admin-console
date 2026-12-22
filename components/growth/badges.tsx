"use client";

import { useState } from "react";
import { fieldErrors } from "@/components/ads/parts";
import { Check, optionsOf, useWrite } from "@/components/growth/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, Field, Modal, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { BADGE_METRICS, createBadge, updateBadge, type Badge, type BadgeInput } from "@/lib/growthApi";

export const METRIC_LABEL: Record<string, string> = {
  manual: "Awarded by staff",
  successful_transactions: "Successful transactions",
  qualified_referrals: "Successful referrals",
  challenges_completed: "Challenges completed",
  active_months: "Months with activity",
};

export function BadgeIcon({ badge }: { badge: Pick<Badge, "icon_url" | "is_active"> }) {
  return (
    <span className={`shrink-0 w-10 h-10 rounded-full grid place-items-center overflow-hidden bg-secondary-fixed ${badge.is_active ? "" : "opacity-40 grayscale"}`}>
      {badge.icon_url ? (
        // The icon can be on any host, which next/image would need listed in advance.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={badge.icon_url} alt="" className="w-full h-full object-cover" />
      ) : (
        <Icon name="military_tech" className="text-secondary" />
      )}
    </span>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);

export function BadgeModal({ badge, onClose, onDone }: { badge: Badge | null; onClose: () => void; onDone: (b: Badge) => void }) {
  const [f, setF] = useState({
    code: badge?.code ?? "",
    name: badge?.name ?? "",
    description: badge?.description ?? "",
    recognition: badge?.recognition ?? "",
    icon_url: badge?.icon_url ?? "",
    benefits: badge?.benefits ?? "",
    metric: badge?.metric ?? "manual",
    threshold: String(badge?.threshold ?? 1),
    sort_order: String(badge?.sort_order ?? 0),
    is_active: badge?.is_active ?? false,
  });
  const { busy, error, failure, run } = useWrite();
  const errors = fieldErrors(failure);
  const set = (key: keyof typeof f, value: string | boolean) => setF((x) => ({ ...x, [key]: value }));
  const code = f.code || slug(f.name);
  const whole = (s: string) => /^\d+$/.test(s.trim());
  const ready = f.name.trim() && code && whole(f.sort_order) && (f.metric === "manual" || (whole(f.threshold) && Number(f.threshold) > 0));

  const save = async () => {
    const body: BadgeInput = {
      code, name: f.name.trim(), description: f.description.trim(), recognition: f.recognition.trim(), icon_url: f.icon_url.trim(), benefits: f.benefits.trim(),
      metric: f.metric, threshold: f.metric === "manual" ? 1 : Number(f.threshold), is_active: f.is_active, sort_order: Number(f.sort_order),
    };
    const res = await run(() => (badge ? updateBadge(badge.id, body) : createBadge(body)), "Couldn't save the badge");
    if (res) onDone(res.data);
  };
  const hint = (key: string, text?: string) => (errors[key] ? <span className="text-error">{errors[key]}</span> : text);

  return (
    <Modal
      wide
      title={badge ? `Edit ${badge.name}` : "New badge"}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || !ready}>{busy ? "Saving…" : badge ? "Save" : "Create badge"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" hint={hint("name")}><input className={inputCls} value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={80} /></Field>
        <Field label="Code" hint={hint("code", badge ? "Campaigns refer to this, so it can't change." : "Can't be changed later.")}>
          <input className={`${inputCls} font-mono`} value={code} onChange={(e) => set("code", e.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 50))} disabled={!!badge} />
        </Field>
        <Field label="Description" hint={hint("description")} className="sm:col-span-2"><input className={inputCls} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={255} /></Field>
        <Field label="Awarded for" hint={hint("metric")}>
          <select className={inputCls} value={f.metric} onChange={(e) => set("metric", e.target.value)}>
            {optionsOf(BADGE_METRICS, (m) => METRIC_LABEL[m]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        {f.metric !== "manual" && (
          <Field label="Target" hint={hint("threshold", "Given when the customer reaches this number.")}><input className={inputCls} inputMode="numeric" value={f.threshold} onChange={(e) => set("threshold", e.target.value)} /></Field>
        )}
        <Field label="Recognition" hint={hint("recognition", "For example: Referral Champion.")}><input className={inputCls} value={f.recognition} onChange={(e) => set("recognition", e.target.value)} maxLength={40} /></Field>
        <Field label="Icon link" hint={hint("icon_url")}><input className={inputCls} value={f.icon_url} onChange={(e) => set("icon_url", e.target.value)} placeholder="https://" /></Field>
        <Field label="Order in lists" hint={hint("sort_order")}><input className={inputCls} inputMode="numeric" value={f.sort_order} onChange={(e) => set("sort_order", e.target.value)} /></Field>
        <Field label="Benefits" hint={hint("benefits", "Customers see this.")} className="sm:col-span-2"><textarea className={`${inputCls} min-h-16`} value={f.benefits} onChange={(e) => set("benefits", e.target.value)} /></Field>
      </div>
      <Check checked={f.is_active} onChange={(v) => set("is_active", v)} label="Switched on" hint="Customers can only receive badges that are on." />
    </Modal>
  );
}
