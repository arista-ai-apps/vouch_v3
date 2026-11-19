"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, ShieldCheck } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError("");
    // short beat so the pending state is visible; auth is a client-side gate for this internal tool
    setTimeout(() => {
      if (username === "admin" && password === "admin@aristaai") {
        localStorage.setItem("auth", "true");
        router.push("/");
      } else {
        setError("Invalid username or password.");
        setPending(false);
      }
    }, 350);
  }

  const inputCls =
    "block h-12 w-full rounded-xl border border-input bg-card px-4 text-[15px] shadow-xs outline-none transition-all duration-200 placeholder:text-muted-foreground/60 hover:border-foreground/25 focus:border-ring focus:ring-4 focus:ring-ring/15";

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[1.12fr_1fr]">
      {/* ───────── brand panel ───────── */}
      <aside className="grain relative isolate flex flex-col justify-between overflow-hidden bg-[#0a0f1e] px-6 py-8 text-white sm:px-12 sm:py-12 lg:px-16 lg:py-14">
        <div aria-hidden className="pointer-events-none absolute -right-40 top-1/2 -z-10 hidden h-[760px] w-[760px] -translate-y-1/2 lg:block">
          <div className="absolute inset-0 animate-[spin_90s_linear_infinite] rounded-full border border-white/[0.07]" />
          <div className="absolute inset-[70px] animate-[spin_70s_linear_infinite_reverse] rounded-full border border-dashed border-white/[0.09]" />
          <div className="absolute inset-[150px] rounded-full border border-white/[0.07]" />
          <div className="absolute inset-[190px] rounded-full bg-[radial-gradient(circle,rgba(230,80,27,0.34),rgba(230,80,27,0)_68%)]" />
          <span className="pulse-dot absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" />
        </div>
        {/* compact orbit for tablet / phone */}
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 -z-10 h-72 w-72 lg:hidden">
          <div className="absolute inset-0 animate-[spin_90s_linear_infinite] rounded-full border border-white/[0.08]" />
          <div className="absolute inset-[40px] animate-[spin_70s_linear_infinite_reverse] rounded-full border border-dashed border-white/[0.1]" />
          <div className="absolute inset-[90px] rounded-full bg-[radial-gradient(circle,rgba(230,80,27,0.32),rgba(230,80,27,0)_68%)]" />
        </div>
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-32 -z-10 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(circle,rgba(230,80,27,0.22),rgba(230,80,27,0)_65%)]" />

        <header className="flex animate-fade-in items-baseline justify-center gap-2 lg:justify-start">
          <span className="font-serif text-[32px] leading-none tracking-tight">Arista</span>
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand">SV-CIE</span>
        </header>

        <div className="mx-auto my-10 max-w-xl text-center lg:mx-0 lg:my-0 lg:text-left">
          <p className="eyebrow animate-fade-up" style={{ animationDelay: "0.1s" }}>
            Smart Vouching &amp; Compliance Intelligence
          </p>
          <h1 className="mt-5 animate-fade-up text-[2.4rem] leading-[1.02] sm:text-[3.4rem] lg:text-[4.2rem]" style={{ animationDelay: "0.2s" }}>
            Every voucher, <em className="text-brand">verified end to end.</em>
          </h1>
          <p className="mt-6 max-w-md animate-fade-up text-[16px] leading-relaxed text-white/60" style={{ animationDelay: "0.35s" }}>
            Extract, reconcile and check compliance on every purchase and sales voucher, instead of sampling a few.
          </p>
        </div>

        <dl className="hidden animate-fade-up grid-cols-3 gap-6 border-t border-white/10 pt-7 sm:grid" style={{ animationDelay: "0.5s" }}>
          {[
            ["100%", "Voucher coverage"],
            ["3-way", "GST matching"],
            ["1", "Audit trail"],
          ].map(([n, l]) => (
            <div key={l}>
              <dt className="font-serif text-4xl leading-none">{n}</dt>
              <dd className="mt-2 text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">{l}</dd>
            </div>
          ))}
        </dl>
      </aside>

      {/* ───────── form ───────── */}
      <main className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-[420px] animate-fade-up text-center sm:text-left" style={{ animationDelay: "0.15s" }}>
          <p className="eyebrow">Welcome back</p>
          <h2 className="mt-3 text-[2.4rem] leading-[1.05] text-foreground sm:text-[2.6rem]">Sign in</h2>
          <p className="mt-3 text-[15px] text-muted-foreground">Use your audit workspace credentials.</p>

          <form className="mt-9 space-y-5" onSubmit={handleLogin}>
            {error && (
              <div role="alert" className="animate-scale-in rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor="username" className="block text-left text-[13px] font-bold text-foreground">Username</label>
              <input id="username" type="text" required autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className={inputCls} placeholder="admin" />
            </div>
            <div className="space-y-2">
              <label htmlFor="password" className="block text-left text-[13px] font-bold text-foreground">Password</label>
              <input id="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} placeholder="••••••••" />
            </div>
            <button
              type="submit"
              disabled={pending}
              className="group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-primary text-[15px] font-bold text-white shadow-md transition-all duration-200 hover:-translate-y-px hover:bg-(--primary-hover) hover:shadow-lg focus-visible:ring-4 focus-visible:ring-ring/30 active:translate-y-0 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-70"
            >
              {pending ? (<><Loader2 className="h-4 w-4 animate-spin" /> Signing in…</>) : (<>Sign in <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" /></>)}
            </button>
          </form>

          <p className="mt-8 flex items-center justify-center gap-2 text-xs text-muted-foreground sm:justify-start">
            <ShieldCheck className="h-4 w-4 text-brand" />
            Licensed to Arista Audit Partners LLP
          </p>
        </div>
      </main>
    </div>
  );
}
