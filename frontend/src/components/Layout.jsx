// The frame around every page after login: top bar and menu.
// On a phone the menu is at the bottom, like an Android app.
// On a computer the same menu moves to the left side (see styles.css).

import { NavLink, Outlet } from "react-router-dom";

import { useApiData } from "../api.js";
import Icon from "./Icon.jsx";

const MENUS = {
  TEACHER: [
    { path: "/teacher", label: "Overview", icon: "home" },
    { path: "/teacher/students", label: "Students", icon: "students" },
    { path: "/teacher/pending", label: "Pending", icon: "clock" },
    { path: "/teacher/payments", label: "Payments", icon: "money" },
    { path: "/teacher/settings", label: "Settings", icon: "settings" },
  ],
  STUDENT: [
    { path: "/student", label: "My fees", icon: "money" },
    { path: "/student/receipts", label: "Receipts", icon: "receipt" },
    { path: "/student/classes", label: "Classes", icon: "book" },
  ],
  ADMIN: [{ path: "/admin", label: "Teachers", icon: "students" }],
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
        <Icon name={item.icon} />{item.label}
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
