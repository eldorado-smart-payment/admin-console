"use client";

import { useState } from "react";
import { BillDashboard } from "@/components/bills/BillDashboard";
import { PullBillSettlementsModal } from "@/components/finance/billAudit";
import { Icon } from "@/components/ui/Icon";
import { NoticeBar, btnSecondary, type Notice } from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import { refreshBillerCatalogue } from "@/lib/staffApi";

export default function BillAuditOverviewPage() {
  const [pulling, setPulling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const refreshBillers = async () => {
    if (!window.confirm("Reload 9PSB's biller catalogue and re-categorise existing 9PSB bills? This runs in the background.")) return;
    setRefreshing(true);
    setNotice(null);
    try {
      const res = await refreshBillerCatalogue();
      setNotice({ tone: "success", text: `Biller catalogue refresh queued (task ${res.data.task_id}).` });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <BillDashboard
        crumbs={["Finance audit", "Bill audit"]}
        title="Bill payment audit"
        description="Spend, margin, failures and settlement by provider and biller type. Click a provider, biller type or donut slice to focus; use the tabs above for bill payments and exceptions."
        tabs={false}
        catalogueHref="/finance/bill-audit/catalogue"
        exceptionsHref="/finance/bill-audit/exceptions"
        actions={
          <>
            <button className={btnSecondary} onClick={() => setPulling(true)}>
              <Icon name="cloud_download" className="text-[16px]" /> Pull settlements
            </button>
            <button className={btnSecondary} disabled={refreshing} onClick={refreshBillers}>
              <Icon name="sync" className="text-[16px]" /> {refreshing ? "Queueing…" : "Refresh billers"}
            </button>
          </>
        }
      />
      {pulling && (
        <PullBillSettlementsModal
          onClose={() => setPulling(false)}
          onQueued={(text) => {
            setPulling(false);
            setNotice({ tone: "success", text });
          }}
        />
      )}
    </>
  );
}
