"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { DateRangeFields } from "@/components/finance/Report";
import { PersonLink, REFERRAL_STATUS_LABEL, ReferralTag, RewardTag, RiskFlags, optionsOf, referralColumns, useUrlFilters } from "@/components/growth/parts";
import { ReasonModal } from "@/components/support/parts";
import {
  Alert, BOOL_OPTIONS, DataTable, DetailGrid, FilterBar, Loading, Modal, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, TextField, btnDanger, btnLink, btnSecondary, type Notice,
} from "@/components/ui/kit";
import { formatDateTime, formatMoney } from "@/lib/format";
import { GROWTH_REASON_MIN, REFERRAL_STATUSES, getReferral, listReferrals, rejectReferral, type Referral } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

export default function ReferralsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Referrals />
    </Suspense>
  );
}

function Referrals() {
  const { filters, set, reset, page, setPage } = useUrlFilters({ code: "", status: "", flagged: "", campaign_id: "", referrer_id: "", referee_id: "", start_date: "", end_date: "" });
  const query = { ...filters, page, page_size: 25 };
  const list = useApi(() => listReferrals(query), `growth-referrals:${JSON.stringify(query)}`);
  const [open, setOpen] = useState<Referral | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const digits = (key: "campaign_id" | "referrer_id") => (v: string) => set(key, v.replace(/\D/g, ""));

  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Referrals"]} title="Referrals" description="Who brought in whom, and how far each new customer has got." />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField label="Referral code" value={filters.code} onChange={(v) => set("code", v)} placeholder="The full code" />
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={optionsOf(REFERRAL_STATUSES, (s) => REFERRAL_STATUS_LABEL[s])} className="w-36" />
        <SelectField label="Flagged" value={filters.flagged} onChange={(v) => set("flagged", v)} options={BOOL_OPTIONS.slice(0, 1)} className="w-24" />
        <TextField label="Programme ID" value={filters.campaign_id} onChange={digits("campaign_id")} className="w-28" />
        <TextField label="Referrer ID" value={filters.referrer_id} onChange={digits("referrer_id")} className="w-28" />
        <DateRangeFields from={filters.start_date} to={filters.end_date} onChange={(k, v) => set(k === "from" ? "start_date" : "end_date", v)} />
      </FilterBar>
      <Panel>
        <DataTable columns={referralColumns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.loading} error={list.error} empty="No referrals match these filters." onRowClick={setOpen} />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
      {open && (
        <ReferralModal
          item={open}
          onClose={() => setOpen(null)}
          onDone={(text) => {
            setOpen(null);
            setNotice({ tone: "success", text });
            list.reload();
          }}
        />
      )}
    </>
  );
}

function ReferralModal({ item, onClose, onDone }: { item: Referral; onClose: () => void; onDone: (text: string) => void }) {
  const detail = useApi(() => getReferral(item.id), `growth-referral:${item.id}`);
  const [rejecting, setRejecting] = useState(false);
  const r = detail.data ?? item;
  if (rejecting) {
    return (
      <ReasonModal
        title="Reject this referral?"
        effect={<p>Rewards from it that aren&apos;t paid yet are rejected. Paid ones are taken back from the reward balances of both customers, as far as the money is still there.</p>}
        button="Reject referral"
        danger
        minLength={GROWTH_REASON_MIN}
        onSubmit={async (reason) => {
          await rejectReferral(r.id, reason);
          return "Referral rejected, and its rewards rejected or reversed.";
        }}
        onClose={() => setRejecting(false)}
        onDone={onDone}
      />
    );
  }
  return (
    <Modal
      wide
      title={<>Referral <ReferralTag status={r.status} /></>}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Close</button>
          {r.status !== "REJECTED" && r.status !== "REVERSED" && <button className={btnDanger} onClick={() => setRejecting(true)}>Reject referral</button>}
        </>
      }
    >
      {r.risk_flags?.length > 0 && <Alert tone="warning"><RiskFlags flags={r.risk_flags} /></Alert>}
      <DetailGrid
        items={[
          { label: "Referrer", value: <PersonLink person={r.referrer} /> },
          { label: "New customer", value: <PersonLink person={r.referee} /> },
          { label: "Code", value: <span className="font-mono">{r.code}</span> },
          { label: "Programme", value: r.campaign ? <Link className={btnLink} href={`/growth/campaigns/${r.campaign}`}>{r.campaign_name}</Link> : null },
          { label: "Registered", value: formatDateTime(r.registered_at) },
          { label: "KYC verified", value: formatDateTime(r.verified_at) },
          { label: "Qualified", value: formatDateTime(r.qualified_at) },
          { label: "Must qualify by", value: formatDateTime(r.expires_at) },
          { label: "IP address", value: r.ip_address },
          { label: "Device", value: r.device_id || null },
          ...(r.status_reason ? [{ label: "Reason", value: r.status_reason }] : []),
        ]}
      />
      <div>
        <p className="text-[10px] font-bold text-outline uppercase mb-1">Rewards</p>
        {detail.error ? <Alert tone="error">{detail.error}</Alert> : !detail.data ? <Loading /> : !detail.data.rewards?.length ? (
          <p className="text-body-sm text-on-surface-variant">None yet.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {detail.data.rewards.map((w) => (
              <li key={w.id} className="py-2 flex flex-wrap items-center gap-3 text-body-sm">
                <RewardTag status={w.status} /> <b className="tabular-nums">{formatMoney(w.amount)}</b> to {w.customer.name}
                <Link className={`${btnLink} ml-auto`} href={`/growth/rewards?search=${encodeURIComponent(w.reference)}`}>Open</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
