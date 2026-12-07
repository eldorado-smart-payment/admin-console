"use client";

import Link from "next/link";
import { BillDashboard } from "@/components/bills/BillDashboard";
import { Icon } from "@/components/ui/Icon";
import { btnSecondary } from "@/components/ui/kit";

export default function BillHubPage() {
  return (
    <BillDashboard
      crumbs={["Bill payments"]}
      title="Bill Hub"
      description="What customers paid for bills, what providers charged and what we kept. Click any provider, biller type or biller to focus the page on it."
      actions={
        <Link href="/finance/bill-audit" className={btnSecondary}>
          <Icon name="fact_check" className="text-[16px]" /> Bill audit
        </Link>
      }
      catalogueHref="/finance/bill-audit/catalogue"
    />
  );
}
