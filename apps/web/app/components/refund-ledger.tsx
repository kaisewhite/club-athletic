import { useEffect, useState } from "react";
import type { AdminGuests } from "@/lib/db/repository.server";
import { balanceDue, staffCost, staffInvoice, defaultRates, groups, reconcile, refundFor, target, type Group, type Receipt, type Settings } from "../lib/refunds";

const settlementKey = "meribel-2027-staff-settlements-v1";
type Settlement = { equal: boolean; amounts: Record<string, number> };
const settingsKey = "meribel-2027-shuttle-groups-v1";
const storageKey = "meribel-2027-shuttle-sent-v1";
const money = (value?: number | null) => value == null ? "—" : "$" + (value / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Ledger = Record<string, Receipt>;
const local = import.meta.env.DEV && typeof window !== "undefined" && window.location.hostname === "localhost";

export function RefundLedger({ guests }: { guests: AdminGuests }) {
  const [ledger, setLedger] = useState<Ledger>({});
  const [settings, setSettings] = useState<Settings>({ rates: defaultRates, assignments: {} });
  const [settlement, setSettlement] = useState<Settlement>({ equal: false, amounts: {} });
  const [sent, setSent] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (local) {
      fetch("/__local/meribel-refunds", { cache: "no-store" })
        .then(response => { if (!response.ok) throw Error(); return response.json(); })
        .then(setLedger).catch(() => setError("Could not load the local payment file."));
    }
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (!Array.isArray(saved) || !saved.every(id => typeof id === "string")) throw Error();
      setSent(saved);
      const raw = localStorage.getItem(settingsKey);
      if (raw) {
        const parsed: Settings = JSON.parse(raw);
        if (!groups.every(g => Number.isInteger(parsed.rates[g]) && parsed.rates[g] > 0 && parsed.rates[g] <= 99900 && parsed.rates[g] % 100 === 0)
          || !Object.values(parsed.assignments).every(g => groups.includes(g))) throw Error();
        setSettings(parsed);
      }
      const previous = localStorage.getItem(settlementKey);
      if (previous) {
        const parsed: Settlement = JSON.parse(previous);
        if (typeof parsed.equal !== "boolean" || !Object.values(parsed.amounts).every(Number.isSafeInteger)) throw Error();
        setSettlement(parsed);
      }
      setReady(true);
    } catch { setError("Could not read saved refund status."); }
  }, []);

  function save(next: Settings) {
    try {
      localStorage.setItem(settingsKey, JSON.stringify(next));
      setSettings(next);
    } catch { setError("Could not save fare groups."); }
  }

  function saveSettlement(next: Settlement) {
    try {
      localStorage.setItem(settlementKey, JSON.stringify(next));
      setSettlement(next);
    } catch { setError("Could not save staff settlement."); }
  }

  function toggle(id: string) {
    const next = sent.includes(id) ? sent.filter(value => value !== id) : [...sent, id];
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSent(next);
    } catch { setError("Could not save refund status."); }
  }

  const costs = staffCost(guests.length, settlement.equal);
  const rows = guests.map(guest => {
    const receipt = ledger[guest.displayName] ?? {};
    const charges = reconcile(guest.displayName, guest.spot?.room.rate ?? null, receipt, settings, guest.id);
    const host = guest.displayName === "Kaise";
    const staff = host ? costs.host : costs.guest;
    const previous = sent.includes(guest.id);
    const settled = settlement.amounts[guest.id] ?? 0;
    const due = previous || host || !ready ? null : balanceDue(staff, charges.estimate?.refund, settled);
    return { guest, receipt, host, staff, previous, settled, due, ...charges };
  });
  const request = rows.reduce((sum, row) => sum + Math.max(0, row.due ?? 0), 0);
  const pay = rows.reduce((sum, row) => sum + Math.max(0, -(row.due ?? 0)), 0);
  const pending = rows.filter(row => !row.host && row.due === null).length;
  const matched = rows.filter(row => row.net !== null);
  const estimated = matched.filter(row => row.estimate);

  const refunds = (items: typeof rows) => items.reduce((sum, row) => sum + (row.estimate?.refund ?? 0), 0);
  const total = (key: "gross" | "net" | "returned") => matched.reduce((sum, row) => sum + (row[key] ?? 0), 0);
  return <>
    <p>{guests.length} guests · New shuttle fare {money(target)} each</p>
    <p>Additional chef staff · {money(staffInvoice)} total · {money(costs.guest)} per guest · Your share {money(costs.host)}</p>
    <label className="staff-split"><input type="checkbox" checked={settlement.equal} disabled={!ready}
      onChange={e => saveSettlement({ ...settlement, equal: e.target.checked })} /> Split the full invoice equally across {guests.length} people ({money(staffCost(guests.length, true).guest)} each)</label>
    <p className="admin-missing">Converted once at the Dec 23, 2026 ECB rate. With the rounded guest charge, your share covers the remainder.</p>
    {matched.length > 0 ? <>
      <p className="settlement-summary"><strong>Request {money(request)} · Pay {money(pay)}</strong> · {pending} pending</p>
      <p className="admin-missing">Provisional Venmo amounts subtract the shuttle refund from the new staff charge. Mark settled only after money changes hands. Pending rows and your own share are excluded.</p>
      <p><strong>{matched.length} matched · {money(total("gross"))} received − {money(total("returned"))} returned = {money(total("net"))} net</strong></p>
      <p>Provisional shuttle refunds · {money(refunds(estimated))} across {estimated.length} guests</p>
      <p className="admin-missing">Each group uses one provisional USD fare. Adjust a fare for the whole group or expand a guest to change their group. The host and missing payments are excluded.</p>
      <div className="refund-groups">
        {groups.map(group => {
          const riders = estimated.filter(row => row.group === group);
          const fare = settings.rates[group];
          return <div key={group}>
            <label>{group} · $ <input key={fare} type="number" min="1" max="999" step="1" required
              aria-label={group + " fare in USD"} defaultValue={fare / 100} disabled={!ready}
              onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
              onBlur={e => {
                if (!e.currentTarget.validity.valid) { e.currentTarget.value = String(fare / 100); return; }
                save({ ...settings, rates: { ...settings.rates, [group]: e.currentTarget.valueAsNumber * 100 } });
              }} /></label>
            <small>{riders.length} × {money(refundFor(fare))} refund = {money(refunds(riders))}</small>
          </div>;
        })}
      </div>
      <p className="admin-missing">Press Enter or leave the field to save whole dollars. Fares below {money(target)} have no refund. Room and other charges are estimates based on the balance after the shuttle and upgrade.</p>
    </> : <p className="admin-missing">Personal receipts are available only on the organizer’s local server.</p>}
    <p className="admin-missing">All amounts in USD. Fares and settlements stay in this browser. No Venmo transactions are sent.</p>
    {error && <p role="alert">{error}</p>}
    <table className="refund-table" aria-label="Shuttle refunds">
      <thead><tr>
        <th scope="col">Guest / room</th><th scope="col" className="receipt-col">Received</th>
        <th scope="col" className="receipt-col">Returned</th><th scope="col">Net paid</th>
        <th scope="col">Group fare</th><th scope="col">Refund</th><th scope="col">Staff</th><th scope="col">Venmo</th><th scope="col">Settled</th>
      </tr></thead>
      <tbody>{rows.map(row => {
        const { guest, receipt, estimate, host, staff, previous, settled, due } = row;
        const name = guest.displayName;

        return <tr key={guest.id}>
          <th scope="row"><details>
            <summary>{name}{name === "Olajuwon Jones" && " (Elijah)"}<small>{guest.spot?.room.name}{estimate && <> · Est. {money(estimate.room + row.upgrade)}</>}</small></summary>
            <div className="receipt">
              {previous && <p>Prior shuttle refund marked sent. Check the actual transfer before settling. <button type="button" onClick={() => toggle(guest.id)}>Clear prior flag</button></p>}
              {settled !== 0 && <p>Recorded {settled > 0 ? "received" : "paid"} {money(Math.abs(settled))}. <button type="button" onClick={() => {
                saveSettlement({ ...settlement, amounts: { ...settlement.amounts, [guest.id]: 0 } });
              }}>Reset settlement</button></p>}
              <p>{receipt.note ?? "Receipt pending"}</p>
              {receipt.payments && <p>Received {receipt.payments.map(v => money(v)).join(" + ")}{row.upgrade > 0 && <> + {money(row.upgrade)} upgrade</>}. Returned {receipt.returns?.map(v => money(v)).join(" + ") ?? "$0.00 shown"}.</p>}
              {estimate && <>
                <p>Estimated charges · Original room {money(estimate.room)} · Chef {money(estimate.chef)} · Taxes {money(estimate.taxes)} · Tips and incidentals {money(estimate.tips)}{row.upgrade > 0 && <> · Upgrade {money(row.upgrade)}</>}</p>
                <p>Before shuttle, including any upgrade · {money(estimate.room + row.upgrade + estimate.chef + estimate.taxes + estimate.tips)}</p>
                <label>Fare group <select aria-label={`Fare group for ${name}`} value={row.group} disabled={!ready}
                  onChange={e => save({ ...settings, assignments: { ...settings.assignments, [guest.id]: e.target.value as Group } })}>
                  {groups.map(group => <option key={group} value={group}>{group} · {money(settings.rates[group])}</option>)}
                </select></label>
                <p>Shuttle {money(estimate.shuttle)} · New fare {money(target)} · Refund {money(estimate.refund)}</p>
              </>}
            </div>
          </details></th>
          <td className="receipt-col">{money(row.gross)}</td><td className="receipt-col">{row.net === null ? "—" : money(row.returned)}</td>
          <td>{host ? "Host" : money(row.net)}{row.net !== null && <small>{receipt.source ?? "Venmo"}</small>}</td>
          <td>{estimate ? <>{money(estimate.shuttle)}<small>{row.group}</small></> : "—"}</td>
          <td>{host ? "—" : estimate ? money(estimate.refund) : "Pending"}</td>
          <td>{money(staff)}</td>
          <td className="venmo-balance">{host ? "Your share" : previous ? "Review" : due === null ? "Pending" :
            due === 0 ? "Even" : <>{due > 0 ? "Request" : "Pay"} <strong>{money(Math.abs(due))}</strong></>}</td>
          <td>{!host && <input type="checkbox" aria-label={`Settled with ${name}`} disabled={due === null || (due === 0 && !settled)}
            checked={due === 0 && settled !== 0} onChange={() => saveSettlement({ ...settlement,
              amounts: { ...settlement.amounts, [guest.id]: due ? settled + due : 0 } })} />}</td>
        </tr>;
      })}</tbody>
    </table>
  </>;
}
