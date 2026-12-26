// The student sees unpaid fees here and pays them.

import { useState } from "react";

import { callApi, useApiData } from "../api.js";
import {
  Badge, Dialog, EmptyState, ErrorBox, LoadingOrError, SuccessBox,
} from "../components/Common.jsx";
import { formatDate, formatMoney, formatMonth } from "../format.js";

// This window takes the place of the real payment company for now.
// Later, open the checkout of the real company here instead.
function TestPaymentDialog({ payment, onFinished, onClose }) {
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function finish(signature) {
    setIsSaving(true);
    try {
      const result = await callApi("POST", "/api/student/payments/" + payment.payment_id + "/finish", {
        gateway_payment_id: "test_pay_" + payment.payment_id,
        gateway_signature: signature,
      });
      onFinished(result);
    } catch (problem) {
      setError(problem.message);
      setIsSaving(false);
    }
  }

  function handleSuccess() {
    finish("TEST_SUCCESS");
  }

  function handleFailure() {
    finish("TEST_FAILURE");
  }

  return (
    <Dialog title="Pay fee" onClose={onClose}>
      <p className="box box-wait">Test mode. No real money is taken.</p>
      <p className="muted">{payment.institute_name}, {formatMonth(payment.period_month)}</p>
      <p className="big-amount">{formatMoney(payment.amount)}</p>
      <ErrorBox message={error} />
      <button className="button" onClick={handleSuccess} disabled={isSaving}>Simulate successful payment</button>
      <button className="button button-light" onClick={handleFailure} disabled={isSaving}>
        Simulate failed payment
      </button>
    </Dialog>
  );
}

export default function StudentFees() {
  const fees = useApiData("/api/student/fees");
  const [payment, setPayment] = useState(null); // the payment window, if open
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function startPayment(fee) {
    setError("");
    setSuccess("");
    try {
      setPayment(await callApi("POST", "/api/student/payments", { fee_due_id: fee.fee_due_id }));
    } catch (problem) {
      setError(problem.message);
      fees.reload();
    }
  }

  function closePayment() {
    setPayment(null);
    fees.reload();
  }

  function handleFinished(result) {
    if (result.status === "SUCCESS") {
      setSuccess("Payment confirmed. Receipt " + result.receipt_number);
    } else {
      setError("The payment failed. The fee is still pending, so you can try again.");
    }
    closePayment();
  }

  function showFee(fee) {
    function handlePayClick() {
      startPayment(fee);
    }

    return (
      <li key={fee.fee_due_id} className="row">
        <div className="row-main">
          <strong>{formatMonth(fee.period_month)}</strong>
          <p>{fee.institute_name}</p>
          <small>
            Due {formatDate(fee.due_date)}{" "}
            {fee.is_overdue && <Badge status="OVERDUE" text="Overdue" />}
          </small>
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(fee.amount)}</strong>
          <button className="button button-small" onClick={handlePayClick}>Pay</button>
        </div>
      </li>
    );
  }

  if (fees.data === null) {
    return <LoadingOrError error={fees.error} />;
  }

  let total = 0;
  for (const fee of fees.data) {
    total = total + fee.amount;
  }

  return (
    <>
      <h1>My fees</h1>
      <SuccessBox message={success} />
      <ErrorBox message={error || fees.error} />
      {fees.data.length === 0 ? (
        <EmptyState title="Nothing to pay">Your next monthly fee will appear here.</EmptyState>
      ) : (
        <p className="total">Total to pay <strong>{formatMoney(total)}</strong></p>
      )}
      <ul className="list">{fees.data.map(showFee)}</ul>
      {payment !== null && (
        <TestPaymentDialog payment={payment} onFinished={handleFinished} onClose={closePayment} />
      )}
    </>
  );
}
