// The teacher adds, edits, blocks and deletes students here.

import { useState } from "react";
import { useOutletContext } from "react-router-dom";

import { callApi, useApiData } from "../api.js";
import {
  Badge, Dialog, EmptyState, ErrorBox, Field, LoadingOrError, PhoneField, SuccessBox,
} from "../components/Common.jsx";
import { formatMoney, formatMonth, makeJoinLink, makeWhatsAppLink } from "../format.js";

// Months for the "Fees start from" list: two back, this one, three ahead.
function getStartMonths() {
  const today = new Date();
  const months = [];
  for (let difference = -2; difference <= 3; difference++) {
    const month = new Date(today.getFullYear(), today.getMonth() + difference, 1);
    const monthNumber = String(month.getMonth() + 1).padStart(2, "0");
    months.push(month.getFullYear() + "-" + monthNumber + "-01");
  }
  return months;
}

// One form for both jobs. "student" is null when we add a new one.
function StudentForm({ student, profile, onSaved, onClose }) {
  const startMonths = getStartMonths();
  const isNew = student === null;
  const [fullName, setFullName] = useState(isNew ? "" : student.full_name);
  const [phone, setPhone] = useState(isNew ? "" : student.phone);
  const [email, setEmail] = useState(isNew ? "" : student.email);
  const [guardianName, setGuardianName] = useState(isNew ? "" : student.guardian_name);
  const [className, setClassName] = useState(isNew ? "" : student.class_name);
  const [monthlyFee, setMonthlyFee] = useState(isNew ? profile.default_monthly_fee : student.monthly_fee);
  const [dueDay, setDueDay] = useState(isNew ? profile.default_due_day : student.fee_due_day);
  const [startMonth, setStartMonth] = useState(startMonths[2]); // this month
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  function handleStartMonthChange(event) {
    setStartMonth(event.target.value);
  }

  function showMonthOption(month) {
    return <option key={month} value={month}>{formatMonth(month)}</option>;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    const details = {
      full_name: fullName,
      phone: phone,
      email: email,
      guardian_name: guardianName,
      class_name: className,
      monthly_fee: monthlyFee,
      fee_due_day: dueDay,
    };
    try {
      if (isNew) {
        details.billing_start_month = startMonth;
        await callApi("POST", "/api/teacher/students", details);
        onSaved(fullName + " added. Send the invite so they can log in.");
      } else {
        await callApi("PUT", "/api/teacher/students/" + student.student_id, details);
        onSaved(fullName + " saved.");
      }
    } catch (problem) {
      setError(problem.message);
      setIsSaving(false);
    }
  }

  return (
    <Dialog title={isNew ? "Add student" : "Edit student"} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <ErrorBox message={error} />
        <Field label="Student name" value={fullName} onChange={setFullName} minLength={2} maxLength={120} required />
        <PhoneField label="Phone number (WhatsApp)" value={phone} onChange={setPhone} />
        <Field label="Class (optional)" value={className} onChange={setClassName} maxLength={60} />
        <Field label="Parent or guardian (optional)" value={guardianName} onChange={setGuardianName} maxLength={120} />
        <Field label="Email (optional)" type="email" value={email} onChange={setEmail} maxLength={200} />
        <Field label="Monthly fee (₹)" type="number" min="0" max="1000000" step="0.01"
          value={monthlyFee} onChange={setMonthlyFee}
          hint={isNew ? "" : "A new fee applies to this month if unpaid, and to later months"} required />
        <Field label="Due day of the month" type="number" min="1" max="28" value={dueDay}
          onChange={setDueDay} hint="From 1 to 28" required />
        {isNew && (
          <label className="field">
            <span>Fees start from</span>
            <select value={startMonth} onChange={handleStartMonthChange}>
              {startMonths.map(showMonthOption)}
            </select>
          </label>
        )}
        <button className="button" disabled={isSaving}>{isSaving ? "Saving…" : "Save student"}</button>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ student, onConfirm, onClose }) {
  return (
    <Dialog title={"Delete " + student.full_name + "?"} onClose={onClose}>
      <p>Unpaid fees will be cancelled and this student cannot pay you any more.
        Payments already received stay in your records. You cannot undo this.</p>
      <p>To stop a student only for some time, use Block instead.</p>
      <button className="button button-danger" onClick={onConfirm}>Delete student</button>
    </Dialog>
  );
}

