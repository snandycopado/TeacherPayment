import { useState } from "react";
import { Link } from "react-router-dom";

import { callApi } from "../api.js";
import { ErrorBox, Field } from "../components/Common.jsx";

export default function LoginPage({ onLoggedIn }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault(); // stop the browser from reloading the page
    setIsSaving(true);
    try {
      const answer = await callApi("POST", "/api/auth/login", { email, password });
      await onLoggedIn(answer);
    } catch (problem) {
      setError(problem.message);
      setIsSaving(false);
    }
  }

  return (
    <main className="start-page">
      <h1>Tuition Fees</h1>
      <p className="muted">Pay and collect monthly class fees in one place.</p>
      <form className="card" onSubmit={handleSubmit}>
        <ErrorBox message={error} />
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" required />
        <Field label="Password" type="password" value={password} onChange={setPassword}
          autoComplete="current-password" required />
        <button className="button" disabled={isSaving}>{isSaving ? "Logging in…" : "Log in"}</button>
      </form>
      <div className="start-links">
        <Link to="/join">I am a student. Join with a code</Link>
        <Link to="/register-teacher">I am a teacher. Create an account</Link>
      </div>
    </main>
  );
}
