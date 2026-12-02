import { useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import DueDate from "../../components/DueDate";

const emptyCounts = { open: 0, in_review: 0, sent: 0, completed: 0 };

const STATUS_LABELS = {
  draft: "Draft",
  sent: "Sent",
  in_progress: "In progress",
  in_review: "In review",
  completed: "Completed",
  canceled: "Canceled",
};

export default function Dashboard() {
  const [requests, setRequests] = useState([]);
  const [counts, setCounts] = useState(emptyCounts);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([apiFetch("/requests/summary"), apiFetch("/requests?limit=8")])
      .then(([summary, page]) => {
        setCounts(summary);
        setRequests(page.items);
      })
      .catch((err) => setError(err.message || "Could not load requests"));
  }, []);

  return (
    <section>
      <header className="page-header">
        <h1>Open requests</h1>
        <p className="muted">Counts include every request. The table shows the latest ones.</p>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="stat-grid">
        <article className="stat-card">
          <span>Open</span>
          <strong>{counts.open}</strong>
        </article>
        <article className="stat-card">
          <span>In review</span>
          <strong>{counts.in_review}</strong>
        </article>
        <article className="stat-card">
          <span>Sent</span>
          <strong>{counts.sent}</strong>
        </article>
        <article className="stat-card">
          <span>Completed</span>
          <strong>{counts.completed}</strong>
        </article>
      </div>
      <div className="panel">
        {requests.length === 0 ? (
          <p className="empty">No requests yet. Create one from a template.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Request</th>
                <th>Client</th>
                <th>Status</th>
                <th>Due</th>
                <th>Items</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((item) => (
                <tr key={item.id}>
                  <td>{item.title}</td>
                  <td>
                    {item.client_name || "Client"}
                    {item.client_email && <span className="cell-sub">{item.client_email}</span>}
                  </td>
                  <td>{STATUS_LABELS[item.status] || item.status}</td>
                  <td>
                    <DueDate dueAt={item.due_at} status={item.status} remindedAt={item.reminded_at} />
                  </td>
                  <td>{item.item_count ?? item.items?.length ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
