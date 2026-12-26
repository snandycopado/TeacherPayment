// The frame around every page after login: top bar and menu.
// On a phone the menu is at the bottom, like an Android app.
// On a computer the same menu moves to the left side (see styles.css).

import { NavLink, Outlet } from "react-router-dom";

import { useApiData } from "../api.js";

const MENUS = {
  TEACHER: [
    { path: "/teacher", label: "Overview" },
    { path: "/teacher/students", label: "Students" },
    { path: "/teacher/pending", label: "Pending" },
    { path: "/teacher/payments", label: "Payments" },
    { path: "/teacher/settings", label: "Settings" },
  ],
  STUDENT: [
    { path: "/student", label: "My fees" },
    { path: "/student/receipts", label: "Receipts" },
    { path: "/student/classes", label: "Classes" },
  ],
  ADMIN: [{ path: "/admin", label: "Teachers" }],
};

function countUnread(notifications) {
  let count = 0;
  for (const notification of notifications || []) {
    if (notification.read_at === null) {
      count = count + 1;
    }
  }
  return count;
}

export default function Layout({ user, onLogout }) {
  const notifications = useApiData("/api/notifications");
  const unreadCount = countUnread(notifications.data);

  function showMenuItem(item) {
    // "end" marks /teacher as selected only on exactly that page.
    return (
      <NavLink key={item.path} to={item.path} end>
        {item.label}
      </NavLink>
    );
  }

  return (
    <div className="app">
      <header className="top-bar">
        <span className="brand">Tuition Fees</span>
        <span className="top-user">{user.full_name}</span>
        {user.role !== "ADMIN" && (
          <NavLink to="/notifications" className="top-link">
            Alerts{unreadCount > 0 && <span className="count">{unreadCount}</span>}
          </NavLink>
        )}
        <button type="button" className="top-link" onClick={onLogout}>Log out</button>
      </header>

      <nav className="menu" aria-label="Main menu">{MENUS[user.role].map(showMenuItem)}</nav>

      {/* Outlet is the place where React Router puts the current page. */}
      <main className="page">
        <Outlet context={{ user, notifications }} />
      </main>
    </div>
  );
}
