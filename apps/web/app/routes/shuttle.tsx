import { getShuttlePage } from "@/lib/db/repository.server";
import { PageHeading } from "../components/trip-details";
import { ArrowText } from "../components/arrow-text";
import { z } from "zod";
import type { Route } from "./+types/shuttle";
import { tripPageMeta } from "../lib/social-meta";

export function meta() {
  return tripPageMeta({ path: "/shuttle", title: "Shuttle · Méribel ’27 — Club Athletic", description: "Pickup times, stops, and transfer details between Geneva Airport and the Méribel chalet." });
}

// Both ends of this transfer use the same local clock, including DST.
const localTime = (date: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(date);
const localDate = (date: Date) => {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "Europe/Paris" }).format(date);
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })} ${part({ month: "short" })}`;
};
const splitStops = (location: string) => location.split(/\s+(?:\+|then|and)\s+/).map((stop) => stop.trim()).filter(Boolean);
const manifestSchema = z.record(z.string(), z.object({
  chalet: z.string().trim().min(1),
  passengers: z.number().int().nonnegative(),
}));
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

export async function loader() {
  return getShuttlePage();
}

export default function Shuttle({ loaderData: { shuttles, shuttleFareUsdCents } }: Route.ComponentProps) {
  const inbound = shuttles.find((shuttle) => shuttle.direction === "INBOUND");
  const outbound = shuttles.find((shuttle) => shuttle.direction === "OUTBOUND");
  const chaletStops = inbound ? splitStops(inbound.dropoffLocation) : [];
  const returnStops = outbound ? splitStops(outbound.pickupLocation) : [];
  return <section aria-labelledby="shuttle-heading">
    <PageHeading id="shuttle-heading" sub="Pickup and drop-off times and locations.">Shuttle</PageHeading>
    <div className="shuttle-guide">
      <div className="travel-chapter-heading"><h3>Airport transfers</h3></div>
      {shuttleFareUsdCents != null && <p className="shuttle-fare"><strong>{usd.format(shuttleFareUsdCents / 100)} USD</strong> per person</p>}
      <div className="shuttle-plans">{shuttles.map((shuttle) => {
      const toChalet = shuttle.direction === "INBOUND";
      const pickupStops = splitStops(shuttle.pickupLocation);
      const manifest = manifestSchema.safeParse(shuttle.dropoffManifest).data;
      const dropoffStops = splitStops(shuttle.dropoffLocation).map((address) => ({
        address, group: manifest?.[address],
      }));
      const occupied = dropoffStops.length && dropoffStops.every(({ group }) => group !== undefined)
        ? dropoffStops.reduce((total, { group }) => total + (group?.passengers ?? 0), 0)
        : null;
      const free = occupied === null ? null : shuttle.seats - occupied;
      const pickupTimes = pickupStops.length > 1
        ? [shuttle.departWindowStart, shuttle.departWindowEnd]
        : [];
      return <article className={`shuttle-plan${toChalet ? " shuttle-outbound" : ""}`} key={shuttle.id}>
        <h3 className="detail-kicker" style={{ marginBottom: 0 }}>{toChalet ? "To the chalet" : "Back to the airport"} · {localDate(shuttle.departWindowStart)}</h3>
        <div className="shuttle-time">{localTime(shuttle.departWindowStart)}{localTime(shuttle.departWindowStart) !== localTime(shuttle.departWindowEnd) && `–${localTime(shuttle.departWindowEnd)}`}</div>
        {occupied !== null && free !== null && <dl className="shuttle-capacity" aria-label="Shuttle seats">
          <div><dt>Total seats</dt><dd>{shuttle.seats}</dd></div>
          <div><dt>Occupied</dt><dd>{occupied}</dd></div>
          <div><dt>{free < 0 ? "Over capacity" : "Free seats"}</dt><dd>{Math.abs(free)}</dd></div>
        </dl>}
        <div className="shuttle-locations">
          <div className="shuttle-location-group">
            <div className="shuttle-location-label">Pickup</div>
            <ol className="shuttle-stop-list">
              {pickupStops.map((stop, index) => <li className={`shuttle-stop${pickupStops.length === 1 ? " shuttle-stop-single" : ""}`} key={`${stop}-${index}`}>
                <span className="shuttle-stop-index">{pickupStops.length > 1 ? `Stop ${index + 1}` : ""}{pickupTimes[index] && ` · ${localTime(pickupTimes[index]!)}`}</span>
                <span className="shuttle-stop-address"><ArrowText>{stop}</ArrowText></span>
              </li>)}
            </ol>
          </div>
          <div className="shuttle-location-group">
            <div className="shuttle-location-label">Drop-off</div>
            <ol className="shuttle-stop-list">
              {dropoffStops.map(({ address, group }, index) => <li className={`shuttle-stop${dropoffStops.length === 1 ? " shuttle-stop-single" : ""}`} key={`${address}-${index}`}>
                <span className="shuttle-stop-index">{dropoffStops.length > 1 ? `Stop ${index + 1}` : ""}</span>
                <span className="shuttle-stop-address">
                  {group && <strong className="shuttle-stop-chalet">{group.chalet}</strong>}
                  <ArrowText>{address}</ArrowText>
                  {group && <span className="shuttle-stop-passengers">{group.passengers} {group.passengers === 1 ? "passenger" : "passengers"}</span>}
                </span>
              </li>)}
            </ol>
          </div>
        </div>
      </article>;
      })}</div>
      <aside className="shuttle-explainer">
        <h3 className="detail-kicker">What to know</h3>
        <ul className="shuttle-explainer-list">
        {inbound && <>
          <li>For the trip to Méribel, meet the shuttle outside baggage claim at Geneva Airport (GVA).</li>
          <li>The shuttle leaves GVA between {localTime(inbound.departWindowStart)} and {localTime(inbound.departWindowEnd)}.</li>
          {chaletStops.length > 1 && <li>At the chalet, the shuttle stops at <ArrowText>{chaletStops[0]!}</ArrowText> first, then <ArrowText>{chaletStops[1]!}</ArrowText>.</li>}
        </>}
        {outbound && returnStops.length > 1 && <li>For the trip home, be ready at <ArrowText>{returnStops[0]!}</ArrowText> at {localTime(outbound.departWindowStart)}. The shuttle then stops at <ArrowText>{returnStops[1]!}</ArrowText> at {localTime(outbound.departWindowEnd)}.</li>}
        </ul>
      </aside>
    </div>
  </section>;
}
