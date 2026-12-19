"use client";

import { useState } from "react";
import { forbidden, NoAccess } from "@/components/cards/parts";
import { confirmDelete, writeError } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Field, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SearchField, btnDanger, btnPrimary, btnSecondary, inputCls,
  type Column, type Notice,
} from "@/components/ui/kit";
import { createFaq, deleteFaq, faqAnswers, listFaqs, updateFaq, type Faq } from "@/lib/supportApi";
import { useApi, useFilters } from "@/lib/useApi";

const QUESTION_MAX = 255;

const columns: Column<Faq>[] = [
  { key: "question", header: "Question", render: (f) => <p className="font-bold text-primary max-w-[32rem]">{f.question}</p> },
  {
    key: "answers",
    header: "Answer",
    render: (f) => {
      const answers = faqAnswers(f.answers);
      return (
        <p className="max-w-[28rem] truncate text-on-surface-variant">
          {answers[0] ?? "—"}
          {answers.length > 1 && <span className="text-outline"> (+{answers.length - 1} more)</span>}
        </p>
      );
    },
  },
];

export default function FaqsPage() {
  const { filters, set, reset, page, setPage } = useFilters({ search: "" });
  const query = { ...filters, page, page_size: 25 };
  const list = useApi(() => listFaqs(query), `faqs:${JSON.stringify(query)}`);
  const [editing, setEditing] = useState<Faq | "new" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  if (forbidden(list.error) && !list.data) return <NoAccess what="FAQs" permission="misc.view_faqs" />;

  return (
    <>
      <PageHeader
        crumbs={["Support", "FAQs"]}
        title="FAQs"
        description="The questions and answers the app shows on its help screen."
        actions={
          <button className={btnPrimary} onClick={() => setEditing("new")}>
            <Icon name="add" className="text-[18px]" /> New FAQ
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Question" />
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(f) => f.id} loading={list.loading} error={list.error} empty="No FAQs yet." onRowClick={setEditing} />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
      {editing && (
        <FaqModal
          faq={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            setNotice({ tone: "success", text });
            list.reload();
          }}
        />
      )}
    </>
  );
}

function FaqModal({ faq, onClose, onDone }: { faq: Faq | null; onClose: () => void; onDone: (text: string) => void }) {
  const [question, setQuestion] = useState(faq?.question ?? "");
  // One answer per paragraph: a blank line starts the next one.
  const [answers, setAnswers] = useState(faqAnswers(faq?.answers).join("\n\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parts = answers.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const ready = question.trim() && parts.length > 0;

  const run = async (action: () => Promise<unknown>, success: string, fallback: string) => {
    setBusy(true);
    setError(null);
    let ok = false;
    let err: unknown = null;
    try {
      await action();
      ok = true;
    } catch (e) {
      err = e;
    }
    setBusy(false);
    if (ok) onDone(success);
    else setError(writeError(err, fallback));
  };

  const body = { question: question.trim(), answers: parts.length === 1 ? parts[0] : parts };
  const save = () => run(() => (faq ? updateFaq(faq.id, body) : createFaq(body)), faq ? "FAQ saved" : "FAQ added", "Couldn't save the FAQ");
  const remove = () => {
    if (faq && confirmDelete("this FAQ")) run(() => deleteFaq(faq.id), "FAQ deleted", "Couldn't delete the FAQ");
  };

  return (
    <Modal
      title={faq ? "Edit FAQ" : "New FAQ"}
      onClose={busy ? () => {} : onClose}
      wide
      footer={
        <>
          {faq && <button className={`${btnDanger} mr-auto`} onClick={remove} disabled={busy}>Delete</button>}
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || !ready}>{busy ? "Saving…" : faq ? "Save" : "Add FAQ"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Question" hint={`${question.length}/${QUESTION_MAX}`}>
        <input className={inputCls} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={QUESTION_MAX} disabled={busy} autoFocus />
      </Field>
      <Field label="Answer" hint="Leave a blank line between paragraphs or points; each shows as its own paragraph in the app.">
        <textarea className={`${inputCls} min-h-40`} value={answers} onChange={(e) => setAnswers(e.target.value)} disabled={busy} />
      </Field>
      {parts.length > 1 && <p className="text-[11px] text-outline">Saved as {parts.length} paragraphs.</p>}
    </Modal>
  );
}
