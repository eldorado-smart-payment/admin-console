"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchKycSubmissionDetail, verifyUserAddress } from "@/lib/api";
import { ELECTRICITY_CATEGORIES, METER_PREFERENCES } from "@/lib/electricity";
import { Icon } from "@/components/ui/Icon";

export default function Tier3UpgradePage() {
  const params = useParams();
  const router = useRouter();
  const id = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const [meterNumber, setMeterNumber] = useState("");
  const [meterPreference, setMeterPreference] = useState("");
  const [meterCategory, setMeterCategory] = useState("");

  useEffect(() => {
    if (!id) { setLoading(false); return; }
    fetchKycSubmissionDetail(id)
      .then((res) => {
        const d = res.data || res;
        setMeterNumber(d.meter_number ?? "");
        setMeterPreference(d.meter_preference ?? "");
        setMeterCategory(d.meter_category ?? "");
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setResult(null);
    setSubmitting(true);
    try {
      await verifyUserAddress(id, {
        meter_number: meterNumber,
        meter_preference: meterPreference,
        meter_category: meterCategory,
      });
      setResult({ ok: true, msg: "Tier 3 upgrade submitted successfully." });
    } catch (err: unknown) {
      setResult({ ok: false, msg: err instanceof Error ? err.message : "Submission failed" });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-body-md text-on-surface-variant">Loading existing data...</p>
      </div>
    );
  }

  const inputClass = "w-full px-4 py-2.5 text-body-md border border-outline-variant rounded-lg bg-surface-container-lowest focus:outline-none focus:border-primary transition-colors";

  return (
    <div className="space-y-6 max-w-[900px] mx-auto">
      <div className="flex items-center gap-4">
        <button onClick={() => router.back()} className="text-on-surface-variant hover:text-primary transition-colors">
          <Icon name="arrow_back" />
        </button>
        <div>
          <nav className="flex items-center gap-2 text-sm text-on-surface-variant mb-1">
            <Link className="hover:text-primary" href="/kyc">KYC Queue</Link>
            <span>/</span>
            <span className="text-primary font-semibold">Tier 3 Upgrade</span>
          </nav>
          <h2 className="text-headline-lg text-primary">Manual Tier 3 Upgrade</h2>
          <p className="text-body-sm text-on-surface-variant">KYC Submission #{id}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-outline-variant/30">
            <Icon name="electric_meter" className="text-secondary" />
            <h3 className="text-label-md font-bold uppercase tracking-wider text-primary">Address Verification</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="font-label-md text-on-surface-variant block mb-1">Meter Number</label>
              <input
                type="text"
                className={inputClass}
                placeholder="e.g. 12345678901"
                value={meterNumber}
                onChange={(e) => setMeterNumber(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="font-label-md text-on-surface-variant block mb-1">Meter Preference</label>
              <select
                className={inputClass}
                value={meterPreference}
                onChange={(e) => setMeterPreference(e.target.value)}
                required
              >
                <option value="">Select preference...</option>
                {METER_PREFERENCES.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="font-label-md text-on-surface-variant block mb-1">Meter Category</label>
              <select
                className={inputClass}
                value={meterCategory}
                onChange={(e) => setMeterCategory(e.target.value)}
                required
              >
                <option value="">Select category...</option>
                {ELECTRICITY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {result && (
          <div className={`px-4 py-3 rounded-lg text-body-sm flex items-start gap-2 ${
            result.ok ? "bg-[#E8F5E9] text-[#2E7D32]" : "bg-[#FFEBEE] text-[#C62828]"
          }`}>
            <Icon name={result.ok ? "check_circle" : "error"} className="text-[18px] shrink-0 mt-0.5" />
            <span>{result.msg}</span>
          </div>
        )}

        <div className="flex justify-end gap-3">
          <Link
            href={`/kyc/${id}`}
            className="px-5 py-2.5 border border-outline-variant rounded-lg font-label-md hover:bg-surface-container transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 bg-secondary text-on-secondary rounded-lg font-label-md flex items-center gap-2 hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-on-secondary border-t-transparent rounded-full animate-spin" />
                Submitting...
              </span>
            ) : (
              <>
                <Icon name="verified_user" className="text-[16px]" />
                Submit Tier 3 Upgrade
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
