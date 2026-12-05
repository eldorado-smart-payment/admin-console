"use client";

/**
 * The drag-and-drop email builder: Unlayer's editor, loaded from its CDN
 * (the same editor `react-email-editor` wraps), so no npm package is needed.
 *
 * The parent gets `{ html, design }` on every change and saves both: `html` is
 * what is sent, `design` reopens the email in the builder. Images go through
 * POST /staff/broadcasts/images/, so they live on our storage.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Alert, btnSecondary } from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import { uploadBroadcastImage, type BroadcastDesign } from "@/lib/staffApi";

const EMBED_SRC = "https://editor.unlayer.com/embed.js";

type ExportData = { html: string; design: BroadcastDesign };

type UnlayerEditor = {
  loadDesign: (design: unknown) => void;
  exportHtml: (cb: (data: ExportData) => void) => void;
  registerCallback: (name: string, cb: (...args: never[]) => void) => void;
  addEventListener: (name: string, cb: () => void) => void;
  destroy?: () => void;
};

declare global {
  interface Window {
    unlayer?: { createEditor: (options: Record<string, unknown>) => UnlayerEditor };
  }
}

let embedPromise: Promise<void> | null = null;

function loadEmbed(): Promise<void> {
  if (window.unlayer) return Promise.resolve();
  if (!embedPromise) {
    embedPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = EMBED_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        embedPromise = null;
        reject(new Error("Could not load the email builder. Check your connection, or switch to HTML code."));
      };
      document.body.appendChild(script);
    });
  }
  return embedPromise;
}

/** Placeholders each recipient gets their own value for (contract §1). */
const MERGE_TAGS = {
  name: { name: "Full name", value: "{{name}}" },
  first_name: { name: "First name", value: "{{first_name}}" },
  email: { name: "Email address", value: "{{email}}" },
  unsubscribe_url: { name: "Unsubscribe link", value: "{{unsubscribe_url}}" },
};

export type EmailBuilderHandle = { exportNow: () => Promise<ExportData> };

let counter = 0;

export const EmailBuilder = forwardRef<EmailBuilderHandle, {
  design: BroadcastDesign;
  onChange: (data: ExportData) => void;
  onError?: (message: string) => void;
}>(function EmailBuilder({ design, onChange, onError }, ref) {
  const [containerId] = useState(() => `email-builder-${++counter}`);
  const editorRef = useRef<UnlayerEditor | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Read through refs so the editor isn't rebuilt when the parent re-renders.
  const onChangeRef = useRef(onChange);
  const onErrorRef = useRef(onError);
  const initialDesign = useRef(design);
  useEffect(() => {
    onChangeRef.current = onChange;
    onErrorRef.current = onError;
  });

  useImperativeHandle(ref, () => ({
    exportNow: () =>
      new Promise<ExportData>((resolve, reject) => {
        const editor = editorRef.current;
        if (!editor) return reject(new Error("The email builder isn't ready yet"));
        editor.exportHtml((data) => resolve({ html: data.html, design: data.design }));
      }),
  }));

  useEffect(() => {
    let cancelled = false;
    loadEmbed()
      .then(() => {
        if (cancelled || !window.unlayer) return;
        const editor = window.unlayer.createEditor({
          id: containerId,
          displayMode: "email",
          mergeTags: MERGE_TAGS,
          appearance: { theme: "modern_light" },
          features: { textEditor: { spellChecker: true } },
        });
        editorRef.current = editor;

        editor.registerCallback("image", (async (
          file: { attachments: File[] },
          done: (r: { progress: number; url?: string }) => void,
        ) => {
          try {
            done({ progress: 10 });
            const uploaded = await uploadBroadcastImage(file.attachments[0]);
            done({ progress: 100, url: uploaded.url });
          } catch (err) {
            done({ progress: 0 });
            onErrorRef.current?.(errorMessage(err, "Image upload failed"));
          }
        }) as never);

        editor.addEventListener("editor:ready", () => {
          if (cancelled) return;
          if (initialDesign.current && Object.keys(initialDesign.current).length > 0) {
            editor.loadDesign(initialDesign.current);
          }
          setState("ready");
        });
        editor.addEventListener("design:updated", () => {
          editor.exportHtml((data) => onChangeRef.current({ html: data.html, design: data.design }));
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(errorMessage(err));
        setState("failed");
      });
    return () => {
      cancelled = true;
      editorRef.current?.destroy?.();
      editorRef.current = null;
      const el = document.getElementById(containerId);
      if (el) el.innerHTML = "";
    };
  }, [containerId, attempt]);

  return (
    <div className="relative">
      {state === "failed" && (
        <div className="p-4 space-y-2">
          <Alert tone="error">{loadError}</Alert>
          <button
            className={btnSecondary}
            onClick={() => {
              setState("loading");
              setAttempt((a) => a + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {state === "loading" && (
        <p className="absolute inset-x-0 top-6 text-center text-body-sm text-on-surface-variant">Loading the email builder…</p>
      )}
      <div id={containerId} className={`w-full h-[70dvh] min-h-[520px] ${state === "failed" ? "hidden" : ""}`} />
    </div>
  );
});
