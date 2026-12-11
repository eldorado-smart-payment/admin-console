"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CustomerCell, NoAccess, TestTag, cardColumns, forbidden } from "@/components/cards/parts";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, Tag } from "@/components/ui/kit";
import { formatCount, formatDateTime } from "@/lib/format";
import { getCardholder } from "@/lib/cardsApi";
import { useApi } from "@/lib/useApi";

export default function CardholderPage() {
  const id = decodeURIComponent(useParams<{ id: string }>()?.id ?? "");
  const router = useRouter();
  const holder = useApi(() => getCardholder(id), `cardholder:${id}`);
  const h = holder.data;

  if (forbidden(holder.error)) return <NoAccess what="Cardholders" permission="view cardholder" />;
  if (holder.error && !h) return <Alert tone="error">{holder.error}</Alert>;
  if (!h) return <Loading label="Loading cardholder..." />;

  return (
    <>
      <PageHeader
        crumbs={["Cards", "Cardholders", h.user?.name ?? h.cardholder_id]}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {h.user?.name || h.user?.email || h.cardholder_id} <TestTag livemode={h.livemode} />
          </span>
        }
        description={<span className="font-mono text-[12px]">{h.cardholder_id}</span>}
      />
      {h.verification_error && <Alert tone="error">The issuer couldn&apos;t verify this cardholder: {h.verification_error}</Alert>}
      <Panel title="Cardholder">
        <DetailGrid
          items={[
            { label: "Customer", value: <CustomerCell user={h.user} /> },
            { label: "KYC status", value: <Tag value={h.kyc_status} /> },
            { label: "Active", value: <Tag value={h.is_active} /> },
            { label: "Cards", value: formatCount(h.card_count) },
            { label: "Created", value: formatDateTime(h.created_at) },
          ]}
        />
      </Panel>
      <Panel
        title="Cards"
        actions={h.user ? <Link href={`/cards/payments?user=${h.user.id}`} className="text-[12px] font-bold text-secondary hover:underline">This customer&apos;s card payments</Link> : null}
      >
        <DataTable
          columns={cardColumns}
          rows={h.cards ?? []}
          rowKey={(c) => c.card_id}
          empty="No cards."
          onRowClick={(c) => router.push(`/cards/list/${encodeURIComponent(c.card_id)}`)}
        />
      </Panel>
    </>
  );
}
