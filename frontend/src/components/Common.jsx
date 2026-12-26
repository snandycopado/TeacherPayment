// Small building blocks that many pages use.

import { useEffect, useRef } from "react";

import Icon from "./Icon.jsx";

// A label with an input under it. "...inputSettings" passes every other
// setting (type, required, minLength and so on) to the <input>.
export function Field({ label, hint, value, onChange, ...inputSettings }) {
  function handleChange(event) {
    onChange(event.target.value);
  }

  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} onChange={handleChange} {...inputSettings} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function PhoneField({ value, onChange, label = "Phone number" }) {
  return (
    <Field
      label={label}
      type="tel"
      value={value}
      onChange={onChange}
      pattern="\+?[0-9]{10,15}"
      title="10 to 15 digits, without spaces"
      autoComplete="tel"
      required
    />
  );
}

export function ErrorBox({ message }) {
  if (!message) {
    return null; // null means: draw nothing
  }
  return <p className="box box-error" role="alert">{message}</p>;
}

export function SuccessBox({ message }) {
  if (!message) {
    return null;
  }
  return <p className="box box-success" role="status">{message}</p>;
}

// Show this until the data of a page has arrived.
export function LoadingOrError({ error }) {
  if (error) {
    return <ErrorBox message={error} />;
  }
  return <p className="muted">Loading…</p>;
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

const BADGE_COLOURS = {
  ACTIVE: "good", APPROVED: "good", PENDING: "wait", BLOCKED: "bad",
  REJECTED: "bad", SUSPENDED: "bad", OVERDUE: "bad", TEST: "wait",
};

export function Badge({ status, text }) {
  return <span className={"badge badge-" + BADGE_COLOURS[status]}>{text}</span>;
}

// colour: blue, green, orange, red or violet (see styles.css).
export function StatTile({ label, value, note, colour, icon }) {
  return (
    <div className={"stat stat-" + colour}>
      <span className="stat-label"><Icon name={icon} />{label}</span>
      <strong className="stat-value">{value}</strong>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

// A window on top of the page. The browser's own <dialog> closes with the
// Esc key and keeps the keyboard inside the window.
export function Dialog({ title, onClose, children }) {
  const dialogRef = useRef(null);

  useEffect(function openDialog() {
    if (dialogRef.current.open === false) {
      dialogRef.current.showModal();
    }
  }, []);

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-label={title}>
      <header className="dialog-header">
        <h2>{title}</h2>
        <button type="button" className="button-plain" onClick={onClose}>Close</button>
      </header>
      {children}
    </dialog>
  );
}
