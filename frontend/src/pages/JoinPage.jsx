// A new student registers here. First the code, then the basic details.

import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { callApi } from "../api.js";
import { ErrorBox, Field, PhoneField } from "../components/Common.jsx";
import { formatMoney } from "../format.js";

export default function JoinPage({ onLoggedIn }) {
  const [searchParams] = useSearchParams(); // reads ?code=... from the address
  const [code, setCode] = useState(searchParams.get("code") || "");
  const [teacher, setTeacher] = useState(null);
  const [fullName, setFullName] = useState("");
  const [className, setClassName] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function checkCode() {
    try {
      const found = await callApi("GET", "/api/auth/code/" + encodeURIComponent(code.trim()));
      setTeacher(found);
      setFullName(found.student_name || "");
      setError("");
    } catch (problem) {
      setError(problem.message);
    }
  }

  useEffect(function checkCodeFromLink() {
    if (code !== "") {
      checkCode();
    }
  }, []);

  function handleCodeSubmit(event) {
    event.preventDefault();
    checkCode();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    try {
      const answer = await callApi("POST", "/api/auth/register-student", {
        code: code,
        full_name: fullName,
        class_name: className,
        guardian_name: guardianName,
        email: email,
        phone: phone,
        password: password,
      });
      await onLoggedIn(answer);
    } catch (problem) {
      setError(problem.message);
      setIsSaving(false);
    }
  }

  if (teacher === null) {
    return (
      <main className="start-page">
        <h1>Join your class</h1>
        <p className="muted">Your teacher gives you a code or a link.</p>
        <form className="card" onSubmit={handleCodeSubmit}>
          <ErrorBox message={error} />
          <Field label="Class code" value={code} onChange={setCode} minLength={4} maxLength={20}
            autoCapitalize="characters" required />
          <button className="button">Continue</button>
        </form>
        <div className="start-links"><Link to="/login">I already have an account</Link></div>
      </main>
    );
  }

  // The teacher already typed the class and guardian of an invited student.
  const isInvited = teacher.student_name !== null;

  return (
    <main className="start-page">
      <h1>{teacher.institute_name}</h1>
      <p className="muted">
        {teacher.teacher_name}{teacher.subject && ", " + teacher.subject}
        {teacher.monthly_fee > 0 && (
          <><br />{formatMoney(teacher.monthly_fee)} each month, due on day {teacher.fee_due_day}</>
        )}
      </p>
      <form className="card" onSubmit={handleSubmit}>
        <ErrorBox message={error} />
        <Field label="Student name" value={fullName} onChange={setFullName} minLength={2} maxLength={120} required />
        {isInvited === false && (
          <>
            <Field label="Class (optional)" value={className} onChange={setClassName} maxLength={60} />
            <Field label="Parent or guardian (optional)" value={guardianName} onChange={setGuardianName}
              maxLength={120} />
          </>
        )}
        <PhoneField value={phone} onChange={setPhone} />
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" required />
        <Field label="Password" type="password" value={password} onChange={setPassword} minLength={8}
          hint="At least 8 characters" autoComplete="new-password" required />
        <button className="button" disabled={isSaving}>{isSaving ? "Registering…" : "Register"}</button>
      </form>
      <div className="start-links">
        <Link to="/login">Already registered? Log in, then open Classes to add this one</Link>
      </div>
    </main>
  );
}
