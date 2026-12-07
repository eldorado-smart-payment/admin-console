"use client";

import Link from "next/link";
import { useState } from "react";
import { sendBatchNotification } from "@/lib/api";
import { QuickBroadcastCard } from "@/components/email/QuickBroadcast";
import { Icon } from "@/components/ui/Icon";

export default function NotificationsPage() {
  const [pushTitle, setPushTitle] = useState("");
  const [pushMessage, setPushMessage] = useState("");
  const [sendingPush, setSendingPush] = useState(false);
  const [pushResult, setPushResult] = useState<{ ok: boolean; msg: string } | null>(null);

  async function handleSendPush(e: React.FormEvent) {
    e.preventDefault();
    setPushResult(null);
    setSendingPush(true);
    try {
      await sendBatchNotification(pushTitle, pushMessage);
      setPushResult({ ok: true, msg: "Push notification sent to all users." });
      setPushTitle("");
      setPushMessage("");
    } catch (err: unknown) {
      setPushResult({ ok: false, msg: err instanceof Error ? err.message : "Failed to send notification" });
    } finally {
      setSendingPush(false);
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row gap-3 sm:justify-between sm:items-end mb-6">
        <div>
          <h2 className="text-headline-lg text-primary">Notification Center</h2>
          <p className="text-body-md text-on-surface-variant">
            Quick plain-text emails and push notifications to all customers. For designed emails with a builder and
            previews, use <Link href="/notifications/emails" className="text-secondary font-bold hover:underline">Email broadcasts</Link>.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <QuickBroadcastCard />

        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-secondary-fixed flex items-center justify-center">
              <Icon name="notifications" className="text-secondary" />
            </div>
            <div>
              <h3 className="text-headline-md text-primary">Push Notification</h3>
              <p className="text-body-sm text-on-surface-variant">Send a push notification to all users.</p>
            </div>
          </div>

          <form onSubmit={handleSendPush} className="space-y-4">
            <div>
              <label className="font-label-md text-on-surface-variant block mb-1">Title</label>
              <input
                className="w-full px-4 py-2.5 text-body-md border border-outline-variant rounded-lg bg-surface-container-lowest focus:outline-none focus:border-primary transition-colors"
                placeholder="e.g. System Update"
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="font-label-md text-on-surface-variant block mb-1">Message</label>
              <textarea
                className="w-full px-4 py-2.5 text-body-md border border-outline-variant rounded-lg bg-surface-container-lowest focus:outline-none focus:border-primary transition-colors resize-none"
                rows={6}
                placeholder="Write your notification message here..."
                value={pushMessage}
                onChange={(e) => setPushMessage(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              disabled={sendingPush}
              className="w-full py-3 bg-secondary text-on-secondary rounded-lg font-label-md flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {sendingPush ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-on-secondary border-t-transparent rounded-full animate-spin" />
                  Sending...
                </span>
              ) : (
                <>
                  <Icon name="notifications" className="text-[18px]" />
                  Send Notification
                </>
              )}
            </button>
          </form>

          {pushResult && (
            <div
              className={`mt-4 px-4 py-3 rounded-lg text-body-sm flex items-start gap-2 ${
                pushResult.ok
                  ? "bg-[#E8F5E9] text-[#2E7D32]"
                  : "bg-[#FFEBEE] text-[#C62828]"
              }`}
            >
              <Icon name={pushResult.ok ? "check_circle" : "error"} className="text-[18px] shrink-0 mt-0.5" />
              <span>{pushResult.msg}</span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
