// The highlighted list of fees that are late for a long time.

import { useState } from "react";

import { callApi } from "../api.js";
import { formatMoney, formatMonth, makeWhatsAppLink } from "../format.js";
import { ErrorBox, SuccessBox } from "./Common.jsx";
import Icon from "./Icon.jsx";

export default function LongPending({ fees, days, teacherName }) {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  let total = 0;
  for (const fee of fees) {
    total = total + fee.amount;
  }

  async function sendReminder(fee) {
    setError("");
    setSuccess("");
    try {
      const answer = await callApi("POST", "/api/teacher/reminders", {
        fee_due_ids: [fee.fee_due_id], message: "",
      });
      if (answer.sent === 0) {
        setError("This fee is not pending any more. Reload the page.");
      } else if (answer.not_registered > 0) {
        setSuccess(fee.student_name + " has no login yet, so use WhatsApp too.");
      } else {
        setSuccess("Reminder sent to " + fee.student_name + ".");
      }
    } catch (problem) {
      setError(problem.message);
    }
  }

  function showFee(fee) {
    function handleRemind() {
      sendReminder(fee);
    }
    const whatsAppLink = makeWhatsAppLink(
      fee.phone,
      "Hello " + fee.student_name + ", your fee of " + formatMoney(fee.amount) + " for " +
        formatMonth(fee.period_month) + " is " + fee.days_late + " days late. - " + teacherName
    );
    return (
      <li key={fee.fee_due_id} className="row row-wrap">
        <div className="row-main">
          <strong>{fee.student_name}</strong>
          <p>{formatMonth(fee.period_month)}{fee.class_name && ", " + fee.class_name}</p>
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(fee.amount)}</strong>
          {/* More than two months late gets the strongest colour. */}
          <span className={fee.days_late > 60 ? "badge badge-strong" : "badge badge-bad"}>
            {fee.days_late} days late
          </span>
        </div>
        <div className="row-actions">
          <button type="button" onClick={handleRemind}>Send reminder</button>
          <a href={whatsAppLink} target="_blank" rel="noreferrer">WhatsApp</a>
        </div>
      </li>
    );
  }

  if (fees.length === 0) {
    return (
      <section className="card">
        <h2>Long pending payments</h2>
        <p className="muted">Very good. No fee is {days} days late or more.</p>
      </section>
    );
  }
  return (
    <section className="card card-alert">
      <div className="title-row">
        <h2><Icon name="alert" /> Long pending payments</h2>
        <strong className="amount">{formatMoney(total)}</strong>
      </div>
      <p className="muted">{fees.length} {fees.length === 1 ? "fee is" : "fees are"} {days} days late or more. The oldest is first.</p>
      <SuccessBox message={success} />
      <ErrorBox message={error} />
      <ul className="list list-scroll">{fees.map(showFee)}</ul>
    </section>
  );
}
