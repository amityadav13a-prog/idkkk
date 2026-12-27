import { AlertTriangle, Check, CheckCircle2, ClipboardCheck, Copy, ShieldAlert, XCircle } from "lucide-react";
import { useState } from "react";
import type { ClaimDetailResponse } from "@/types/domain";

export function ReconciliationPanel({
  reconciliation,
}: {
  reconciliation: ClaimDetailResponse["reconciliation"];
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const copyAllFields = () => {
    const joined = reconciliation.portal_autofill_fields
      .filter((f) => f.value)
      .map((f) => `${f.label}: ${f.value}`)
      .join("\n");
    copyText("__all__", joined);
  };

  const statusMeta = {
    MATCH: {
      cls: "bg-emerald-50 text-emerald-900 border-emerald-200",
      Icon: CheckCircle2,
      label: "MATCH",
    },
    MISMATCH: {
      cls: "bg-red-50 text-red-900 border-red-300",
      Icon: XCircle,
      label: "MISMATCH",
    },
    WARNING: {
      cls: "bg-amber-50 text-amber-950 border-amber-300",
      Icon: AlertTriangle,
      label: "WARNING",
    },
    MISSING: {
      cls: "bg-stone-100 text-stone-700 border-stone-300",
      Icon: AlertTriangle,
      label: "MISSING",
    },
  };

  return (
    <div className="space-y-6">
      {/* Audit Score Header */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="card-elevated border-l-4 border-l-slate-700 p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Docs Parsed</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {reconciliation.structured_docs_parsed} / {reconciliation.documents_scanned}
          </p>
        </div>
        <div className="card-elevated border-l-4 border-l-emerald-600 p-4">
          <p className="text-[11px] font-bold uppercase text-emerald-700">Verified Matches</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-800">{reconciliation.match_count}</p>
        </div>
        <div className="card-elevated border-l-4 border-l-red-600 p-4">
          <p className="text-[11px] font-bold uppercase text-red-700">Mismatches Caught</p>
          <p className="mt-1 text-2xl font-extrabold text-red-800">{reconciliation.mismatch_count}</p>
        </div>
        <div className="card-elevated border-l-4 border-l-amber-500 p-4">
          <p className="text-[11px] font-bold uppercase text-amber-700">Warnings Flagged</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-800">{reconciliation.warning_count}</p>
        </div>
      </div>

      {/* Security / Integrity Warnings */}
      {reconciliation.warnings.length > 0 ? (
        <div className="space-y-2">
          {reconciliation.warnings.map((w, i) => (
            <div
              key={i}
              className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-xs ${
                w.severity === "HIGH"
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-sky-200 bg-sky-50 text-sky-950"
              }`}
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">{w.title}</p>
                <p className="mt-0.5 opacity-90">{w.detail}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Cross-Document Reconciliation Matrix */}
      <section className="card-elevated overflow-hidden">
        <div className="border-b border-stone-200 bg-gradient-to-r from-brand-900 to-[#115e4b] px-5 py-4 text-white">
          <h2 className="text-base font-extrabold">Cross-Document Reconciliation Matrix</h2>
          <p className="mt-0.5 text-xs text-emerald-100/85">
            Real values extracted from your uploaded PDFs and compared side-by-side to catch rejection-causing errors BEFORE submission.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 font-bold uppercase tracking-wide text-slate-600">
                <th className="px-4 py-3">Field</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Claim Record</th>
                <th className="px-4 py-3">Extracted from Uploaded Docs</th>
                <th className="px-4 py-3">Verification Finding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {reconciliation.rows.map((row) => {
                const meta = statusMeta[row.status];
                return (
                  <tr
                    key={row.key}
                    className={
                      row.status === "MISMATCH"
                        ? "bg-red-50/40"
                        : row.status === "WARNING"
                          ? "bg-amber-50/35"
                          : ""
                    }
                  >
                    <th scope="row" className="whitespace-nowrap px-4 py-3.5 font-bold text-slate-900">
                      {row.field}
                    </th>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.cls}`}
                      >
                        <meta.Icon className="h-3.5 w-3.5" />
                        {meta.label}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-medium text-slate-700">
                      {row.claim_value}
                    </td>
                    <td className="px-4 py-3.5">
                      {row.sources.length === 0 ? (
                        <span className="text-slate-400">Not found</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {row.sources.map((s, idx) => (
                            <span
                              key={idx}
                              title={s.source}
                              className="inline-block rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800"
                            >
                              <strong className="text-brand-800">{s.doc_type.replace(/_/g, " ")}:</strong>{" "}
                              {s.value}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-3.5 font-medium leading-snug text-slate-700">
                      {row.note}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Official PMFBY Portal Copy-Paste Cheat-Sheet */}
      <section className="card-elevated p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <ClipboardCheck className="h-5 w-5 text-brand-700" />
              <span>Official Portal Autofill Cheat-Sheet (CSC / Farmer Ready)</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              1-click copy exact extracted values straight into <strong>pmfby.gov.in</strong> or your insurer portal in under 30 seconds.
            </p>
          </div>
          <button
            type="button"
            onClick={copyAllFields}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-xs font-bold text-white hover:bg-brand-800"
          >
            {copiedKey === "__all__" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedKey === "__all__" ? "Copied All!" : "Copy All Fields"}</span>
          </button>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {reconciliation.portal_autofill_fields.map((f) => (
            <div
              key={f.label}
              className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-[#fafaf6] px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  {f.label}
                </p>
                <p className="truncate text-xs font-bold text-slate-900">
                  {f.value || <span className="font-normal text-slate-400">Not available</span>}
                </p>
              </div>
              {f.value ? (
                <button
                  type="button"
                  aria-label={`Copy ${f.label}`}
                  onClick={() => copyText(f.label, f.value)}
                  className="shrink-0 rounded-lg border border-stone-300 bg-white p-1.5 text-slate-700 hover:bg-brand-50 hover:text-brand-800"
                >
                  {copiedKey === f.label ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
