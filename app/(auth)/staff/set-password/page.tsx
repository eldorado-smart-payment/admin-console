"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthShell } from "@/components/layout/AuthShell";
import { Alert, Field, btnPrimary, inputCls } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { setPassword } from "@/lib/staffApi";


export default function SetPasswordPage() {
  return (
    <AuthShell title="Set your password" subtitle="Choose a password for your admin dashboard account. You'll sign in with it afterwards.">
      <Suspense fallback={<p className="text-body-sm text-on-surface-variant">Loading…</p>}>
        <SetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}

function SetPasswordForm() {
  const params = useSearchParams();
  const uid = params?.get("uid") ?? "";
  const token = params?.get("token") ?? "";

  const [password, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!uid || !token) {
    return (
      <Alert tone="error">
        This link is incomplete. Open the &quot;Set your password&quot; button in your invitation email again, or ask an administrator to resend your invitation.
      </Alert>
    );
  }

  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="success">{done}</Alert>
        <Link href="/" className={`${btnPrimary} w-full py-3`}>Go to sign in</Link>
      </div>
    );
  }

  const mismatch = confirm.length > 0 && password !== confirm;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await setPassword({ uid, token, password, confirm_password: confirm });
      setDone(res.message || "Password set. You can now sign in.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError("Too many attempts. Please wait an hour and try again.");
      } else {
        setError(errorMessage(err, "Could not set your password"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="New password">
        <input
          className={inputCls}
          type={show ? "text" : "password"}
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPw(e.target.value)}
        />
      </Field>
      <Field label="Confirm password" hint={mismatch ? <span className="text-error">Passwords don&apos;t match.</span> : undefined}>
        <input
          className={inputCls}
          type={show ? "text" : "password"}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </Field>
      <label className="flex items-center gap-2 text-body-sm text-on-surface-variant">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
      </label>
      <button type="submit" className={`${btnPrimary} w-full py-3`} disabled={submitting || !password || password !== confirm}>
        {submitting ? "Saving…" : "Set password"}
      </button>
      <p className="text-[11px] text-outline">
        The link works once and expires after a few days. If it has expired, ask an administrator to resend your invitation.
      </p>
    </form>
  );
}
