import { useState } from "react";
import { Link } from "react-router-dom";

import { callApi } from "../api.js";
import { ErrorBox, Field, PhoneField } from "../components/Common.jsx";

export default function RegisterTeacher({ onLoggedIn }) {
  const [fullName, setFullName] = useState("");
  const [instituteName, setInstituteName] = useState("");
  const [subject, setSubject] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    try {
      const answer = await callApi("POST", "/api/auth/register-teacher", {
        full_name: fullName,
        institute_name: instituteName,
        subject: subject,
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

  return (
    <main className="start-page">
      <h1>Teacher account</h1>
      <p className="muted">Our team checks each new account before it can collect fees.</p>
      <form className="card" onSubmit={handleSubmit}>
        <ErrorBox message={error} />
        <Field label="Your name" value={fullName} onChange={setFullName} minLength={2} maxLength={120}
          autoComplete="name" required />
        <Field label="Class or institute name" value={instituteName} onChange={setInstituteName}
          minLength={2} maxLength={150} hint="Students will see this name" required />
        <Field label="Subject (optional)" value={subject} onChange={setSubject} maxLength={150} />
        <PhoneField value={phone} onChange={setPhone} />
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" required />
        <Field label="Password" type="password" value={password} onChange={setPassword} minLength={8}
          hint="At least 8 characters" autoComplete="new-password" required />
        <button className="button" disabled={isSaving}>{isSaving ? "Creating…" : "Create account"}</button>
      </form>
      <div className="start-links"><Link to="/login">I already have an account</Link></div>
    </main>
  );
}
