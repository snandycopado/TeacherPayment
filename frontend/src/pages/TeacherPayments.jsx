import { useApiData } from "../api.js";
import { Badge, EmptyState, LoadingOrError } from "../components/Common.jsx";
import { formatDateTime, formatMoney, formatMonth } from "../format.js";

export default function TeacherPayments() {
  const payments = useApiData("/api/teacher/payments");

  function showPayment(payment) {
    return (
      <li key={payment.payment_id} className="row">
        <div className="row-main">
          <strong>{payment.student_name}</strong>
          <p>{formatMonth(payment.period_month)}{payment.class_name && ", " + payment.class_name}</p>
          <small>
            {formatDateTime(payment.paid_at)}, {payment.receipt_number}{" "}
            {payment.gateway === "TEST" && <Badge status="TEST" text="Test" />}
          </small>
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(payment.amount)}</strong>
          <small>
            {formatMoney(payment.commission_amount)} commission<br />
            {formatMoney(payment.teacher_amount)} for you
          </small>
        </div>
      </li>
    );
  }

  if (payments.data === null) {
    return <LoadingOrError error={payments.error} />;
  }
  return (
    <>
      <h1>Payments received</h1>
      {payments.data.length === 0 && (
        <EmptyState title="No payments yet">A payment appears here as soon as it is confirmed.</EmptyState>
      )}
      <ul className="list">{payments.data.map(showPayment)}</ul>
    </>
  );
}
