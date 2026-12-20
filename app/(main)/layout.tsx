"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import { Icon } from "@/components/ui/Icon";
import { sectionOf, useSectionAccess } from "@/lib/access";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { ready, can } = useSectionAccess(user?.email);
  const section = pathname ? sectionOf(pathname) : null;
  const blocked = ready && section !== null && !can(section);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/");
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex items-center gap-3">
          <svg className="animate-spin h-5 w-5 text-primary" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-on-surface-variant">Loading...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return <AppShell user={user}>{blocked ? <NoSectionAccess /> : children}</AppShell>;
}

function NoSectionAccess() {
  return (
    <div className="max-w-lg mx-auto mt-16 bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center">
      <Icon name="lock" className="text-4xl text-on-surface-variant" />
      <h2 className="text-headline-md text-primary mt-3">You don&apos;t have access to this section</h2>
      <p className="text-body-sm text-on-surface-variant mt-2">
        Your account doesn&apos;t have the permission this page needs. Ask a superadmin to add it to one of your roles.
      </p>
      <Link href="/dashboard" className="inline-block mt-5 text-secondary font-bold hover:underline">
        Back to the dashboard
      </Link>
    </div>
  );
}
