import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { action } from "../../app/routes/api.flight-lookup";

const valid = { flightNumber: "UA 956", departureDate: "2027-01-28" };

function request(body: unknown, ip = "198.51.100.31") {
  return new Request("https://trip.example/api/flight-lookup", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://trip.example", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubEnv("RAPID_API_KEY", "test-key");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("AeroDataBox flight lookup API", () => {
  it("looks up by flight number and departure date and returns the editable local details", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      number: "UA 956", airline: { name: "United Airlines" },
      departure: { airport: { iata: "EWR" }, scheduledTime: { local: "2027-01-28 17:35-05:00", utc: "2027-01-28 22:35Z" } },
      arrival: { airport: { iata: "GVA" }, scheduledTime: { local: "2027-01-29 07:25+01:00", utc: "2027-01-29 06:25Z" } },
    }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await action({ request: request(valid) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, flight: {
      airline: "United Airlines", flightNumber: "UA956", origin: "EWR", destination: "GVA",
      departureDate: "2027-01-28", departureTime: "17:35", arrivalDate: "2027-01-29", arrivalTime: "07:25",
    } });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe("https://aerodatabox.p.rapidapi.com/flights/number/UA956/2027-01-28?dateLocalRole=Departure");
    expect(init.headers).toEqual({ "X-RapidAPI-Key": "test-key", "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com" });
  });

  it("rejects malformed input without contacting RapidAPI", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await action({ request: request({ flightNumber: "UA956", departureDate: "2027-02-31" }) });
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["204 No Content", () => new Response(null, { status: 204 })],
    ["a JSON null", () => Response.json(null)],
  ])("returns a useful no-match error when AeroDataBox returns %s", async (_name, providerResponse) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse()));
    const response = await action({ request: request({ flightNumber: "XX9999", departureDate: "2027-02-06" }) });
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ ok: false, error: expect.stringContaining("operating airline’s flight number") });
  });

  it("uses the operating flight when the dated codeshare lookup resolves to it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([{
      number: "LX 22", airline: { name: "SWISS" }, codeshareStatus: "IsOperator",
      departure: { airport: { iata: "GVA" }, scheduledTime: { local: "2026-12-02 11:35+01:00" } },
      arrival: { airport: { iata: "JFK" }, scheduledTime: { local: "2026-12-02 14:35-05:00" } },
    }])));
    const response = await action({ request: request({ flightNumber: "UA9720", departureDate: "2026-12-02" }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, flight: {
      flightNumber: "LX22", airline: "SWISS", origin: "GVA", destination: "JFK",
      departureDate: "2026-12-02", departureTime: "11:35", arrivalDate: "2026-12-02", arrivalTime: "14:35",
    } });
  });

  it("finds the February 6 United codeshare via SWISS and keeps the booking number", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json([{
      number: "LX 22", airline: { name: "SWISS" }, codeshareStatus: "Unknown",
      departure: { airport: { iata: "GVA" }, scheduledTime: { local: "2027-02-06 11:35+01:00" } },
      arrival: { airport: { iata: "JFK" }, scheduledTime: { local: "2027-02-06 14:35-05:00" } },
    }]));
    vi.stubGlobal("fetch", fetchMock);
    const response = await action({ request: request({ flightNumber: "ua 9720", departureDate: "2027-02-06" }, "198.51.100.32") });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, flight: {
      flightNumber: "UA9720", airline: "United Airlines", origin: "GVA", destination: "JFK",
      departureDate: "2027-02-06", departureTime: "11:35", arrivalDate: "2027-02-06", arrivalTime: "14:35",
    } });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://aerodatabox.p.rapidapi.com/flights/number/LX22/2027-02-06?dateLocalRole=Departure");
  });
});
