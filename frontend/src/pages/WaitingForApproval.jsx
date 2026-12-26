const MESSAGES = {
  PENDING: "Our team is checking your account. You can add students as soon as it is approved.",
  REJECTED: "Your account was not approved. Please contact our team.",
  SUSPENDED: "Your account is suspended. Please contact our team.",
};

export default function WaitingForApproval({ user, onCheckAgain, onLogout }) {
  return (
    <main className="start-page">
      <h1>{user.approval_status === "PENDING" ? "Waiting for approval" : "Account not active"}</h1>
      <div className="card">
        <p>{MESSAGES[user.approval_status]}</p>
        <button className="button" onClick={onCheckAgain}>Check again</button>
        <button className="button button-light" onClick={onLogout}>Log out</button>
      </div>
    </main>
  );
}
