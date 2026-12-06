import { CITATIONS } from "@/data/statutory-2026/rules";
import { describe, expect, it } from "vitest";
import {
  auditEmployeePayroll,
  calculateEpfContributions,
  calculateLindung24Jam,
  calculateSocsoAndEis,
} from "@/lib/engines/payrollEngine";
import { auditGigCase } from "@/lib/engines/gigEngine";
import { calculateStampDuty2026 } from "@/lib/engines/stampDutyEngine";

describe("Malaysian 2026 Payroll Statutory Engine", () => {
  it("computes EPF Third Schedule for citizens and mandatory 2% rounded up for foreign workers", () => {
    expect(calculateEpfContributions(1700, "citizen", "under_60")).toEqual({
      employeeRm: 187,
      employerRm: 221,
    });
    expect(calculateEpfContributions(5500, "citizen", "under_60")).toEqual({
      employeeRm: 605,
      employerRm: 660,
    });
    // Foreign worker RM1,751 * 2% = RM35.02 -> rounded up to RM36 each
    expect(calculateEpfContributions(1751, "foreign", "under_60")).toEqual({
      employeeRm: 36,
      employerRm: 36,
    });
  });

  it("caps PERKESO & EIS at RM6,000 ceiling matching official statutory maxima", () => {
    expect(calculateSocsoAndEis(7200, "citizen", "under_60")).toEqual({
      socsoEmployeeRm: 29.75,
      socsoEmployerRm: 104.15,
      eisEmployeeRm: 11.9,
      eisEmployerRm: 11.9,
    });
  });

  it("enforces mandatory Lindung 24 Jam (0.75%) for foreign workers and allows citizen opt-out", () => {
    expect(calculateLindung24Jam(2000, "citizen", true)).toBe(0);
    // PERKESO wage band RM1,900.01–2,000 (midpoint RM1,950) × 0.75% = RM14.65, same row as the June 2026 table.
    expect(calculateLindung24Jam(2000, "foreign", true)).toBe(14.65);
    expect(calculateLindung24Jam(8000, "foreign", false)).toBe(44.65);
  });

  it("flags RM1,650 basic + allowance shortfall, OT variance, and improper Lindung 24 Jam deduction", () => {
    const audit = auditEmployeePayroll({
      id: "w1",
      name: "Aina",
      citizenship: "citizen",
      ageGroup: "under_60",
      basicSalaryRm: 1650,
      fixedAllowanceRm: 250,
      commissionOrBonusRm: 0,
      normalDailyHours: 8,
      normalOtHours: 16,
      restDayHours: 0,
      publicHolidayHours: 0,
      lindung24JamOptOut: true,
      declaredPayslip: {
        basicPaidRm: 1650,
        allowancePaidRm: 250,
        otPaidRm: 140,
        epfEmployeeDeductedRm: 209,
        epfEmployerContributedRm: 247,
        socsoEmployeeDeductedRm: 9.75,
        socsoEmployerContributedRm: 34.15,
        eisEmployeeDeductedRm: 3.9,
        eisEmployerContributedRm: 3.9,
        lindung24JamDeductedRm: 15.4,
        netPaidRm: 1801.95,
      },
    });

    const codes = audit.findings.map((f) => f.code);
    expect(codes).toContain("MIN_WAGE_BELOW_1700");
    expect(codes).toContain("OT_VARIANCE");
    expect(codes).toContain("LINDUNG_24JAM_MISMATCH");
    expect(audit.totalShortfallOrVarianceRm).toBeGreaterThan(100);
  });
});

