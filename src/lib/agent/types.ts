// One-prompt agent contract. Kept in its own file so src/lib/engines/types.ts
// (shared contract, Evan-led) is untouched. Merge into types.ts after review.

export type AgentLanguage = "en" | "ms" | "zh" | "ta";
export type ContributionStatus = "paid" | "unpaid" | "unknown";

export type AgentCaseType = "employee" | "part_time" | "gig_rider" | "freelancer" | "sme";

export type AgentStepId =
  | "understand"
  | "clarify"
  | "calculate"
  | "route"
  | "draft"
  | "prefill"
  | "handoff";

export type AgentStepStatus = "done" | "needs_input" | "pending" | "skipped";

export interface AgentStep {
  id: AgentStepId;
  status: AgentStepStatus;
}

/** Facts pulled out of the user's prompt (and later answers). All numbers are user-provided. */
export interface AgentFacts {
  basicSalaryRm?: number;
  fixedAllowanceRm?: number;
  unpaidSalaryMonths?: number;
  unpaidSalaryRm?: number;
  firedWithoutNotice?: boolean;
  yearsOfService?: number;
  penaltyDeductionRm?: number;
  smeWorkerSalaryRm?: number;
  smeForeignWorker?: boolean;
  otHours?: number;
  otPaidRm?: number;
  optedOutLindung?: boolean;
  lindungDeductedRm?: number;
  hourlyRateRm?: number;
  hoursThisMonth?: number;
  hoursPerDay?: number;
  daysWorked?: number;
  partTimeScope?: "event" | "regular";
  jurisdiction?: "peninsular" | "sabah" | "sarawak";
  bossSetsShifts?: boolean;
  suspensionDays?: number;
  averageDailyEarningsRm?: number;
  pendingPayoutRm?: number;
  daysSinceWorkCompleted?: number;
  invoiceAmountRm?: number;
  hasPaymentTerm?: boolean;
  /** Days the client/platform has to pay under the agreement (e.g. Net 30 → 30). */
  contractPaymentDays?: number;
  counterpartyName?: string;
  /** Overtime / rest-day / public-holiday detail for employees. */
  restDayHours?: number;
  publicHolidayHours?: number;
  restDayHoursByDay?: number[];
  publicHolidayHoursByDay?: number[];
  restDayUnpaid?: boolean;
  publicHolidayUnpaid?: boolean;
  normalDayHours?: number;
  /** The user said the rest-day / public-holiday work was not paid. */
  specialDayUnpaid?: boolean;
  /** Job is manual work or driving (EA First Schedule para 2): OT rules apply above RM4,000. */
  manualOrDriver?: boolean;
  epfNotDeducted?: boolean;
  epfStatus?: ContributionStatus;
  socsoStatus?: ContributionStatus;
  /** Part-time: the user themselves called the job "freelance". */
  calledFreelance?: boolean;
  /** Freelancer found the work through a gig platform (Act 872) rather than a direct client. */
  viaPlatform?: boolean;
  /** Identifiers the user typed (staff ID, rider ID, invoice/payout ref) — repeated in drafts, never invented. */
  referenceIds?: string[];
  payPeriod?: string;
  branch?: string;
  /** SME stamp-duty questions. */
  stampInstrument?: "employment_contract" | "tenancy_workspace";
  stampMonthlyRm?: number;
  stampYears?: number;
}

export type AgentFactKey = keyof AgentFacts | "payrollFile" | "caseType";

export interface AgentQuestion {
  key: AgentFactKey;
  text: string;
  kind: "number" | "text" | "yes_no" | "choice" | "upload";
  options?: { value: string; label: string }[];
}

/**
 * verified    – counted in the total.
 * potential   – likely owed, counted in the total, but the user should keep proof.
 * conditional – depends on an outcome or a fact we don't have yet; shown separately, NOT counted.
 * info        – no money; something to know or do.
 */
export type AgentFindingLevel = "verified" | "potential" | "conditional" | "info";

export interface AgentFinding {
  level: AgentFindingLevel;
  titleMs: string;
  titleEn: string;
  amountRm: number;
  workingMs: string;
  workingEn: string;
  citation: string;
}

export type PortalId = "wfw" | "gig_eaduan" | "mytax" | "kwsp" | "small_claims";

export interface PortalField {
  key: string;
  labelMs: string;
  value: string;
  /** "agent" = filled by Hakku; "user" = the user fills it themselves after logging in (identity data is never stored). */
  filledBy: "agent" | "user";
}

export interface PortalFillPlan {
  portalId: PortalId;
  agencyMs: string;
  agencyEn: string;
  officialUrl: string;
  /** Hakku's simulated portal mirror. Automatic filling only ever runs here in the hackathon build. */
  mirrorPath: string;
  fields: PortalField[];
  attachments: string[];
  /** Field map follows Hakku's mirror; confirm against the live portal before production. */
  fieldMapVerified: false;
}

export interface FormalBmReport {
  perkara: string;
  body: string;
  lampiran: string[];
  amountsUsedRm: number[];
  /** Complaint category for portal forms when it differs from the case default. */
  categoryMs?: string;
}

export interface AgentRequest {
  message: string;
  /** A new turn that changes pay or hours in the existing part-time case. */
  correction?: string;
  mode?: "demo" | "live";
  answers?: Partial<Record<AgentFactKey, string | number | boolean>>;
  caseTypeHint?: AgentCaseType;
}

export interface AgentResponse {
  executionMode: "demo" | "live";
  modelUsed: string;
  fallbackNotice?: string;
  language: AgentLanguage;
  caseType: AgentCaseType | null;
  facts: AgentFacts;
  steps: AgentStep[];
  questions: AgentQuestion[];
  findings: AgentFinding[];
  /** Confirmed + likely amounts only. */
  totalRm: number;
  /** Amounts that depend on an outcome (e.g. suspension inquiry) — never added to totalRm. */
  conditionalRm: number;
  /** Shown above the questions, e.g. when a negative number was typed. */
  inputWarnings: string[];
  report: FormalBmReport | null;
  portals: PortalFillPlan[];
  /** Things only the user may do: log in with their own identity, review, and press submit. */
  handoff: { userMust: ("login" | "review" | "submit")[] } | null;
  disclaimerMs: string;
}

export interface AgentSubmitRequest {
  portalId: PortalId;
  target: "mirror" | "official";
  consentConfirmed: boolean;
  fields: PortalField[];
}

export interface AgentSubmitResponse {
  target: "mirror";
  referenceNo: string;
  submittedAt: string;
  noticeMs: string;
}
