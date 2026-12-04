import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Flights, { loader } from "../../app/routes/flights";
import { GroupFlightTable } from "../../app/components/flight-table";
import type { FlightTable } from "../../src/lib/db/repository.server";

const { getFlightTable, getFlightRecommendations, getFlightRules, getLinks } = vi.hoisted(() => ({ getFlightTable: vi.fn(), getFlightRecommendations: vi.fn(), getFlightRules: vi.fn(), getLinks: vi.fn() }));
vi.mock("../../src/lib/db/repository.server", () => ({ getFlightTable, getFlightRecommendations, getFlightRules, getLinks }));
// The rules card's guidance is rendered from this fixture's values, not constants.
const rules = {
  startDate: new Date("2027-01-30T00:00:00Z"), endDate: new Date("2027-02-06T00:00:00Z"),
  arrivalTarget: "08:00", arrivalCutoff: "08:30", returnCutoff: "11:00",
  inbound: { from: "10:30", to: "11:00", durationMinutes: 120, pickup: "Geneva Airport (GVA)" },
  outbound: { from: "04:15", to: "04:30", durationMinutes: 120, pickup: "Chalet" },
  hotels: [
    { id: "marriott", label: "Geneva Marriott (Friday night)", href: "https://www.marriott.com/en-us/hotels/gvamc-geneva-marriott-hotel/overview/", note: "free shuttle, under 5 min" },
    { id: "hilton", label: "Hilton Geneva (Friday night)", href: "https://www.hilton.com/en/hotels/gvacchi-hilton-geneva-hotel-and-conference-centre/", note: "free shuttle every ~20 min, 4:20 AM–11:40 PM" },
  ],
};
const recommendations = [
  { id: "sat", title: "Option 1 — Fly Friday night, arrive Saturday", intro: "Land by 8:30 AM.", outro: null, options: [
    { id: "ewr", carrier: "United UA956", route: "EWR → GVA", departs: "5:30 PM Fri", arrives: "7:30 AM Sat", fitsShuttle: true, note: "Best buffer" },
    { id: "jfk", carrier: "SWISS LX23", route: "JFK → GVA", departs: "7:25 PM Fri", arrives: "9:15 AM Sat", fitsShuttle: false, note: "Lands after the 8:30 AM cutoff — separate transfer" },
  ] },
  { id: "fri", title: "Option 2 — Arrive Friday for extra buffer", intro: "Fly out a day early and stay near Geneva Airport before Saturday’s shuttle.", outro: null, options: [
    { id: "ewr-fri", carrier: "United UA956", route: "EWR → GVA", departs: "5:35 PM Thu", arrives: "7:25 AM Fri", fitsShuttle: true, note: "Stay near GVA, shuttle Saturday" },
  ] },
  { id: "home", title: "Return — Saturday 6 February", intro: "Book 11:00 AM or later.", outro: "Schedules change — confirm when booking.", options: [
    { id: "jfk-home", carrier: "SWISS LX22", route: "GVA → JFK", departs: "11:40 AM", arrives: "2:20 PM", fitsShuttle: true, note: "Room to spare" },
    { id: "ewr-home", carrier: "United UA957", route: "GVA → EWR", departs: "9:15 AM", arrives: "12:20 PM", fitsShuttle: false, note: "Separate transfer required" },
  ] },
];

type Guest = FlightTable[number];
type Leg = NonNullable<Guest["inbound"]>;
const names = ["Kristy Khoury", "Augustus Shewchuck", "Valeriia Stobolva", "Amelia Drake", "Wayne Martindale", "Olajuwon Jones", "Ted Delcima", "Christie Navarre", "Kaise"];
const guest = (displayName: string, changes: Partial<Guest> = {}): Guest => ({
  id: displayName, firstName: displayName, lastName: "", displayName,
  inbound: null, outbound: null, status: "Not booked", arrivingFriday: false, arrivalMarker: null, ...changes,
});
const leg = (changes: Partial<Leg> = {}): Leg => ({
  id: "flight", direction: "INBOUND", airline: "United", flightNumber: "UA956", origin: "EWR", destination: "GVA",
  scheduledDeparture: new Date("2027-01-28T22:35:00Z"), scheduledArrival: new Date("2027-01-29T06:25:00Z"),
  departureLocal: "2027-01-28T17:35:00-05:00", arrivalLocal: "2027-01-29T07:25:00+01:00",
  terminal: null, source: "AGENT_EXTRACTION", confirmedAt: new Date("2026-09-20T12:00:00Z"),
  supersededById: null, confirmedByGuest: true, ...changes,
});
const outbound = (changes: Partial<Leg> = {}) => leg({ id: "return", direction: "OUTBOUND", origin: "GVA", destination: "EWR",
  scheduledDeparture: new Date("2027-02-06T10:00:00Z"), scheduledArrival: new Date("2027-02-06T19:00:00Z"),
  departureLocal: "2027-02-06T11:00:00+01:00", arrivalLocal: "2027-02-06T14:00:00-05:00", source: "ORGANIZER", ...changes,
});

