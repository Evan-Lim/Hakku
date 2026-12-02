export type StaffLang = "en" | "ms";

export type StaffSceneState =
  | "greet"
  | "listen"
  | "ask"
  | "law"
  | "calc"
  | "write"
  | "confirm";

export type StaffScenario =
  | "unpaid_wages_termination"
  | "unpaid_ot_minwage"
  | "part_time_underpay"
  | "gig_rider"
  | "freelancer_invoice"
  | "employer_compliance"
  | "ambiguous";

export type StaffLocation = "peninsular" | "sabah" | "sarawak";

export type StaffRole = "worker" | "rider" | "freelancer" | "employer";

export interface StaffCaseFacts {
  role?: StaffRole;
  location?: StaffLocation;
  basicSalaryRm?: number;
  unpaidMonths?: number;
  terminatedWithoutNotice?: boolean;
  noticeWeeks?: number;
  otHours?: number;
  otType?: "normal" | "rest" | "ph";
  otPaidRm?: number;
  manualOrDriver?: boolean;
  hourlyRateRm?: number;
  hoursThisMonth?: number;
  bossSetsShifts?: boolean;
  pendingPayoutRm?: number;
  daysSinceWorkCompleted?: number;
  suspensionDays?: number;
  averageDailyEarningsRm?: number;
  invoiceAmountRm?: number;
  contractPaymentDays?: number;
  viaPlatform?: boolean;
  counterpartyName?: string;
  payPeriod?: string;
  referenceIds?: string[];
}

export interface StaffReportLineItem {
  label: string;
  amountRm: number;
  conditional?: boolean;
}

export interface StaffReportData {
  title: string;
  agency: string;
  officialUrl: string;
  mirrorPath: string;
  emailTo: string;
  dateStr: string;
  complainantPlaceholder: string;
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

export interface StaffTurnRequest {
  lang: StaffLang;
  userInput: string;
  mode?: "live" | "demo";
  scenario?: StaffScenario | null;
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
  scenario: StaffScenario;
  scenarioLabel: string;
  facts: StaffCaseFacts;
  inputWarning?: string;
  replyText: string;
  quickChips: string[];
  narration?: StaffNarration;
  report?: StaffReportData;
  disclaimer: string;
}

export interface StaffGreetingResponse {
  lang: StaffLang;
  greetingText: string;
  chips: string[];
}
