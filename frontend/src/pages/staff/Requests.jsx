import { Fragment, useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import FilePreview from "../../components/FilePreview";
import ClientSearch from "../../components/ClientSearch";
import DueDate from "../../components/DueDate";
import Pager from "../../components/Pager";
import RowMenu from "../../components/RowMenu";
import { dateInputFromDueAt, dueAtFromDateInput } from "../../lib/dueDate";

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "in_progress", label: "In progress" },
  { value: "in_review", label: "In review" },
  { value: "completed", label: "Completed" },
  { value: "canceled", label: "Canceled" },
];

const STATUS_LABELS = Object.fromEntries(
  STATUS_OPTIONS.filter((option) => option.value).map((option) => [option.value, option.label]),
);

const ITEM_LABELS = {
  pending: "Pending",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
};

function DocumentReview({ item, onReviewed, closed }) {
  const [comment, setComment] = useState("");
  const [showReject, setShowReject] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function review(action) {
    if (action === "reject" && !comment.trim()) {
      setError("Add a comment so the client knows what to fix.");
      return;
    }
    setError("");
    setBusy(action);
    try {
      const updated = await apiFetch(`/requests/items/${item.id}/review`, {
        method: "POST",
        body: JSON.stringify({
          action,
          comment: action === "reject" ? comment.trim() : null,
        }),
      });
      onReviewed(updated);
    } catch (err) {
      setError(err.message || "Could not review document");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="review-block">
      {item.item_type === "text" && <p>{item.text_value || "No answer yet."}</p>}
      {(item.files || []).length > 0 && (
        <ul className="file-list">
          {item.files.map((fileRow) => (
            <li key={fileRow.id}>
              <FilePreview file={fileRow} />
            </li>
          ))}
        </ul>
      )}
      {item.reviewer_comment && <p className="comment">Comment: {item.reviewer_comment}</p>}
      {item.status === "submitted" && !closed && (
        <div className="review-actions">
          <button
            className="btn btn-small"
            type="button"
            onClick={() => review("approve")}
            disabled={busy !== ""}
          >
            {busy === "approve" ? "Approving..." : "Approve"}
          </button>
          <button
            className="btn btn-secondary btn-small"
            type="button"
            onClick={() => setShowReject((open) => !open)}
            disabled={busy !== ""}
          >
            Reject
          </button>
        </div>
      )}
      {showReject && item.status === "submitted" && !closed && (
        <form
          className="answer-box"
          onSubmit={(event) => {
            event.preventDefault();
            review("reject");
          }}
        >
          <label className="field" htmlFor={`reject-${item.id}`}>
            What should the client change?
            <textarea
              id={`reject-${item.id}`}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              required
            />
          </label>
          <button className="btn btn-danger" type="submit" disabled={busy !== ""}>
            {busy === "reject" ? "Rejecting..." : "Send back"}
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

export default function Requests() {
  const [requests, setRequests] = useState([]);
  const [total, setTotal] = useState(0);
  const [templates, setTemplates] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [templateId, setTemplateId] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [expandedId, setExpandedId] = useState("");
  const [details, setDetails] = useState({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState("");
  const [pendingCancel, setPendingCancel] = useState(null);
  const [canceling, setCanceling] = useState(false);
  const [pendingEdit, setPendingEdit] = useState(null);
  const [editForm, setEditForm] = useState({ title: "", dueDate: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  useEffect(() => {
    apiFetch("/templates")
      .then(setTemplates)
      .catch((err) => setError(err.message || "Could not load templates"));
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setOffset(0);
    }, 250);
    return () => clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (status) params.set("status", status);

    apiFetch(`/requests?${params}`)
      .then((data) => {
        if (cancelled) return;
        setRequests(data.items);
        setTotal(data.total);
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load requests");
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, status, offset, reloadKey]);

  async function handleCreate(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!selectedClient) {
      setError("Choose a client from the search results.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/requests", {
        method: "POST",
        body: JSON.stringify({
          client_id: selectedClient.id,
          template_id: templateId,
          title: title || null,
          due_at: dueAtFromDateInput(dueDate),
        }),
      });
      setNotice(`Request created for ${selectedClient.full_name}. Send it when it is ready.`);
      setSelectedClient(null);
      setTemplateId("");
      setTitle("");
      setDueDate("");
      setQuery("");
      setDebouncedQuery("");
      setStatus("");
      setOffset(0);
      setExpandedId("");
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err.message || "Could not create request");
    } finally {
      setSaving(false);
    }
  }

  async function handleSend(requestId) {
    setError("");
    setSendingId(requestId);
    try {
      await apiFetch(`/requests/${requestId}/send`, { method: "POST" });
      setDetails((current) => {
        const next = { ...current };
        delete next[requestId];
        return next;
      });
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err.message || "Could not send request");
    } finally {
      setSendingId("");
    }
  }

  function closeCancelDialog() {
    if (canceling) return;
    setPendingCancel(null);
  }

  function openEdit(request) {
    setPendingEdit(request);
    setEditForm({
      title: request.title || "",
      dueDate: dateInputFromDueAt(request.due_at),
    });
    setEditError("");
  }

  function closeEditDialog() {
    if (savingEdit) return;
    setPendingEdit(null);
    setEditError("");
  }

  function updateEditField(event) {
    const { name, value } = event.target;
    setEditForm((current) => ({ ...current, [name]: value }));
  }

  async function confirmEdit(event) {
    event.preventDefault();
    if (!pendingEdit) return;
    const nextTitle = editForm.title.trim();
    if (!nextTitle) {
      setEditError("Title is required.");
      return;
    }
    setEditError("");
    setSavingEdit(true);
    try {
      const updated = await apiFetch(`/requests/${pendingEdit.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: nextTitle,
          due_at: dueAtFromDateInput(editForm.dueDate),
        }),
      });
      setRequests((current) =>
        current.map((row) =>
          row.id === updated.id
            ? { ...row, title: updated.title, due_at: updated.due_at }
            : row,
        ),
      );
      setDetails((current) => {
        if (!current[updated.id]) return current;
        return {
          ...current,
          [updated.id]: {
            ...current[updated.id],
            title: updated.title,
            due_at: updated.due_at,
          },
        };
      });
      setNotice(`Updated “${updated.title}”.`);
      setPendingEdit(null);
    } catch (err) {
      setEditError(err.message || "Could not update request");
    } finally {
      setSavingEdit(false);
    }
  }

  useEffect(() => {
    if (!pendingCancel && !pendingEdit) return undefined;
    function onKeyDown(event) {
      if (event.key !== "Escape") return;
      if (pendingEdit) closeEditDialog();
      else closeCancelDialog();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingCancel, canceling, pendingEdit, savingEdit]);

  async function confirmCancel() {
    if (!pendingCancel) return;
    setError("");
    setNotice("");
    setCanceling(true);
    try {
      const updated = await apiFetch(`/requests/${pendingCancel.id}/cancel`, { method: "POST" });
      setRequests((current) =>
        current.map((row) => (row.id === updated.id ? { ...row, status: updated.status } : row)),
      );
      setDetails((current) => {
        const next = { ...current };
        delete next[pendingCancel.id];
        return next;
      });
      setPendingCancel(null);
    } catch (err) {
      setError(err.message || "Could not cancel request");
      setPendingCancel(null);
    } finally {
      setCanceling(false);
    }
  }

  function applyReviewed(updated) {
    setDetails((current) => ({ ...current, [updated.id]: updated }));
    setRequests((current) =>
      current.map((row) => (row.id === updated.id ? { ...row, status: updated.status } : row)),
    );
  }

  async function toggleItems(requestId) {
    if (expandedId === requestId) {
      setExpandedId("");
      return;
    }
    setExpandedId(requestId);
    if (details[requestId]) return;
    try {
      const full = await apiFetch(`/requests/${requestId}`);
      setDetails((current) => ({ ...current, [requestId]: full }));
    } catch (err) {
      setError(err.message || "Could not load documents");
    }
  }

  const filtersActive = Boolean(debouncedQuery || status);

  return (
    <section>
      <header className="page-header">
        <h1>Requests</h1>
        <p className="muted">Assign a document checklist to one client.</p>
      </header>

      <form className="panel form-row request-form" onSubmit={handleCreate}>
        <label className="field" htmlFor="client_search">
          Client
          <ClientSearch
            id="client_search"
            selected={selectedClient}
            onSelect={setSelectedClient}
          />
        </label>
        <label className="field" htmlFor="template_id">
          Template
          <select
            id="template_id"
            value={templateId}
            onChange={(event) => setTemplateId(event.target.value)}
            required
          >
            <option value="">Select a template</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field" htmlFor="title">
          Title
          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Optional. Defaults to the template name."
          />
        </label>
        <label className="field" htmlFor="due_date">
          Due date
          <input
            id="due_date"
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </label>
        <button className="btn" type="submit" disabled={saving}>
          {saving ? "Creating..." : "Create request"}
        </button>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="notice">{notice}</p>}

      <div className="toolbar">
        <label className="field field-grow" htmlFor="request_search">
          Find a request
          <input
            id="request_search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Title, client name, or email"
          />
        </label>
        <label className="field field-status" htmlFor="request_status">
          Status
          <select
            id="request_status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setOffset(0);
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value || "all"} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="list-bar">
        <p className="result-meta">
          {loaded ? `${total} request${total === 1 ? "" : "s"}` : "Loading requests…"}
        </p>
      </div>

      <div className="panel">
        {!loaded ? (
          <p className="empty">Loading requests…</p>
        ) : requests.length === 0 ? (
          <p className="empty">
            {filtersActive
              ? "No requests match that search."
              : "No requests yet. Choose a client and a template above."}
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Request</th>
                <th>Client</th>
                <th>Status</th>
                <th>Due</th>
                <th>Items</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => {
                const open = expandedId === request.id;
                const detail = details[request.id];
                const canManage =
                  request.status !== "completed" && request.status !== "canceled";
                const canSend =
                  request.status === "draft" || request.status === "sent";
                const menuItems = [];
                if (canManage) {
                  menuItems.push({
                    label: "Edit",
                    onClick: () => openEdit(request),
                  });
                }
                if (canSend) {
                  menuItems.push({
                    label: request.status === "draft" ? "Send to client" : "Email client",
                    onClick: () => handleSend(request.id),
                    disabled: sendingId === request.id,
                  });
                }
                if (canManage) {
                  menuItems.push({
                    label: "Cancel request",
                    danger: true,
                    separated: true,
                    onClick: () => setPendingCancel(request),
                  });
                }
                return (
                  <Fragment key={request.id}>
                    <tr>
                      <td>{request.title}</td>
                      <td>
                        {request.client_name || "Client"}
                        {request.client_email && (
                          <span className="cell-sub">{request.client_email}</span>
                        )}
                      </td>
                      <td>{STATUS_LABELS[request.status] || request.status}</td>
                      <td>
                        <DueDate
                          dueAt={request.due_at}
                          status={request.status}
                          remindedAt={request.reminded_at}
                        />
                      </td>
                      <td>{request.item_count}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="btn btn-secondary btn-small"
                            type="button"
                            onClick={() => toggleItems(request.id)}
                          >
                            {open ? "Hide" : "Documents"}
                          </button>
                          {menuItems.length > 0 && (
                            <RowMenu
                              items={menuItems}
                              busy={sendingId === request.id}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                    {open && (
                      <tr className="detail-row">
                        <td colSpan={6}>
                          {!detail ? (
                            <p className="empty">Loading documents…</p>
                          ) : (
                            <div className="document-list">
                              {[...(detail.items || [])]
                                .sort((a, b) => a.sort_order - b.sort_order)
                                .map((item) => (
                                  <article className="review-card" key={item.id}>
                                    <div className="document-head">
                                      <div>
                                        <h3>{item.title}</h3>
                                        <p className="muted">
                                          {item.item_type === "file" ? "File upload" : "Text answer"}
                                          {item.required ? " · Required" : " · Optional"}
                                        </p>
                                      </div>
                                      <span
                                        className={
                                          item.status === "rejected"
                                            ? "status-pill inactive"
                                            : "status-pill"
                                        }
                                      >
                                        {ITEM_LABELS[item.status] || item.status}
                                      </span>
                                    </div>
                                    <DocumentReview
                                      item={item}
                                      onReviewed={applyReviewed}
                                      closed={
                                        request.status === "canceled" || request.status === "completed"
                                      }
                                    />
                                  </article>
                                ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <Pager offset={offset} limit={PAGE_SIZE} total={total} onPage={setOffset} />
      {pendingEdit && (
        <div className="preview-backdrop" onMouseDown={closeEditDialog}>
          <form
            className="confirm-dialog edit-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-request-title"
            onMouseDown={(event) => event.stopPropagation()}
            onSubmit={confirmEdit}
          >
            <h2 id="edit-request-title">Edit request</h2>
            <p>
              Fix the title or due date for {pendingEdit.client_name || "this client"}. Checklist
              items stay the same.
            </p>
            {editError && (
              <p className="form-error" role="alert">
                {editError}
              </p>
            )}
            <label className="field" htmlFor="edit_request_title">
              Title
              <input
                id="edit_request_title"
                name="title"
                value={editForm.title}
                onChange={updateEditField}
                required
              />
            </label>
            <label className="field" htmlFor="edit_request_due">
              Due date
              <input
                id="edit_request_due"
                name="dueDate"
                type="date"
                value={editForm.dueDate}
                onChange={updateEditField}
              />
            </label>
            <div className="confirm-actions">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={closeEditDialog}
                disabled={savingEdit}
              >
                Cancel
              </button>
              <button className="btn" type="submit" disabled={savingEdit}>
                {savingEdit ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
      {pendingCancel && (
        <div className="preview-backdrop" onMouseDown={closeCancelDialog}>
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-request-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="cancel-request-title">Cancel {pendingCancel.title}?</h2>
            <p>The client will no longer be able to submit answers. This request leaves the open count.</p>
            <div className="confirm-actions">
              <button className="btn btn-secondary" type="button" onClick={closeCancelDialog} disabled={canceling}>
                Keep request
              </button>
              <button className="btn btn-danger" type="button" onClick={confirmCancel} disabled={canceling}>
                {canceling ? "Canceling..." : "Cancel request"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
