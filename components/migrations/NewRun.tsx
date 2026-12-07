"use client";

/** Start a batch run: choose who, preview the count and time, then type the confirmation the preview gives. */
import Link from "next/link";
import { useState } from "react";
import { ConfirmPhrase, SCOPE_LABEL, runHref } from "@/components/migrations/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, Panel, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatCount } from "@/lib/format";
import { RUN_SCOPES, previewMigrationRun, startMigrationRun, type MigrationRun, type RunBody, type RunPreview, type RunScope } from "@/lib/staffApi";

/** "12, 15 40\n99" → [12, 15, 40, 99]; anything that isn't a whole number is reported. */
export function parseUserIds(text: string): { ids: number[]; invalid: string[] } {
  const parts = text.split(/[\s,;]+/).map((p) => p.trim()).filter(Boolean);
  const ids: number[] = [];
  const invalid: string[] = [];
  for (const p of parts) {
    if (/^\d+$/.test(p)) {
      const n = Number(p);
      if (!ids.includes(n)) ids.push(n);
    } else invalid.push(p);
  }
  return { ids, invalid };
}

const duration = (min: number) => (min < 60 ? `${formatCount(min)} min` : `${Math.floor(min / 60)} h ${min % 60} min`);

export function NewRunPanel({ onStarted, disabledReason }: { onStarted: (run: MigrationRun) => void; disabledReason?: string | null }) {
  const [scope, setScope] = useState<RunScope>("user_ids");
  const [userIds, setUserIds] = useState("");
  const [limit, setLimit] = useState("20");
  const [perMinute, setPerMinute] = useState("30");
  const [preview, setPreview] = useState<RunPreview | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<"preview" | "start" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = parseUserIds(userIds);
  const pm = Number(perMinute);
  const pmInvalid = !Number.isInteger(pm) || pm < 1 || pm > 300;
  const idsInvalid = scope === "user_ids" && (parsed.ids.length === 0 || parsed.invalid.length > 0);

  const body = (): RunBody => ({
    scope,
    ...(scope === "user_ids" ? { user_ids: parsed.ids } : {}),
    ...(limit ? { limit: Number(limit) } : {}),
    per_minute: pm,
  });
  const edit = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPreview(null);
    setTyped("");
  };

  const doPreview = async () => {
    setBusy("preview");
    setError(null);
    try {
      setPreview(await previewMigrationRun(body()));
      setTyped("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const start = async () => {
    if (!preview) return;
    setBusy("start");
    setError(null);
    try {
      const res = await startMigrationRun({ ...body(), confirm: typed.trim() });
      setPreview(null);
      setTyped("");
      onStarted(res.data);
    } catch (err) {
      // A wrong confirmation returns the fresh preview in `errors`: show it so the user can retype.
      if (err instanceof ApiError && err.status === 400 && err.body?.errors && typeof err.body.errors === "object" && "confirm_text" in err.body.errors) {
        setPreview(err.body.errors as RunPreview);
        setTyped("");
      }
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel title="New batch run">
      <div className="p-4 space-y-4">
        {disabledReason && <Alert tone="warning">{disabledReason}</Alert>}
        <fieldset className="space-y-2">
          <legend className="text-[10px] font-bold text-outline uppercase mb-1">Who</legend>
          <div className="grid sm:grid-cols-2 gap-2">
            {RUN_SCOPES.map((s) => (
              <label key={s} className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer text-body-sm ${scope === s ? "border-primary bg-primary/5 font-bold text-primary" : "border-outline-variant"}`}>
                <input type="radio" name="scope" checked={scope === s} onChange={() => edit(setScope)(s)} /> {SCOPE_LABEL[s]}
              </label>
            ))}
          </div>
          <p className="text-[11px] text-outline">Customers in needs review, in progress or rolled back are never included.</p>
        </fieldset>

        {scope === "user_ids" && (
          <label className="block space-y-1">
            <span className="text-[10px] font-bold text-outline uppercase">User ids</span>
            <textarea className={`${inputCls} min-h-20 font-mono`} value={userIds} onChange={(e) => edit(setUserIds)(e.target.value)} placeholder="5012, 5013, 5020" />
            <span className={`block text-[11px] ${parsed.invalid.length ? "text-error" : "text-outline"}`}>
              {parsed.invalid.length ? `Not ids: ${parsed.invalid.slice(0, 5).join(", ")}` : `${formatCount(parsed.ids.length)} customer${parsed.ids.length === 1 ? "" : "s"}`}
            </span>
          </label>
        )}

        <div className="flex flex-wrap gap-4">
          <label className="block">
            <span className="block text-[10px] font-bold text-outline uppercase mb-1">Limit (optional)</span>
            <input className={`${inputCls} w-32`} inputMode="numeric" value={limit} placeholder="No limit" onChange={(e) => edit(setLimit)(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label className="block">
            <span className="block text-[10px] font-bold text-outline uppercase mb-1">Per minute (1–300)</span>
            <input className={`${inputCls} w-32 ${pmInvalid ? "border-error" : ""}`} inputMode="numeric" value={perMinute} onChange={(e) => edit(setPerMinute)(e.target.value.replace(/\D/g, ""))} />
          </label>
          <button className={`${btnSecondary} self-end`} disabled={!!busy || pmInvalid || idsInvalid} onClick={doPreview}>
            <Icon name="visibility" className="text-[16px]" /> {busy === "preview" ? "Counting…" : "Preview"}
          </button>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        {preview && (
          <div className="rounded-lg border border-outline-variant p-4 space-y-3 bg-surface-container-lowest">
            <div className="grid grid-cols-3 gap-3">
              <div><p className="text-[10px] uppercase font-bold text-outline">Customers</p><p className="text-headline-md font-bold tabular-nums text-primary">{formatCount(preview.total)}</p></div>
              <div><p className="text-[10px] uppercase font-bold text-outline">Per minute</p><p className="text-headline-md font-bold tabular-nums text-primary">{formatCount(preview.per_minute)}</p></div>
              <div><p className="text-[10px] uppercase font-bold text-outline">About</p><p className="text-headline-md font-bold tabular-nums text-primary">{duration(preview.estimated_minutes)}</p></div>
            </div>
            {!preview.switch_enabled && <Alert tone="warning">The master switch is off. Starting will be refused until migrations are enabled.</Alert>}
            {preview.open_run && (
              <Alert tone="warning">
                Run <Link className="font-bold underline" href={runHref(preview.open_run.id)}>#{preview.open_run.id}</Link> is still {preview.open_run.status}. Only one run can be open at a time.
              </Alert>
            )}
            {preview.sample.length > 0 && (
              <div>
                <p className="text-[10px] uppercase font-bold text-outline mb-1">Sample</p>
                <ul className="text-[12px] grid sm:grid-cols-2 gap-x-4">
                  {preview.sample.slice(0, 10).map((u) => (
                    <li key={u.id} className="truncate"><span className="font-mono text-outline">#{u.id}</span> {[u.first_name, u.last_name].filter(Boolean).join(" ") || "—"} · {u.email}</li>
                  ))}
                </ul>
              </div>
            )}
            {preview.total > 0 && (
              <>
                <ConfirmPhrase phrase={preview.confirm_text} value={typed} onChange={setTyped} />
                <button
                  className={btnPrimary}
                  disabled={!!busy || typed.trim() !== preview.confirm_text || !preview.switch_enabled || !!preview.open_run}
                  onClick={start}
                >
                  <Icon name="play_arrow" className="text-[16px]" /> {busy === "start" ? "Starting…" : `Start run for ${formatCount(preview.total)}`}
                </button>
              </>
            )}
            {preview.total === 0 && <p className="text-body-sm text-on-surface-variant">Nobody to migrate in this selection.</p>}
          </div>
        )}
        <p className="text-[11px] text-outline">
          A run pauses itself after 5 failures in a row, when more than 5% have failed (from the 20th customer on), or if migrations are switched off.
        </p>
      </div>
    </Panel>
  );
}
