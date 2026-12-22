"use client";

import Link from "next/link";
import { useState } from "react";
import { EditSettingModal } from "@/components/config/EditSettingModal";
import { Alert, Loading, NoticeBar, PageHeader, Panel, Tag, btnLink, btnSecondary, type Notice } from "@/components/ui/kit";
import { displayValue } from "@/lib/config";
import { GROWTH_SETTINGS } from "@/lib/growthApi";
import { listConfig, type ConfigSetting } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const TEXT: Record<(typeof GROWTH_SETTINGS)[number], { label: string; help: string }> = {
  GROWTH_HUB_ENABLED: { label: "Growth Hub", help: "Off stops all processing, rewards and new referral codes." },
  GROWTH_REFERRAL_APPLY_DAYS: { label: "Days to apply a referral code", help: "How long after sign-up a new customer can still enter a code." },
  GROWTH_SELF_APPROVAL_LIMIT: { label: "Self-approval limit (₦)", help: "Budget up to which someone can approve a campaign they created. 0 means never." },
  GROWTH_REWARDS_PER_DAY_REVIEW: { label: "Rewards in 24 hours before review", help: "After this many, a customer's next rewards wait for review. 0 switches the check off." },
};

const shown = (s: ConfigSetting) => (typeof s.value === "boolean" ? (s.value ? "On" : "Off") : displayValue(s.value));

export default function GrowthSettingsPage() {
  const config = useApi(() => listConfig({ search: "GROWTH_" }), "growth-settings");
  const [editing, setEditing] = useState<ConfigSetting | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const rows = GROWTH_SETTINGS.flatMap((key) => config.data?.settings.find((s) => s.key === key) ?? []);
  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Settings"]} title="Growth Hub settings" description="The same settings as Configuration, under Business Tiers & Limits." actions={<Link href="/config" className={btnLink}>All configuration</Link>} />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {config.error && <Alert tone="error">{config.error}</Alert>}
      {!config.data && !config.error && <Loading />}
      {config.data && rows.length === 0 && <Alert tone="info">This backend has no Growth Hub settings yet.</Alert>}
      {rows.length > 0 && (
        <Panel>
          <ul className="divide-y divide-outline-variant">
            {rows.map((s) => {
              const t = TEXT[s.key as keyof typeof TEXT];
              return (
                <li key={s.key} className="p-4 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-60">
                    <p className="font-bold text-body-sm">{t.label} {s.overridden && <Tag tone="blue">Changed</Tag>}</p>
                    <p className="text-[12px] text-on-surface-variant">{t.help}</p>
                  </div>
                  <b className="tabular-nums">{shown(s)}</b>
                  {s.editable && <button className={btnSecondary} onClick={() => setEditing(s)}>Change</button>}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      {editing && (
        <EditSettingModal
          setting={editing}
          onClose={() => setEditing(null)}
          onSaved={(s) => {
            setEditing(null);
            setNotice({ tone: "success", text: `${TEXT[s.key as keyof typeof TEXT]?.label ?? s.key} is now ${shown(s)}.` });
            config.reload();
          }}
        />
      )}
    </>
  );
}
