"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Field, PageHeader, Panel, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import { createBroadcast } from "@/lib/staffApi";

export default function NewEmailPage() {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [preheader, setPreheader] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await createBroadcast({ subject: subject.trim(), preheader: preheader.trim() });
      router.replace(`/notifications/emails/${res.data.id}/edit`);
    } catch (err) {
      setError(errorMessage(err, "Could not create the email"));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader crumbs={["Notifications", "Email broadcasts", "New email"]} title="New email" description="Name it, then design it in the builder." />
      <Panel>
        <form onSubmit={submit} className="p-4 space-y-4 max-w-2xl">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Subject" hint={`${subject.length}/200 · what customers see in their inbox`}>
            <input className={inputCls} value={subject} maxLength={200} required autoFocus onChange={(e) => setSubject(e.target.value)} placeholder="December offers" />
          </Field>
          <Field label="Preheader (optional)" hint={`${preheader.length}/255 · the preview text shown beside the subject`}>
            <input className={inputCls} value={preheader} maxLength={255} onChange={(e) => setPreheader(e.target.value)} placeholder="2% back on every bill this month" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={btnPrimary} disabled={busy || !subject.trim()}>
              {busy ? "Creating…" : "Create and open the builder"}
            </button>
            <Link href="/notifications/emails" className={btnSecondary}>Cancel</Link>
          </div>
        </form>
      </Panel>
    </>
  );
}
