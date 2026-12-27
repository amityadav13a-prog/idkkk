import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  MapPin,
  Phone,
  Play,
  Scale,
  Share2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { ClaimStatusBadge, EvidenceStatusBadge, PriorityBadge } from "@/components/Badges";
import { ReconciliationPanel } from "@/components/ReconciliationPanel";
import {
  DeadlinePill,
  LifecycleStepper,
  ReadinessRing,
  ThreeQuestionsBanner,
} from "@/components/VisualWidgets";
import { WeatherChartCard } from "@/components/WeatherChartCard";
import { claimApi } from "@/services/claimApi";
import type { WeatherResult } from "@/types/domain";

type TabId = "matrix" | "overview" | "documents" | "timeline" | "policy" | "agents" | "rejection";

export function ClaimDetailPage() {
  const { claimId = "" } = useParams();
  const { language } = useAuth();
  const qc = useQueryClient();

  const [tab, setTab] = useState<TabId>("matrix");
  const [photoResult, setPhotoResult] = useState<{ filename: string; model: string; observation: string; disclaimer: string } | null>(null);
  const [objective, setObjective] = useState(
    language === "hi"
      ? "मेरी फसल के नुकसान के लिए दस्तावेज़ जांचें और बीमा दावा ड्राफ्ट तैयार करें।"
      : "Analyze my policy, verify evidence, check deadlines, and prepare a claim draft.",
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn" | "err"; text: string } | null>(null);
  const [weather, setWeather] = useState<WeatherResult | null>(null);
  const [confirmRef, setConfirmRef] = useState("");
  const [docTypeOverride, setDocTypeOverride] = useState("");
  const [docDesc, setDocDesc] = useState("");
  const [gpsConsent, setGpsConsent] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number; acc?: number } | null>(null);
  const [followUpNote, setFollowUpNote] = useState("");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["claim", claimId],
    queryFn: () => claimApi.getClaimDetail(claimId),
    enabled: Boolean(claimId),
  });

  const { data: agentRuns = [] } = useQuery({
    queryKey: ["claim-runs", claimId],
    queryFn: () => claimApi.listAgentRuns(claimId),
    enabled: Boolean(claimId),
  });

  const { data: rejections = [] } = useQuery({
    queryKey: ["claim-rejections", claimId],
    queryFn: () => claimApi.listRejectionAnalyses(claimId),
    enabled: Boolean(claimId),
  });

  const refreshAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["claim", claimId] }),
      qc.invalidateQueries({ queryKey: ["claim-runs", claimId] }),
      qc.invalidateQueries({ queryKey: ["claim-rejections", claimId] }),
      qc.invalidateQueries({ queryKey: ["claims"] }),
      qc.invalidateQueries({ queryKey: ["dashboard"] }),
    ]);
  };

  const captureGpsWithConsent = () => {
    if (!navigator.geolocation) {
      setNotice({ tone: "warn", text: "Geolocation is not supported on this browser." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsConsent(true);
        setGpsCoords({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          acc: pos.coords.accuracy,
        });
        setNotice({
          tone: "ok",
          text: `GPS captured with consent (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}).`,
        });
      },
      () => {
        setNotice({ tone: "warn", text: "Location permission denied. You can still upload normally." });
      },
    );
  };

  const runAgents = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await claimApi.runAgentWorkflow(claimId, objective);
      setNotice({
        tone: "ok",
        text: `Orchestrator completed ${res.steps_executed} step(s) [${res.status}]. ${res.summary}`,
      });
      await refreshAll();
      setTab("agents");
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setNotice({ tone: "err", text: msg || "Agent workflow failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await claimApi.uploadDocument(file, claimId, docTypeOverride || undefined, {
        description: docDesc,
        gps_consent: gpsConsent,
        gps_latitude: gpsCoords?.lat,
        gps_longitude: gpsCoords?.lon,
        gps_accuracy_m: gpsCoords?.acc,
      });
      const warnText = res.warnings?.length ? ` Warnings: ${res.warnings.join(" ")}` : "";
      setNotice({
        tone: res.warnings?.length ? "warn" : "ok",
        text: `Uploaded ${file.name} (${res.document.document_type}). ${res.extraction_note}${warnText}`,
      });
      setDocDesc("");
      await refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setNotice({ tone: "err", text: msg || "Upload failed." });
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  const handleApprove = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await claimApi.approveClaim(claimId);
      setNotice({
        tone: "ok",
        text: "Draft approved by farmer. External submission still requires a verified insurer docket/reference number.",
      });
      await refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setNotice({ tone: "err", text: msg || "Could not approve claim." });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordSubmission = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await claimApi.transitionClaim(claimId, {
        target_status: "SUBMITTED",
        confirmation_ref: confirmRef.trim(),
        reason: "Farmer recorded verified external submission reference.",
      });
      await claimApi.updateClaim(claimId, {
        official_submission_date: new Date().toISOString().slice(0, 10),
      });
      setConfirmRef("");
      setNotice({ tone: "ok", text: "Verified submission confirmation recorded." });
      await refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setNotice({ tone: "err", text: msg || "Could not transition to SUBMITTED." });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveFollowUp = async () => {
    if (!followUpNote.trim()) return;
    await claimApi.updateClaim(claimId, { follow_up_notes: followUpNote.trim() });
    setNotice({ tone: "ok", text: "Follow-up note saved." });
    setFollowUpNote("");
    await refreshAll();
  };

  const handleShareWhatsApp = () => {
    if (!data) return;
    const summary =
      `ClaimSaathi Readiness Summary\n` +
      `Claim: ${data.claim.claim_reference}\n` +
      `Crop: ${data.claim.crop_name} (${data.claim.damage_cause})\n` +
      `Readiness: ${data.intelligence.readiness.readiness_score}% (Completeness only)\n` +
      `Missing items: ${data.intelligence.gaps.missing_count}\n` +
      `Deadline: ${data.intelligence.deadline.deadline_date || "Verify policy"}\n` +
      `Official Helpline: ${data.scheme_guide.helpline} | ${data.scheme_guide.official_portal}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, "_blank", "noopener,noreferrer");
  };

  if (isLoading) return <p className="text-sm text-slate-600">Loading claim command center…</p>;
  if (isError || !data) {
    return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Claim not found or access denied.</p>;
  }

  const { claim, farm, policy, documents, evidence_items, tasks, intelligence, scheme_guide, timeline, intimation_letter, reconciliation } = data;
  const deadlineBadgeText = intelligence.deadline.deadline_date
    ? `${intelligence.deadline.urgency || "DEADLINE"}: ${intelligence.deadline.deadline_date}`
    : "Verify policy deadline";

  const tabs: Array<{ id: TabId; label: string }> = [
    {
      id: "matrix",
      label: `Verify & Portal Sheet (${reconciliation.mismatch_count > 0 ? `${reconciliation.mismatch_count} Alert` : `${reconciliation.match_count} Match`})`,
    },
    { id: "overview", label: language === "hi" ? "सारांश व आधिकारिक मार्ग" : "Overview & Guide" },
    { id: "documents", label: `${language === "hi" ? "दस्तावेज़ अपलोड" : "Upload & Evidence"} (${documents.length})` },
    { id: "timeline", label: `${language === "hi" ? "टाइमलाइन व मौसम" : "Timeline & Weather"}` },
    { id: "policy", label: language === "hi" ? "पॉलिसी व समय-सीमा" : "Policy & Deadlines" },
    { id: "agents", label: `${language === "hi" ? "AI एजेंट लॉग" : "AI Agents"} (${agentRuns.length})` },
    { id: "rejection", label: language === "hi" ? "अस्वीकृति व अपील" : "Rejection & Appeal" },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Claim Header */}
      <div className="card-elevated p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <ReadinessRing
              score={intelligence.readiness.readiness_score}
              size={84}
              stroke={8}
              label="Readiness*"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900">{claim.claim_reference}</h1>
                <ClaimStatusBadge status={claim.status} />
                <DeadlinePill urgency={intelligence.deadline.urgency} text={deadlineBadgeText} />
                {claim.is_demo_data ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                    SYNTHETIC DEMO
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 text-sm font-medium text-slate-700">
                {claim.crop_name} · {claim.damage_cause} · Loss Date: {claim.damage_date || "Not set"}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                *Readiness measures document completeness & verification only — NOT approval probability.
              </p>
            </div>
          </div>

          {/* Primary Quick Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void claimApi.downloadReportPdf(claim.id, claim.claim_reference)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-brand-800"
            >
              <Download className="h-4 w-4" />
              <span>Download PDF Report</span>
            </button>
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              <Share2 className="h-4 w-4" />
              <span>WhatsApp Summary</span>
            </button>
            <a
              href={scheme_guide.official_portal}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-stone-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Official Portal</span>
            </a>
          </div>
        </div>

        <div className="mt-5 border-t border-stone-100 pt-4">
          <LifecycleStepper status={claim.status} language={language} />
        </div>
      </div>

      {/* Signature 3 Questions */}
      <ThreeQuestionsBanner
        language={language}
        whatToDo={
          claim.status === "SUBMITTED" || claim.status === "UNDER_REVIEW"
            ? language === "hi"
              ? "आपका दावा दर्ज हो गया है! अब सर्वे निरीक्षण और बीमा कंपनी के अपडेट को ट्रैक करें।"
              : "Claim marked Submitted! Keep your PDF report & official docket safe and track the field survey / insurer review."
            : language === "hi"
              ? scheme_guide.summary_hi
              : `${scheme_guide.name}: Follow the official intimation checklist before the policy deadline.`
        }
        missingText={
          intelligence.gaps.missing_count > 0
            ? `${intelligence.gaps.missing_count} missing requirement(s): ${intelligence.gaps.missing_items.slice(0, 2).map((m) => m.label).join(", ")}`
            : "All 6 baseline documents uploaded & checked!"
        }
        nextActionText={
          claim.status === "SUBMITTED" || claim.status === "UNDER_REVIEW"
            ? "Download Final PDF Report"
            : intelligence.gaps.missing_count > 0
              ? "Upload Missing Evidence"
              : claim.status === "APPROVED_BY_FARMER"
                ? "Record Submission Ref"
                : "Review & Approve Draft"
        }
        onNextAction={() => {
          if (claim.status === "SUBMITTED" || claim.status === "UNDER_REVIEW") {
            void claimApi.downloadReportPdf(claim.id, claim.claim_reference);
          } else {
            setTab(intelligence.gaps.missing_count > 0 ? "documents" : "overview");
          }
        }}
      />

      {claim.status === "SUBMITTED" || claim.status === "UNDER_REVIEW" ? (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p className="font-bold">
            {language === "hi"
              ? "अब आगे क्या करना है? (Submitted के बाद के 3 कदम)"
              : "What happens after uploading & submitting?"}
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-emerald-900">
            <li>
              <strong>Download your PDF Readiness Report</strong> (top right button) and keep it ready for the field surveyor.
            </li>
            <li>
              Verify your <strong>real official docket number</strong> on{" "}
              <a href={scheme_guide.official_portal} target="_blank" rel="noreferrer" className="underline">
                {scheme_guide.official_portal}
              </a>{" "}
              or call Helpline <strong>{scheme_guide.helpline}</strong> (ClaimSaathi does not auto-submit to government portals).
            </li>
            <li>
              Save follow-up notes below after calling/visiting your bank or surveyor. If a claim is ever rejected, open the <strong>Rejection & Appeal</strong> tab.
            </li>
          </ol>
        </div>
      ) : null}

      {/* Orchestrator Command Bar */}
      <div className="card-elevated flex flex-col gap-3 bg-gradient-to-r from-brand-50 to-white p-4 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2 text-brand-900 lg:shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white">
            <Bot className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold">Orchestrator AI</span>
        </div>
        <input
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          className="flex-1 rounded-xl border border-brand-200 bg-white px-3.5 py-2 text-sm focus:border-brand-700 focus:outline-none"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void runAgents()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60"
        >
          <Play className="h-4 w-4" />
          <span>{busy ? "Running Agents…" : "Run AI Agents"}</span>
        </button>
      </div>

      {notice ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : notice.tone === "warn"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      {/* Pill Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-2 text-xs font-bold transition ${
              tab === t.id
                ? "bg-brand-800 text-white shadow-sm"
                : "border border-stone-200 bg-white text-slate-700 hover:bg-stone-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 0: Cross-Document Verification Matrix & Portal Copy-Paste Cheat-Sheet */}
      {tab === "matrix" ? <ReconciliationPanel reconciliation={reconciliation} /> : null}

      {/* TAB 1: Overview & Official Guide */}
      {tab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {/* Official Reporting Channel */}
            <section className="card-elevated p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {language === "hi" ? "आधिकारिक रिपोर्टिंग मार्गदर्शन" : "Official Reporting Channel"}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-brand-800">
                  <Phone className="h-3.5 w-3.5" /> Helpline: {scheme_guide.helpline}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-600">{scheme_guide.name}</p>
              <ol className="mt-3 space-y-2 text-xs text-slate-700">
                {(language === "hi" ? scheme_guide.steps_hi : scheme_guide.steps_en).map((step, i) => (
                  <li key={i} className="flex items-start gap-2.5 rounded-lg bg-[#fafaf6] p-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[10px] font-bold text-white">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Draft Intimation Letter */}
            <section className="card-elevated p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Draft Crop-Loss Intimation Letter
                </h2>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(intimation_letter)}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold hover:bg-stone-50"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Letter
                </button>
              </div>
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-[#fafaf6] p-4 font-mono text-xs leading-relaxed text-slate-800">
                {intimation_letter}
              </pre>
            </section>

            {/* Human Approval Gate */}
            <section className="card-elevated p-5">
              <h2 className="text-base font-bold text-slate-900">Human-in-the-Loop Approval & Official Ref</h2>
              <p className="mt-1 text-xs text-slate-600">
                ClaimSaathi NEVER submits automatically or fabricates claim IDs. Approve your draft first, then record your verified insurer docket reference when submitted.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                {!["APPROVED_BY_FARMER", "SUBMITTED", "REJECTED"].includes(claim.status) ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApprove()}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-800"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Draft as Farmer
                  </button>
                ) : null}

                {claim.status === "APPROVED_BY_FARMER" ? (
                  <div className="flex flex-1 flex-wrap gap-2">
                    <input
                      value={confirmRef}
                      onChange={(e) => setConfirmRef(e.target.value)}
                      placeholder="Verified official confirmation / docket ref"
                      className="min-w-[240px] flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busy || !confirmRef.trim()}
                      onClick={() => void handleRecordSubmission()}
                      className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      Save Verified Ref
                    </button>
                  </div>
                ) : null}
                {claim.submitted_confirmation_ref ? (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
                    Recorded Submission Ref: {claim.submitted_confirmation_ref}
                  </p>
                ) : null}
              </div>
            </section>
          </div>

          <div className="space-y-5">
            <section className="card-elevated p-5">
              <h2 className="text-base font-bold text-slate-900">Case Summary</h2>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between"><dt className="text-slate-500">Farm:</dt><dd className="font-bold text-right">{farm?.farm_name || "Unlinked"}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Season:</dt><dd className="font-bold">{claim.crop_season || policy?.season || "Unspecified"}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Affected Area:</dt><dd className="font-bold">{claim.affected_area_hectares ? `${claim.affected_area_hectares} ha` : "N/A"}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Policy:</dt><dd className="font-bold text-right">{policy?.policy_number || "Unlinked"}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Deadline:</dt><dd className="font-bold">{intelligence.deadline.deadline_date || "Verify policy"}</dd></div>
              </dl>
            </section>

            <section className="card-elevated p-5">
              <h2 className="text-base font-bold text-slate-900">Follow-Up Notes</h2>
              {claim.follow_up_notes ? (
                <p className="mt-2 rounded-lg bg-stone-50 p-2.5 text-xs text-slate-700">{claim.follow_up_notes}</p>
              ) : null}
              <textarea
                rows={2}
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
                placeholder="e.g. Called 14447, surveyor expected Friday..."
                className="mt-2 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleSaveFollowUp()}
                className="mt-2 w-full rounded-xl border border-stone-300 py-1.5 text-xs font-bold text-slate-800 hover:bg-stone-100"
              >
                Save Follow-Up Note
              </button>
            </section>

            <section className="card-elevated p-5">
              <h2 className="text-base font-bold text-slate-900">Pending Tasks ({tasks.filter((t) => t.status !== "DONE").length})</h2>
              <ul className="mt-3 space-y-2">
                {tasks.slice(0, 5).map((t) => (
                  <li key={t.id} className="rounded-xl border border-stone-200 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className={t.status === "DONE" ? "line-through text-slate-400" : "font-semibold"}>{t.title}</span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      ) : null}

      {/* TAB 2: Documents & GPS Metadata */}
      {tab === "documents" ? (
        <div className="space-y-5">
          <div className="card-elevated space-y-4 border-2 border-dashed border-brand-200 bg-brand-50/40 p-5">
            <div className="grid gap-3 md:grid-cols-3">
              <select
                value={docTypeOverride}
                onChange={(e) => setDocTypeOverride(e.target.value)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="">Auto-classify document</option>
                <option value="DAMAGE_PHOTO">Field Damage Photograph</option>
                <option value="LAND_RECORD">Land Record (Khasra/Khatauni)</option>
                <option value="POLICY_DOCUMENT">Insurance Policy Copy</option>
                <option value="SOWING_CERTIFICATE">Sowing Certificate</option>
                <option value="BANK_PASSBOOK">Bank Passbook / Receipt</option>
                <option value="LOSS_INTIMATION">Loss Intimation Docket</option>
                <option value="REJECTION_LETTER">Rejection Letter</option>
              </select>
              <input
                value={docDesc}
                onChange={(e) => setDocDesc(e.target.value)}
                placeholder="Optional note (e.g. North corner flooded wheat)"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs md:col-span-2"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={captureGpsWithConsent}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  gpsConsent
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-stone-300 bg-white text-slate-700 hover:bg-stone-50"
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>
                  {gpsConsent && gpsCoords
                    ? `GPS Attached (${gpsCoords.lat.toFixed(3)}, ${gpsCoords.lon.toFixed(3)})`
                    : "Add GPS Location (with consent)"}
                </span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-brand-800">
                <FileUp className="h-4 w-4" />
                <span>Upload PDF / JPG / PNG</span>
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => void handleUpload(e)} />
              </label>
            </div>
          </div>

          <div className="card-elevated overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50 text-xs font-bold uppercase text-slate-600">
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Metadata & Flags</th>
                  <th className="px-4 py-3">Confidence</th>
                  <th className="px-4 py-3 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {documents.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{d.original_filename}</p>
                      {d.description ? <p className="text-xs text-slate-500">{d.description}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-brand-800">{d.document_type}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <span className="block">{d.extraction_method || d.extraction_status}</span>
                      {d.gps_consent && d.gps_latitude != null ? (
                        <span className="mt-1 inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                          <MapPin className="h-3 w-3" /> {d.gps_latitude.toFixed(3)}, {d.gps_longitude?.toFixed(3)}
                        </span>
                      ) : null}
                      {d.is_duplicate ? (
                        <span className="ml-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          DUPLICATE
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs">{d.extraction_confidence != null ? `${Math.round(d.extraction_confidence * 100)}%` : "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {d.mime_type.startsWith("image/") ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setBusy(true);
                              setNotice(null);
                              void claimApi
                                .analyzePhoto(d.id)
                                .then((res) => {
                                  setPhotoResult(res);
                                  setNotice({ tone: "ok", text: `Gemini Vision analyzed ${res.filename}.` });
                                  return refreshAll();
                                })
                                .catch((err: unknown) => {
                                  const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
                                  setNotice({ tone: "err", text: msg || "Photo AI analysis failed." });
                                })
                                .finally(() => setBusy(false));
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-800 hover:bg-brand-100"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <span>AI Inspect</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label={`Delete ${d.original_filename}`}
                          onClick={() => void claimApi.deleteDocument(d.id).then(() => refreshAll())}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {photoResult ? (
            <section className="card-elevated border-l-4 border-l-brand-700 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <Camera className="h-5 w-5 text-brand-700" />
                  <span>Gemini Vision Observation — {photoResult.filename}</span>
                </h2>
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-800">
                  {photoResult.model}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                {photoResult.observation}
              </p>
              <p className="mt-2 text-[11px] italic text-amber-800">{photoResult.disclaimer}</p>
            </section>
          ) : null}

          <section className="card-elevated p-5">
            <h2 className="text-base font-bold text-slate-900">Evidence Gap Checklist</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {intelligence.gaps.missing_items.map((m) => (
                <li key={m.requirement} className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-950">{m.label}</span>
                    <PriorityBadge priority={m.priority} />
                  </div>
                  <p className="mt-1 text-amber-900">{m.reason}</p>
                </li>
              ))}
              {intelligence.gaps.present_items.map((p) => (
                <li key={p.requirement} className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                  <span className="font-bold text-emerald-950">{p.label}</span>
                  <EvidenceStatusBadge status="VERIFIED" />
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {/* TAB 3: Timeline & Weather Verification */}
      {tab === "timeline" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <section className="card-elevated p-5 lg:col-span-2">
            <h2 className="text-base font-bold text-slate-900">Chronological Evidence Timeline</h2>
            <ol className="mt-4 space-y-3 border-l-2 border-brand-200 pl-5">
              {timeline.map((ev, i) => (
                <li key={i} className="relative rounded-xl border border-stone-200 bg-[#fafaf6] p-3.5 text-xs">
                  <span className="absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-white bg-brand-700" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-900">
                      {ev.category}
                    </span>
                    <span className="text-[11px] text-slate-500">{ev.timestamp.slice(0, 16).replace("T", " ")}</span>
                  </div>
                  <p className="mt-1.5 font-bold text-slate-900">{ev.title}</p>
                  {ev.detail ? <p className="mt-0.5 text-slate-600">{ev.detail}</p> : null}
                </li>
              ))}
            </ol>
          </section>

          <div className="space-y-5">
            <WeatherChartCard
              weather={weather}
              busy={busy}
              onFetch={() => {
                setBusy(true);
                void claimApi.checkWeather(claimId).then(setWeather).finally(() => setBusy(false));
              }}
            />

            <section className="card-elevated p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <ShieldAlert className="h-5 w-5 text-red-600" />
                Contradictions ({intelligence.contradictions.contradiction_count})
              </h2>
              <ul className="mt-3 space-y-2 text-xs">
                {intelligence.contradictions.contradictions.map((c, i) => (
                  <li key={i} className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-900">
                    <strong>{c.field}:</strong> {c.message}
                  </li>
                ))}
                {intelligence.contradictions.corroborated.map((c, i) => (
                  <li key={i} className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                    ✓ {c.message}
                  </li>
                ))}
              </ul>
            </section>

            <section className="card-elevated p-5">
              <h2 className="text-base font-bold text-slate-900">Extracted Facts ({evidence_items.length})</h2>
              <ul className="mt-3 space-y-2">
                {evidence_items.slice(0, 6).map((ev) => (
                  <li key={ev.id} className="flex items-start justify-between gap-2 rounded-lg border border-stone-200 p-2.5 text-xs">
                    <span className="font-medium text-slate-800">{ev.fact_key}: {ev.fact_value}</span>
                    <EvidenceStatusBadge status={ev.verification_status} />
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      ) : null}

      {/* TAB 4: Policy & Deadlines */}
      {tab === "policy" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card-elevated p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <AlertTriangle className="h-5 w-5 text-harvest-500" />
              Deadline Guardian
            </h2>
            <div className="mt-3">
              <DeadlinePill urgency={intelligence.deadline.urgency} text={deadlineBadgeText} />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-800">{intelligence.deadline.summary}</p>
            {intelligence.deadline.next_action ? (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                Next action: {intelligence.deadline.next_action}
              </p>
            ) : null}
            <p className="mt-3 text-xs text-slate-500">
              Loss Category: <strong>{scheme_guide.loss_category_info.label_en}</strong> —{" "}
              {scheme_guide.loss_category_info.typical_note_en}
            </p>
          </section>

          <section className="card-elevated p-5">
            <h2 className="text-base font-bold text-slate-900">Eligibility & Policy Basis</h2>
            <p className="mt-2 inline-block rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-bold text-brand-900">
              {intelligence.eligibility.outcome}
            </p>
            <p className="mt-2 text-xs text-slate-700">{intelligence.eligibility.summary}</p>
            <ul className="mt-3 space-y-2 text-xs">
              {intelligence.eligibility.findings.map((f, i) => (
                <li key={i} className="rounded-lg bg-stone-50 p-2.5">
                  <strong>{f.check}: {f.result}</strong> — {f.basis}
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-[11px] text-amber-900">
              {intelligence.eligibility.disclaimer}
            </p>
          </section>
        </div>
      ) : null}

      {/* TAB 5: AI Agent Logs */}
      {tab === "agents" ? (
        <section className="card-elevated p-5">
          <h2 className="text-base font-bold text-slate-900">Real Persisted Agent Execution Log</h2>
          <p className="mt-1 text-xs text-slate-600">Every Orchestrator step, selected agent, controlled tool call, and result stored in DB.</p>
          <ol className="mt-4 space-y-3 border-l-2 border-brand-200 pl-5">
            {agentRuns.map((run) => (
              <li key={run.id} className="relative rounded-xl border border-stone-200 bg-[#fafaf6] p-4 text-xs">
                <span className="absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-white bg-brand-700" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-brand-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      {run.agent_name} agent
                    </span>
                    <code className="rounded bg-white px-2 py-0.5 font-mono text-[11px]">
                      {run.selected_tool}()
                    </code>
                  </div>
                  <span className={`font-bold ${run.execution_status === "SUCCEEDED" ? "text-emerald-700" : "text-red-700"}`}>
                    {run.execution_status}
                  </span>
                </div>
                <p className="mt-2 font-semibold text-slate-900">{run.input_summary}</p>
                {run.tool_result ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-bold text-brand-700">Inspect tool result JSON</summary>
                    <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-white p-2 font-mono text-[10px]">
                      {JSON.stringify(run.tool_result, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {/* TAB 6: Rejection & Appeal */}
      {tab === "rejection" ? (
        <div className="space-y-5">
          <div className="card-elevated flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Scale className="h-5 w-5 text-brand-700" />
                Rejection Analysis & Grievance Appeal Draft
              </h2>
              <p className="text-xs text-slate-600">Gemini compares rejection reasons against recorded dates and drafts an appeal letter.</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void claimApi.analyzeRejection(claimId).then(() => {
                  setNotice({ tone: "ok", text: "Rejection Agent completed analysis & appeal draft." });
                  return refreshAll();
                })
              }
              className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white hover:bg-brand-800"
            >
              {busy ? "Analyzing…" : "Run Rejection Agent"}
            </button>
          </div>

          {rejections.map((r) => (
            <div key={r.id} className="card-elevated space-y-4 p-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl bg-red-50 p-3.5 text-xs text-red-950">
                  <h3 className="font-bold">Rejection Reasons</h3>
                  <ul className="mt-1 list-disc pl-4 space-y-1">{r.extracted_reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </div>
                <div className="rounded-xl bg-amber-50 p-3.5 text-xs text-amber-950">
                  <h3 className="font-bold">Detected Inconsistencies</h3>
                  <ul className="mt-1 list-disc pl-4 space-y-1">
                    {r.factual_inconsistencies.length
                      ? r.factual_inconsistencies.map((x, i) => <li key={i}>{x}</li>)
                      : <li>No automated inconsistency flagged — review manually.</li>}
                  </ul>
                </div>
              </div>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-[#fafaf6] p-4 font-mono text-xs text-slate-800">
                {r.appeal_draft}
              </pre>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
