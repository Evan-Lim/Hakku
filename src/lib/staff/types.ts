export type StaffLang = "en" | "ms";

export type StaffSceneState =
  | "greet"
  | "listen"
  | "ask"
  | "law"
  | "calc"
  | "write"
  | "confirm";

/** The exact 4 Hakku categories + unclassified while still gathering intent. */
export type StaffCategory =
  | "worker"
  | "gig_rider"
  | "freelancer"
  | "sme"
  | "unclassified";

export type StaffSubIssue =
  | "unpaid_ot_minwage"
  | "unpaid_wages_termination"
  | "part_time_hourly"
  | "gig_payout_suspension"
  | "freelance_invoice"
  | "sme_payroll_foreign"
  | "sme_payroll_local"
  | "sme_payroll_mixed"
  | "sme_stamp_duty"
  | "unknown";

export type StaffLocation = "peninsular" | "sabah" | "sarawak";

export interface StaffCaseFacts {
  pendingCorrectionField?: "hourlyRateRm";
  categoryConfirmed?: boolean;
  subIssue?: StaffSubIssue;
  location?: StaffLocation;
  counterpartyName?: string;
  referenceIds?: string[];

  // Category 1: Worker / Employee (Full-time OR Part-time)
  employmentType?: "full_time" | "part_time";
  basicSalaryRm?: number;
  fixedAllowanceRm?: number;
  unpaidAllowanceRm?: number;
  unpaidMonths?: number;
  terminatedWithoutNotice?: boolean;
  yearsOfService?: number;
  noticeWeeks?: number;
  otHours?: number;
  otType?: "normal" | "rest" | "ph";
  otPaidRm?: number;
  manualOrDriver?: boolean;
  lindungOptedOut?: boolean;
  lindungDeductedRm?: number;
  epfNotDeducted?: boolean;
  extraChecked?: boolean;
  hourlyRateRm?: number;
  hoursThisMonth?: number;
  hoursPerDay?: number;
  daysWorked?: number;
  partTimeScope?: "event" | "monthly";
  bossSetsShifts?: boolean;

  // Category 2: Gig Rider (Act 872)
  riderIssue?: "payout" | "suspension" | "both";
  pendingPayoutRm?: number;
  daysSinceWorkCompleted?: number;
  hasAgreedPayoutTerm?: boolean;
  contractPaymentDays?: number;
  suspensionDays?: number;
  averageDailyEarningsRm?: number;
  inquiryOutcome?: "no_reason" | "ongoing" | "no_fault";
  suspensionAlreadyPaidRm?: number;
  wrongfulDeductionRm?: number;

  // Category 3: Freelancer
  hiredVia?: "direct_client" | "platform";
  invoiceAmountRm?: number;
  hasPaymentTerm?: boolean;

  // Category 4: SME / Business Owner
  smeFocus?: "payroll" | "stamp_lease" | "stamp_contract";
  staffCitizenship?: "local" | "foreign" | "mixed";
  staffBasicSalaryRm?: number;
  stampMonthlyRm?: number;
  stampYears?: number;
  signedDaysAgo?: number;
  alreadyStamped?: boolean;
  duplicateCopies?: number;
}

export interface StaffReportLineItem {
  label: string;
  amountRm: number;
  conditional?: boolean;
}

export interface StaffReportData {
  lang: StaffLang;
  isFormalComplaint: boolean;
  hidePortalButton?: boolean;
  title: string;
  agency: string;
  officialUrl: string;
  mirrorPath: string;
  emailTo: string;
  dateStr: string;
  complainantLabel: string;
  complainantPlaceholder: string;
  counterpartyLabel: string;
  counterparty: string;
  subject: string;
  detailsParagraphs: string[];
  provisions: string[];
  lawBookLabel: string;
  lineItems: StaffReportLineItem[];
  confirmedTotalRm: number;
  conditionalTotalRm: number;
  declaration: string;
  evidenceChecklist: string[];
  politeStep1Message: string;
  amountsUsedRm: number[];
}

export interface StaffHistoryItem {
  role: "user" | "assistant";
  text: string;
}

export const STAFF_API_HISTORY_LIMIT = 24;
export function recentStaffHistory(history: StaffHistoryItem[] = []): StaffHistoryItem[] {
  return history.slice(-STAFF_API_HISTORY_LIMIT);
}

export interface StaffSummaryChip {
  label: string;
  value: string;
}

export interface StaffTurnRequest {
  lang: StaffLang;
  userInput: string;
  mode?: "live" | "demo";
  category?: StaffCategory | null;
  facts?: StaffCaseFacts;
  history?: StaffHistoryItem[];
}

export interface StaffNarration {
  checkingText: string;
  lawText: string;
  calcText: string;
  writingText: string;
  doneText: string;
  calcDisplay: string;
}

export interface StaffTurnResponse {
  executionMode: "live" | "demo";
  modelUsed: string;
  fallbackNotice?: string;
  action: "ask" | "resolve";
  /** True when a correction needs clarification; any prior draft is stale. */
  pendingCorrection?: boolean;
  category: StaffCategory;
  categoryLabel: string;
  subIssue: StaffSubIssue;
  facts: StaffCaseFacts;
  collectedSummary: StaffSummaryChip[];
  progress: { answered: number; total: number };
  inputWarning?: string;
  replyText: string;
  quickChips: string[];
  inputPlaceholder?: string;
  narration?: StaffNarration;
  report?: StaffReportData;
  disclaimer: string;
}

export interface StaffGreetingResponse {
  lang: StaffLang;
  greetingText: string;
  chips: string[];
}
