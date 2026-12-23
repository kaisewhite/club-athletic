import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAdminGuests, getFolieDouceVotes } = vi.hoisted(() => ({ getAdminGuests: vi.fn(), getFolieDouceVotes: vi.fn() }));
vi.mock("@/lib/db/repository.server", () => ({ getAdminGuests, getFolieDouceVotes }));

import Admin, { headers, loader } from "../../app/routes/admin";

const guest = {
  id: "g1", firstName: "Jacqueline", lastName: "Herrera", displayName: "Jacqueline Herrera", status: "CONFIRMED",
  instagramUrl: "https://www.instagram.com/Jacquelineann_1", phone: "+1 555 555 0100", venmoHandle: "@jac-venmo",
  dietaryNotes: "No shellfish", favoriteCocktails: "Negroni",
  spot: { index: 2, room: { name: "Bedroom 8" } },
  tasks: [{ id: "task1", type: "PAYMENT", done: true, completedAt: new Date("2026-11-01T12:00:00Z"), notes: null }],
  flights: [{
    id: "f1", direction: "INBOUND", airline: "United", flightNumber: "UA956", origin: "EWR", destination: "GVA",
    scheduledDeparture: new Date("2027-01-29T22:30:00Z"), scheduledArrival: new Date("2027-01-30T06:30:00Z"),
    departureLocal: "2027-01-29T17:30:00-05:00", arrivalLocal: "2027-01-30T07:30:00+01:00", confirmationCode: "ABC123", terminal: "B",
  }],
};


function render(loaderData: Awaited<ReturnType<typeof loader>>) {
  const props = { loaderData } as unknown as Parameters<typeof Admin>[0];
  const Stub = createRoutesStub([{ path: "/admin", Component: () => <Admin {...props} /> }]);
  const html = renderToStaticMarkup(<Stub initialEntries={["/admin"]} />);
  return { html, text: html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ") };
}

beforeEach(() => {
  getAdminGuests.mockReset();
  getAdminGuests.mockResolvedValue([guest]);
  getFolieDouceVotes.mockReset();
  getFolieDouceVotes.mockResolvedValue({ vip: [], generalAdmission: [] });
});

describe("/admin", () => {
  it("is not cached by browsers or proxies", () => {
    expect(headers()).toEqual({ "Cache-Control": "private, no-store" });
  });

  it("shows em dashes for empty cells and hides a duplicate full name", async () => {
    getAdminGuests.mockResolvedValue([{ ...guest, displayName: "Jacqueline Herrera", venmoHandle: null, phone: null, instagramUrl: null, dietaryNotes: null, favoriteCocktails: null, tasks: [], flights: [] }]);
    const { html, text } = render(await loader());
    expect(text).toContain("—");
    expect(text).not.toContain("Not provided: Venmo");
    expect(text).not.toContain("Email");
    expect(text).toContain("No flights yet");
    expect(html.split('class="admin-guest-cards"')[1].match(/Jacqueline Herrera/g)).toHaveLength(1);
  });

  it("shows everything each guest filled out", async () => {
    const data = await loader();
    expect(getAdminGuests).toHaveBeenCalledOnce();
    const { text } = render(data);
    for (const value of ["Jacqueline Herrera", "@jac-venmo", "+1 555 555 0100", "@Jacquelineann_1", "Bedroom 8 · spot 2",
      "No shellfish", "Negroni", "Payment · Done Sun 1 Nov", "Arriving", "United UA956", "Departs EWR Fri 29 Jan · 17:30", "Lands GVA Sat 30 Jan · 07:30", "Confirmation ABC123 · Terminal B"]) {
      expect(text).toContain(value);
    }
    // Airport-local wall times, never UTC.
    expect(text).toMatch(/EWR\s+to\s+GVA/);
    expect(text).not.toContain("UTC");
    expect(text).not.toMatch(/[A-Z]+_[A-Z]+/);
    for (const removed of ["Emergency contact", "Notes", "Added via", "Form submissions", "Payments"]) expect(text).not.toContain(removed);
  });

  it("renders each guest as a block with the nine fields in order", async () => {
    const { html } = render(await loader());
    expect(html.split('class="admin-guest-cards"')[1]).not.toContain("<table");
    expect(html).toContain('<ul class="admin-guest-cards" aria-label="Guest details">');
    expect(html).toContain('<li class="admin-guest-card"><article aria-labelledby="admin-guest-g1">');
    const labels = ["Status", "Room / spot", "Venmo", "Phone", "Instagram", "Dietary", "Cocktails", "Tasks", "Flights"];
    expect(html).toMatch(new RegExp(labels.map((label) => `<dt>${label}</dt>`).join(".*")));
  });

  it("replaces the follow-up list with one refund per confirmed guest", async () => {
    getAdminGuests.mockResolvedValue([guest, { ...guest, id: "g2", displayName: "Olajuwon Jones" },
      { ...guest, id: "g3", status: "PENDING" }]);
    const { html, text } = render(await loader());
    expect(html).toContain('aria-label="Shuttle refunds"');
    expect(text).toContain("Olajuwon Jones (Elijah)");
    expect(text).toContain("2 guests · New shuttle fare $110.00 each");
    expect(text).toContain("All amounts in USD");
    expect(text).not.toMatch(/€|EUR/);
    expect(text).toContain("Pending");
  });
});
