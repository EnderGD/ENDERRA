export interface EconomicsInputs {
  totalMonthlyActiveUsers: number;
  freeToPaidConversionPct: number;
  monthlyProPriceUsd: number;
  avgDailyCreditsUsedFree: number;
  avgDailyCreditsUsedPaid: number;
  avgApiCostPerCreditUsd: number;
  fixedInfraCostUsd: number;
  paymentFeePct: number;
  daysActivePerMonth: number;
}

export interface EconomicsOutput {
  payingUsers: number;
  freeUsers: number;
  grossRevenueUsd: number;
  paymentFeesUsd: number;
  freeUserApiCostUsd: number;
  paidUserApiCostUsd: number;
  totalApiCostUsd: number;
  totalCostUsd: number;
  netProfitUsd: number;
  grossMarginPct: number;
  breakEvenConversionPct: number;
  arpuUsd: number;
  costPerPaidUserUsd: number;
  revenuePerUserRatio: number;
}

export const DEFAULT_ECONOMICS_INPUTS: EconomicsInputs = {
  totalMonthlyActiveUsers: 2500,
  freeToPaidConversionPct: 4.5,
  monthlyProPriceUsd: 19,
  avgDailyCreditsUsedFree: 14,
  avgDailyCreditsUsedPaid: 58,
  avgApiCostPerCreditUsd: 0.0085,
  fixedInfraCostUsd: 85,
  paymentFeePct: 2.9,
  daysActivePerMonth: 12,
};

export function calculateUnitEconomics(inputs: EconomicsInputs): EconomicsOutput {
  const users = Math.max(0, inputs.totalMonthlyActiveUsers);
  const convRate = Math.min(100, Math.max(0, inputs.freeToPaidConversionPct)) / 100;
  const payingUsers = Math.round(users * convRate);
  const freeUsers = Math.max(0, users - payingUsers);

  const grossRevenueUsd = payingUsers * Math.max(0, inputs.monthlyProPriceUsd);
  const paymentFeesUsd = grossRevenueUsd * (Math.max(0, inputs.paymentFeePct) / 100);

  const freeUserApiCostUsd =
    freeUsers *
    Math.max(0, inputs.avgDailyCreditsUsedFree) *
    Math.max(0, inputs.daysActivePerMonth) *
    Math.max(0, inputs.avgApiCostPerCreditUsd);

  const paidUserApiCostUsd =
    payingUsers *
    Math.max(0, inputs.avgDailyCreditsUsedPaid) *
    Math.max(0, inputs.daysActivePerMonth) *
    Math.max(0, inputs.avgApiCostPerCreditUsd);

  const totalApiCostUsd = freeUserApiCostUsd + paidUserApiCostUsd;
  const totalCostUsd = totalApiCostUsd + paymentFeesUsd + Math.max(0, inputs.fixedInfraCostUsd);
  const netProfitUsd = grossRevenueUsd - totalCostUsd;
  const grossMarginPct = grossRevenueUsd > 0 ? (netProfitUsd / grossRevenueUsd) * 100 : -100;

  const netPricePerPaid =
    Math.max(0, inputs.monthlyProPriceUsd) * (1 - Math.max(0, inputs.paymentFeePct) / 100);
  const perFreeCost =
    Math.max(0, inputs.avgDailyCreditsUsedFree) *
    Math.max(0, inputs.daysActivePerMonth) *
    Math.max(0, inputs.avgApiCostPerCreditUsd);
  const perPaidCost =
    Math.max(0, inputs.avgDailyCreditsUsedPaid) *
    Math.max(0, inputs.daysActivePerMonth) *
    Math.max(0, inputs.avgApiCostPerCreditUsd);

  const contributionDelta = netPricePerPaid - perPaidCost + perFreeCost;
  const breakEvenConversionPct =
    users > 0 && contributionDelta > 0
      ? Math.min(
          100,
          Math.max(0, ((Math.max(0, inputs.fixedInfraCostUsd) + users * perFreeCost) / (users * contributionDelta)) * 100)
        )
      : 100;

  const arpuUsd = users > 0 ? grossRevenueUsd / users : 0;
  const costPerPaidUserUsd = payingUsers > 0 ? totalCostUsd / payingUsers : 0;
  const revenuePerUserRatio =
    costPerPaidUserUsd > 0 ? inputs.monthlyProPriceUsd / costPerPaidUserUsd : 0;

  return {
    payingUsers,
    freeUsers,
    grossRevenueUsd,
    paymentFeesUsd,
    freeUserApiCostUsd,
    paidUserApiCostUsd,
    totalApiCostUsd,
    totalCostUsd,
    netProfitUsd,
    grossMarginPct,
    breakEvenConversionPct,
    arpuUsd,
    costPerPaidUserUsd,
    revenuePerUserRatio,
  };
}
