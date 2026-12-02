"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  DataTable, FilterBar, NoticeBar, PageHeader, Panel, SearchField, btnPrimary, type Column, type Notice,
} from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { listBanks, refreshBanks, type Bank } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const columns: Column<Bank>[] = [
  {
    key: "name",
    header: "Bank",
    render: (b) => (
      <div className="flex items-center gap-2">
        {b.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={b.image_url} alt="" className="w-6 h-6 rounded object-contain" />
        ) : (
          <span className="w-6 h-6 rounded bg-surface-container" />
        )}
        <span className="font-bold text-primary">{b.name}</span>
      </div>
    ),
  },
  { key: "code", header: "Code", render: (b) => <span className="font-mono">{b.code}</span> },
  { key: "nipBankCode", header: "NIBSS code", render: (b) => <span className="font-mono">{b.nipBankCode ?? "—"}</span> },
  { key: "baseUssdCode", header: "USSD", render: (b) => b.baseUssdCode ?? "—" },
  { key: "id", header: "ID", align: "right" },
];

export default function BanksPage() {
  const [search, setSearch] = useState("");
  const { data, loading, error, reload } = useApi(() => listBanks(search || undefined), `banks:${search}`);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const refresh = async () => {
    if (!window.confirm("Flush the cached bank list and resync it from 9PSB?")) return;
    setRefreshing(true);
    setNotice(null);
    try {
      const res = await refreshBanks();
      const s = res.data;
      setNotice({
        tone: "success",
        text: `${res.message}. Created ${s.created}, updated ${s.updated}, skipped ${s.skipped} of ${s.total}.`,
      });
      reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setNotice({ tone: "warning", text: "Another refresh is already running. Try again in a few minutes." });
      } else if (err instanceof ApiError && err.status === 502) {
        setNotice({
          tone: "error",
          text: `${err.message} The cache was flushed, so the app keeps serving the existing banks from the database.`,
        });
        reload();
      } else {
        setNotice({ tone: "error", text: errorMessage(err) });
      }
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <PageHeader
        crumbs={["Terminal", "Banks"]}
        title="Banks"
        description="The bank list the app shows for transfers, synced from 9PSB and cached for 60 days."
        actions={
          <button className={btnPrimary} disabled={refreshing} onClick={refresh}>
            <Icon name="sync" className="text-[18px]" />
            {refreshing ? "Syncing…" : "Flush cache & resync"}
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar>
        <SearchField value={search} onChange={setSearch} placeholder="Name or code" />
        {data && <p className="text-body-sm text-outline pb-1.5">{data.count.toLocaleString()} banks</p>}
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={data?.banks ?? []} rowKey={(b) => b.id} loading={loading} error={error} />
      </Panel>
    </>
  );
}
