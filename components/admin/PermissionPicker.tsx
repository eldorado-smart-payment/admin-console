"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { inputCls } from "@/components/ui/kit";
import { listPermissions } from "@/lib/staffApi";
import { useApi, useDebounced } from "@/lib/useApi";

/** Removable chips for a list of "app_label.codename" permission strings. */
export function PermissionChips({ permissions, onRemove, busy }: {
  permissions: string[];
  onRemove?: (p: string) => void;
  busy?: boolean;
}) {
  if (permissions.length === 0) return <p className="text-body-sm text-outline">None</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {permissions.map((p) => (
        <span key={p} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-surface-container text-[12px] font-mono">
          {p}
          {onRemove && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRemove(p)}
              aria-label={`Remove ${p}`}
              className="text-outline hover:text-error disabled:opacity-40"
            >
              <Icon name="close" className="text-[14px]" />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

/** Search the permission catalogue (§6) and pick permissions not already in `exclude`. */
export function PermissionPicker({ exclude, onPick, disabled }: {
  exclude: string[];
  onPick: (permission: string) => void;
  disabled?: boolean;
}) {
  const [term, setTerm] = useState("");
  const search = useDebounced(term.trim(), 300);
  const { data, loading, error } = useApi(
    () => listPermissions({ search, page_size: 15 }),
    search ? `perm:${search}` : null,
  );
  const options = (data?.data ?? []).filter((p) => !exclude.includes(p.permission));

  return (
    <div className="relative">
      <input
        className={inputCls}
        placeholder="Search permissions, e.g. financial_audit or adminuser"
        value={term}
        disabled={disabled}
        onChange={(e) => setTerm(e.target.value)}
      />
      {search && (
        <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-outline-variant rounded-lg shadow-lg max-h-64 overflow-y-auto">
          {error ? (
            <p className="p-2 text-[12px] text-error">{error}</p>
          ) : loading ? (
            <p className="p-2 text-[12px] text-outline">Searching…</p>
          ) : options.length === 0 ? (
            <p className="p-2 text-[12px] text-outline">No matching permissions.</p>
          ) : (
            options.map((p) => (
              <button
                key={p.id}
                type="button"
                className="block w-full text-left px-3 py-2 hover:bg-surface-container-low"
                onClick={() => {
                  onPick(p.permission);
                  setTerm("");
                }}
              >
                <span className="block font-mono text-[12px] text-primary">{p.permission}</span>
                <span className="block text-[11px] text-on-surface-variant">{p.name}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
