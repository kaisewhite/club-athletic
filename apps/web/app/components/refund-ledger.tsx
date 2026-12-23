import { useEffect, useState } from "react";
import type { AdminGuests } from "@/lib/db/repository.server";
import { shuttleRefund, target } from "../lib/refunds";

const storageKey = "meribel-2027-shuttle-sent-v1";
const money = (cents: number, symbol = "$") => symbol + (cents / 100).toFixed(2);

export function RefundLedger({ guests }: { guests: AdminGuests }) {
  const [sent, setSent] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (!Array.isArray(saved) || !saved.every(id => typeof id === "string")) throw Error();
      setSent(saved);
      setReady(true);
    } catch { setError(true); }
  }, []);

  function toggle(id: string) {
    const next = sent.includes(id) ? sent.filter(value => value !== id) : [...sent, id];
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSent(next);
      setError(false);
    } catch { setError(true); }
  }

  const rows = guests.map(guest => ({
    guest, ...shuttleRefund(guest.displayName), done: sent.includes(guest.id),
  })).sort((a, b) => b.refund - a.refund);
  const total = rows.reduce((sum, row) => sum + row.refund, 0);
  const due = rows.reduce((sum, row) => sum + (row.done ? 0 : row.refund), 0);
  return <>
    <p>{rows.length} guests · New shuttle fare {money(target)} each · Estimated refunds {money(total)}</p>
    <p className="admin-missing">USD amounts use the estimated original and Natalie group fares. Mark refunds as sent to update the balance in this browser only.</p>
    {error && <p role="alert">Could not access saved refunds. Check the sent amounts before paying.</p>}
    <table className="refund-table" aria-label="Shuttle refunds">
      <thead><tr>
        <th scope="col">Guest</th><th scope="col">Paid</th><th scope="col" className="refund-target">New fare</th>
        <th scope="col">Refund</th><th scope="col">Sent</th><th scope="col">Owed</th>
      </tr></thead>
      <tbody>{rows.map(({ guest, euros, paid, refund, done }) => <tr key={guest.id}>
        <th scope="row">{guest.displayName}{guest.displayName === "Olajuwon Jones" && " (Elijah)"}</th>
        <td>{money(paid)}<small>{money(euros, "€")}</small></td>
        <td className="refund-target">{money(target)}</td>
        <td>{money(refund)}</td>
        <td><input type="checkbox" aria-label={`Refund sent to ${guest.displayName}`} disabled={!ready}
          checked={done} onChange={() => toggle(guest.id)} /></td>
        <td>{money(done ? 0 : refund)}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={2}>Total</th><td className="refund-target" />
        <td>{money(total)}</td><td>{rows.filter(row => row.done).length}</td><td>{money(due)}</td>
      </tr></tfoot>
    </table>
  </>;
}
