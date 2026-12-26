import { useEffect } from "react";
import { useOutletContext } from "react-router-dom";

import { callApi } from "../api.js";
import { EmptyState, LoadingOrError } from "../components/Common.jsx";
import { formatDateTime } from "../format.js";

export default function Notifications() {
  // Layout.jsx already loaded the notifications, so we share them.
  const { notifications } = useOutletContext();

  async function showAndMarkAsRead() {
    try {
      // Load first, so new messages still look new while you read them.
      await notifications.reload();
      await callApi("POST", "/api/notifications/read");
    } catch {
      // Not important: they will be marked the next time.
    }
  }

  useEffect(function whenPageOpensAndCloses() {
    showAndMarkAsRead();
    // React runs the returned function when the user leaves this page.
    return function updateTheCounter() {
      notifications.reload();
    };
  }, []);

  function showNotification(item) {
    return (
      <li key={item.notification_id} className={item.read_at === null ? "row row-new" : "row"}>
        <div className="row-main">
          <strong>{item.title}</strong>
          <p>{item.message}</p>
          <small>{formatDateTime(item.created_at)}</small>
        </div>
      </li>
    );
  }

  if (notifications.data === null) {
    return <LoadingOrError error={notifications.error} />;
  }
  return (
    <>
      <h1>Alerts</h1>
      {notifications.data.length === 0 && (
        <EmptyState title="No alerts yet">Reminders and payment confirmations appear here.</EmptyState>
      )}
      <ul className="list">{notifications.data.map(showNotification)}</ul>
    </>
  );
}
