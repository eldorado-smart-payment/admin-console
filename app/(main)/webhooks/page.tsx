"use client";

import Link from "next/link";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useState, useEffect } from "react";
import { fetchWebhooks, type WebhooksResponse } from "@/lib/api";

function formatDate(iso: string) {
  const d = new Date(iso);
  const day = d.getDate().toString().padStart(2, "0");
  const month = d.toLocaleString("en-NG", { month: "short" });
  const year = d.getFullYear();
  const hours = d.getHours().toString().padStart(2, "0");
  const minutes = d.getMinutes().toString().padStart(2, "0");
  const seconds = d.getSeconds().toString().padStart(2, "0");
  return `${day} ${month} ${year} ${hours}:${minutes}:${seconds}`;
}

const EVENT_OPTIONS = ["transfer", "reversal", "account-upgrade"] as const;

export default function WebhooksPage() {
  const [data, setData] = useState<WebhooksResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
    }, 500);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [search, filter]);

  useEffect(() => {
    setLoading(true);
    fetchWebhooks({ page, search: search || undefined, filter: filter || undefined })
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [page, search, filter]);

  const rows = data?.data ?? [];
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.currentPage ?? 1;
  const totalCount = data?.count ?? 0;

  return (
    <>
      <div className="mb-4">
        <div>
          <nav className="flex gap-1 text-[10px] text-outline mb-1 uppercase tracking-widest font-semibold">
            <span>Terminal</span>
            <span>/</span>
            <span className="text-secondary">Webhook Events</span>
          </nav>
          <h2 className="text-headline-lg text-on-surface">Webhook Events</h2>
          <p className="text-on-surface-variant text-body-md">Monitor incoming webhook events from WAAS.</p>
        </div>
      </div>

      <div className="bg-white p-4 mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-outline-variant shadow-sm">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[10px] font-bold text-outline uppercase mb-1">Search</label>
          <div className="relative">
            <input
              className="w-full px-2 py-1 text-body-md border border-outline-variant rounded"
              placeholder="Search by ref or order ref..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-sm text-outline">search</span>
          </div>
        </div>
        <div className="w-48">
          <label className="block text-[10px] font-bold text-outline uppercase mb-1">Event Type</label>
          <select
            className="w-full px-2 py-1 text-body-md border border-outline-variant bg-white rounded"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All Events</option>
            {EVENT_OPTIONS.map((ev) => (
              <option key={ev} value={ev}>{ev}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white overflow-hidden rounded-xl border border-outline-variant shadow-sm">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-6 text-center text-body-sm text-on-surface-variant">Loading webhook events...</div>
          ) : rows.length === 0 ? (
            <div className="p-6 text-center text-body-sm text-on-surface-variant">No webhook events found.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-primary border-b border-outline-variant">
                  <th className="px-3 py-3 font-semibold text-[12px] text-on-primary uppercase tracking-wider">Date / Time</th>
                  <th className="px-3 py-3 font-semibold text-[12px] text-on-primary uppercase tracking-wider">ID</th>
                  <th className="px-3 py-3 font-semibold text-[12px] text-on-primary uppercase tracking-wider">User</th>
                  <th className="px-3 py-3 font-semibold text-[12px] text-on-primary uppercase tracking-wider">Event</th>
                  <th className="px-3 py-3 font-semibold text-[12px] text-on-primary uppercase tracking-wider">Amount</th>
                  <th className="px-3 py-3 font-semibold text-[12px] text-on-primary uppercase tracking-wider">Status</th>
                  <th className="px-3 py-3 font-semibold text-[12px] text-on-primary uppercase tracking-wider text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {rows.map((wh) => (
                  <tr key={wh.id} className="hover:bg-[#f0f4ff] transition-colors cursor-pointer">
                    <td className="px-3 py-3 font-mono text-[13px]">{formatDate(wh.created_at)}</td>
                    <td className="px-3 py-3 font-mono text-[13px] text-primary font-bold">{wh.id}</td>
                    <td className="px-3 py-3 font-mono text-[13px] text-on-surface">{wh.user}</td>
                    <td className="px-3 py-3">
                      <span className="bg-surface-container-high text-on-surface-variant text-[10px] px-2 py-[2px] rounded-full font-bold uppercase">
                        {wh.event}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-[13px] text-on-surface">₦{parseFloat(wh.amount).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</td>
                    <td className="px-3 py-3">
                      <StatusBadge status={(wh.status || "pending") as "pending" | "completed" | "failed" | "processing" | "reversed"} />
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Link href={`/webhooks/${wh.id}`} className="text-secondary font-bold text-label-md hover:underline">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-4 py-3 bg-surface-container-lowest flex flex-col sm:flex-row justify-between items-center gap-3 border-t border-outline-variant">
          <p className="font-label-md text-outline">
            Page {currentPage} of {totalPages} ({totalCount} total entries)
          </p>
          <div className="flex gap-1">
            <button
              className="w-8 h-8 flex items-center justify-center rounded border border-outline-variant hover:bg-surface-container transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <span className="material-symbols-outlined text-sm">chevron_left</span>
            </button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              const start = Math.max(1, currentPage - 2);
              const p = start + i;
              if (p > totalPages) return null;
              return (
                <button
                  key={p}
                  className={`w-8 h-8 flex items-center justify-center rounded font-label-md transition-colors ${
                    p === currentPage
                      ? "bg-primary text-on-primary"
                      : "border border-outline-variant hover:bg-surface-container"
                  }`}
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              );
            })}
            <button
              className="w-8 h-8 flex items-center justify-center rounded border border-outline-variant hover:bg-surface-container transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <span className="material-symbols-outlined text-sm">chevron_right</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}