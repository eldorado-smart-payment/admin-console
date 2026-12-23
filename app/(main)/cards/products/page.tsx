"use client";

import Link from "next/link";
import { useState } from "react";
import { ProductForm } from "@/components/cards/ProductForm";
import { NoAccess, forbidden } from "@/components/cards/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SelectField, Tag, btnDanger, btnLink, btnPrimary, btnSecondary, type Column, type Notice,
} from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatCount } from "@/lib/format";
import { CARD_CURRENCIES, deleteCardProduct, formatCardMoney, fromMinor, listCardProducts, updateCardProduct, type CardProduct } from "@/lib/cardsApi";
import { useApi, useFilters } from "@/lib/useApi";

const minor = (v: unknown, currency: string) => formatCardMoney(fromMinor(v), currency);

export default function CardProductsPage() {
  const { filters, set, reset, page, setPage } = useFilters({ currency: "", is_active: "" });
  const query = { ...filters, page };
  const list = useApi(() => listCardProducts(query), `card-products:${JSON.stringify(query)}`);
  const all = useApi(() => listCardProducts({}), "card-products:all");
  const [editing, setEditing] = useState<{ product: CardProduct | null } | null>(null);
  const [deleting, setDeleting] = useState<CardProduct | null>(null);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const products = list.data?.data ?? [];

  const refresh = () => {
    list.reload();
    all.reload();
  };

  const toggle = async (p: CardProduct) => {
    setBusyId(p.id);
    let failure: unknown = null;
    let res: Awaited<ReturnType<typeof updateCardProduct>> | null = null;
    try {
      res = await updateCardProduct(p.id, { is_active: !p.is_active });
    } catch (err) {
      failure = err;
    }
    setBusyId(null);
    if (res) {
      setNotice({ tone: "success", text: `“${p.name}” ${res.data.is_active ? "activated" : "deactivated"}.` });
      refresh();
      return;
    }
    setNotice({ tone: "error", text: forbidden(failure) ? "You don't have permission to edit card products." : errorMessage(failure, "Couldn't update the product") });
  };

  const columns: Column<CardProduct>[] = [
    {
      key: "name",
      header: "Product",
      render: (p) => (
        <div>
          <p className="font-bold">{p.name}</p>
          <p className="font-mono text-[11px] text-on-surface-variant">{p.key}</p>
        </div>
      ),
    },
    { key: "currency", header: "Currency", render: (p) => p.currency },
    { key: "limit", header: "Limit", align: "right", render: (p) => p.limit_display ?? minor(p.card_limit, p.currency), sortValue: (p) => Number(p.card_limit) },
    { key: "creation_fee", header: "Creation fee", align: "right", render: (p) => minor(p.creation_fee, p.currency) },
    { key: "subsequent", header: "Later cards", align: "right", render: (p) => minor(p.subsequent_creation_fee, p.currency) },
    { key: "topup", header: "Initial top-up", align: "right", render: (p) => minor(p.initial_topup_amount, p.currency) },
    {
      key: "fees",
      header: "Fees",
      render: (p) => {
        const parts = [
          ["Fund", p.topup_fee_percentage],
          ["Withdraw", p.withdrawal_fee_percentage],
          ["Spend", p.transaction_fee_percentage],
          ["Foreign", p.foreign_transaction_fee_percentage],
        ].filter(([, v]) => v !== undefined && v !== null && Number(v) > 0);
        return parts.length ? (
          <span className="text-[12px] whitespace-nowrap">{parts.map(([l, v]) => `${l} ${Number(v)}%`).join(" · ")}</span>
        ) : (
          <span className="text-outline">None</span>
        );
      },
    },
    { key: "issuer", header: "Issuer", render: (p) => [p.issuer, p.type].filter(Boolean).join(" · ") || "—" },
    {
      key: "status",
      header: "Customers",
      render: (p) =>
        !p.is_active ? (
          <Tag tone="grey">Inactive</Tag>
        ) : p.offered === false ? (
          <span title={`Active, but ${p.currency} limit isn't in CARD_${p.currency}_LIMITS`}>
            <Tag tone="amber">Not offered</Tag>
            <Link href="/cards/settings" className="block text-[11px] text-secondary font-bold hover:underline mt-0.5">Add the limit</Link>
          </span>
        ) : (
          <Tag tone="green">Offered</Tag>
        ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (p) => (
        <span className="inline-flex gap-3 whitespace-nowrap">
          <button className={btnLink} onClick={() => setEditing({ product: p })}>Edit</button>
          <button className={btnLink} onClick={() => toggle(p)} disabled={busyId === p.id}>{p.is_active ? "Deactivate" : "Activate"}</button>
          <button className={`${btnLink} text-error`} onClick={() => setDeleting(p)}>Delete</button>
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Cards", "Card products"]}
        title="Card products"
        description="The cards customers can choose from, with their limits, fees and first top-up."
        actions={
          <button className={btnPrimary} onClick={() => setEditing({ product: null })}>
            <Icon name="add" className="text-[16px]" /> New product
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {all.data && all.data.count === 0 && (
        <Alert tone="warning">
          There are no card products yet, so customers can&apos;t create cards. Create USD $5,000, USD $10,000 and NGN ₦1,000,000: <b>New product</b> fills them in for you.
        </Alert>
      )}
      <FilterBar onReset={reset}>
        <SelectField label="Currency" value={filters.currency} onChange={(v) => set("currency", v)} options={CARD_CURRENCIES.map((c) => ({ value: c, label: c }))} className="w-32" />
        <SelectField label="Status" value={filters.is_active} onChange={(v) => set("is_active", v)} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} className="w-36" />
      </FilterBar>
      {forbidden(list) ? (
        <NoAccess what="Card products" permission="view card type" />
      ) : (
        <Panel title={list.data ? `${formatCount(list.data.count)} product${list.data.count === 1 ? "" : "s"}` : "Products"}>
          <DataTable columns={columns} rows={products} rowKey={(p) => String(p.id)} loading={list.loading} error={list.data ? null : list.error} empty="No card products match." />
          <Pager meta={list.data} onPage={setPage} />
        </Panel>
      )}

      {editing && (
        <ProductForm
          product={editing.product}
          existing={(all.data?.data ?? []).filter((p) => p.id !== editing.product?.id)}
          onClose={() => setEditing(null)}
          onSaved={(_p, message) => {
            setEditing(null);
            setNotice({ tone: "success", text: message });
            refresh();
          }}
        />
      )}
      {deleting && (
        <DeleteProduct
          product={deleting}
          onClose={() => setDeleting(null)}
          onDeactivate={() => {
            const p = deleting;
            setDeleting(null);
            if (p.is_active) toggle(p);
          }}
          onDeleted={(message) => {
            setDeleting(null);
            setNotice({ tone: "success", text: message });
            refresh();
          }}
        />
      )}
    </>
  );
}

/** `cards_in_use` from a 409, wherever the server put it. */
function cardsInUse(err: unknown): number | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const b = (err.body ?? {}) as Record<string, unknown>;
  const n = b.cards_in_use ?? (b.errors as Record<string, unknown> | undefined)?.cards_in_use ?? (b.data as Record<string, unknown> | undefined)?.cards_in_use;
  return Number.isFinite(Number(n)) ? Number(n) : 0;
}

function DeleteProduct({ product, onClose, onDeleted, onDeactivate }: {
  product: CardProduct;
  onClose: () => void;
  onDeleted: (message: string) => void;
  onDeactivate: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inUse, setInUse] = useState<number | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    let failure: unknown = null;
    let res: Awaited<ReturnType<typeof deleteCardProduct>> | null = null;
    try {
      res = await deleteCardProduct(product.id);
    } catch (err) {
      failure = err;
    }
    setBusy(false);
    if (res) {
      onDeleted(res.message || `“${product.name}” deleted.`);
      return;
    }
    const n = cardsInUse(failure);
    if (n !== null) setInUse(n);
    else setError(forbidden(failure) ? "You don't have permission to delete card products." : errorMessage(failure, "Couldn't delete the product"));
  };

  return (
    <Modal
      title={`Delete “${product.name}”?`}
      onClose={onClose}
      footer={
        inUse !== null ? (
          <>
            <button className={btnSecondary} onClick={onClose}>Close</button>
            {product.is_active && <button className={btnPrimary} onClick={onDeactivate}>Deactivate instead</button>}
          </>
        ) : (
          <>
            <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
            <button className={btnDanger} onClick={remove} disabled={busy}>{busy ? "Deleting…" : "Delete"}</button>
          </>
        )
      }
    >
      {inUse !== null ? (
        <Alert tone="warning">
          It can&apos;t be deleted: {inUse ? <b>{formatCount(inUse)}</b> : "some"} customer card{inUse === 1 ? " is" : "s are"} on this currency and limit.
          {product.is_active ? " Deactivate it instead so no new cards are made on it." : " It's already inactive, so customers can't choose it."}
        </Alert>
      ) : (
        <p className="text-body-sm">
          {product.currency} {product.limit_display ?? ""} (<span className="font-mono">{product.key}</span>) will be removed. Customers holding cards on it stop it from being deleted.
        </p>
      )}
      {error && <Alert tone="error">{error}</Alert>}
    </Modal>
  );
}
