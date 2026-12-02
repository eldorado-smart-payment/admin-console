"use client";

import { useState } from "react";
import { Alert, Field, Modal, Tag, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { displayValue, extraHint, isUnchanged, kindOf, toPayload, validate, valueToText } from "@/lib/config";
import { errorMessage } from "@/lib/format";
import { updateConfigSetting, type ConfigSetting } from "@/lib/staffApi";
import { SOURCE_LABEL } from "./source";

/** PATCH /staff/config/{key}/ (§15). */
export function EditSettingModal({ setting, onClose, onSaved }: {
  setting: ConfigSetting;
  onClose: () => void;
  onSaved: (updated: ConfigSetting) => void;
}) {
  const kind = kindOf(setting);
  const initial = valueToText(setting.value);
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlimited = kind === "int_or_unlimited" && text.trim().toLowerCase() === "unlimited";
  const problem = validate(kind, text, setting.key);
  const hint = extraHint(kind, setting.key);
  const unchanged = isUnchanged(kind, text, setting.value);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await updateConfigSetting(setting.key, toPayload(kind, text));
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err, "Could not save the setting"));
      setSaving(false);
    }
  };

  const input = (() => {
    switch (kind) {
      case "text":
        return (
          <textarea
            className={`${inputCls} min-h-20`}
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        );
      case "int_or_unlimited":
        return (
          <div className="flex items-center gap-3">
            <input
              className={inputCls}
              inputMode="numeric"
              disabled={unlimited}
              value={unlimited ? "" : text}
              placeholder={unlimited ? "Unlimited" : ""}
              onChange={(e) => setText(e.target.value)}
            />
            <label className="flex items-center gap-1.5 text-body-sm whitespace-nowrap">
              <input
                type="checkbox"
                checked={unlimited}
                onChange={(e) => setText(e.target.checked ? "unlimited" : "")}
              />
              Unlimited
            </label>
          </div>
        );
      default: {
        const numeric = ["decimal", "int", "decimal_list", "timeout", "country_code"].includes(kind);
        const type =
          kind === "email" || kind === "sender_email" ? "email"
          : kind === "url" || kind === "callback_url" || kind === "provider_url" ? "url"
          : kind === "phone" ? "tel"
          : "text";
        return (
          <div className="flex items-center gap-2">
            <input
              className={`${inputCls} ${numeric ? "tabular-nums" : ""}`}
              type={type}
              inputMode={kind === "decimal" ? "decimal" : kind === "int" || kind === "timeout" || kind === "country_code" ? "numeric" : undefined}
              autoCapitalize="off"
              spellCheck={false}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {kind === "timeout" && <span className="text-body-sm text-on-surface-variant">seconds</span>}
          </div>
        );
      }
    }
  })();

  return (
    <Modal
      title={<span className="font-mono">{setting.key}</span>}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={saving || Boolean(problem) || unchanged} onClick={save}>
            {saving ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {setting.description && <p className="text-body-sm text-on-surface-variant">{setting.description}</p>}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
        <div>
          <dt className="text-[10px] font-bold text-outline uppercase">Current value</dt>
          <dd className="break-all">{displayValue(setting.value)} <Tag value={setting.source}>{SOURCE_LABEL[setting.source]}</Tag></dd>
        </div>
        <div>
          <dt className="text-[10px] font-bold text-outline uppercase">Built-in default</dt>
          <dd className="break-all">{displayValue(setting.default)}</dd>
        </div>
      </dl>
      <Field
        label="New value"
        hint={
          problem && text !== initial ? (
            <span className="text-error">{problem}</span>
          ) : (
            <>
              {setting.format}
              {hint && <span className="block">{hint}</span>}
            </>
          )
        }
      >
        {input}
      </Field>
      {!problem && !unchanged && (
        <Alert tone="warning">
          <span className="font-mono">{setting.key}</span>: {displayValue(setting.value)} → <b>{displayValue(toPayload(kind, text))}</b>.
          {" "}This takes effect on the next request, for every user.
        </Alert>
      )}
    </Modal>
  );
}
