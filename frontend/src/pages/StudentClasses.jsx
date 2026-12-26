// The classes of the student, and a form to join one more teacher.

import { useState } from "react";
import { useSearchParams } from "react-router-dom";

import { callApi, useApiData } from "../api.js";
import { Badge, ErrorBox, Field, LoadingOrError, SuccessBox } from "../components/Common.jsx";
import { formatMoney } from "../format.js";

export default function StudentClasses() {
  const classes = useApiData("/api/student/classes");
  const [searchParams] = useSearchParams();
  const [code, setCode] = useState(searchParams.get("code") || "");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const answer = await callApi("POST", "/api/student/classes", { code });
      setSuccess(answer.message);
      setCode("");
      classes.reload();
    } catch (problem) {
      setError(problem.message);
    }
  }

  function showClass(item) {
    return (
      <li key={item.student_id} className="row">
        <div className="row-main">
          <strong>{item.institute_name}</strong>
          <p>{item.teacher_name}{item.subject && ", " + item.subject}</p>
          {item.status === "BLOCKED" && <Badge status="BLOCKED" text="Blocked by teacher" />}
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(item.monthly_fee)}</strong>
          <small>due on day {item.fee_due_day}</small>
        </div>
      </li>
    );
  }

  if (classes.data === null) {
    return <LoadingOrError error={classes.error} />;
  }
  return (
    <>
      <h1>My classes</h1>
      <ul className="list">{classes.data.map(showClass)}</ul>
      <h2>Join another class</h2>
      <form className="card" onSubmit={handleSubmit}>
        <SuccessBox message={success} />
        <ErrorBox message={error} />
        <Field label="Class code" value={code} onChange={setCode} minLength={4} maxLength={20}
          hint="Ask your teacher for the code" required />
        <button className="button">Join class</button>
      </form>
    </>
  );
}
