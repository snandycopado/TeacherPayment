// Columns: the money received in each of the last months.

import { formatMoney, formatMonth, formatShortMoney, formatShortMonth } from "../format.js";

export default function ReceivedChart({ months }) {
  let largestAmount = 0;
  for (const month of months) {
    largestAmount = Math.max(largestAmount, month.received_amount);
  }

  function showColumn(month) {
    const percent = largestAmount === 0 ? 0 : (month.received_amount / largestAmount) * 100;
    const description =
      formatMonth(month.month_start) + ": " + formatMoney(month.received_amount) +
      " from " + month.received_count + " payments";
    return (
      <li key={month.month_start} className="column" title={description}>
        <div className="column-space">
          <span className="column-value" style={{ bottom: percent + "%" }}>{formatShortMoney(month.received_amount)}</span>
          <span className="column-bar" style={{ height: percent + "%" }} />
        </div>
        <span className="column-label">{formatShortMonth(month.month_start)}</span>
      </li>
    );
  }

  return <ul className="columns">{months.map(showColumn)}</ul>;
}
