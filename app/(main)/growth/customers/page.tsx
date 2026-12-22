"use client";

import { useRouter } from "next/navigation";
import { CustomerPicker } from "@/components/growth/parts";
import { PageHeader, Panel } from "@/components/ui/kit";

export default function GrowthCustomersPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Customers"]} title="Customers" description="Find a customer to see their referrals, rewards and badges, or to suspend them from the Growth Hub." />
      <Panel>
        <div className="p-4 max-w-xl">
          <CustomerPicker value={null} onChange={(p) => p && router.push(`/growth/customers/${p.id}`)} />
        </div>
      </Panel>
    </>
  );
}
