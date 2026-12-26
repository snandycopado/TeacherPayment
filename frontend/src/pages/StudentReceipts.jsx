import { useState } from "react";

import { useApiData } from "../api.js";
import { Badge, Dialog, EmptyState, LoadingOrError } from "../components/Common.jsx";
import { formatDate, formatDateTime, formatMoney, formatMonth } from "../format.js";

function ReceiptDialog({ receipt, onClose }) {
  return (
    <Dialog title={"Receipt " + receipt.receipt_number} onClose={onClose}>
      {receipt.gateway === "TEST" && <p className="box box-wait">Test payment. No real money was taken.</p>}
      <p className="big-amount">{formatMoney(receipt.amount)}</p>
      <dl className="details">
        <dt>Student</dt><dd>{receipt.student_name}</dd>
        <dt>Class</dt><dd>{receipt.institute_name}</dd>
        <dt>Teacher</dt><dd>{receipt.teacher_name}</dd>
        <dt>Fee for</dt><dd>{formatMonth(receipt.period_month)}</dd>
        <dt>Paid on</dt><dd>{formatDateTime(receipt.paid_at)}</dd>
        <dt>Payment ID</dt><dd>{receipt.gateway_payment_id}</dd>
      </dl>
    </Dialog>
  );
}

export default function StudentReceipts() {
  const receipts = useApiData("/api/student/payments");
  const [openReceipt, setOpenReceipt] = useState(null);

  function closeReceipt() {
    setOpenReceipt(null);
  }

  function showReceipt(receipt) {
    function handleOpen() {
      setOpenReceipt(receipt);
    }

    return (
      <li key={receipt.payment_id} className="row">
        <div className="row-main">
          <strong>{formatMonth(receipt.period_month)}</strong>
          <p>{receipt.institute_name}</p>
          <small>
            Paid {formatDate(receipt.paid_at)}{" "}
            {receipt.gateway === "TEST" && <Badge status="TEST" text="Test" />}
          </small>
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(receipt.amount)}</strong>
          <button className="button button-light button-small" onClick={handleOpen}>Receipt</button>
        </div>
      </li>
    );
  }

  if (receipts.data === null) {
    return <LoadingOrError error={receipts.error} />;
  }
  return (
    <>
      <h1>Receipts</h1>
      {receipts.data.length === 0 && (
        <EmptyState title="No payments yet">Every confirmed payment is stored here.</EmptyState>
      )}
      <ul className="list">{receipts.data.map(showReceipt)}</ul>
      {openReceipt !== null && <ReceiptDialog receipt={openReceipt} onClose={closeReceipt} />}
    </>
  );
}
