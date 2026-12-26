// History of payments that did not work.

import { useApiData } from "../api.js";
import { formatDateTime, formatMoney, formatMonth } from "../format.js";
import { Badge, ErrorBox } from "./Common.jsx";
import Icon from "./Icon.jsx";

function showPayment(payment) {
  // The student may have tried again, so show what happened to the fee.
  let result = <Badge status="BLOCKED" text="Still unpaid" />;
  if (payment.fee_status === "PAID") {
    result = <Badge status="ACTIVE" text="Paid later" />;
  } else if (payment.fee_status === "CANCELLED") {
    result = <Badge status="PENDING" text="Fee cancelled" />;
  }
  return (
    <li key={payment.payment_id} className="row">
      <div className="row-main">
        <strong>{payment.student_name}</strong>
        <p>{formatMonth(payment.period_month)}{payment.class_name && ", " + payment.class_name}</p>
        <small>Tried {formatDateTime(payment.created_at)}</small>
      </div>
      <div className="row-side">
        <strong className="amount">{formatMoney(payment.amount)}</strong>
        {result}
      </div>
    </li>
  );
}

export default function FailedPayments() {
  const payments = useApiData("/api/teacher/failed-payments");
  const list = payments.data || [];

  return (
    <section className="card">
      <h2><Icon name="failed" /> Failed payment history</h2>
      <ErrorBox message={payments.error} />
      {payments.data === null && !payments.error && <p className="muted">Loading…</p>}
      {payments.data !== null && list.length === 0 && <p className="muted">No payment has failed.</p>}
      <ul className="list list-scroll">{list.map(showPayment)}</ul>
    </section>
  );
}
