// Match the original follow-up list to the confirmed roster. Elijah is Olajuwon Jones.
const originalGuests = new Set([
  "Augustus Shewchuck", "Pete F.", "Amelia Drake", "Kristy Khoury",
  "Valeriia Stobolva", "Ted Delcima", "Olajuwon Jones",
]);

// Historical USD allocations in cents, rounded per rider before summing.
// Keep payment totals out of the shared admin page.
export const target = 11000;
export function shuttleRefund(name: string) {
  const original = originalGuests.has(name);
  const paid = original ? 20184 : 12121;
  return { euros: original ? 17800 : 10855, paid, refund: paid - target };
}
