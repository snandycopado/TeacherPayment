// Decides which page to show for each address, and for each kind of user.

import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";

import { callApi, hasToken, removeToken, saveToken } from "./api.js";
import { ErrorBox } from "./components/Common.jsx";
import Layout from "./components/Layout.jsx";
import AdminTeachers from "./pages/AdminTeachers.jsx";
import JoinPage from "./pages/JoinPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import Notifications from "./pages/Notifications.jsx";
import RegisterTeacher from "./pages/RegisterTeacher.jsx";
import StudentClasses from "./pages/StudentClasses.jsx";
import StudentFees from "./pages/StudentFees.jsx";
import StudentReceipts from "./pages/StudentReceipts.jsx";
import TeacherOverview from "./pages/TeacherOverview.jsx";
import TeacherPayments from "./pages/TeacherPayments.jsx";
import TeacherPending from "./pages/TeacherPending.jsx";
import TeacherSettings from "./pages/TeacherSettings.jsx";
import TeacherStudents from "./pages/TeacherStudents.jsx";
import WaitingForApproval from "./pages/WaitingForApproval.jsx";

const HOME_PAGES = { ADMIN: "/admin", TEACHER: "/teacher", STUDENT: "/student" };

export default function App() {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  async function loadUser() {
    if (hasToken()) {
      try {
        setUser(await callApi("GET", "/api/auth/me"));
        setError("");
      } catch (problem) {
        setError(problem.message);
      }
    }
    setIsLoading(false);
  }

  useEffect(function loadUserAtStart() {
    loadUser();
  }, []);

  // The login page and both registration pages call this.
  async function handleLoggedIn(answer) {
    saveToken(answer.token);
    await loadUser();
    navigate(HOME_PAGES[answer.role]);
  }

  async function handleLogout() {
    try {
      await callApi("POST", "/api/auth/logout");
    } catch {
      // Even without internet we still log out on this device.
    }
    removeToken();
    setUser(null);
    navigate("/login");
  }

  if (isLoading) {
    return <p className="center muted">Loading…</p>;
  }

  // Hiding pages here is only for comfort. The real security check is in
  // the backend, which checks the role again on every call.
  if (user === null) {
    return (
      <>
        <ErrorBox message={error} />
        <Routes>
          <Route path="/login" element={<LoginPage onLoggedIn={handleLoggedIn} />} />
          <Route path="/register-teacher" element={<RegisterTeacher onLoggedIn={handleLoggedIn} />} />
          <Route path="/join" element={<JoinPage onLoggedIn={handleLoggedIn} />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </>
    );
  }

  if (user.role === "TEACHER" && user.approval_status !== "APPROVED") {
    return (
      <WaitingForApproval user={user} onCheckAgain={loadUser} onLogout={handleLogout} />
    );
  }

  return (
    <Routes>
      <Route element={<Layout user={user} onLogout={handleLogout} />}>
        {user.role === "TEACHER" && (
          <>
            <Route path="/teacher" element={<TeacherOverview />} />
            <Route path="/teacher/students" element={<TeacherStudents />} />
            <Route path="/teacher/pending" element={<TeacherPending />} />
            <Route path="/teacher/payments" element={<TeacherPayments />} />
            <Route path="/teacher/settings" element={<TeacherSettings />} />
          </>
        )}
        {user.role === "STUDENT" && (
          <>
            <Route path="/student" element={<StudentFees />} />
            <Route path="/student/receipts" element={<StudentReceipts />} />
            <Route path="/student/classes" element={<StudentClasses />} />
            {/* A student who is already logged in opens a join link. */}
            <Route path="/join" element={<StudentClasses />} />
          </>
        )}
        {user.role === "ADMIN" && <Route path="/admin" element={<AdminTeachers />} />}
        <Route path="/notifications" element={<Notifications />} />
      </Route>
      <Route path="*" element={<Navigate to={HOME_PAGES[user.role]} replace />} />
    </Routes>
  );
}
