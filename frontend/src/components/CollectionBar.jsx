// One bar that shows how much of this month's fees is already paid.

import { formatMoney } from "../format.js";
import Icon from "./Icon.jsx";

export default function CollectionBar({ thisMonth }) {
  const parts = [
    { name: "Received", colour: "good", icon: "check", amount: thisMonth.paid_amount },
    { name: "Not due yet", colour: "wait", icon: "clock", amount: thisMonth.waiting_amount },
    { name: "Overdue", colour: "bad", icon: "alert", amount: thisMonth.overdue_amount },
  ];
  let total = 0;
  for (const part of parts) {
    total = total + part.amount;
  }
  if (total === 0) {
    return <p className="muted">There are no fees for this month.</p>;
  }
  // Math.floor, so that 99.6% is not shown as "100% collected".
  const percent = Math.floor((thisMonth.paid_amount / total) * 100);

  function showPart(part) {
    if (part.amount === 0) {
      return null;
    }
    return (
      <span key={part.name} className={"collect-part fill-" + part.colour}
        style={{ flexGrow: part.amount }} title={part.name + ": " + formatMoney(part.amount)} />
    );
  }

  function showLegend(part) {
    return (
      <li key={part.name}>
        <span className={"legend-icon fill-" + part.colour}><Icon name={part.icon} /></span>
        <span>{part.name}</span>
        <strong className="amount">{formatMoney(part.amount)}</strong>
      </li>
    );
  }

  return (
    <>
      <p className="collect-title">
        <strong>{percent}%</strong> collected of {formatMoney(total)}
      </p>
      <div className="collect-bar" aria-hidden="true">{parts.map(showPart)}</div>
      <ul className="legend-list">{parts.map(showLegend)}</ul>
    </>
  );
}
