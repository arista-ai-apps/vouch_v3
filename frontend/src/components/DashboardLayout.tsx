"use client";

import Sidebar from "@/components/Sidebar";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { useEngagement } from "@/lib/engagement";


/**
 * Copies each table header's text onto the matching cells as data-label, so the phone layout
 * (stacked cards, see "ONE TABLE SYSTEM" in globals.css) can show "LABEL  value" rows.
 * Re-runs when the page changes the DOM (data loads, tabs switch).
 */
function useResponsiveTables(root: React.RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = root.current;
    if (!enabled || !el) return;
    let raf = 0;
    const label = () => {
      el.querySelectorAll("table").forEach((table) => {
        const heads = Array.from(table.querySelectorAll("thead th")).map((th) => (th.textContent || "").trim());
        if (!heads.length) return;
        const wide = heads.length > 6 ? "1" : "0";
        if ((table as HTMLElement).dataset.wide !== wide) (table as HTMLElement).dataset.wide = wide;
        table.querySelectorAll("tbody tr").forEach((tr) => {
          const cells = Array.from(tr.children) as HTMLElement[];
          if (cells.length !== heads.length) return; // loading / empty-state rows use colspan
          cells.forEach((td, i) => {
            if (td.dataset.label !== heads[i]) td.dataset.label = heads[i];
          });
        });
      });
    };
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(label); };
    label();
    const mo = new MutationObserver(schedule);
    mo.observe(el, { childList: true, subtree: true });
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, [root, enabled]);
}

/**
 * App shell: fixed navy sidebar on desktop (lg and up), slide-out drawer on tablet and phone.
 * Mounted once by the (app) route-group layout, so it persists across navigations.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { clientName, period } = useEngagement();
  const [authed, setAuthed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  useResponsiveTables(mainRef, authed);

  useEffect(() => {
    if (localStorage.getItem("auth") !== "true") {
      router.replace("/login");
      return;
    }
    setAuthed(true);
  }, [router]);

  // close the drawer on navigation, lock page scroll while it is open, close on Escape
  useEffect(() => { setDrawerOpen(false); }, [pathname]);
  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [drawerOpen]);

  function handleLogout() {
    localStorage.removeItem("auth");
    router.push("/login");
  }

  if (!authed) {
    return <div className="grid min-h-dvh place-items-center bg-background"><div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-brand" /></div>;
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      {/* desktop sidebar */}
      <aside className="hidden shrink-0 lg:block"><Sidebar /></aside>

      {/* tablet / phone drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-[#0a0f1e]/55 backdrop-blur-[2px]" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 animate-slide-in-left shadow-2xl">
            <Sidebar onNavigate={() => setDrawerOpen(false)} onClose={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur sm:px-7">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            className="-ml-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-foreground lg:hidden"
          >
            <Menu size={20} />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="eyebrow hidden sm:inline">Audit workspace</span>
            {(clientName || period) && (
              <span className="inline-flex min-w-0 max-w-full items-center gap-2 truncate rounded-full border border-border bg-card px-3 py-1 text-[11px] font-bold text-foreground">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                <span className="truncate">{[clientName, period].filter(Boolean).join(" · ")}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-[13px] text-muted-foreground md:inline">CA Article</span>
            <div className="grid h-9 w-9 place-items-center rounded-full bg-[#0a0f1e] text-xs font-bold text-white">CA</div>
            <button
              onClick={handleLogout}
              aria-label="Log out"
              className="flex h-9 items-center gap-1.5 rounded-full border border-transparent px-2.5 text-xs font-bold text-muted-foreground transition-colors hover:border-border hover:bg-card hover:text-red-600 sm:px-3"
            >
              <LogOut size={14} /> <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </header>

        <main ref={mainRef} className="app-backdrop custom-scrollbar flex-1 overflow-y-auto px-4 py-6 sm:px-7 md:py-8">
          <div key={pathname} className="page-enter mx-auto w-full max-w-[1280px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