describe("Gig Workers Act 2025 (Act 872) Engine", () => {
  it("flags overdue >7-day payout, >14-day suspension cap, 50% back-pay, and 1.25% SKSPS", () => {
    const result = auditGigCase({
      workerName: "Kumar",
      roleType: "gig_rider",
      platformOrClientName: "KilatGo",
      hasWrittenAgreement: true,
      statesFeeFormula: true,
      statesPaymentTimeline: true,
      statesSuspensionProcess: false,
      invoiceOrPayoutAmountRm: 640,
      daysSinceWorkCompleted: 11,
      isSuspended: true,
      suspensionDaysElapsed: 19,
      averageDailyEarningsRm: 110,
      backPayPaidRm: 0,
      platformSkspsDeductedRm: 34.5,
      monthlyGrossGigIncomeRm: 2760,
      annualISaraanContributedRm: 600,
    });

    expect(result.isPayoutOverdue).toBe(true);
    expect(result.daysOverdue).toBe(4);
    expect(result.isSuspensionCapBreached).toBe(true);
    expect(result.expectedBackPayRm).toBe(1045); // 19 * 110 * 50%
    expect(result.totalClaimableRm).toBe(1685); // 640 + 1045
    expect(result.expectedSksps125Rm).toBe(34.5);
    expect(result.estimatedISaraanMatchRm).toBe(120); // 600 * 20%
  });
});

describe("2026 MyTax e-Duti Setem Engine", () => {
  it("exempts employment contracts <= RM3,000 and charges RM10 above RM3,000 (Item 4)", () => {
    const exempt = calculateStampDuty2026({
      instrumentType: "employment_contract",
      monthlyWageOrRentRm: 3000,
      tenancyYears: 1,
      duplicateCopies: 0,
      signedDaysAgo: 10,
      alreadyStamped: false,
    });
    expect(exempt.isExempt).toBe(true);
    expect(exempt.totalStampDutyRm).toBe(0);

    const taxable = calculateStampDuty2026({
      instrumentType: "employment_contract",
      monthlyWageOrRentRm: 3800,
      tenancyYears: 1,
      duplicateCopies: 1,
      signedDaysAgo: 10,
      alreadyStamped: false,
    });
    expect(taxable.isExempt).toBe(false);
    expect(taxable.principalDutyRm).toBe(10);
    expect(taxable.totalStampDutyRm).toBe(20);
  });

  it("calculates Item 49(a) on full annual rent without RM2,400 exemption; PKPS only for 2023–2025 instruments", () => {
    // RM4,500/mo = RM54,000/yr -> 216 blocks of RM250; 2-year lease = RM3/block = RM648 + RM10 copy
    const lease2025 = calculateStampDuty2026({
      instrumentType: "tenancy_workspace",
      monthlyWageOrRentRm: 4500,
      tenancyYears: 2,
      duplicateCopies: 1,
      signedDaysAgo: 381, // executed 12 Nov 2025
      alreadyStamped: false,
      asOf: "2026-11-28T00:00:00Z",
    });
    expect(lease2025.principalDutyRm).toBe(648);
    expect(lease2025.totalStampDutyRm).toBe(658);
    expect(lease2025.pkpsAmnestyEligible).toBe(true);
    expect(lease2025.latePenaltyRm).toBe(0);
  });
});

