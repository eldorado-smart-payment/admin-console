"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, BOTTOM_NAV_ITEMS } from "@/lib/constants";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/components/AuthContext";
import { Logo } from "@/components/ui/Logo";
import { useSectionAccess } from "@/lib/access";

type SidebarProps = {
  /** Drawer state below `lg`. */
  mobileOpen: boolean;
  /** Hidden from `lg` up. */
  collapsed: boolean;
  onClose: () => void;
};

export function Sidebar({ mobileOpen, collapsed, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { logout, user } = useAuth();
  const { ready, can } = useSectionAccess(user?.email);
  // Until we know, offer only the dashboard rather than links that may turn out to be refused.
  const items = NAV_ITEMS.filter((item) => (ready ? can(item.href) : item.href === "/dashboard"));

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed left-0 top-0 h-dvh w-64 max-w-[85vw] flex flex-col bg-primary border-r border-white/10 z-50 transition-transform duration-300 ease-in-out ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${collapsed ? "lg:-translate-x-full" : "lg:translate-x-0"}`}
      >
        <div className="p-6 flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <Logo size={32} alt="Logo" />
            <div>
              <h1 className="text-headline-md font-bold text-white">ES Payment</h1>
              <p className="text-[10px] uppercase tracking-widest text-white/60 font-bold">
                Admin Console
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close menu" className="lg:hidden text-white/70 hover:text-white">
            <Icon name="close" />
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto px-4 py-2 space-y-1">
          {items.map((item) => {
            // A longer match wins, so /transactions/disputes doesn't also light up Transactions.
            const isActive =
              !!pathname &&
              (pathname === item.href || pathname.startsWith(item.href + "/")) &&
              !items.some((o) => o.href.length > item.href.length && (pathname === o.href || pathname.startsWith(o.href + "/")));
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={onClose}
                className={`flex items-center gap-3 px-4 py-2 rounded-lg transition-all ${
                  isActive
                    ? "bg-secondary text-on-secondary font-bold"
                    : "text-white/70 hover:text-white hover:bg-white/10"
                }`}
              >
                <Icon name={item.icon} filled={isActive} className={isActive ? "" : "text-white/70"} />
                <span className="text-body-sm">{item.label}</span>
              </Link>
            );
          })}
          {!ready && (
            <div aria-label="Loading your sections" role="status" className="space-y-2 pt-1">
              {Array.from({ length: 7 }, (_, i) => (
                <div key={i} className="h-9 rounded-lg bg-white/10 animate-pulse" style={{ opacity: 1 - i * 0.12 }} />
              ))}
            </div>
          )}
        </nav>

        <div className="px-4 py-4 border-t border-white/10 mt-auto">
          <button className="w-full bg-secondary text-on-secondary py-3 rounded-lg font-bold flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] transition-all">
            <Icon name="send" />
            Quick Transfer
          </button>
          <div className="mt-4 space-y-1">
            {BOTTOM_NAV_ITEMS.map((item) =>
              item.label === "Logout" ? (
                <button
                  key={item.label}
                  onClick={() => { onClose(); logout(); }}
                  className="w-full flex items-center gap-3 px-4 py-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <Icon name={item.icon} className="text-white/70" />
                  <span className="text-body-sm">{item.label}</span>
                </button>
              ) : (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={onClose}
                  className="flex items-center gap-3 px-4 py-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <Icon name={item.icon} className="text-white/70" />
                  <span className="text-body-sm">{item.label}</span>
                </Link>
              )
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
