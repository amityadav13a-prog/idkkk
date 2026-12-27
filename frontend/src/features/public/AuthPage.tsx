import { ArrowLeft, ShieldCheck, Sprout } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { claimApi } from "@/services/claimApi";

export function AuthPage() {
  const [params] = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">(
    params.get("mode") === "register" ? "register" : "login",
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [language, setLanguage] = useState<"en" | "hi">("en");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { setSession } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res =
        mode === "register"
          ? await claimApi.register({
              full_name: fullName,
              email,
              password,
              preferred_language: language,
            })
          : await claimApi.login({ email, password });
      setSession(res.access_token, res.user);
      navigate("/app");
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(msg || "Authentication failed. Please check your email and password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6 flex w-full max-w-md items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-brand-800">
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Home</span>
        </Link>
        <Link to="/" className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-amber-300 shadow-sm">
            <Sprout className="h-5 w-5" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-brand-900">ClaimSaathi</span>
        </Link>
      </div>

      <div className="card-elevated w-full max-w-md p-7">
        <div className="mb-5 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">
            {mode === "register" ? "Create Farmer Account" : "Sign In to ClaimSaathi"}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {mode === "register"
              ? "Your claims, uploaded documents, and reports stay private to your account."
              : "Access your claims, uploaded documents, deadlines, and PDF reports."}
          </p>
        </div>

        <div className="mb-6 flex rounded-xl bg-stone-100 p-1 text-sm font-bold">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError("");
            }}
            className={`flex-1 rounded-lg py-2 transition ${
              mode === "login" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError("");
            }}
            className={`flex-1 rounded-lg py-2 transition ${
              mode === "register" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode === "register" ? (
            <>
              <div>
                <label htmlFor="full-name" className="block text-xs font-bold text-slate-700">
                  Full Name / पूरा नाम
                </label>
                <input
                  id="full-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-brand-700 focus:outline-none"
                  placeholder="Enter your full name"
                />
              </div>
              <div>
                <label htmlFor="pref-lang" className="block text-xs font-bold text-slate-700">
                  Preferred Language / भाषा
                </label>
                <select
                  id="pref-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as "en" | "hi")}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-brand-700 focus:outline-none"
                >
                  <option value="en">English</option>
                  <option value="hi">हिंदी (Hindi)</option>
                </select>
              </div>
            </>
          ) : null}

          <div>
            <label htmlFor="email" className="block text-xs font-bold text-slate-700">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-brand-700 focus:outline-none"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-bold text-slate-700">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-brand-700 focus:outline-none"
              placeholder="Minimum 6 characters"
            />
          </div>

          {error ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-brand-700 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-800 disabled:opacity-60"
          >
            {loading ? "Please wait…" : mode === "register" ? "Create Account & Open Dashboard" : "Sign In"}
          </button>
        </form>

        <div className="mt-5 flex items-start gap-2 rounded-xl bg-[#fafaf6] p-3 text-[11px] text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
          <p>
            Passwords are encrypted with salted PBKDF2 hashing. Each farmer account sees only its own farms, documents, and claims.
          </p>
        </div>
      </div>
    </div>
  );
}
