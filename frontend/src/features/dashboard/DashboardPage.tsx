import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Bot,
  CheckCircle2,
  Circle,
  Download,
  FilePlus2,
  FileWarning,
  Mic,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { ClaimStatusBadge, PriorityBadge } from "@/components/Badges";
import { ReadinessRing, ThreeQuestionsBanner } from "@/components/VisualWidgets";
import { claimApi } from "@/services/claimApi";

export function DashboardPage() {
  const { user, language } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["dashboard"],
    queryFn: claimApi.dashboard,
  });

  const toggleTask = async (id: string, current: string) => {
    await claimApi.updateTask(id, current === "DONE" ? "OPEN" : "DONE");
    await qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  if (isLoading) {
    return (
      <p className="text-sm text-slate-600">
        {language === "hi" ? "आपका किसान डैशबोर्ड लोड हो रहा है…" : "Loading your farmer dashboard…"}
      </p>
    );
  }
  if (isError || !data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
        {language === "hi"
          ? "डैशबोर्ड डेटा लोड नहीं हो सका। कृपया जांचें कि बैकएंड सर्वर चल रहा है।"
          : "Unable to load dashboard data. Verify backend is running locally."}
      </div>
    );
  }

  const primaryClaim = data.recent_claims[0];
  const whatToDo = primaryClaim
    ? language === "hi"
      ? `अपने ${primaryClaim.crop_name} दावे (${primaryClaim.claim_reference}) के दस्तावेज़ पूरे करें और पॉलिसी समय-सीमा जांचें।`
      : `Complete evidence for your ${primaryClaim.crop_name} claim (${primaryClaim.claim_reference}) and check its policy deadline.`
    : language === "hi"
      ? "अपनी फसल के नुकसान की जानकारी दर्ज करके पहला बीमा दावा शुरू करें।"
      : "Report your crop-loss incident to start your guided insurance claim.";

  const missingText =
    data.missing_documents_count > 0
      ? language === "hi"
        ? `सभी सक्रिय दावों में कुल ${data.missing_documents_count} दस्तावेज़/जानकारी बाकी हैं।`
        : `${data.missing_documents_count} document/evidence item(s) still pending across your active claims.`
      : language === "hi"
        ? "सभी आवश्यक दस्तावेज़ पूरे लग रहे हैं!"
        : "All baseline documents look uploaded!";

  const nextActionText = primaryClaim
    ? language === "hi"
      ? `${primaryClaim.claim_reference} खोलें`
      : `Open ${primaryClaim.claim_reference}`
    : language === "hi"
      ? "पहला दावा दर्ज करें"
      : "Report Crop Loss";

  const cards = [
    {
      label: language === "hi" ? "कुल दावे" : "Total Claims",
      value: data.total_claims,
      icon: ShieldCheck,
      accent: "border-t-brand-700",
      iconBg: "bg-brand-50 text-brand-700",
    },
    {
      label: language === "hi" ? "कार्रवाई ज़रूरी" : "Needs Attention",
      value: data.action_required_count,
      icon: AlertTriangle,
      accent: "border-t-amber-500",
      iconBg: "bg-amber-50 text-amber-700",
    },
    {
      label: language === "hi" ? "लापता दस्तावेज़" : "Missing Docs",
      value: data.missing_documents_count,
      icon: FileWarning,
      accent: "border-t-red-500",
      iconBg: "bg-red-50 text-red-700",
    },
    {
      label: language === "hi" ? "दस्तावेज़ अपलोड" : "Uploaded Files",
      value: data.documents_count,
      icon: CheckCircle2,
      accent: "border-t-sky-600",
      iconBg: "bg-sky-50 text-sky-700",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {language === "hi"
              ? `नमस्ते, ${user?.profile?.full_name || "किसान जी"} 🙏`
              : `Welcome back, ${user?.profile?.full_name || "Farmer"}`}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {language === "hi"
              ? "अपने दावों की स्थिति, समय-सीमा और अगले कदम एक नज़र में देखें।"
              : "Your claim readiness, deadlines, pending evidence, and AI agent updates in one place."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/app/assistant"
            className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-bold text-brand-800 transition hover:bg-brand-100"
          >
            <Mic className="h-4 w-4" />
            <span>{language === "hi" ? "बोलकर पूछें" : "Voice Assistant"}</span>
          </Link>
          <Link
            to="/app/claims/new"
            className="inline-flex items-center gap-2 rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-800"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>{language === "hi" ? "नया दावा" : "Report Loss"}</span>
          </Link>
        </div>
      </div>

      {/* Signature 3-Question Banner */}
      <ThreeQuestionsBanner
        language={language}
        whatToDo={whatToDo}
        missingText={missingText}
        nextActionText={nextActionText}
        nextActionHref={primaryClaim ? `/app/claims/${primaryClaim.id}` : "/app/claims/new"}
      />

      {/* Visual KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className={`card-elevated border-t-4 p-5 ${c.accent}`}>
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{c.label}</p>
              <span className={`rounded-xl p-2 ${c.iconBg}`}>
                <c.icon className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">{c.value}</p>
          </div>
        ))}
      </div>

      {/* Main Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Active Claims with Readiness Rings */}
        <section className="card-elevated overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">
              {language === "hi" ? "सक्रिय व पिछले दावे" : "Active & Recent Claims"}
            </h2>
            <Link to="/app/claims" className="text-xs font-bold text-brand-700 hover:underline">
              {language === "hi" ? "सभी देखें" : "View all"}
            </Link>
          </div>

          <div className="divide-y divide-stone-100">
            {data.recent_claims.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                {language === "hi" ? (
                  <>
                    अभी कोई दावा दर्ज नहीं है। शुरू करने के लिए{" "}
                    <strong>नया दावा</strong> बटन दबाएं।
                  </>
                ) : (
                  <>
                    No claims yet. Tap <strong>Report Loss</strong> to get started.
                  </>
                )}
              </div>
            ) : (
              data.recent_claims.map((claim) => (
                <div
                  key={claim.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-5 transition hover:bg-stone-50/70"
                >
                  <div className="flex items-center gap-4">
                    <ReadinessRing
                      score={claim.readiness_score ?? 0}
                      size={66}
                      stroke={6}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-extrabold text-slate-900">
                          {claim.claim_reference}
                        </span>
                        <ClaimStatusBadge status={claim.status} />
                        {claim.is_demo_data ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            {language === "hi" ? "डेमो" : "DEMO"}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {claim.crop_name} · {claim.damage_cause}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {language === "hi"
                          ? `नुकसान की तारीख: ${claim.damage_date || "दर्ज नहीं"} · तैयारी स्कोर = केवल दस्तावेज़ पूर्णता`
                          : `Loss date: ${claim.damage_date || "Not set"} · Readiness = completeness only`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      title="Download PDF Report"
                      onClick={() => void claimApi.downloadReportPdf(claim.id, claim.claim_reference)}
                      className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-stone-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>PDF</span>
                    </button>
                    <Link
                      to={`/app/claims/${claim.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-800"
                    >
                      <span>{language === "hi" ? "खोलें" : "Open"}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right Column: Reminders & Tasks */}
        <div className="space-y-6">
          <section className="card-elevated p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Bell className="h-4 w-4 text-harvest-500" />
                <span>{language === "hi" ? "समय-सीमा रिमाइंडर" : "Upcoming Deadlines"}</span>
              </h2>
              <Link to="/app/tasks" className="text-xs font-bold text-brand-700 hover:underline">
                {language === "hi" ? "सभी" : "All"}
              </Link>
            </div>
            {data.upcoming_reminders.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                {language === "hi"
                  ? "अभी कोई ज़रूरी रिमाइंडर नहीं है।"
                  : "No urgent reminders right now."}
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {data.upcoming_reminders.map((r) => (
                  <li key={r.id} className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                    <p className="font-bold text-amber-950">{r.title}</p>
                    <p className="mt-0.5 text-amber-900">
                      {language === "hi" ? "समय-सीमा:" : "Due:"}{" "}
                      <strong>{r.remind_at.slice(0, 10)}</strong> · {r.claim_reference}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card-elevated p-5">
            <h2 className="text-base font-bold text-slate-900">
              {language === "hi" ? "बाकी कार्य" : "Pending Checklist"}
            </h2>
            {data.open_tasks.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                {language === "hi"
                  ? "किसी दावे को खोलें और AI एजेंट चलाएं ताकि कार्य सूची अपने आप बन सके।"
                  : "Open a claim and run AI agents to auto-build your task list."}
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {data.open_tasks.slice(0, 5).map((t) => (
                  <li key={t.id} className="flex items-start gap-2.5 rounded-xl border border-stone-200 p-3">
                    <button
                      type="button"
                      aria-label={`Mark ${t.title} done`}
                      onClick={() => void toggleTask(t.id, t.status)}
                      className="mt-0.5 text-brand-700"
                    >
                      {t.status === "DONE" ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <Circle className="h-4 w-4 text-stone-400" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">{t.title}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <PriorityBadge priority={t.priority} />
                        <span className="text-[11px] text-slate-500">{t.claim_reference}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Recent Real AI Agent Log */}
      {data.recent_agent_activity.length > 0 ? (
        <section className="card-elevated p-5">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-brand-700" />
            <h2 className="text-base font-bold text-slate-900">
              {language === "hi" ? "हाल की असली AI एजेंट गतिविधियाँ" : "Recent Verified Agent Activity"}
            </h2>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.recent_agent_activity.slice(0, 4).map((run) => (
              <div key={run.id} className="rounded-xl border border-stone-200 bg-[#fafaf6] p-3.5 text-xs">
                <span className="inline-block rounded-md bg-brand-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  {run.agent_name} agent
                </span>
                <p className="mt-2 line-clamp-2 font-medium text-slate-800">{run.input_summary}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Tool: <code className="font-mono">{run.selected_tool}</code>
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
