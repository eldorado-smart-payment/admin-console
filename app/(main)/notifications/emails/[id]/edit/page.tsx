"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { EmailBuilder, type EmailBuilderHandle } from "@/components/email/EmailBuilder";
import { PreviewPane, SendBroadcastModal, TestEmailModal, formatBytes } from "@/components/email/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, Field, Loading, Modal, NoticeBar, PageHeader, Panel, Tag, btnDanger, btnPrimary, btnSecondary, inputCls,
  type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime } from "@/lib/format";
import {
  deleteBroadcast, getBroadcast, getBroadcastSummary, previewBroadcast, previewBroadcastHtml, updateBroadcast,
  type Broadcast, type BroadcastDesign, type BroadcastPreview,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const MAX_HTML_BYTES = 512 * 1024;
const AUTOSAVE_MS = 1500;

const hasDesign = (d: BroadcastDesign) => !!d && Object.keys(d).length > 0;
const byteLength = (s: string) => new Blob([s]).size;

type Draft = { subject: string; preheader: string; html: string; design: BroadcastDesign };
type SaveState = { status: "saved" | "saving" | "error"; at?: string | null; error?: string };

export default function EditEmailPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const { data, error } = useApi(() => getBroadcast(id), `broadcast:${id}`);

  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data) return <Loading label="Opening the email..." />;
  if (data.status !== "draft") {
    return (
      <>
        <PageHeader crumbs={["Notifications", "Email broadcasts", data.subject]} title={data.subject} />
        <Alert tone="info">
          This email is <b>{data.status}</b>, so it can&apos;t be edited any more.{" "}
          <Link href={`/notifications/emails/${data.id}`} className="font-bold underline">See how it&apos;s doing</Link>
        </Alert>
      </>
    );
  }
  return <Editor initial={data} />;
}

