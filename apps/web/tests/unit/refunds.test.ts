import { expect, it } from "vitest";
import { balanceDue, staffCost, staffInvoice, defaultRates, reconcile, target } from "../../app/lib/refunds";

it("excludes missing payments and the organizer", () => {
  expect(reconcile("Augustus Shewchuck", 1305).estimate).toBeNull();
  expect(reconcile("Ana Renner", 1090).net).toBeNull();
  expect(reconcile("Kaise", 1465, { payments: [220000] }).estimate).toBeNull();
});

it("keeps the original group fare flat across rooms, upgrades and returns", () => {
  const rows = [
    reconcile("Guest", 1340, { payments: [200000], originalRoom: 109000, upgrade: 20000, fare: 17800 }),
    reconcile("Amelia Drake", 1340, { payments: [260050], returns: [20000, 1500] }),
    reconcile("Augustus Shewchuck", 1305, { payments: [250075], returns: [12000, 2000] }),
  ];
  expect(rows.map(r => r.net)).toEqual([220000, 238550, 236075]);
  for (const row of rows) {
    const s = row.estimate!;
    expect(s.shuttle).toBe(defaultRates.Original);
    expect(s.refund).toBe(defaultRates.Original - target);
    expect(s.room + s.taxes + s.chef + s.tips + s.shuttle + row.upgrade).toBe(row.net);
  }
});

it("uses the same later fare regardless of total", () => {
  for (const paid of [190010, 210020, 240030]) {
    expect(reconcile("Guest", 1140, { payments: [paid] }).estimate?.refund).toBe(1500);
  }
});

it("supports reassignment and never produces a negative refund", () => {
  const row = reconcile("Guest", 970, { payments: [180000] }, { rates: defaultRates, assignments: { Guest: "Other" } });
  expect(row.estimate?.refund).toBe(0);
});

it("allocates the entire staff invoice including the organizer in both modes", () => {
  expect(staffInvoice).toBe(128136);
  expect(staffCost(19, false)).toEqual({ guest: 6727, host: 7050 });
  expect(staffCost(19, true)).toEqual({ guest: 6744, host: 6744 });
  for (const mode of [true, false]) {
    const { guest, host } = staffCost(19, mode);
    expect(guest * 18 + host).toBe(staffInvoice);
  }
});

it("nets staff against shuttle refunds, retaining past settlements and pending payments", () => {
  expect(balanceDue(6727, 9500)).toBe(-2773);
  expect(balanceDue(6727, 1500)).toBe(5227);
  expect(balanceDue(6727, 0)).toBe(6727);
  expect(balanceDue(6727, undefined)).toBeNull();
  expect(balanceDue(6744, 9500, -2773)).toBe(17);
});
