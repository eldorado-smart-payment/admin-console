"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

type AppShellProps = {
  children: React.ReactNode;
  title?: string;
  showBack?: boolean;
  user?: {
    first_name: string;
    last_name: string;
    email: string;
    username: string;
    profile_image: string | null;
    is_online: boolean;
    is_staff: boolean;
    can_create: boolean;
    can_retrieve: boolean;
  } | null;
};

/**
 * Below `lg` the sidebar is a drawer over the page (closed by default, closes on
 * navigation). From `lg` up it is pinned beside the page and can be collapsed.
 */
export function AppShell({ children, title, showBack, user }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // Close the mobile drawer whenever the route changes.
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMobileOpen(false);
  }

  return (
    <div className="min-h-screen bg-background">
      <Sidebar mobileOpen={mobileOpen} collapsed={collapsed} onClose={() => setMobileOpen(false)} />
      <TopBar
        title={title}
        showBack={showBack}
        user={user}
        mobileOpen={mobileOpen}
        collapsed={collapsed}
        onToggleMobile={() => setMobileOpen((v) => !v)}
        onToggleCollapsed={() => setCollapsed((v) => !v)}
      />
      <main
        className={`mt-16 px-3 py-4 sm:p-4 lg:p-6 min-h-[calc(100vh-64px)] min-w-0 transition-[margin] duration-300 ${
          collapsed ? "lg:ml-0" : "lg:ml-64"
        }`}
      >
        <div className="max-w-[1200px] mx-auto space-y-4 sm:space-y-6 min-w-0">{children}</div>
      </main>
    </div>
  );
}
