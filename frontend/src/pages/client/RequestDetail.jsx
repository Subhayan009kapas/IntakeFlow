import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiFetch } from "../../api/client";
import DueDate from "../../components/DueDate";
import FilePreview from "../../components/FilePreview";

const STATUS_LABELS = {
  sent: "Sent",
  in_progress: "In progress",
  in_review: "In review",
  completed: "Completed",
  canceled: "Canceled",
  pending: "Pending",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
};

function canAnswer(item) {
  return item.status === "pending" || item.status === "rejected";
}

function TextAnswer({ item, onSaved, closed }) {
  const [value, setValue] = useState(item.text_value || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const updated = await apiFetch(`/client/request-items/${item.id}/text`, {
        method: "PUT",
        body: JSON.stringify({ text_value: value }),
      });
      onSaved(updated);
    } catch (err) {
      setError(err.message || "Could not save answer");
    } finally {
      setSaving(false);
    }
  }

  if (closed || !canAnswer(item)) {
    return <p>{item.text_value || "—"}</p>;
  }

  return (
    <form className="answer-box" onSubmit={handleSubmit}>
      <label className="field" htmlFor={`text-${item.id}`}>
        Your answer
        <textarea
          id={`text-${item.id}`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
        />
      </label>
      <button className="btn" type="submit" disabled={saving}>
        {saving ? "Saving..." : "Submit"}
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function FileAnswer({ item, requestId, onSaved, closed }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) return;
    setError("");
    setSaving(true);
    try {
      const body = new FormData();
      body.append("upload", file);
      await apiFetch(`/client/request-items/${item.id}/upload`, { method: "POST", body });
      const updated = await apiFetch(`/client/requests/${requestId}`);
      setFile(null);
      onSaved(updated);
    } catch (err) {
      setError(err.message || "Could not upload file");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {(item.files || []).length > 0 && (
        <ul className="file-list">
          {item.files.map((fileRow) => (
            <li key={fileRow.id}>
              <FilePreview file={fileRow} />
            </li>
          ))}
        </ul>
      )}
      {canAnswer(item) && !closed && (
        <form className="answer-box" onSubmit={handleSubmit}>
          <label className="field" htmlFor={`file-${item.id}`}>
            Upload a file
            <input
              id={`file-${item.id}`}
              type="file"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
              required
            />
          </label>
          <button className="btn" type="submit" disabled={saving || !file}>
            {saving ? "Uploading..." : "Upload"}
          </button>
        </form>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function RequestDetail() {
  const { requestId } = useParams();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch(`/client/requests/${requestId}`)
      .then(setRequest)
      .catch((err) => setError(err.message || "Could not load request"));
  }, [requestId]);

  const items = [...(request?.items || [])].sort((a, b) => a.sort_order - b.sort_order);

  return (
    <section>
      <header className="page-header">
        <p className="muted">
          <Link className="text-link" to="/client">
            My requests
          </Link>
        </p>
        <h1>{request ? request.title : "Request"}</h1>
        {request && (
          <p className="muted request-meta">
            <span>{STATUS_LABELS[request.status] || request.status}</span>
            {request.due_at && (
              <span>
                Due <DueDate dueAt={request.due_at} status={request.status} />
              </span>
            )}
          </p>
        )}
        {request?.status === "canceled" && (
          <p className="notice">This request was canceled. Answers are closed.</p>
        )}
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!request && !error && <p className="empty">Loading request…</p>}
      <div className="document-list">
        {items.map((item) => (
          <article className="panel document-card" key={item.id}>
            <div className="document-head">
              <div>
                <h2>{item.title}</h2>
                <p className="muted">
                  {item.item_type === "file" ? "File upload" : "Text answer"}
                  {item.required ? " · Required" : " · Optional"}
                </p>
                {item.instructions && <p>{item.instructions}</p>}
                {item.status === "rejected" && item.reviewer_comment && (
                  <p className="comment">Needs a change: {item.reviewer_comment}</p>
                )}
              </div>
              <span className={item.status === "rejected" ? "status-pill inactive" : "status-pill"}>
                {STATUS_LABELS[item.status] || item.status}
              </span>
            </div>
            {item.item_type === "text" ? (
              <TextAnswer
                item={item}
                onSaved={setRequest}
                closed={request.status === "canceled" || request.status === "completed"}
              />
            ) : (
              <FileAnswer
                item={item}
                requestId={requestId}
                onSaved={setRequest}
                closed={request.status === "canceled" || request.status === "completed"}
              />
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