function staticPage(flights: FlightTable) {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(<Flights {...{ loaderData: { flights, recommendations, rules, hotelLinks: [] } } as unknown as ComponentProps<typeof Flights>} />);
  return page;
}

let root: Root | undefined;
let container: HTMLDivElement;
let narrow = false;
const listeners = new Set<() => void>();
beforeEach(() => {
  getFlightTable.mockReset();
  getFlightRecommendations.mockReset();
  getFlightRecommendations.mockResolvedValue(recommendations);
  getFlightRules.mockReset();
  getFlightRules.mockResolvedValue(rules);
  getLinks.mockReset();
  getLinks.mockResolvedValue([]);
  narrow = false;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    media: query, matches: narrow,
    addEventListener: (_event: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_event: string, fn: () => void) => listeners.delete(fn),
  })));
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
  expect(listeners.size).toBe(0);
  vi.unstubAllGlobals();
});
async function mount(flights: FlightTable) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<GroupFlightTable flights={flights} />));
  return container;
}
function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("Flights route", () => {
  it("returns the accepted query projection unchanged", async () => {
    const flights = names.map((name) => guest(name));
    getFlightTable.mockResolvedValue(flights);
    const result = await loader();
    expect(getFlightTable).toHaveBeenCalledExactlyOnceWith();
    expect(result.flights).toBe(flights);
  });

  it("renders the exact booking guidance and offers a row editor without opening inputs by default", () => {
    const page = staticPage([]);
    expect(page.querySelector("#flights-heading")?.textContent).toBe("Flights.");
    expect(page.querySelector("#flights-heading .text-accent")?.textContent).toBe(".");
    expect(page.querySelectorAll(".detail-grid > article")).toHaveLength(0);
    expect(page.querySelector(".faq-table")?.getAttribute("aria-label")).toBe("Flight arrival and return guidance");
    expect(page.querySelector(".faq-table-row th")?.getAttribute("data-label")).toBe("Question");
    expect(page.querySelector(".faq-table-row td")?.getAttribute("data-label")).toBe("Answer");
    expect(page.querySelector(".flight-rules-date")?.textContent).toBe("Saturday 30 Jan.");
    for (const text of ["When should I land in Geneva?", "What time should my return flight leave?", "Can I arrive on Friday?", "8:30 AM", "Aim for 8:00 AM", "bags and delays", "11:00 AM or later", "Saturday 6 Feb", "04:15–04:30", "about 2 h", "under 5 min", "every ~20 min, 4:20 AM–11:40 PM", "Flight options are listed below"]) expect(page.textContent).toContain(text);
    expect(page.textContent).not.toContain("Overnight near GVA");
    expect(page.textContent).not.toContain("Times are based on the group shuttle");
    expect([...page.querySelectorAll(".faq-table a")].map((a) => a.getAttribute("href"))).toEqual([
      "https://www.marriott.com/en-us/hotels/gvamc-geneva-marriott-hotel/overview/",
      "https://www.hilton.com/en/hotels/gvacchi-hilton-geneva-hotel-and-conference-centre/",
    ]);
    expect(page.querySelectorAll("form, input, textarea, select")).toHaveLength(0);
    expect(page.querySelectorAll(".flight-row-edit")).toHaveLength(0);
  });

  it("renders the recommendations without the removed shuttle verdict column", () => {
    const page = staticPage([]);
    const tables = page.querySelectorAll(".flight-rec-table");
    expect(tables).toHaveLength(3);
    expect([...tables[0]!.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Flight", "Route", "Departs", "Arrives"]);
    const rows = [...tables[0]!.querySelectorAll("tbody tr")];
    expect(rows.map((row) => row.querySelector("th")?.textContent)).toEqual(["United UA956", "SWISS LX23"]);
    expect([...page.querySelectorAll(".flight-rec > .flight-rec-title")].map((heading) => heading.textContent)).toEqual([
      "Option 1 — Fri, Jan 29 to Sat, Jan 30, 2027",
      "Option 2 — Thu, Jan 28 to Fri, Jan 29, 2027",
      "Return — Sat, Feb 6, 2027",
    ]);
    expect(rows[0]?.querySelectorAll("td")).toHaveLength(3);
    expect(rows[1]?.querySelectorAll("td")).toHaveLength(3);
    expect(tables[0]?.textContent).not.toContain("Group shuttle");
    for (const text of [
      "Option 1 — Fri, Jan 29 to Sat, Jan 30, 2027", "5:30 PM Fri", "7:30 AM Sat",
      "SWISS LX23", "7:25 PM Fri", "9:15 AM Sat",
      "Option 2 — Thu, Jan 28 to Fri, Jan 29, 2027", "5:35 PM Thu", "7:25 AM Fri",
      "Return — Sat, Feb 6, 2027", "11:40 AM", "2:20 PM", "9:15 AM", "12:20 PM",
      "Book 11:00 AM or later.", "Schedules change",
    ]) expect(page.textContent).toContain(text);
  });
  it("keeps all nine guests, grouped headers and missing cells when no flights exist", () => {
    const page = staticPage(names.map((name) => guest(name)));
    expect(page.querySelector("#group-flights-heading")?.textContent).toBe("Group Flights");
    expect(page.querySelector("#flight-summary")).toBeNull();
    expect(page.textContent).not.toContain("Booked means both directions are recorded");
    expect(page.textContent).toContain("No flights recorded yet");
    expect(page.querySelectorAll(".flight-table tbody tr")).toHaveLength(9);
    expect([...page.querySelectorAll(".flight-table tbody th")].map((node) => node.textContent)).toEqual(names);
    expect(page.querySelectorAll(".flight-status")).toHaveLength(0);
    expect([...page.querySelectorAll(".flight-table tbody td")].filter((node) => node.textContent === "—")).toHaveLength(36);
    expect([...page.querySelectorAll('th[colspan="2"]')].map((node) => node.textContent)).toEqual(["Arriving", "Departing"]);
    expect(page.querySelectorAll(".flight-guest-card")).toHaveLength(0);
  });

  it("displays flight details without status cells or Friday badges", () => {
    const statuses: Guest["status"][] = ["On the shuttle", "Tight", "Misses the shuttle", "Not booked"];
    const page = staticPage(statuses.map((status, index) => guest(index === 0 ? "Kaise" : status, { status, inbound: leg(), outbound: outbound(), arrivingFriday: true, arrivalMarker: "Arriving Friday" })));
    expect(page.querySelectorAll(".flight-status, .flight-friday")).toHaveLength(0);
    expect(page.querySelectorAll(".flight-table tbody tr:first-child td")).toHaveLength(5);
    expect(page.textContent).not.toContain("from screenshot");
    expect(page.textContent).not.toContain("entered by organizer");
    expect(page.textContent).toContain("EWR to GVA");
    expect(page.textContent).toContain("Thu 28 Jan · 17:35");
    expect(page.textContent).toContain("Fri 29 Jan · 07:25");
    expect(page.textContent).toContain("Sat 6 Feb · 11:00");
    const link = page.querySelector<HTMLAnchorElement>("tbody th a")!;
    expect(link.href).toBe("https://www.instagram.com/kaise.white");
    expect(link.getAttribute("aria-label")).toBe("Kaise on Instagram");
    expect(page.querySelector("#flight-summary")).toBeNull();
  });

  it("handles partial bookings and nullable flight details without inventing values", () => {
    const page = staticPage([guest("Partial", { inbound: leg({ airline: null, flightNumber: null, confirmedAt: null }) }), guest("Absent")]);
    expect(page.querySelector("#flight-summary")).toBeNull();
    expect(page.textContent).not.toContain("No flights recorded yet");
    // A leg with no airline or number still shows its route, and nothing else.
    expect(page.querySelector(".flight-route")?.textContent).toBe("EWR to GVA");
    expect(page.querySelector(".flight-provenance")).toBeNull();
    expect(page.querySelectorAll(".flight-friday")).toHaveLength(0);
    expect(page.textContent).not.toMatch(/undefined|null|Invalid Date/);
  });

  it("puts the route above its carrier and uses a consistent United display name", () => {
    const page = staticPage([guest("Carrier format", { inbound: leg({ airline: "United Airlines", flightNumber: "UA956" }) })]);
    const name = page.querySelector(".flight-name");
    expect(name?.children[0]?.textContent).toBe("EWR to GVA");
    expect(name?.children[1]?.textContent).toBe("United UA956");
    expect(name?.textContent).not.toContain("United Airlines");
  });

  it("keeps the supplied guest order and has no sort controls", async () => {
    const page = await mount([guest("Zoe"), guest("Amy")]);
    expect([...page.querySelectorAll("tbody th")].map((node) => node.textContent)).toEqual(["Zoe", "Amy"]);
    expect(page.textContent).not.toContain("Sort by");
    expect(page.querySelectorAll(".flight-sort, .flight-mobile-sorting")).toHaveLength(0);
  });

  it("switches to cards below 860px without adding sort controls", async () => {
    const page = await mount([guest("Zoe"), guest("Amy")]);
    expect([...page.querySelectorAll("tbody th")].map((node) => node.textContent)).toEqual(["Zoe", "Amy"]);
    await act(async () => { narrow = true; listeners.forEach((fn) => fn()); });
    expect(window.matchMedia).toHaveBeenCalledWith("(max-width: 859px)");
    expect(page.querySelector("table")).toBeNull();
    expect(page.querySelectorAll(".flight-mobile-sorting, select")).toHaveLength(0);
    expect([...page.querySelectorAll(".flight-guest-card h4")].map((node) => node.textContent)).toEqual(["Zoe", "Amy"]);
    expect(page.querySelectorAll(".flight-card-leg")).toHaveLength(4);
    expect(page.querySelectorAll(".flight-status, .flight-friday")).toHaveLength(0);
    const edit = page.querySelector<HTMLButtonElement>('[aria-label="Edit flight details for Zoe"]')!;
    expect(getComputedStyle(edit).minHeight).toBe("44px");
    expect(edit.querySelector("svg")).not.toBeNull();
    await act(async () => edit.click());
    expect(page.querySelectorAll(".flight-guest-card .flight-row-editor")).toHaveLength(0);
    expect(page.querySelector('dialog.flight-lookup-dialog')).not.toBeNull();
    expect(page.querySelector('[aria-label="Arriving flight number"]')).not.toBeNull();
    expect(page.querySelector('[aria-label="Arriving flight departure date"]')).not.toBeNull();
    expect(page.querySelector('[aria-label="Arrival flight from"]')).toBeNull();
    expect([...page.querySelectorAll(".flight-guest-card")].map((card) => card.querySelector("h4")?.textContent ?? card.querySelector<HTMLInputElement>('[aria-label="Guest name"]')?.value)).toEqual(["Zoe", "Amy"]);
    await act(async () => page.querySelector<HTMLButtonElement>('[aria-label="Close flight lookup"]')!.click());
    await act(async () => { narrow = false; listeners.forEach((fn) => fn()); });
    expect(page.querySelectorAll(".flight-guest-card")).toHaveLength(0);
    expect([...page.querySelectorAll("tbody th")].map((node) => node.textContent)).toEqual(["Zoe", "Amy"]);
  });

  it("prefills a flight lookup only when both flight number and date are available", async () => {
    const page = await mount([guest("Paired fields", { inbound: leg({ departureLocal: "" }), outbound: outbound({ flightNumber: null }) })]);
    await act(async () => page.querySelector<HTMLButtonElement>('[aria-label="Edit flight details for Paired fields"]')!.click());
    for (const label of ["Arriving flight number", "Arriving flight departure date", "Departing flight number", "Departing flight departure date"]) {
      expect(page.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)?.value).toBe("");
    }
  });

  it("looks up and saves a guest flight from only its number and departure date", async () => {
    const fetchedFlight = { airline: "United Airlines", flightNumber: "UA956", origin: "EWR", destination: "GVA", departureDate: "2027-01-28", departureTime: "17:35", arrivalDate: "2027-01-29", arrivalTime: "07:25" };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, flight: fetchedFlight }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, guestId: "Another Guest", displayName: "Another Guest", legs: [{ direction: "INBOUND", flightId: "flight-edited" }] }) });
    vi.stubGlobal("fetch", fetchMock);
    const page = await mount([guest("Kristy", { inbound: leg() }), guest("Another Guest")]);
    expect(page.querySelectorAll(".flight-row-edit")).toHaveLength(2);
    const edit = page.querySelector<HTMLButtonElement>('[aria-label="Edit flight details for Another Guest"]')!;
    expect(edit.querySelector("svg")).not.toBeNull();
    edit.focus();
    await act(async () => edit.click());
    expect(page.querySelector('dialog.flight-lookup-dialog')?.textContent).toContain("Enter each flight number and its departure date");
    const flightNumber = page.querySelector<HTMLInputElement>('[aria-label="Arriving flight number"]')!;
    const departureDate = page.querySelector<HTMLInputElement>('[aria-label="Arriving flight departure date"]')!;
    setInputValue(flightNumber, "UA956"); setInputValue(departureDate, "2027-01-28");
    const submit = page.querySelector<HTMLButtonElement>('button[value="inbound"]')!;
    await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [lookupUrl, lookupInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(lookupUrl).toBe("/api/flight-lookup");
    expect(JSON.parse(String(lookupInit.body))).toEqual({ flightNumber: "UA956", departureDate: "2027-01-28" });
    const [saveUrl, saveInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(saveUrl).toBe("/api/flight-details");
    const payload = JSON.parse(String(saveInit.body));
    expect(payload).toMatchObject({ guestId: "Another Guest", legs: [{ direction: "INBOUND", expectedFlightId: null, airline: "United Airlines", flightNumber: "UA956", origin: "EWR", destination: "GVA", departureDate: "2027-01-28", departureTime: "17:35", arrivalDate: "2027-01-29", arrivalTime: "07:25" }] });
    expect(payload).not.toHaveProperty("submissionId");
    expect(payload).not.toHaveProperty("claimedGuestName");
    expect(payload).not.toHaveProperty("confirmationCode");
    expect(payload).not.toHaveProperty("terminal");
    expect(payload).not.toHaveProperty("notes");
    expect(payload).not.toHaveProperty("rawExtraction");
    expect(page.querySelector('dialog.flight-lookup-dialog')).toBeNull();
    expect(page.querySelector('[role="status"]')?.textContent).toBe("Flight details saved for Another Guest.");
    expect(page.querySelector("tbody tr:last-child .flight-route")?.textContent).toBe("EWR to GVA");
  });

  it("lets a guest save a missing codeshare manually without losing a flight already found", async () => {
    narrow = true;
    const inbound = { airline: "United", flightNumber: "UA956", origin: "EWR", destination: "GVA", departureDate: "2027-01-28", departureTime: "17:35", arrivalDate: "2027-01-29", arrivalTime: "07:25" };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: true, flight: inbound }))
      .mockResolvedValueOnce(Response.json({ ok: false, error: "No matching flight was found." }, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ ok: true, displayName: "Test Guest", legs: [
        { direction: "INBOUND", flightId: "inbound-saved" }, { direction: "OUTBOUND", flightId: "outbound-saved" },
      ] }));
    vi.stubGlobal("fetch", fetchMock);
    const page = await mount([guest("Test Guest")]);
    const input = (label: string) => page.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    await act(async () => page.querySelector<HTMLButtonElement>('[aria-label="Edit flight details for Test Guest"]')!.click());
    setInputValue(input("Arriving flight number"), "UA956");
    setInputValue(input("Arriving flight departure date"), "2027-01-28");
    setInputValue(input("Departing flight number"), "UA9720");
    setInputValue(input("Departing flight departure date"), "2027-02-06");
    await act(async () => page.querySelector<HTMLButtonElement>(".flight-lookup-submit:not([value])")!.click());
    expect(page.querySelector('[role="alert"]')?.textContent).toContain("Return flight: No matching flight");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const manual = [...page.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Enter flight details manually");
    expect(manual).toBeDefined();
    await act(async () => manual!.click());
    expect(input("Arrival flight from").value).toBe("EWR");
    expect(input("Return flight number for lookup").value).toBe("UA9720");
    expect(input("Return flight departure date for lookup").value).toBe("2027-02-06");
    setInputValue(input("Return flight from"), "GVA");
    setInputValue(input("Return flight to"), "JFK");
    setInputValue(input("Return departure date and time"), "2027-02-06T11:35");
    setInputValue(input("Return arrival date and time"), "2027-02-06T14:35");
    await act(async () => page.querySelector<HTMLButtonElement>('[aria-label="Save flight details for Test Guest"]')!.click());
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/flight-details");
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1].body)).legs).toEqual([
      { direction: "INBOUND", expectedFlightId: null, ...inbound },
      { direction: "OUTBOUND", expectedFlightId: null, airline: null, flightNumber: "UA9720", origin: "GVA", destination: "JFK",
        departureDate: "2027-02-06", departureTime: "11:35", arrivalDate: "2027-02-06", arrivalTime: "14:35" },
    ]);
    expect(page.querySelector(".flight-row-is-editing")).toBeNull();
    const card = page.querySelector(".flight-guest-card");
    expect(card?.querySelector('[role="status"]')?.textContent).toBe("Flight details saved for Test Guest.");
    expect([...card!.querySelectorAll(".flight-route")].map((route) => route.textContent)).toEqual(["EWR to GVA", "GVA to JFK"]);
  });

  it("keeps the lookup dialog open when a save becomes stale", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, flight: { airline: "United", flightNumber: "UA956", origin: "EWR", destination: "GVA", departureDate: "2027-01-28", departureTime: "17:35", arrivalDate: "2027-01-29", arrivalTime: "07:25" } }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ ok: false, error: "A flight was added while you were editing. Reload and try again." }) });
    vi.stubGlobal("fetch", fetchMock);
    const page = await mount([guest("No Flights")]);
    await act(async () => page.querySelector<HTMLButtonElement>('[aria-label="Edit flight details for No Flights"]')!.click());
    setInputValue(page.querySelector<HTMLInputElement>('[aria-label="Arriving flight number"]')!, "UA956");
    setInputValue(page.querySelector<HTMLInputElement>('[aria-label="Arriving flight departure date"]')!, "2027-01-28");
    await act(async () => { page.querySelector<HTMLButtonElement>('button[value="inbound"]')!.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain("A flight was added while you were editing");
    expect(page.querySelector('dialog.flight-lookup-dialog')).not.toBeNull();
  });

  it("saves a single lookup without sending the other incomplete direction", async () => {
    const found = { airline: "Swiss", flightNumber: "LX3565", origin: "VIE", destination: "GVA", departureDate: "2027-01-29", departureTime: "17:35", arrivalDate: "2027-01-29", arrivalTime: "19:10" };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: true, flight: found }))
      .mockResolvedValueOnce(Response.json({ ok: true, displayName: "Separate Guest", legs: [{ direction: "INBOUND", flightId: "new-arrival" }] }));
    vi.stubGlobal("fetch", fetchMock);
    const page = await mount([guest("Separate Guest")]);
    const input = (label: string) => page.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    await act(async () => page.querySelector<HTMLButtonElement>('[aria-label="Edit flight details for Separate Guest"]')!.click());
    setInputValue(input("Arriving flight number"), "LX3565");
    setInputValue(input("Arriving flight departure date"), "2027-01-29");
    setInputValue(input("Departing flight number"), "LX64");
    await act(async () => page.querySelector<HTMLButtonElement>('button[value="inbound"]')!.click());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1].body)).legs).toEqual([
      { direction: "INBOUND", expectedFlightId: null, ...found },
    ]);
    expect(input("Departing flight number").value).toBe("LX64");
    expect(page.querySelector('[role="status"]')?.textContent).toBe("Arrival flight saved.");
  });

  it("allows a manual return before the arrival details are known", async () => {
    narrow = true;
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true, displayName: "Return First", legs: [{ direction: "OUTBOUND", flightId: "new-return" }] }));
    vi.stubGlobal("fetch", fetchMock);
    const page = await mount([guest("Return First")]);
    const input = (label: string) => page.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    await act(async () => page.querySelector<HTMLButtonElement>('[aria-label="Edit flight details for Return First"]')!.click());
    setInputValue(input("Arriving flight number"), "LX3565");
    await act(async () => page.querySelector<HTMLButtonElement>(".flight-lookup-manual")!.click());
    setInputValue(input("Return flight from"), "ZRH");
    setInputValue(input("Return flight to"), "MIA");
    setInputValue(input("Return departure date and time"), "2027-02-06T12:50");
    setInputValue(input("Return arrival date and time"), "2027-02-06T17:30");
    await act(async () => page.querySelector<HTMLButtonElement>('button[value="outbound"]')!.click());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/flight-details");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1].body)).legs).toEqual([{
      direction: "OUTBOUND", expectedFlightId: null, airline: null, flightNumber: null, origin: "ZRH", destination: "MIA",
      departureDate: "2027-02-06", departureTime: "12:50", arrivalDate: "2027-02-06", arrivalTime: "17:30",
    }]);
    expect(input("Arrival flight number for lookup").value).toBe("LX3565");
    expect(page.querySelector('[role="status"]')?.textContent).toBe("Return flight saved.");
  });
});
