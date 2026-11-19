"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Plus, Search } from "lucide-react";
import { API_BASE } from "@/lib/engagement";

interface Client { id: number; name: string; pan?: string | null; gstin?: string | null; address?: string | null }
interface Engagement { id: number; client_id: number; period_start: string; period_end: string; status: string }

const periodLabel = (e: Engagement) => {
  const s = new Date(e.period_start);
  const en = new Date(e.period_end);
  const same = s.getMonth() === en.getMonth() && s.getFullYear() === en.getFullYear();
  const m = (d: Date) => d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  return same ? s.toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : `${m(s)} – ${m(en)}`;
};

export default function CompanySelection() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (localStorage.getItem("auth") !== "true") { router.replace("/login"); return; }
    setAuthed(true);
    (async () => {
      try {
        const [c, e] = await Promise.all([fetch(`${API_BASE}/clients/`), fetch(`${API_BASE}/engagements/`)]);
        if (!c.ok || !e.ok) throw new Error();
        setClients(await c.json());
        setEngagements(await e.json());
      } catch {
        setError("Could not reach the server. It may be waking up, so try again in a few seconds.");
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  const filtered = useMemo(
    () => clients.filter((c) => `${c.name} ${c.gstin ?? ""}`.toLowerCase().includes(query.toLowerCase())),
    [clients, query],
  );

  const open = (engagementId: number) => {
    localStorage.setItem("engagementId", String(engagementId));
    router.push("/reports");
  };

  if (!authed) return null;

  return (
    <div className="app-backdrop min-h-dvh">
      {/* hero band */}
      <header className="grain relative isolate overflow-hidden bg-[#0a0f1e] px-5 pb-16 pt-8 text-white sm:px-10 sm:pb-20 sm:pt-10">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 -z-10 h-[420px] w-[420px] sm:-right-20 sm:h-[560px] sm:w-[560px]">
          <div className="absolute inset-0 animate-[spin_90s_linear_infinite] rounded-full border border-white/[0.07]" />
          <div className="absolute inset-[60px] animate-[spin_70s_linear_infinite_reverse] rounded-full border border-dashed border-white/[0.09]" />
          <div className="absolute inset-[130px] rounded-full bg-[radial-gradient(circle,rgba(230,80,27,0.32),rgba(230,80,27,0)_68%)]" />
          <span className="pulse-dot absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" />
        </div>
        <div className="mx-auto max-w-5xl text-center sm:text-left">
          <div className="flex animate-fade-in items-baseline justify-center gap-2 sm:justify-start">
            <span className="font-serif text-[28px] leading-none tracking-tight">Arista</span>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand">SV-CIE</span>
          </div>
          <p className="eyebrow mt-10 animate-fade-up sm:mt-14" style={{ animationDelay: "0.1s" }}>Audit workspace</p>
          <h1 className="mx-auto mt-4 max-w-2xl animate-fade-up sm:mx-0 text-[2.4rem] leading-[1.04] sm:text-[3.6rem]" style={{ animationDelay: "0.2s" }}>
            Select a client to <em className="text-brand">begin the audit.</em>
          </h1>
        </div>
      </header>

      <main className="mx-auto -mt-8 max-w-5xl px-5 pb-16 sm:-mt-10 sm:px-10">
        <div className="relative animate-fade-up" style={{ animationDelay: "0.3s" }}>
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search clients by name or GSTIN"
            className="h-14 w-full rounded-2xl border border-input bg-card pl-11 pr-4 text-[15px] shadow-lg outline-none transition-all placeholder:text-muted-foreground/70 focus:border-ring focus:ring-4 focus:ring-ring/15"
          />
        </div>

        {loading ? (
          <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-brand" /></div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>
        ) : (
          <div className="stagger mt-8 grid gap-4 sm:grid-cols-2">
            {filtered.map((client) => {
              const engs = engagements.filter((e) => e.client_id === client.id);
              return (
                <div key={client.id} className="hover-lift rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <div className="flex items-start gap-4">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent font-serif text-xl text-accent-foreground">
                      {client.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-[17px] font-bold text-foreground">{client.name}</h3>
                      {client.gstin && <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{client.gstin}</p>}
                      {client.address && <p className="mt-2 truncate text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground/80">{client.address}</p>}
                    </div>
                  </div>
                  <div className="mt-5 space-y-2 border-t border-border pt-4">
                    {engs.length === 0 && <p className="text-sm text-muted-foreground">No engagements yet.</p>}
                    {engs.map((e) => (
                      <button
                        key={e.id}
                        onClick={() => open(e.id)}
                        className="group flex min-h-11 w-full items-center justify-between rounded-xl border border-border bg-background px-4 py-2.5 text-left transition-all hover:border-brand/50 hover:bg-accent/40"
                      >
                        <span>
                          <span className="block text-[13.5px] font-bold text-foreground">{periodLabel(e)}</span>
                          <span className="block text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{e.status}</span>
                        </span>
                        <ArrowRight size={16} className="text-muted-foreground transition-all group-hover:translate-x-1 group-hover:text-brand" />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            {filtered.length === 0 && (
              <p className="col-span-full py-12 text-center text-muted-foreground">No clients match “{query}”.</p>
            )}

            <button
              onClick={() => router.push("/clients")}
              className="group flex min-h-40 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border p-6 text-center transition-colors hover:border-brand/50 hover:bg-accent/30"
            >
              <span className="mb-2 grid h-10 w-10 place-items-center rounded-full bg-muted text-muted-foreground transition-colors group-hover:bg-accent group-hover:text-brand"><Plus size={18} /></span>
              <span className="text-xs font-bold text-muted-foreground group-hover:text-brand">Manage clients</span>
            </button>
          </div>
        )}

        <p className="pt-16 text-center text-[10px] font-bold uppercase tracking-[0.3em] text-muted-foreground/60">Licensed to Arista Audit Partners LLP</p>
      </main>
    </div>
  );
}
