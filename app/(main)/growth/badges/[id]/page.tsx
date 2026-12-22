"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { BadgeIcon, BadgeModal, METRIC_LABEL } from "@/components/growth/badges";
import { CustomerPicker, PersonLink, useWrite } from "@/components/growth/parts";
import { ReasonModal, confirmDelete } from "@/components/support/parts";
import {
  Alert, DataTable, DetailGrid, Field, Loading, Modal, NoticeBar, PageHeader, Pager, Panel, SelectField, Tag, btnDanger, btnLink, btnPrimary, btnSecondary, inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { formatDateTime } from "@/lib/format";
import { GROWTH_REASON_MIN, awardBadge, deleteBadge, getBadge, listHolders, revokeBadge, type Badge, type HeldBadge, type Person } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

export default function BadgePage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const badge = useApi(() => getBadge(id), `growth-badge:${id}`);
  const [active, setActive] = useState("true");
  const [page, setPage] = useState(1);
  const query = { active, page, page_size: 25 };
  const holders = useApi(() => listHolders(id, query), `growth-holders:${id}:${JSON.stringify(query)}`);
  const [dialog, setDialog] = useState<"edit" | "award" | null>(null);
  const [revoking, setRevoking] = useState<HeldBadge | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const { busy, error, run } = useWrite();
  const b = badge.data;
  if (!b) return badge.error ? <Alert tone="error">{badge.error}</Alert> : <Loading label="Loading badge..." />;

  const done = (text: string) => {
    setDialog(null);
    setRevoking(null);
    setNotice({ tone: "success", text });
    badge.reload();
    holders.reload();
  };
  const remove = async () => {
    if (confirmDelete(`the badge "${b.name}"`) && (await run(() => deleteBadge(b.id), "Couldn't delete the badge"))) router.push("/growth/badges");
  };

  const columns: Column<HeldBadge>[] = [
    { key: "customer", header: "Customer", render: (h) => <PersonLink person={h.customer} /> },
    { key: "awarded_at", header: "Awarded", className: "whitespace-nowrap", render: (h) => formatDateTime(h.awarded_at) },
    { key: "note", header: "Note", render: (h) => h.note || <span className="text-outline">—</span> },
    {
      key: "act",
      header: "",
      align: "right",
      render: (h) => h.revoked_at
        ? <div><Tag tone="grey">Withdrawn {formatDateTime(h.revoked_at)}</Tag><p className="text-[11px] text-outline">{h.revoked_reason}</p></div>
        : <button className={btnLink} onClick={() => setRevoking(h)}>Withdraw</button>,
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Growth Hub", "Badges", b.name]}
        title={<span className="inline-flex items-center gap-2"><BadgeIcon badge={b} /> {b.name} <Tag tone={b.is_active ? "green" : "grey"}>{b.is_active ? "On" : "Off"}</Tag></span>}
        description={b.description}
        actions={
          <>
            <button className={btnPrimary} onClick={() => setDialog("award")} disabled={!b.is_active} title={b.is_active ? undefined : "Switch the badge on first"}>Award to a customer</button>
            <button className={btnSecondary} onClick={() => setDialog("edit")}>Edit</button>
            <button className={btnDanger} onClick={remove} disabled={busy}>Delete</button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {error && <Alert tone="error">{error}</Alert>}
      <Panel title="Details">
        <DetailGrid
          items={[
            { label: "Code", value: <span className="font-mono">{b.code}</span> },
            { label: "Awarded for", value: METRIC_LABEL[b.metric] ?? b.metric },
            ...(b.metric === "manual" ? [] : [{ label: "Target", value: b.threshold }]),
            { label: "Recognition", value: b.recognition || null },
            { label: "Benefits", value: b.benefits || null },
          ]}
        />
      </Panel>
      <Panel title="Holders" actions={<SelectField label="Show" value={active} onChange={(v) => { setActive(v); setPage(1); }} placeholder="Everyone ever awarded" options={[{ value: "true", label: "Current holders" }]} className="w-52" />}>
        <DataTable columns={columns} rows={holders.data?.data ?? []} rowKey={(h) => h.id} loading={holders.loading} error={holders.error} empty="Nobody has this badge." />
        <Pager meta={holders.data} onPage={setPage} />
      </Panel>
      {dialog === "edit" && <BadgeModal badge={b} onClose={() => setDialog(null)} onDone={() => done("Badge saved.")} />}
      {dialog === "award" && <AwardModal badge={b} onClose={() => setDialog(null)} onDone={done} />}
      {revoking && (
        <ReasonModal
          title={`Withdraw ${b.name} from ${revoking.customer.name}?`}
          button="Withdraw badge"
          danger
          minLength={GROWTH_REASON_MIN}
          onSubmit={async (reason) => {
            await revokeBadge(b.id, revoking.customer.id, reason);
            return `${b.name} was withdrawn from ${revoking.customer.name}.`;
          }}
          onClose={() => setRevoking(null)}
          onDone={done}
        />
      )}
    </>
  );
}

function AwardModal({ badge, onClose, onDone }: { badge: Badge; onClose: () => void; onDone: (text: string) => void }) {
  const [person, setPerson] = useState<Person | null>(null);
  const [note, setNote] = useState("");
  const { busy, error, run } = useWrite();
  const save = async () => {
    if (person && (await run(() => awardBadge(badge.id, person.id, note.trim()), "Couldn't award the badge"))) onDone(`${badge.name} was awarded to ${person.name}.`);
  };
  return (
    <Modal
      title={`Award ${badge.name}`}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || !person}>{busy ? "Awarding…" : "Award badge"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <CustomerPicker value={person} onChange={setPerson} />
      <Field label="Note (optional)"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} /></Field>
    </Modal>
  );
}
