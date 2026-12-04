import { formatInTimeZone } from "date-fns-tz";
import { airportsByTimeZone } from "./airport-timezone-data";

const airportTimeZones = new Map(
  Object.entries(airportsByTimeZone).flatMap(([zone, codes]) =>
    codes.split(" ").map((code) => [code, zone] as const),
  ),
);

export function airportTimeZone(iata: string): string {
  const zone = airportTimeZones.get(iata.trim().toUpperCase());
  if (!zone) throw new Error(`Unknown IATA airport code "${iata}": check the three-letter airport code.`);
  return zone;
}

/** Flight timestamps are already instants (timestamptz), never local strings. */
export function airportLocalTime(instant: Date, iata: string): string {
  return formatInTimeZone(instant, airportTimeZone(iata), "yyyy-MM-dd'T'HH:mm:ssXXX");
}
