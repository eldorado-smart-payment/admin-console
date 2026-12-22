"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BadgeIcon, BadgeModal, METRIC_LABEL } from "@/components/growth/badges";
import { useWrite } from "@/components/growth/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, NoticeBar, PageHeader, Panel, Tag, btnLink, btnPrimary, type Column, type Notice } from "@/components/ui/kit";
import { formatCount } from "@/lib/format";
import { listBadges, updateBadge, type Badge } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

export default function BadgesPage() {
  const router = useRouter();
  const list = useApi(() => listBadges(), "growth-badges");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const { busy, error, run } = useWrite();

  const toggle = async (b: Badge) => {
    const res = await run(() => updateBadge(b.id, { is_active: !b.is_active }), "Couldn't change this badge");
    if (!res) return;
    setNotice({ tone: "success", text: `${b.name} is now switched ${b.is_active ? "off" : "on"}.` });
    list.reload();
  };

  const columns: Column<Badge>[] = [
    {
      key: "name",
      header: "Badge",
      render: (b) => (
        <div className="flex items-center gap-3">
          <BadgeIcon badge={b} />
          <div className="min-w-0">
            <p className="font-bold text-primary">{b.name}</p>
            <p className="text-[12px] text-outline max-w-80 truncate">{b.description || b.code}</p>
          </div>
        </div>
      ),
    },
    { key: "metric", header: "Awarded for", render: (b) => (b.metric === "manual" ? METRIC_LABEL.manual : `${formatCount(b.threshold)} ${METRIC_LABEL[b.metric]?.toLowerCase() ?? b.metric}`) },
    { key: "holders", header: "Holders", align: "right", className: "tabular-nums", render: (b) => formatCount(b.holders ?? 0) },
    { key: "is_active", header: "State", render: (b) => <Tag tone={b.is_active ? "green" : "grey"}>{b.is_active ? "On" : "Off"}</Tag> },
    {
      key: "act",
      header: "",
      align: "right",
      render: (b) => <button className={btnLink} disabled={busy} onClick={(e) => { e.stopPropagation(); toggle(b); }}>{b.is_active ? "Switch off" : "Switch on"}</button>,
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Growth Hub", "Badges"]}
        title="Badges"
        description="Automatic badges are given at their target, and withdrawn if a reversal takes the customer back below it. Badges that are off aren't awarded."
        actions={<button className={btnPrimary} onClick={() => setCreating(true)}><Icon name="add" className="text-[18px]" /> New badge</button>}
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {error && <Alert tone="error">{error}</Alert>}
      <Panel>
        <DataTable columns={columns} rows={list.data ?? []} rowKey={(b) => b.id} loading={list.loading} error={list.error} empty="No badges yet." onRowClick={(b) => router.push(`/growth/badges/${b.id}`)} />
      </Panel>
      {creating && <BadgeModal badge={null} onClose={() => setCreating(false)} onDone={(b) => { setCreating(false); setNotice({ tone: "success", text: `${b.name} was created.` }); list.reload(); }} />}
    </>
  );
}
