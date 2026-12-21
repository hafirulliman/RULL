import { BarChart3, Scale } from "lucide-react";
import { ComingSoon } from "./ComingSoon";

export const ReportsPage = () => (
  <ComingSoon
    title="Reports"
    icon={BarChart3}
    phase="Phase 4"
    summary="Income, expense, cash-flow and profit & loss reports calculated from your actual records."
    planned={[
      "Monthly and yearly summaries",
      "Category breakdown",
      "Business profit & loss",
      "Owner withdrawals kept separate",
      "Export to PDF, CSV and Excel",
    ]}
  />
);

export const TaxPage = () => (
  <ComingSoon
    title="Tax"
    icon={Scale}
    phase="Phase 5"
    summary="Organise Malaysian income tax records and estimate tax per Year of Assessment. Rules are versioned and verified against official LHDN sources; anything unverified is flagged for manual confirmation. Not an official LHDN filing system."
    planned={[
      "Separate private tax profile per person",
      "Employment and business income",
      "Relief checklist you confirm yourself",
      "PCB/MTD and zakat",
      "Estimated balance payable or refund",
      "Year of Assessment history",
    ]}
  />
);
