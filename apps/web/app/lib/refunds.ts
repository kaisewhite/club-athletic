// Match the original follow-up list to the confirmed roster. Elijah is Olajuwon Jones.
const originalGuests = new Set([
  "Augustus Shewchuck", "Pete F.", "Amelia Drake", "Kristy Khoury",
  "Valeriia Stobolva", "Ted Delcima", "Olajuwon Jones",
]);

export const target = 11000;
// USD cents. The early fare is provisional. No one defaults to the optional third group.
export const defaultRates = { Original: 20500, Later: 12500, Other: 10800 };
export type Group = keyof typeof defaultRates;
export const groups = Object.keys(defaultRates) as Group[];
export type Settings = { rates: typeof defaultRates; assignments: Record<string, Group> };
export const refundFor = (fare: number) => Math.max(0, fare - target);
// Historical euro cents, independent of future price-page changes.
export const fixed = { chef: 40800, taxes: 3360, tips: 10000 };
export type Receipt = {
  payments?: number[];
  returns?: number[];
  originalRoom?: number;
  upgrade?: number;
  fare?: number;
  note?: string;
  source?: string;
};

export function reconcile(name: string, rate: number | null, receipt: Receipt = {}, settings: Settings = { rates: defaultRates, assignments: {} }, id = name) {
  const sum = (a: number[]) => a.reduce((n, v) => n + v, 0);
  const upgrade = receipt.upgrade ?? 0;
  const returned = sum(receipt.returns ?? []);
  const gross = receipt.payments?.length ? sum(receipt.payments) + upgrade : null;
  const net = gross === null ? null : gross - returned;
  const room = receipt.originalRoom ?? (rate == null ? null : Math.round(rate * 100));
  // The itemized original fare is stored in euro cents and identifies a group only.
  const group = settings.assignments[id] ?? (receipt.fare === 17800 || originalGuests.has(name) ? "Original" : "Later");
  const shuttle = settings.rates[group];
  const result = { gross, net, returned, upgrade, group };
  if (name === "Kaise" || net === null || room === null || net < upgrade + shuttle) {
    return { ...result, estimate: null };
  }
  // Reserve the flat shuttle and any upgrade before splitting the remaining USD.
  const remainder = net - upgrade - shuttle;
  const base = room + sum(Object.values(fixed));
  const share = (value: number) => Math.round(remainder * value / base);
  const chef = share(fixed.chef);
  const taxes = share(fixed.taxes);
  const tips = share(fixed.tips);
  return { ...result, estimate: {
    shuttle, refund: refundFor(shuttle), chef, taxes, tips,
    room: remainder - chef - taxes - tips,
  } };
}

// Lock the trip's Dec 23, 2026 ECB quote from Frankfurter so balances do not drift.
export const staffInvoice = Math.round(120000 * 10678 / 10000);
export const staffShare = Math.round(6300 * 10678 / 10000);
export function staffCost(count: number, equal: boolean) {
  if (count < 1) return { guest: 0, host: 0 };
  const guest = equal ? Math.round(staffInvoice / count) : staffShare;
  return { guest, host: staffInvoice - (count - 1) * guest };
}

// Positive balances are requests. Negative balances are payouts.
export function balanceDue(staff: number, refund: number | undefined, alreadySettled = 0) {
  return refund === undefined ? null : staff - refund - alreadySettled;
}
