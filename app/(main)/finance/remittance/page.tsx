"use client";

import { useState } from "react";
import { PeriodPicker } from "@/components/finance/Report";
import { Remittance } from "@/components/finance/remittance";
import { FilterBar, PageHeader } from "@/components/ui/kit";
import { presetRange, type Range } from "@/lib/period";

export default function RemittancePage() {
  const [range, setRange] = useState<Range>(() => presetRange("mtd"));
  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Reconciliation", "9PSB remittance"]}
        title="9PSB remittance"
        description="What 9PSB owes our settlement account (₦9.25 per completed transfer), what actually arrived, and the account's balance, day by day."
      />
      <FilterBar>
        <PeriodPicker from={range.from} to={range.to} onChange={setRange} />
      </FilterBar>
      <Remittance range={range} />
    </>
  );
}
