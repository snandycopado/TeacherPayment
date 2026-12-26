// All calls to the Python backend go through this file.

import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "";
const TOKEN_NAME = "tuition_token";

// ------------------------------------------------------------ login token
// The token proves who is logged in. We send it with every call.

export function saveToken(token) {
  localStorage.setItem(TOKEN_NAME, token);
}

export function removeToken() {
  localStorage.removeItem(TOKEN_NAME);
}

export function hasToken() {
  return localStorage.getItem(TOKEN_NAME) !== null;
}

// ------------------------------------------------------------- error text

function getErrorMessage(answer) {
  // Our own errors are text. FastAPI input errors are a list.
  if (answer && typeof answer.detail === "string") {
    return answer.detail;
  }
  if (answer && Array.isArray(answer.detail)) {
    const firstError = answer.detail[0];
    const fieldName = String(firstError.loc[firstError.loc.length - 1]);
    return "Please check the field: " + fieldName.replaceAll("_", " ");
  }
  return "The server is not answering. Please try again.";
}

// ------------------------------------------------------------ one API call
// Example: await callApi("POST", "/api/auth/login", { email, password })

export async function callApi(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (hasToken()) {
    headers.Authorization = "Bearer " + localStorage.getItem(TOKEN_NAME);
  }

  let response;
  try {
    response = await fetch(API_URL + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach the server. Check your internet connection.");
  }

  let answer = null;
  try {
    answer = await response.json();
  } catch {
    // The answer was not JSON. getErrorMessage handles null.
  }

  if (response.status === 401 && hasToken()) {
    // The login has expired. Start again from the login page.
    removeToken();
    window.location.assign("/login");
  }
  if (response.ok === false) {
    throw new Error(getErrorMessage(answer));
  }
  return answer;
}

// ------------------------------------------- load data when a page opens
// A function whose name starts with "use" is a React hook. It can remember
// values. When we call a "set..." function, React draws the page again.
//
// Example: const students = useApiData("/api/teacher/students");
//          students.data, students.error, students.reload()

export function useApiData(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  async function reload() {
    try {
      setData(await callApi("GET", path));
      setError("");
    } catch (problem) {
      setError(problem.message);
    }
  }

  // useEffect runs after the page is drawn. [path] means: run it the first
  // time, and again only when "path" changes.
  useEffect(
    function loadWhenPageOpens() {
      reload();
    },
    [path]
  );

  return { data, error, reload };
}