describe("Statutory Sync Checks (PR Part C, EA Rest/PH Split, RM4k Manual Exception, i-Saraan Plus)", () => {
  it("cites Minimum Wages Order 2024 P.U.(A) 376/2024 in rules.ts", () => {
    expect(CITATIONS.MIN_WAGE_1700.act).toBe("Minimum Wages Order 2024 (P.U.(A) 376/2024)");
  });

  it("applies EPF Third Schedule Part C for PR age 60+ vs Part E for Citizens age 60+", () => {
    expect(calculateEpfContributions(2000, "citizen", "60_plus", false)).toEqual({ employeeRm: 0, employerRm: 80 });
    expect(calculateEpfContributions(2000, "citizen", "60_plus", true)).toEqual({ employeeRm: 110, employerRm: 130 });
    expect(calculateEpfContributions(6000, "citizen", "60_plus", true)).toEqual({ employeeRm: 330, employerRm: 360 });
  });

  it("computes s.60(3) and s.60D(3) day-by-day rest/holiday pay and enforces RM4,000 manual-worker rule", () => {
    const daySplitAudit = auditEmployeePayroll({
      id: "rd1",
      name: "Farid",
      citizenship: "citizen",
      ageGroup: "under_60",
      basicSalaryRm: 2600,
      fixedAllowanceRm: 0,
      commissionOrBonusRm: 0,
      normalDailyHours: 8,
      normalOtHours: 0,
      restDayHours: 14,
      publicHolidayHours: 5,
      restDayHoursByDay: [4, 10],
      publicHolidayHoursByDay: [5],
      lindung24JamOptOut: false,
    });
    // ORP=100, HRP=12.50 -> rest 4h=50 + rest 10h=(100 + 2*12.5*2=150) + PH 5h=200 => 400
    expect(daySplitAudit.expected.otPayRm).toBe(400);

    const execAbove4k = auditEmployeePayroll({
      id: "ex1",
      name: "Nadia",
      citizenship: "citizen",
      ageGroup: "under_60",
      basicSalaryRm: 4500,
      fixedAllowanceRm: 0,
      commissionOrBonusRm: 0,
      normalDailyHours: 8,
      normalOtHours: 10,
      restDayHours: 0,
      publicHolidayHours: 0,
      lindung24JamOptOut: false,
      declaredPayslip: {
        basicPaidRm: 4500,
        allowancePaidRm: 0,
        otPaidRm: 0,
        epfEmployeeDeductedRm: 495,
        epfEmployerContributedRm: 585,
        socsoEmployeeDeductedRm: 22.25,
        socsoEmployerContributedRm: 77.9,
        eisEmployeeDeductedRm: 8.9,
        eisEmployerContributedRm: 8.9,
        lindung24JamDeductedRm: 0,
        netPaidRm: 3973.85,
      },
    });
    expect(execAbove4k.findings.some((f) => f.code === "OT_VARIANCE" && f.severity === "warning")).toBe(true);
    expect(execAbove4k.totalShortfallOrVarianceRm).toBe(0);

    const driverAbove4k = auditEmployeePayroll({
      id: "dr1",
      name: "Azman",
      citizenship: "citizen",
      ageGroup: "under_60",
      isManualWorker: true,
      basicSalaryRm: 4500,
      fixedAllowanceRm: 0,
      commissionOrBonusRm: 0,
      normalDailyHours: 8,
      normalOtHours: 10,
      restDayHours: 0,
      publicHolidayHours: 0,
      lindung24JamOptOut: false,
      declaredPayslip: {
        basicPaidRm: 4500,
        allowancePaidRm: 0,
        otPaidRm: 0,
        epfEmployeeDeductedRm: 495,
        epfEmployerContributedRm: 585,
        socsoEmployeeDeductedRm: 22.25,
        socsoEmployerContributedRm: 77.9,
        eisEmployeeDeductedRm: 8.9,
        eisEmployerContributedRm: 8.9,
        lindung24JamDeductedRm: 0,
        netPaidRm: 3973.85,
      },
    });
    expect(driverAbove4k.findings.some((f) => f.code === "OT_VARIANCE")).toBe(true);
    expect(driverAbove4k.totalShortfallOrVarianceRm).toBeGreaterThan(200);
  });

  it("applies RM600/yr i-Saraan Plus cap for platform gig_rider vs RM500/yr for freelance_business", () => {
    const base = {
      workerName: "Test",
      platformOrClientName: "Grab",
      hasWrittenAgreement: true,
      statesFeeFormula: true,
      statesPaymentTimeline: true,
      statesSuspensionProcess: true,
      invoiceOrPayoutAmountRm: 0,
      daysSinceWorkCompleted: 0,
      isSuspended: false,
      suspensionDaysElapsed: 0,
      averageDailyEarningsRm: 100,
      backPayPaidRm: 0,
      platformSkspsDeductedRm: 25,
      monthlyGrossGigIncomeRm: 2000,
      annualISaraanContributedRm: 3000,
    } as const;
    const rider = auditGigCase({ ...base, roleType: "gig_rider" });
    const freelancer = auditGigCase({ ...base, roleType: "freelance_business" });
    expect(rider.estimatedISaraanMatchRm).toBe(600);
    expect(rider.remainingAnnualISaraanMatchRoomRm).toBe(0);
    expect(freelancer.estimatedISaraanMatchRm).toBe(500);
    expect(freelancer.remainingAnnualISaraanMatchRoomRm).toBe(0);
  });
});
