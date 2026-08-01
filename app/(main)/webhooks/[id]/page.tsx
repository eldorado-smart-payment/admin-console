"use client";

import { useParams, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { fetchWebhookDetail, type StaffWebhook } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { StatusBadge } from "@/components/ui/StatusBadge";

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-NG", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

export default function WebhookDetailPage() {
  const params = useParams();
  const router = useRouter();
  const [wh, setWh] = useState<StaffWebhook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const webhookId = params?.id as string;

  useEffect(() => {
    if (!webhookId) return;
    setLoading(true);
    setError(null);
    fetchWebhookDetail(webhookId)
      .then((res) => setWh(res))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load webhook"))
      .finally(() => setLoading(false));
  }, [webhookId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-body-md text-on-surface-variant">Loading webhook details...</p>
      </div>
    );
  }

  if (error || !wh) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Icon name="error_outline" className="text-4xl text-error" />
        <p className="text-body-md text-error">{error || "Webhook not found"}</p>
        <button onClick={() => router.back()} className="text-secondary font-bold hover:underline">
          Go back
        </button>
      </div>
    );
  }

  return (
    <>
      <header className="flex items-center gap-4 mb-6">
        <button onClick={() => router.back()} className="text-on-surface-variant hover:text-primary transition-colors">
          <Icon name="arrow_back" />
        </button>
        <h2 className="text-headline-md font-bold text-primary">Webhook Details</h2>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <div className="lg:col-span-2 bg-surface-container-lowest rounded-xl border border-outline-variant p-6 flex flex-col md:flex-row justify-between items-start md:items-center relative overflow-hidden">
          <div>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <StatusBadge status={(wh.status || "pending") as "pending" | "completed" | "failed" | "processing" | "reversed"} />
              <span className="text-on-surface-variant font-label-md text-[11px]">ID: {wh.id}</span>
            </div>
            <h3 className="text-headline-md mb-1 text-primary capitalize">{wh.event}</h3>
            <p className="text-body-md text-on-surface-variant">
              User: <span className="font-semibold">{wh.user}</span>
              {wh.amount && <> • Amount: <span className="font-mono">₦{parseFloat(wh.amount).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</span></>}
            </p>
          </div>
          <div className="mt-4 md:mt-0">
            <span className="bg-surface-container-high text-on-surface-variant text-[10px] px-2 py-[2px] rounded-full font-bold uppercase">
              {wh.event}
            </span>
          </div>
        </div>

        <div className="bg-primary-container text-on-primary-container rounded-xl p-6 flex flex-col justify-between border border-primary relative overflow-hidden">
          <div className="relative z-10">
            <p className="font-label-md text-on-primary-container opacity-70 uppercase mb-3">Timing</p>
            <h4 className="text-headline-sm text-secondary-fixed mb-2">{formatDate(wh.created_at)}</h4>
            {wh.updated_at && (
              <p className="text-body-sm opacity-80">Updated: {formatDate(wh.updated_at)}</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 shadow-sm">
          <h4 className="font-label-md text-primary mb-4 border-b border-outline-variant pb-2">Webhook Metadata</h4>
          <div className="grid grid-cols-2 gap-y-4">
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">ID</p>
              <p className="text-on-surface font-semibold font-mono text-[13px]">{wh.id}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Event</p>
              <p className="text-on-surface font-semibold capitalize">{wh.event}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">User</p>
              <p className="text-on-surface font-semibold">{wh.user}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Amount</p>
              <p className="text-on-surface font-semibold font-mono text-[13px]">₦{parseFloat(wh.amount).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</p>
            </div>
            <div>
              <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">Status</p>
              <p className="text-on-surface font-semibold capitalize">{wh.status || "N/A"}</p>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 shadow-sm">
          <h4 className="font-label-md text-primary mb-4 border-b border-outline-variant pb-2">Webhook Response Data</h4>
          {!wh.data ? (
            <p className="text-body-sm text-on-surface-variant">No data payload</p>
          ) : (
            <div className="grid grid-cols-2 gap-y-4">
              {Object.entries(wh.data).map(([key, value]) => (
                <div key={key} className={key === "narration" ? "col-span-2" : undefined}>
                  <p className="font-label-md text-on-surface-variant opacity-60 uppercase mb-1">{key.replace(/([A-Z])/g, " $1").trim()}</p>
                  <p className="text-on-surface font-semibold font-mono text-[13px] break-all">
                    {typeof value === "object" ? JSON.stringify(value, null, 2) : String(value ?? "N/A")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <footer className="mt-6 border-t border-outline-variant pt-4 flex flex-col md:flex-row justify-between items-center gap-3">
        <p className="text-on-surface-variant text-body-sm">
          Created: <span className="font-mono bg-surface-container px-1">{formatDate(wh.created_at)}</span>
        </p>
        <div className="flex items-center gap-4">
          <button onClick={() => router.back()} className="text-primary font-label-md flex items-center gap-1 hover:underline">
            <Icon name="arrow_back" className="text-sm" />
            Back to Webhooks
          </button>
        </div>
      </footer>
    </>
  );
}