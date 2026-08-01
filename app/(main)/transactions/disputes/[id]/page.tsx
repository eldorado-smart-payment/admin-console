"use client";

import { useParams, useRouter } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import { fetchDisputeDetail, closeDispute, type DisputeEntry } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { StatusBadge } from "@/components/ui/StatusBadge";

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-NG", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

export default function DisputeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const [d, setD] = useState<DisputeEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);

  const disputeId = params?.id as string;

  useEffect(() => {
    if (!disputeId) return;
    setLoading(true);
    setError(null);
    fetchDisputeDetail(disputeId)
      .then((res) => setD(res.data || res))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load dispute"))
      .finally(() => setLoading(false));
  }, [disputeId]);

  const handleClose = useCallback(async () => {
    if (!disputeId || closing) return;
    setClosing(true);
    setCloseError(null);
    try {
      const res = await closeDispute(disputeId);
      setD(res.data || res);
    } catch (err) {
      setCloseError(err instanceof Error ? err.message : "Failed to close dispute");
    } finally {
      setClosing(false);
    }
  }, [disputeId, closing]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-body-md text-on-surface-variant">Loading dispute details...</p>
      </div>
    );
  }

  if (error || !d) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Icon name="error_outline" className="text-4xl text-error" />
        <p className="text-body-md text-error">{error || "Dispute not found"}</p>
        <button onClick={() => router.back()} className="text-secondary font-bold hover:underline">
          Go back
        </button>
      </div>
    );
  }

  const conversations = Array.isArray(d.conversations) ? d.conversations : [];

  return (
    <>
      <header className="flex items-center gap-4 mb-6">
        <button onClick={() => router.back()} className="text-on-surface-variant hover:text-primary transition-colors">
          <Icon name="arrow_back" />
        </button>
        <h2 className="text-headline-md font-bold text-primary">Dispute Details</h2>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <div className="lg:col-span-2 bg-surface-container-lowest rounded-xl border border-outline-variant p-6 flex flex-col md:flex-row justify-between items-start md:items-center relative overflow-hidden">
          <div>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <StatusBadge status={(d.dispute_status || "open") as "open" | "closed"} />
              <span className="text-on-surface-variant font-label-md text-[11px]">ID: {d.id}</span>
              {d.dispute_status === "open" && (
                <button
                  onClick={handleClose}
                  disabled={closing}
                  className="ml-2 px-3 py-1 text-[11px] font-bold rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-[#FFEBEE] text-[#C62828] hover:bg-[#FFCDD2]"
                >
                  {closing ? "Closing..." : "Close Dispute"}
                </button>
              )}
            </div>
            {closeError && (
              <p className="text-[11px] text-error mb-2">{closeError}</p>
            )}
            <h3 className="text-headline-md mb-1 text-primary">{d.reason}</h3>
            <p className="text-body-md text-on-surface-variant">
              Tracking: <span className="font-mono">{d.tracking_number}</span>
              {" • "}
              Transaction: <span className="font-mono">{d.transaction_id}</span>
            </p>
          </div>
          <div className="mt-4 md:mt-0">
            <span className="bg-surface-container-high text-on-surface-variant text-[10px] px-2 py-[2px] rounded-full font-bold uppercase">
              {d.dispute_status}
            </span>
          </div>
        </div>

        <div className="bg-primary-container text-on-primary-container rounded-xl p-6 flex flex-col justify-between border border-primary relative overflow-hidden">
          <div className="relative z-10">
            <p className="font-label-md text-on-primary-container opacity-70 uppercase mb-3">Timing</p>
            <h4 className="text-headline-sm text-secondary-fixed mb-2">{formatDate(d.created_at)}</h4>
            {d.updated_at && (
              <p className="text-body-sm opacity-80">Updated: {formatDate(d.updated_at)}</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 shadow-sm">
          <h4 className="font-label-md text-primary mb-4 border-b border-outline-variant pb-2">Dispute Metadata</h4>
          <div className="grid grid-cols-2 gap-y-4">
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">ID</p>
              <p className="text-on-surface font-semibold font-mono text-[13px]">{d.id}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Status</p>
              <p className="text-on-surface font-semibold capitalize">{d.dispute_status || "N/A"}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Tracking Number</p>
              <p className="text-on-surface font-semibold font-mono text-[13px]">{d.tracking_number}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Transaction ID</p>
              <p className="text-on-surface font-semibold font-mono text-[13px]">{d.transaction_id}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">User</p>
              <p className="text-on-surface font-semibold font-mono text-[13px]">{d.user ?? "N/A"}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Resolved By</p>
              <p className="text-on-surface font-semibold font-mono text-[13px]">{d.resolved_by ?? "N/A"}</p>
            </div>
            <div className="col-span-2">
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Reason</p>
              <p className="text-on-surface font-semibold">{d.reason}</p>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 shadow-sm">
          <h4 className="font-label-md text-primary mb-4 border-b border-outline-variant pb-2">Conversations</h4>
          {conversations.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant">No conversations yet</p>
          ) : (
            <div className="space-y-3 max-h-[400px] overflow-y-auto">
              {conversations.map((c, i) => (
                <div key={i} className="bg-surface-container-high p-3 rounded">
                  <pre className="text-[12px] font-mono text-on-surface break-all whitespace-pre-wrap">
                    {typeof c === "object" ? JSON.stringify(c, null, 2) : String(c)}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <footer className="mt-6 border-t border-outline-variant pt-4 flex flex-col md:flex-row justify-between items-center gap-3">
        <p className="text-on-surface-variant text-body-sm">
          Tracking Number: <span className="font-mono bg-surface-container px-1">{d.tracking_number}</span>
        </p>
        <div className="flex items-center gap-4">
          <button onClick={() => router.back()} className="text-primary font-label-md flex items-center gap-1 hover:underline">
            <Icon name="arrow_back" className="text-sm" />
            Back to Disputes
          </button>
        </div>
      </footer>
    </>
  );
}
