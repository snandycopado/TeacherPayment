// For your own team: approve teachers and set the commission.

import { useEffect, useState } from "react";

import { callApi, useApiData } from "../api.js";
import {
  Badge, Dialog, EmptyState, ErrorBox, Field, LoadingOrError, StatTile, SuccessBox,
} from "../components/Common.jsx";
import { formatDate, formatMoney } from "../format.js";

const STATUS_TEXT = {
  PENDING: "Waiting for approval", APPROVED: "Approved", REJECTED: "Rejected", SUSPENDED: "Suspended",
};

function CommissionDialog({ teacher, onSaved, onClose }) {
  const [percent, setPercent] = useState(
    teacher.commission_percent === null ? "" : teacher.commission_percent
  );
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    try {
      await callApi("PUT", "/api/admin/teachers/" + teacher.teacher_id + "/commission", {
        commission_percent: percent === "" ? null : percent,
      });
      onSaved("Commission saved for " + teacher.full_name + ".");
    } catch (problem) {
      setError(problem.message);
    }
  }

  return (
    <Dialog title={"Commission: " + teacher.full_name} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <ErrorBox message={error} />
        <Field label="Commission (%)" type="number" min="0" max="100" step="0.01" value={percent}
          onChange={setPercent} hint="Leave it empty to use the normal commission. Only new payments change." />
        <button className="button">Save</button>
      </form>
    </Dialog>
  );
}

export default function AdminTeachers() {
  const summary = useApiData("/api/admin/summary");
  const teachers = useApiData("/api/admin/teachers");
  const [normalPercent, setNormalPercent] = useState("");
  const [commissionTeacher, setCommissionTeacher] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(
    function fillPercentWhenDataArrives() {
      if (summary.data !== null) {
        setNormalPercent(summary.data.default_commission_percent);
      }
    },
    [summary.data]
  );

  function closeDialog() {
    setCommissionTeacher(null);
  }

  function handleSaved(message) {
    closeDialog();
    setError("");
    setSuccess(message);
    summary.reload();
    teachers.reload();
  }

  async function changeStatus(teacher, status) {
    try {
      await callApi("POST", "/api/admin/teachers/" + teacher.teacher_id + "/status", { status });
      handleSaved(teacher.full_name + ": " + STATUS_TEXT[status].toLowerCase() + ".");
    } catch (problem) {
      setError(problem.message);
    }
  }

  async function handleNormalPercentSubmit(event) {
    event.preventDefault();
    try {
      await callApi("PUT", "/api/admin/settings", { default_commission_percent: normalPercent });
      handleSaved("Normal commission saved.");
    } catch (problem) {
      setError(problem.message);
    }
  }

  function showTeacher(teacher) {
    function handleApprove() {
      changeStatus(teacher, "APPROVED");
    }
    function handleReject() {
      changeStatus(teacher, "REJECTED");
    }
    function handleSuspend() {
      changeStatus(teacher, "SUSPENDED");
    }
    function handleCommission() {
      setCommissionTeacher(teacher);
    }

    const status = teacher.approval_status;
    return (
      <li key={teacher.teacher_id} className="row row-wrap">
        <div className="row-main">
          <strong>{teacher.full_name}</strong>
          <p>{teacher.institute_name}{teacher.subject && ", " + teacher.subject}</p>
          <small>{teacher.email}, {teacher.phone}<br />Registered {formatDate(teacher.created_at)}</small>
          <br /><Badge status={status} text={STATUS_TEXT[status]} />
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(teacher.total_commission)}</strong>
          <small>
            commission earned<br />{teacher.active_students} students<br />
            {teacher.commission_percent !== null && "Special rate " + teacher.commission_percent + "%"}
          </small>
        </div>
        <div className="row-actions">
          {status !== "APPROVED" && <button onClick={handleApprove}>Approve</button>}
          {status === "PENDING" && <button className="text-danger" onClick={handleReject}>Reject</button>}
          {status === "APPROVED" && <button onClick={handleCommission}>Commission</button>}
          {status === "APPROVED" && <button className="text-danger" onClick={handleSuspend}>Suspend</button>}
        </div>
      </li>
    );
  }

  if (summary.data === null || teachers.data === null) {
    return <LoadingOrError error={summary.error || teachers.error} />;
  }
  return (
    <>
      <h1>Teachers</h1>
      <SuccessBox message={success} />
      <ErrorBox message={error} />
      <div className="stats">
        <StatTile colour="green" icon="money" label="Commission this month" value={formatMoney(summary.data.commission_this_month)}
          note={"from " + formatMoney(summary.data.collected_this_month) + " collected"} />
        <StatTile colour="orange" icon="clock" label="Waiting for approval" value={summary.data.waiting_teachers} />
        <StatTile colour="violet" icon="check" label="Approved teachers" value={summary.data.approved_teachers} />
        <StatTile colour="blue" icon="students" label="Active students" value={summary.data.active_students} />
      </div>
      {teachers.data.length === 0 && (
        <EmptyState title="No teachers yet">New teachers appear here after they register.</EmptyState>
      )}
      <ul className="list">{teachers.data.map(showTeacher)}</ul>
      <form className="card" onSubmit={handleNormalPercentSubmit}>
        <h2>Normal commission</h2>
        <Field label="Commission (%)" type="number" min="0" max="100" step="0.01" value={normalPercent}
          onChange={setNormalPercent} hint="Taken from the teacher's share of each new payment" required />
        <button className="button">Save</button>
      </form>
      {commissionTeacher !== null && (
        <CommissionDialog teacher={commissionTeacher} onSaved={handleSaved} onClose={closeDialog} />
      )}
    </>
  );
}
