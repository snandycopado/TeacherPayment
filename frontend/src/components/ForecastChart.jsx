// Horizontal bars for the expected fees of each month.
// We use plain HTML, so no chart package is needed. The longest bar is the
// largest month, and the other bars are a percentage of it.

import { formatMoney, formatMonth, formatShortMonth } from "../format.js";

export default function ForecastChart({ months }) {
  let largestAmount = 0;
  for (const month of months) {
    largestAmount = Math.max(largestAmount, month.expected_amount);
  }

  function showBar(month) {
    const percent = largestAmount === 0 ? 0 : (month.expected_amount / largestAmount) * 100;
    const description =
      formatMonth(month.month_start) + ": " + formatMoney(month.expected_amount) + " expected, " +
      formatMoney(month.teacher_receives) + " after commission";

    // "title" shows the description when the mouse is over the row.
    return (
      <li key={month.month_start} className="bar-row" title={description}>
        <span className="bar-label">{formatShortMonth(month.month_start)}</span>
        <span className="bar-space"><span className="bar" style={{ width: percent + "%" }} /></span>
        <span className="bar-value">{formatMoney(month.expected_amount)}</span>
      </li>
    );
  }

  return <ul className="bars">{months.map(showBar)}</ul>;
}