function Editor({ initial }: { initial: Broadcast }) {
  const router = useRouter();
  const id = initial.id;
  const builderRef = useRef<EmailBuilderHandle>(null);

  const [draft, setDraft] = useState<Draft>({
    subject: initial.subject,
    preheader: initial.preheader ?? "",
    html: initial.html ?? "",
    design: initial.design ?? null,
  });
  const [mode, setMode] = useState<"builder" | "code">(initial.html && !hasDesign(initial.design) ? "code" : "builder");

  // Autosave bookkeeping: every edit bumps `rev`; a save records the rev it wrote.
  const latest = useRef(draft);
  const revRef = useRef(0);
  const savedRevRef = useRef(0);
  const inFlight = useRef<Promise<void> | null>(null);
  const [rev, setRev] = useState(0);
  const [savedRev, setSavedRev] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>({ status: "saved", at: initial.updated_at });

  const [notice, setNotice] = useState<Notice>(null);
  const [preview, setPreview] = useState<BroadcastPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [sendDialog, setSendDialog] = useState<{ warnings: string[]; audience: number | null } | null>(null);
  const [preparingSend, setPreparingSend] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const edit = (patch: Partial<Draft>) => {
    latest.current = { ...latest.current, ...patch };
    revRef.current += 1;
    setDraft(latest.current);
    setRev(revRef.current);
  };

  /** Writes the latest edits. Resolves once they are saved; rejects if the save fails. */
  const save = async (): Promise<void> => {
    if (inFlight.current) await inFlight.current.catch(() => undefined);
    const target = revRef.current;
    if (target === savedRevRef.current) return;
    const body = latest.current;
    if (!body.subject.trim()) {
      setSaveState({ status: "error", error: "Add a subject to save" });
      throw new Error("Add a subject to save");
    }
    if (byteLength(body.html) > MAX_HTML_BYTES) {
      setSaveState({ status: "error", error: "The HTML is over 512 KB. Use fewer or smaller inline images." });
      throw new Error("The HTML is over 512 KB");
    }
    setSaveState({ status: "saving" });
    const p = updateBroadcast(id, { subject: body.subject.trim(), preheader: body.preheader.trim(), html: body.html, design: body.design })
      .then((res) => {
        savedRevRef.current = target;
        setSavedRev(target);
        setSaveState({ status: "saved", at: res.data.updated_at });
      })
      .catch((err) => {
        setSaveState({ status: "error", error: errorMessage(err, "Could not save") });
        throw err;
      })
      .finally(() => {
        inFlight.current = null;
      });
    inFlight.current = p;
    await p;
  };

  const autoSave = useEffectEvent(() => {
    save().catch(() => undefined);
  });

  useEffect(() => {
    if (rev === savedRev) return;
    const t = setTimeout(autoSave, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [rev, savedRev]);

  // Warn before leaving the page with unsaved edits.
  const dirty = rev !== savedRev;
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  /** In builder mode, take the builder's newest HTML before previewing or sending. */
  const syncFromBuilder = async () => {
    if (mode !== "builder" || !builderRef.current) return;
    const out = await builderRef.current.exportNow();
    if (out.html !== latest.current.html) edit({ html: out.html, design: out.design });
  };

  const openPreview = async () => {
    setPreviewing(true);
    setNotice(null);
    try {
      await syncFromBuilder();
      const d = latest.current;
      const res = await previewBroadcastHtml({ subject: d.subject, preheader: d.preheader, html: d.html });
      setPreview(res.data);
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err, "Could not build the preview") });
    } finally {
      setPreviewing(false);
    }
  };

  const flush = async () => {
    await syncFromBuilder();
    await save();
  };

  const openSend = async () => {
    setPreparingSend(true);
    setNotice(null);
    try {
      await flush();
      if (!latest.current.html.trim()) throw new Error("The email has no content yet");
      const [pv, summary] = await Promise.all([previewBroadcast(id), getBroadcastSummary(1).catch(() => null)]);
      setSendDialog({ warnings: pv.warnings, audience: summary?.audience.subscribed ?? null });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setPreparingSend(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete the draft "${draft.subject}"? This can't be undone.`)) return;
    setDeleting(true);
    try {
      await deleteBroadcast(id);
      savedRevRef.current = revRef.current;
      setSavedRev(revRef.current);
      router.push("/notifications/emails");
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
      setDeleting(false);
    }
  };

  const switchMode = (next: "builder" | "code") => {
    if (next === mode) return;
    if (next === "code" && hasDesign(draft.design)) {
      const ok = window.confirm(
        "Editing the HTML by hand disconnects it from the builder. Your builder design is kept until you change the code; after that, reopening the builder starts from an empty design.",
      );
      if (!ok) return;
    }
    if (next === "builder" && !hasDesign(draft.design) && draft.html.trim()) {
      const ok = window.confirm(
        "The builder can't open hand-written HTML. It starts from an empty design, and your first change in the builder replaces this HTML. Continue?",
      );
      if (!ok) return;
    }
    setMode(next);
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    edit({ html: text, design: null });
  };

  const size = byteLength(draft.html);

  return (
    <>
      <PageHeader
        crumbs={["Notifications", "Email broadcasts", "Edit"]}
        title={<span className="flex flex-wrap items-center gap-2">{draft.subject || "(no subject)"} <Tag value="draft" /></span>}
        description={<SaveStatus state={saveState} dirty={dirty} onRetry={() => save().catch(() => undefined)} />}
        actions={
          <>
            <button className={btnSecondary} disabled={previewing} onClick={openPreview}>
              <Icon name="visibility" className="text-[16px]" /> {previewing ? "Building…" : "Preview"}
            </button>
            <button
              className={btnSecondary}
              onClick={async () => {
                try {
                  await flush();
                  setTesting(true);
                } catch (err) {
                  setNotice({ tone: "error", text: errorMessage(err) });
                }
              }}
            >
              <Icon name="outgoing_mail" className="text-[16px]" /> Send test
            </button>
            <button className={btnPrimary} disabled={preparingSend} onClick={openSend}>
              <Icon name="send" className="text-[16px]" /> {preparingSend ? "Checking…" : "Send…"}
            </button>
            <button className={btnDanger} disabled={deleting} onClick={remove} aria-label="Delete draft">
              <Icon name="delete" className="text-[16px]" />
            </button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      <Panel>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Subject" hint={`${draft.subject.length}/200`}>
            <input className={inputCls} value={draft.subject} maxLength={200} onChange={(e) => edit({ subject: e.target.value })} />
          </Field>
          <Field label="Preheader" hint={`${draft.preheader.length}/255 · inbox preview text beside the subject`}>
            <input className={inputCls} value={draft.preheader} maxLength={255} onChange={(e) => edit({ preheader: e.target.value })} />
          </Field>
        </div>
      </Panel>

      <Panel
        title={
          <span className="flex gap-1 p-1 bg-surface-container-low rounded-lg w-fit">
            {(["builder", "code"] as const).map((m) => (
              <button
                key={m}
                onClick={() => switchMode(m)}
                className={`px-3 py-1 text-label-md font-bold rounded-md ${mode === m ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container"}`}
              >
                {m === "builder" ? "Builder" : "HTML code"}
              </button>
            ))}
          </span>
        }
        actions={
          <span className={`text-[12px] self-center ${size > MAX_HTML_BYTES ? "text-error font-bold" : "text-outline"}`}>
            {formatBytes(size)} of 512 KB
          </span>
        }
      >
        {mode === "builder" ? (
          <>
            <p className="px-4 pt-3 text-[12px] text-on-surface-variant">
              Use <b>Merge tags</b> in the text toolbar for <code>{"{{first_name}}"}</code>, <code>{"{{name}}"}</code> and{" "}
              <code>{"{{unsubscribe_url}}"}</code>. Without an unsubscribe link, the server adds a small footer with one.
              <span className="md:hidden"> The builder works best on a larger screen.</span>
            </p>
            <EmailBuilder
              ref={builderRef}
              design={draft.design}
              onChange={(out) => edit({ html: out.html, design: out.design })}
              onError={(message) => setNotice({ tone: "error", text: message })}
            />
          </>
        ) : (
          <div className="p-4 space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-on-surface-variant">
              <label className={`${btnSecondary} cursor-pointer`}>
                <Icon name="upload_file" className="text-[16px]" /> Import .html file
                <input type="file" accept=".html,.htm,text/html" className="sr-only" onChange={(e) => importFile(e.target.files?.[0])} />
              </label>
              <span>Paste finished email HTML. Scripts, forms and non-https images are removed when it&apos;s sent; the preview lists what.</span>
            </div>
            <textarea
              className={`${inputCls} font-mono text-[12px] h-[60dvh] min-h-[360px]`}
              spellCheck={false}
              value={draft.html}
              onChange={(e) => edit({ html: e.target.value, design: null })}
              placeholder="<!DOCTYPE html><html>…</html>"
            />
          </div>
        )}
      </Panel>

      {preview && (
        <Modal title="Preview" wide onClose={() => setPreview(null)}>
          <PreviewPane preview={preview} />
        </Modal>
      )}
      {testing && <TestEmailModal id={id} beforeSend={flush} onClose={() => setTesting(false)} />}
      {sendDialog && (
        <SendBroadcastModal
          broadcast={{ id, subject: draft.subject.trim() }}
          audience={sendDialog.audience}
          warnings={sendDialog.warnings}
          onClose={() => setSendDialog(null)}
          onSent={() => router.push(`/notifications/emails/${id}`)}
        />
      )}
    </>
  );
}

function SaveStatus({ state, dirty, onRetry }: { state: SaveState; dirty: boolean; onRetry: () => void }) {
  if (state.status === "saving") return <span className="text-outline">Saving…</span>;
  if (state.status === "error")
    return (
      <span className="text-error">
        Not saved: {state.error}{" "}
        <button className="underline font-bold" onClick={onRetry}>Retry</button>
      </span>
    );
  if (dirty) return <span className="text-outline">Unsaved changes</span>;
  return <span className="text-outline">Saved {state.at ? formatDateTime(state.at) : ""}</span>;
}
