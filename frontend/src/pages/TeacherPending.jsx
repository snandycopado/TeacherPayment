// List of unpaid fees. The teacher selects some and sends a reminder.

import { useState } from "react";
import { useOutletContext } from "react-router-dom";

import { callApi, useApiData } from "../api.js";
import {
  Badge, Dialog, EmptyState, ErrorBox, Field, LoadingOrError, SuccessBox,
} from "../components/Common.jsx";
import { formatDate, formatMoney, formatMonth, makeWhatsAppLink } from "../format.js";

function CancelDialog({ fee, onConfirm, onClose }) {
  return (
    <Dialog title="Cancel this fee?" onClose={onClose}>
      <p>{fee.student_name} will not have to pay {formatMoney(fee.amount)} for{" "}
        {formatMonth(fee.period_month)}. You cannot undo this.</p>
      <button className="button button-danger" onClick={onConfirm}>Cancel fee</button>
    </Dialog>
  );
}

export default function TeacherPending() {
  const { user } = useOutletContext();
  const fees = useApiData("/api/teacher/pending-fees");
  const [selectedIds, setSelectedIds] = useState([]);
  const [message, setMessage] = useState("");
  const [cancelFee, setCancelFee] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function selectAll() {
    const ids = [];
    for (const fee of fees.data) {
      ids.push(fee.fee_due_id);
    }
    setSelectedIds(ids);
  }

  function selectNone() {
    setSelectedIds([]);
  }

  function closeCancelDialog() {
    setCancelFee(null);
  }

  async function handleSend(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const answer = await callApi("POST", "/api/teacher/reminders", {
        fee_due_ids: selectedIds,
        message: message,
      });
      let result = "Reminders sent: " + answer.sent + ".";
      if (answer.not_registered > 0) {
        result = result + " " + answer.not_registered +
          " will be seen only after the student registers, so use WhatsApp for those.";
      }
      setSuccess(result);
      setSelectedIds([]);
      setMessage("");
    } catch (problem) {
      setError(problem.message);
    }
  }

  async function handleCancelConfirmed() {
    setError("");
    setSuccess("");
    try {
      await callApi("POST", "/api/teacher/fees/" + cancelFee.fee_due_id + "/cancel");
      setSuccess("Fee cancelled.");
      selectNone();
    } catch (problem) {
      setError(problem.message);
    }
    closeCancelDialog();
    fees.reload();
  }

  function showFee(fee) {
    const isSelected = selectedIds.includes(fee.fee_due_id);

    function handleSelect() {
      if (isSelected) {
        const others = [];
        for (const id of selectedIds) {
          if (id !== fee.fee_due_id) {
            others.push(id);
          }
        }
        setSelectedIds(others);
      } else {
        // [...list, item] makes a new list. React needs a NEW list to
        // notice that something changed.
        setSelectedIds([...selectedIds, fee.fee_due_id]);
      }
    }

    function handleCancel() {
      setCancelFee(fee);
    }

    const whatsAppLink = makeWhatsAppLink(
      fee.phone,
      "Hello " + fee.student_name + ", your fee of " + formatMoney(fee.amount) + " for " +
        formatMonth(fee.period_month) + " is pending. Due date: " + formatDate(fee.due_date) +
        ". - " + user.full_name
    );

    return (
      <li key={fee.fee_due_id} className="row row-wrap">
        <label className="row-main row-check">
          <input type="checkbox" checked={isSelected} onChange={handleSelect} />
          <span>
            <strong>{fee.student_name}</strong>
            <p>{formatMonth(fee.period_month)}{fee.class_name && ", " + fee.class_name}</p>
            <small>
              Due {formatDate(fee.due_date)}{" "}
              {fee.is_overdue && <Badge status="OVERDUE" text="Overdue" />}
              {fee.has_login === false && " Not registered yet, so use WhatsApp"}
            </small>
          </span>
        </label>
        <div className="row-side"><strong className="amount">{formatMoney(fee.amount)}</strong></div>
        <div className="row-actions">
          <a href={whatsAppLink} target="_blank" rel="noreferrer">Remind on WhatsApp</a>
          <button className="text-danger" onClick={handleCancel}>Cancel fee</button>
        </div>
      </li>
    );
  }

  if (fees.data === null) {
    return <LoadingOrError error={fees.error} />;
  }
  return (
    <>
      <h1>Pending payments</h1>
      <SuccessBox message={success} />
      <ErrorBox message={error || fees.error} />

      {fees.data.length === 0 ? (
        <EmptyState title="Everybody has paid">New monthly fees appear here automatically.</EmptyState>
      ) : (
        <form className="card" onSubmit={handleSend}>
          <Field label="Extra message (optional)" value={message} onChange={setMessage} maxLength={500}
            hint="The amount, month and due date are added automatically" />
          <div className="button-row">
            <button className="button" disabled={selectedIds.length === 0}>
              Send reminder ({selectedIds.length})
            </button>
            <button type="button" className="button button-light" onClick={selectAll}>Select all</button>
            <button type="button" className="button button-light" onClick={selectNone}>Select none</button>
          </div>
        </form>
      )}

      <ul className="list">{fees.data.map(showFee)}</ul>
      {cancelFee !== null && (
        <CancelDialog fee={cancelFee} onConfirm={handleCancelConfirmed} onClose={closeCancelDialog} />
      )}
    </>
  );
}
