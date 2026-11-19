"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Inbox, FileText, LogOut, CloudUpload, Receipt, TrendingUp, X } from "lucide-react";
import { useEngagement } from "@/lib/engagement";

const menuItems = [
  { name: "Voucher Inbox", icon: Inbox, path: "/vouching" },
  { name: "Bill of Sale Inbox", icon: Receipt, path: "/bill-of-sale" },
  { name: "Registry Uploads", icon: CloudUpload, path: "/uploads" },
  { name: "Verification Report", icon: FileText, path: "/reports" },
  { name: "Compliance Insights", icon: TrendingUp, path: "/insights" },
];

export default function Sidebar({ onNavigate, onClose }: { onNavigate?: () => void; onClose?: () => void }) {
  const pathname = usePathname();
  const { clientName, clientGstin } = useEngagement();

  return (
    <div className="grain relative isolate flex h-full w-[272px] max-w-[85vw] flex-col overflow-hidden bg-[#0a0f1e] text-white">
      {/* faint orbit ring, same motif as the login screen */}
      <div aria-hidden className="pointer-events-none absolute -bottom-32 -right-40 -z-10 h-[420px] w-[420px]">
        <div className="absolute inset-0 rounded-full border border-white/[0.06]" />
        <div className="absolute inset-[60px] rounded-full border border-dashed border-white/[0.07]" />
        <div className="absolute inset-[130px] rounded-full bg-[radial-gradient(circle,rgba(230,80,27,0.22),rgba(230,80,27,0)_68%)]" />
      </div>

      <div className="flex h-[72px] shrink-0 items-center justify-between px-6">
        <Link href="/" className="flex items-baseline gap-2" onClick={onNavigate}>
          <span className="font-serif text-[28px] leading-none tracking-tight">Arista</span>
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand">SV-CIE</span>
        </Link>
        {onClose && (
          <button onClick={onClose} aria-label="Close menu" className="grid h-9 w-9 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white lg:hidden">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="px-4 pb-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">Client</p>
          <p className="mt-1 truncate text-[14px] font-bold">{clientName || "No client selected"}</p>
          {clientGstin && <p className="mt-0.5 truncate font-mono text-[10.5px] text-white/45">{clientGstin}</p>}
        </div>
      </div>

      <p className="px-7 pb-2 pt-5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-white/40">Audit workspace</p>
      <nav className="custom-scrollbar flex-1 space-y-1 overflow-y-auto px-3">
        {menuItems.map((item) => {
          const isActive = pathname === item.path || pathname.startsWith(item.path + "/");
          return (
            <Link
              key={item.path}
              href={item.path}
              onClick={onNavigate}
              className={`group/nav relative flex h-11 items-center gap-3 rounded-[10px] px-3 text-[13.5px] font-medium tracking-tight transition-all duration-200 ${
                isActive ? "bg-white/[0.09] text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span
                aria-hidden
                className={`absolute -left-3 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand transition-all duration-300 ${isActive ? "opacity-100" : "scale-y-0 opacity-0"}`}
              />
              <item.icon size={18} className={`transition-colors ${isActive ? "text-brand" : "text-white/50 group-hover/nav:text-white/80"}`} />
              {item.name}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-white/10 p-3 pb-4">
        <Link
          href="/"
          onClick={() => { localStorage.removeItem("engagementId"); onNavigate?.(); }}
          className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13.5px] font-medium text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <LogOut size={16} /> Switch client
        </Link>
      </div>
    </div>
  );
}
