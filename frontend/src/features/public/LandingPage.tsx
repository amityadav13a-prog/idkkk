import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileCheck2,
  FileSearch,
  Globe,
  Mic,
  Scale,
  ShieldCheck,
  Sprout,
  Upload,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";

export function LandingPage() {
  const { user } = useAuth();
  const [lang, setLang] = useState<"en" | "hi">("en");

  const hi = lang === "hi";

  const steps = [
    {
      n: "1",
      icon: Mic,
      title: hi ? "नुकसान बताएं (बोलें या लिखें)" : "Report Crop Loss",
      desc: hi
        ? "लॉगिन करें और हिंदी या English में अपनी फसल, तारीख और नुकसान का कारण बताएं।"
        : "Sign in and tell us your crop, incident date, and damage cause by voice or text.",
    },
    {
      n: "2",
      icon: Upload,
      title: hi ? "दस्तावेज़ व फोटो अपलोड करें" : "Upload Docs & Photos",
      desc: hi
        ? "पॉलिसी, खसरा/खतौनी, बुआई प्रमाण, बैंक पासबुक और खेत की फोटो सुरक्षित अपलोड करें।"
        : "Upload policy PDFs, land records, sowing proof, bank sheet, and damage photos securely.",
    },
    {
      n: "3",
      icon: FileSearch,
      title: hi ? "AI हर गड़बड़ी अपने आप पकड़े" : "Auto-Verify Everything",
      desc: hi
        ? "क्रॉप/एरिया मिसमैच, गलत IFSC, समय-सीमा और 7 दिन की बारिश का ग्राफ तुरंत जांचें।"
        : "Catches crop, area, cause & IFSC mismatches plus policy deadlines and 7-day weather data.",
    },
    {
      n: "4",
      icon: FileCheck2,
      title: hi ? "तैयार PDF व 24-फील्ड शीट पाएं" : "Ready PDF & Portal Sheet",
      desc: hi
        ? "डाउनलोड करने योग्य PDF रिपोर्ट और pmfby.gov.in के लिए कॉपी-पेस्ट शीट लेकर जमा करें।"
        : "Download a complete readiness PDF & 24-field copy-paste sheet for official submission.",
    },
  ];

  const comparison = [
    {
      feature: hi ? "दस्तावेज़ों के बीच गलती पकड़ना (Crop, Area, Cause, IFSC)" : "Cross-document mismatch audit (Crop, Area, Cause, IFSC)",
      gpt: hi ? "हर बार मैनुअली पेस्ट करना पड़ता है" : "Manual paste every time",
      cs: hi ? "ऑटोमैटिक साइड-बाय-साइड टेबल" : "Automatic side-by-side matrix",
    },
    {
      feature: hi ? "7 दिन की असली बारिश का ग्राफ (Open-Meteo)" : "Real 7-day archived rainfall chart (Open-Meteo)",
      gpt: hi ? "नहीं" : "No",
      cs: hi ? "हाँ, दावे के PDF में शामिल" : "Yes, embedded with claim",
    },
    {
      feature: hi ? "लगातार केस मेमोरी, डेडलाइन और रिमाइंडर" : "Persistent case tracking, deadlines & reminders",
      gpt: hi ? "चैट खो जाती है" : "Lost in chat history",
      cs: hi ? "डेटाबेस में सुरक्षित, टाइमलाइन के साथ" : "Saved with full timeline",
    },
    {
      feature: hi ? "24-फील्ड PMFBY कॉपी-पेस्ट चीट-शीट" : "24-field PMFBY copy-paste autofill sheet",
      gpt: hi ? "नहीं" : "No",
      cs: hi ? "1-क्लिक कॉपी (CSC / किसान रेडी)" : "1-click copy (CSC ready)",
    },
    {
      feature: hi ? "रिजेक्शन लेटर vs सेव किए सबूतों की तुलना" : "Rejection letter rebuttal vs stored evidence",
      gpt: hi ? "अलग से दोबारा समझाना पड़ता है" : "Re-explain from scratch",
      cs: hi ? "ऑटो तारीख जांच + अपील ड्राफ्ट" : "Auto check + appeal draft",
    },
  ];

  const features = [
    {
      icon: Bot,
      color: "bg-emerald-100 text-brand-800",
      title: hi ? "7 AI एजेंट्स एक साथ" : "7 Specialized AI Agents",
      desc: hi
        ? "Orchestrator, Policy, Evidence, Eligibility, Claim, Monitoring और Rejection एजेंट मिलकर काम करते हैं।"
        : "Orchestrator coordinates Policy, Evidence, Eligibility, Claim, Monitoring, and Rejection agents.",
    },
    {
      icon: Clock,
      color: "bg-amber-100 text-amber-900",
      title: hi ? "डेडलाइन गार्जियन" : "Deadline Guardian",
      desc: hi
        ? "आपकी असली पॉलिसी की शर्तों के हिसाब से समय-सीमा काउंटडाउन और अलर्ट दिखाता है।"
        : "Calculates category-specific windows directly from your policy and warns when urgent or overdue.",
    },
    {
      icon: ShieldCheck,
      color: "bg-sky-100 text-sky-900",
      title: hi ? "प्राइवेट और सुरक्षित" : "Private & Verified",
      desc: hi
        ? "आधार स्टोर नहीं होता, बैंक नंबर मास्क रहता है, और हर अकाउंट अलग-अलग सुरक्षित है।"
        : "No Aadhaar stored, bank accounts masked, duplicate files flagged, and strict per-user isolation.",
    },
    {
      icon: Scale,
      color: "bg-orange-100 text-orange-900",
      title: hi ? "रिजेक्शन अपील ड्राफ्ट" : "Rejection & Appeal Helper",
      desc: hi
        ? "बीमा कंपनी के अस्वीकृति पत्र में तारीख/तथ्य की गलती पकड़कर अपील ड्राफ्ट बनाता है।"
        : "Parses rejection letters, compares against recorded dates, and drafts factual grievance appeals.",
    },
  ];

  return (
    <div className="min-h-screen text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-amber-300 shadow-sm">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <p className="text-lg font-extrabold leading-none tracking-tight text-brand-900">
                ClaimSaathi
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                {hi ? "किसान फसल बीमा सहायक" : "Crop Insurance Claim Copilot"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(hi ? "en" : "hi")}
              className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-800 hover:bg-brand-100"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{hi ? "English" : "हिंदी"}</span>
            </button>

            {user ? (
              <Link
                to="/app"
                className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-brand-800"
              >
                {hi ? "डैशबोर्ड खोलें" : "Open Dashboard"}
              </Link>
            ) : (
              <>
                <Link
                  to="/auth"
                  className="rounded-xl px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-stone-100"
                >
                  {hi ? "लॉगिन" : "Sign In"}
                </Link>
                <Link
                  to="/auth?mode=register"
                  className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-brand-800"
                >
                  {hi ? "अकाउंट बनाएं" : "Get Started"}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 lg:pt-20">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-xs font-bold text-brand-800">
              <Mic className="h-3.5 w-3.5" />
              {hi ? "आवाज़ + हिंदी व English · AI आधारित जांच" : "Voice + Hindi & English · AI-Powered Claim Verification"}
            </span>

            <h1 className="mt-5 text-4xl font-extrabold leading-[1.12] tracking-tight text-slate-950 sm:text-5xl">
              {hi ? (
                <>
                  फसल नुकसान का बीमा दावा —{" "}
                  <span className="text-brand-700">बिना गलती, बिना भटके</span> तैयार करें।
                </>
              ) : (
                <>
                  Get your crop insurance claim ready —{" "}
                  <span className="text-brand-700">without errors or rejections.</span>
                </>
              )}
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {hi
                ? "दस्तावेज़ अपलोड करें, गलतियां (फसल/रकबा/कारण/IFSC) पहले ही पकड़ें, 7 दिन की बारिश का प्रमाण जोड़ें और तैयार PDF रिपोर्ट व कॉपी-पेस्ट शीट पाएं।"
                : "Upload your policy, land records, and photos. ClaimSaathi catches mismatches before submission, checks deadlines and weather, and gives you a ready PDF packet and portal autofill sheet."}
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to={user ? "/app" : "/auth?mode=register"}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-700 px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-brand-900/15 transition hover:bg-brand-800"
              >
                <span>{user ? (hi ? "डैशबोर्ड पर जाएं" : "Go to Dashboard") : (hi ? "फ्री अकाउंट बनाएं" : "Create Free Account")}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              {!user ? (
                <Link
                  to="/auth"
                  className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 py-3.5 text-sm font-bold text-slate-800 hover:bg-stone-50"
                >
                  {hi ? "पहले से अकाउंट है? लॉगिन करें" : "Already have an account? Sign In"}
                </Link>
              ) : null}
            </div>

            <a
              href="#how-it-works"
              className="mt-7 inline-flex items-center gap-1.5 text-xs font-bold text-brand-800 hover:underline"
            >
              <ChevronDown className="h-4 w-4" />
              <span>{hi ? "नीचे स्क्रॉल करके देखें यह कैसे काम करता है" : "Scroll down to see how it works"}</span>
            </a>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-gradient-to-br from-brand-900 via-[#0e4e30] to-[#0a3c28] p-6 text-white shadow-2xl shadow-brand-950/20">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                {hi ? "हर किसान को 3 साफ जवाब" : "Every Farmer Gets 3 Clear Answers"}
              </p>
              <div className="mt-4 space-y-3">
                {[
                  {
                    n: "1",
                    q: hi ? "मुझे क्या करना चाहिए?" : "What should I do?",
                    a: hi
                      ? "अपनी योजना (जैसे PMFBY) और पॉलिसी नियम आसान भाषा में समझें।"
                      : "Understand your scheme rules and official reporting process in simple words.",
                  },
                  {
                    n: "2",
                    q: hi ? "कौन-सी गलती या दस्तावेज़ बाकी हैं?" : "What is missing or mismatched?",
                    a: hi
                      ? "लापता कागज़, फसल/एरिया/IFSC मिसमैच और डुप्लीकेट फाइलें तुरंत जानें।"
                      : "Spot missing files, conflicting crop/area/cause/IFSC details before rejection.",
                  },
                  {
                    n: "3",
                    q: hi ? "मेरा अगला कदम क्या है?" : "What is my next action?",
                    a: hi
                      ? "डेडलाइन काउंटडाउन, PDF रिपोर्ट और 24-फील्ड कॉपी-पेस्ट शीट पाएं।"
                      : "Follow deadline alerts, download your PDF packet & file via official portal.",
                  },
                ].map((item) => (
                  <div key={item.n} className="rounded-2xl bg-white/10 p-4 backdrop-blur-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-xs font-extrabold text-slate-950">
                        {item.n}
                      </span>
                      <h2 className="text-sm font-bold text-white">{item.q}</h2>
                    </div>
                    <p className="mt-1.5 pl-8 text-xs leading-relaxed text-emerald-100/90">
                      {item.a}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Scroll Section 1: How It Works */}
      <section id="how-it-works" className="border-t border-stone-200/80 bg-white py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              {hi ? "आसान 4-स्टेप प्रक्रिया" : "Simple 4-Step Process"}
            </p>
            <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
              {hi ? "ClaimSaathi कैसे काम करता है?" : "How ClaimSaathi Works"}
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s) => (
              <div key={s.n} className="rounded-2xl border border-stone-200 bg-[#f8f7f2] p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-white">
                    <s.icon className="h-5 w-5" />
                  </div>
                  <span className="text-2xl font-extrabold text-brand-200">0{s.n}</span>
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Scroll Section 2: Why ClaimSaathi vs Plain Chatbot */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-harvest-600">
            {hi ? "साधारण चैटबॉट से बेहतर क्यों?" : "Why Not Just a Chatbot?"}
          </p>
          <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
            {hi
              ? "सिर्फ लिस्ट नहीं — असली दस्तावेज़ जांच व सुरक्षा"
              : "More Than a Checklist — Real Cross-Verification"}
          </h2>
        </div>

        <div className="card-elevated mt-8 overflow-x-auto">
          <table className="w-full min-w-[580px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 text-xs font-bold uppercase text-slate-600">
                <th className="px-5 py-3.5">{hi ? "सुविधा" : "Capability"}</th>
                <th className="px-5 py-3.5">{hi ? "साधारण AI चैट" : "Plain Chatbot"}</th>
                <th className="px-5 py-3.5 text-brand-800">ClaimSaathi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {comparison.map((row) => (
                <tr key={row.feature}>
                  <th scope="row" className="px-5 py-3.5 font-semibold text-slate-900">
                    {row.feature}
                  </th>
                  <td className="px-5 py-3.5 text-slate-500">{row.gpt}</td>
                  <td className="px-5 py-3.5 font-bold text-brand-800">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      {row.cs}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Scroll Section 3: Key Features */}
      <section className="border-t border-stone-200/80 bg-white py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <article key={f.title} className="rounded-2xl border border-stone-200 bg-[#f8f7f2] p-5">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${f.color}`}>
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.desc}</p>
              </article>
            ))}
          </div>

          {/* Bottom CTA */}
          <div className="mt-14 rounded-3xl bg-gradient-to-r from-brand-900 via-[#0e4e30] to-[#115e4b] p-8 text-center text-white sm:p-10">
            <h2 className="text-2xl font-extrabold sm:text-3xl">
              {hi ? "अपने अगले बीमा दावे को सुरक्षित शुरू करें" : "Ready to Prepare Your Claim?"}
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-emerald-100/90">
              {hi
                ? "अपना निजी किसान अकाउंट बनाएं — आपके सभी कागज़ और रिपोर्ट पूरी तरह सुरक्षित रहते हैं।"
                : "Sign in or create your free private account to start organizing documents, checking mismatches, and downloading your claim readiness report."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/auth?mode=register"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-sm font-extrabold text-slate-950 hover:bg-amber-300"
              >
                <span>{hi ? "अकाउंट बनाएं" : "Create Free Account"}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/auth"
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 py-3 text-sm font-bold text-white hover:bg-white/20"
              >
                {hi ? "लॉगिन करें" : "Sign In"}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Honest Disclaimer Footer */}
      <footer className="border-t border-stone-200 bg-[#f8f7f2] px-4 py-6 text-center text-xs text-slate-500">
        <p className="mx-auto max-w-3xl">
          <strong>Important Notice:</strong> ClaimSaathi assists with claim preparation, document
          verification, and reporting guidance only. It does not replace government insurance
          authorities, auto-submit claims, or guarantee approval. Official PMFBY Portal:{" "}
          <a href="https://pmfby.gov.in/" target="_blank" rel="noreferrer" className="font-bold text-brand-800 underline">
            pmfby.gov.in
          </a>{" "}
          · Helpline: <strong>14447</strong>.
        </p>
      </footer>
    </div>
  );
}