export default function TeacherStudents() {
  const { user } = useOutletContext();
  const students = useApiData("/api/teacher/students");
  const profile = useApiData("/api/teacher/profile");
  const [searchText, setSearchText] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);
  const [editStudent, setEditStudent] = useState(null);
  const [deleteStudent, setDeleteStudent] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function closeDialogs() {
    setShowNewForm(false);
    setEditStudent(null);
    setDeleteStudent(null);
  }

  function openNewForm() {
    setShowNewForm(true);
  }

  function handleSaved(message) {
    closeDialogs();
    setError("");
    setSuccess(message);
    students.reload();
  }

  // Block, unblock and delete work the same way: call the API, then reload.
  async function changeStudent(method, path, message) {
    try {
      await callApi(method, path);
      handleSaved(message);
    } catch (problem) {
      closeDialogs();
      setError(problem.message);
    }
  }

  function handleDeleteConfirmed() {
    changeStudent("DELETE", "/api/teacher/students/" + deleteStudent.student_id,
      deleteStudent.full_name + " deleted.");
  }

  function matchesSearch(student) {
    const text = student.full_name + " " + student.class_name + " " + student.phone;
    return text.toLowerCase().includes(searchText.trim().toLowerCase());
  }

  function showStudent(student) {
    const path = "/api/teacher/students/" + student.student_id;
    const isBlocked = student.status === "BLOCKED";

    function handleEdit() {
      setEditStudent(student);
    }
    function handleDelete() {
      setDeleteStudent(student);
    }
    function handleBlock() {
      if (isBlocked) {
        changeStudent("POST", path + "/unblock", student.full_name + " unblocked.");
      } else {
        changeStudent("POST", path + "/block", student.full_name + " blocked.");
      }
    }

    const canInvite = student.has_login === false && isBlocked === false;
    let inviteLink = "";
    if (canInvite) {
      inviteLink = makeWhatsAppLink(
        student.phone,
        "Hello " + student.full_name + ", please register to pay your fees to " +
          profile.data.institute_name + ": " + makeJoinLink(student.invite_code) + " - " + user.full_name
      );
    }

    return (
      <li key={student.student_id} className="row row-wrap">
        <div className="row-main">
          <strong>{student.full_name}</strong>
          <p>{student.class_name && student.class_name + ", "}{student.phone}</p>
          {isBlocked && <Badge status="BLOCKED" text="Blocked" />}
          {canInvite && (
            <small>Has not registered yet. Invite code <strong>{student.invite_code}</strong></small>
          )}
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(student.monthly_fee)}</strong>
          <small>due on day {student.fee_due_day}</small>
        </div>
        <div className="row-actions">
          {canInvite && <a href={inviteLink} target="_blank" rel="noreferrer">Invite on WhatsApp</a>}
          <button onClick={handleEdit}>Edit</button>
          <button onClick={handleBlock}>{isBlocked ? "Unblock" : "Block"}</button>
          <button className="text-danger" onClick={handleDelete}>Delete</button>
        </div>
      </li>
    );
  }

  if (students.data === null || profile.data === null) {
    return <LoadingOrError error={students.error || profile.error} />;
  }
  return (
    <>
      <div className="title-row">
        <h1>Students</h1>
        <button className="button button-small" onClick={openNewForm}>Add student</button>
      </div>
      <SuccessBox message={success} />
      <ErrorBox message={error || students.error} />
      {students.data.length === 0 ? (
        <EmptyState title="No students yet">
          Add a student, or share your class code <strong>{profile.data.join_code}</strong> so they can register.
        </EmptyState>
      ) : (
        <Field label="Search" type="search" value={searchText} onChange={setSearchText}
          placeholder="Name, class or phone" />
      )}
      <ul className="list">{students.data.filter(matchesSearch).map(showStudent)}</ul>

      {showNewForm && (
        <StudentForm student={null} profile={profile.data} onSaved={handleSaved} onClose={closeDialogs} />
      )}
      {editStudent !== null && (
        <StudentForm student={editStudent} profile={profile.data} onSaved={handleSaved} onClose={closeDialogs} />
      )}
      {deleteStudent !== null && (
        <DeleteDialog student={deleteStudent} onConfirm={handleDeleteConfirmed} onClose={closeDialogs} />
      )}
    </>
  );
}
