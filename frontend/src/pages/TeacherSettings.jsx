// The class code to share, and the usual fee for new students.

import { useEffect, useState } from "react";

import { callApi, useApiData } from "../api.js";
import { ErrorBox, Field, LoadingOrError, SuccessBox } from "../components/Common.jsx";
import { makeJoinLink } from "../format.js";

export default function TeacherSettings() {
  const profile = useApiData("/api/teacher/profile");
  const [instituteName, setInstituteName] = useState("");
  const [subject, setSubject] = useState("");
  const [monthlyFee, setMonthlyFee] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [copyText, setCopyText] = useState("Copy link");

  useEffect(
    function fillFormWhenDataArrives() {
      if (profile.data !== null) {
        setInstituteName(profile.data.institute_name);
        setSubject(profile.data.subject);
        setMonthlyFee(profile.data.default_monthly_fee);
        setDueDay(profile.data.default_due_day);
      }
    },
    [profile.data]
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(makeJoinLink(profile.data.join_code));
      setCopyText("Copied");
    } catch {
      setCopyText("Select the link and copy it");
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      const answer = await callApi("PUT", "/api/teacher/profile", {
        institute_name: instituteName,
        subject: subject,
        default_monthly_fee: monthlyFee,
        default_due_day: dueDay,
      });
      setSuccess(answer.message);
    } catch (problem) {
      setError(problem.message);
    }
  }

  if (profile.data === null) {
    return <LoadingOrError error={profile.error} />;
  }
  return (
    <>
      <h1>Settings</h1>
      <section className="card">
        <h2>Let students register themselves</h2>
        <p className="muted">Share this code or link with your class.</p>
        <p className="join-code">{profile.data.join_code}</p>
        <p className="join-link">{makeJoinLink(profile.data.join_code)}</p>
        <button className="button button-light" onClick={handleCopy}>{copyText}</button>
      </section>

      <form className="card" onSubmit={handleSubmit}>
        <h2>Class details</h2>
        <SuccessBox message={success} />
        <ErrorBox message={error} />
        <Field label="Class or institute name" value={instituteName} onChange={setInstituteName}
          minLength={2} maxLength={150} required />
        <Field label="Subject (optional)" value={subject} onChange={setSubject} maxLength={150} />
        <Field label="Usual monthly fee (₹)" type="number" min="0" max="1000000" step="0.01"
          value={monthlyFee} onChange={setMonthlyFee} required
          hint="For students who register from now on. Change existing students on the Students page." />
        <Field label="Usual due day" type="number" min="1" max="28" value={dueDay} onChange={setDueDay}
          hint="From 1 to 28" required />
        <button className="button">Save</button>
      </form>
    </>
  );
}
