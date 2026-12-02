import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import DueDate from "../../components/DueDate";

const STATUS_LABELS = {
  sent: "Sent",
  in_progress: "In progress",
  in_review: "In review",
  completed: "Completed",
  canceled: "Canceled",
};

function answeredCount(request) {
  return (request.items || []).filter(
    (item) => item.status === "submitted" || item.status === "approved",
  ).length;
}

export default function MyRequests() {
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    apiFetch("/client/requests")
      .then(setRequests)
      .catch((err) => setError(err.message || "Could not load requests"))
      .finally(() => setLoaded(true));
  }, []);

  return (
    <section>
      <header className="page-header">
        <h1>My requests</h1>
        <p className="muted">Document checklists sent to you.</p>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="panel">
        {!loaded ? (
          <p className="empty">Loading requests…</p>
        ) : requests.length === 0 ? (
          <p className="empty">No requests yet. They appear here after your firm sends one.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Request</th>
                <th>Status</th>
                <th>Due</th>
                <th>Answered</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id}>
                  <td>{request.title}</td>
                  <td>{STATUS_LABELS[request.status] || request.status}</td>
                  <td>
                    <DueDate dueAt={request.due_at} status={request.status} />
                  </td>
                  <td>
                    {answeredCount(request)} of {request.items?.length ?? 0}
                  </td>
                  <td>
                    <div className="row-actions">
                      <Link className="btn btn-small" to={`/client/requests/${request.id}`}>
                        Open
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
