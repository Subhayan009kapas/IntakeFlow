import { useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import Pager from "../../components/Pager";

const emptyForm = {
  full_name: "",
  email: "",
  company_name: "",
};

const PAGE_SIZE = 20;

export default function Clients() {
  const [clients, setClients] = useState([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activity, setActivity] = useState("");
  const [offset, setOffset] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [invitingId, setInvitingId] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [pendingEdit, setPendingEdit] = useState(null);
  const [editForm, setEditForm] = useState({ full_name: "", company_name: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");
  const [selectedIds, setSelectedIds] = useState(() => new Set());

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
    if (activity === "active") params.set("is_active", "true");
    if (activity === "inactive") params.set("is_active", "false");

    apiFetch(`/clients?${params}`)
      .then((data) => {
        if (cancelled) return;
        setClients(data.items);
        setTotal(data.total);
        setSelectedIds(new Set());
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load clients");
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, activity, offset, reloadKey]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleCreate(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      await apiFetch("/clients", {
        method: "POST",
        body: JSON.stringify({
          full_name: form.full_name,
          email: form.email,
          company_name: form.company_name || null,
        }),
      });
      setForm(emptyForm);
      setQuery("");
      setDebouncedQuery("");
      setOffset(0);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err.message || "Could not add client");
    } finally {
      setSaving(false);
    }
  }

  async function handleInvite(client) {
    setError("");
    setNotice("");
    setInvitingId(client.id);
    try {
      const result = await apiFetch(`/clients/${client.id}/invite`, { method: "POST" });
      setNotice(
        result.emailed
          ? `Invite sent to ${result.email_sent_to}.`
          : `Invite saved for ${result.email_sent_to}. Email is not configured, so the link is in the API terminal.`,
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err.message || "Could not invite client");
    } finally {
      setInvitingId("");
    }
  }

  async function handleStatusSelected() {
    const chosen = clients.filter((client) => selectedIds.has(client.id));
    if (chosen.length === 0) return;
    const allActive = chosen.every((client) => client.is_active);
    const allInactive = chosen.every((client) => !client.is_active);
    if (!allActive && !allInactive) return;
    setError("");
    setNotice("");
    setUpdatingStatus(true);
    try {
      for (const client of chosen) {
        await apiFetch(`/clients/${client.id}/status`, {
          method: "POST",
          body: JSON.stringify({ is_active: !client.is_active }),
        });
      }
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err.message || "Could not update client");
      setReloadKey((key) => key + 1);
    } finally {
      setUpdatingStatus(false);
    }
  }

  function toggleOne(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds((current) => {
      const every = clients.every((client) => current.has(client.id));
      return every ? new Set() : new Set(clients.map((client) => client.id));
    });
  }

  function handleDeleteSelected() {
    const chosen = clients.filter((client) => selectedIds.has(client.id));
    if (chosen.length === 0) return;
    setPendingDelete(chosen);
  }

  function closeDeleteDialog() {
    if (deleting) return;
    setPendingDelete(null);
  }

  function openEdit(client) {
    setPendingEdit(client);
    setEditForm({
      full_name: client.full_name,
      company_name: client.company_name || "",
    });
    setEditError("");
  }

  function closeEditDialog() {
    if (savingEdit) return;
    setPendingEdit(null);
  }

  function updateEditField(event) {
    const { name, value } = event.target;
    setEditForm((current) => ({ ...current, [name]: value }));
  }

  async function confirmEdit(event) {
    event.preventDefault();
    if (!pendingEdit) return;
    setEditError("");
    setNotice("");
    setSavingEdit(true);
    try {
      await apiFetch(`/clients/${pendingEdit.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editForm.full_name,
          company_name: editForm.company_name || null,
        }),
      });
      setNotice("Client updated. The email stays the same.");
      setPendingEdit(null);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setEditError(err.message || "Could not update client");
    } finally {
      setSavingEdit(false);
    }
  }

  useEffect(() => {
    if (!pendingDelete && !pendingEdit) return undefined;
    function onKeyDown(event) {
      if (event.key !== "Escape") return;
      if (pendingDelete) closeDeleteDialog();
      else closeEditDialog();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingDelete, deleting, pendingEdit, savingEdit]);

  async function confirmDelete() {
    const chosen = pendingDelete || [];
    if (chosen.length === 0) return;
    setError("");
    setNotice("");
    setDeleting(true);
    try {
      for (const client of chosen) {
        await apiFetch(`/clients/${client.id}`, { method: "DELETE" });
      }
      setPendingDelete(null);
      if (chosen.length === clients.length && offset > 0) {
        setOffset(offset - PAGE_SIZE);
      } else {
        setReloadKey((key) => key + 1);
      }
    } catch (err) {
      setError(err.message || "Could not delete client");
      setPendingDelete(null);
      setReloadKey((key) => key + 1);
    } finally {
      setDeleting(false);
    }
  }

  const selectedClients = clients.filter((client) => selectedIds.has(client.id));
  const statusAction =
    selectedClients.length === 0
      ? null
      : selectedClients.every((client) => client.is_active)
        ? "inactive"
        : selectedClients.every((client) => !client.is_active)
          ? "active"
          : null;

  return (
    <section>
      <header className="page-header">
        <h1>Clients</h1>
        <p className="muted">People you collect documents from.</p>
      </header>

      <form className="panel form-row" onSubmit={handleCreate}>
        <label className="field" htmlFor="full_name">
          Name
          <input
            id="full_name"
            name="full_name"
            value={form.full_name}
            onChange={updateField}
            required
          />
        </label>
        <label className="field" htmlFor="client_email">
          Email
          <input
            id="client_email"
            name="email"
            type="email"
            value={form.email}
            onChange={updateField}
            required
          />
        </label>
        <label className="field" htmlFor="company_name">
          Company
          <input
            id="company_name"
            name="company_name"
            value={form.company_name}
            onChange={updateField}
          />
        </label>
        <button className="btn" type="submit" disabled={saving}>
          {saving ? "Adding..." : "Add client"}
        </button>
      </form>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="notice">{notice}</p>}

      <div className="toolbar">
        <label className="field field-grow" htmlFor="client_find">
          Find a client
          <input
            id="client_find"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, email, or company"
          />
        </label>
        <label className="field field-status" htmlFor="client_activity">
          Status
          <select
            id="client_activity"
            value={activity}
            onChange={(event) => {
              setActivity(event.target.value);
              setOffset(0);
            }}
          >
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
      </div>
      <div className="list-bar">
        <p className="result-meta">
          {loaded ? `${total} client${total === 1 ? "" : "s"}` : "Loading clients…"}
          {selectedIds.size > 0 ? ` · ${selectedIds.size} selected` : ""}
        </p>
        {selectedIds.size > 0 && (
          <div className="list-actions">
            {statusAction && (
              <button
                className="btn btn-status"
                type="button"
                onClick={handleStatusSelected}
                disabled={updatingStatus || deleting}
              >
                {updatingStatus ? "Saving..." : statusAction === "inactive" ? "Inactive" : "Active"}
              </button>
            )}
            <button
              className="btn btn-danger"
              type="button"
              onClick={handleDeleteSelected}
              disabled={deleting || updatingStatus}
            >
              {deleting ? "Deleting..." : "Delete"}
            </button>
          </div>
        )}
      </div>

      <div className="panel">
        {!loaded ? (
          <p className="empty">Loading clients…</p>
        ) : clients.length === 0 ? (
          <p className="empty">
            {debouncedQuery || activity
              ? "No clients match that search."
              : "No clients yet. Add the first one above."}
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th className="select-col">
                  <input
                    className="row-check"
                    type="checkbox"
                    aria-label="Select all clients on this page"
                    checked={clients.length > 0 && clients.every((client) => selectedIds.has(client.id))}
                    onChange={toggleAll}
                  />
                </th>
                <th>Name</th>
                <th>Email</th>
                <th>Company</th>
                <th className="status-col">Status</th>
                <th className="action-col">Action</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => (
                <tr key={client.id} className={selectedIds.has(client.id) ? "is-selected" : undefined}>
                  <td className="select-col">
                    <input
                      className="row-check"
                      type="checkbox"
                      aria-label={`Select ${client.full_name}`}
                      checked={selectedIds.has(client.id)}
                      onChange={() => toggleOne(client.id)}
                    />
                  </td>
                  <td>{client.full_name}</td>
                  <td>{client.email}</td>
                  <td>{client.company_name || "—"}</td>
                  <td className="status-col">
                    <span className={client.is_active ? "status-pill" : "status-pill inactive"}>
                      {client.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="action-col">
                    <div className="row-actions">
                      <button
                        className="btn btn-secondary btn-small"
                        type="button"
                        onClick={() => openEdit(client)}
                      >
                        Edit
                      </button>
                      {client.invite_status !== "active" && (
                        <button
                          className="btn btn-small"
                          type="button"
                          onClick={() => handleInvite(client)}
                          disabled={!client.is_active || invitingId === client.id}
                        >
                          {invitingId === client.id ? "Inviting..." : "Invite"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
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
            aria-labelledby="edit-client-title"
            onMouseDown={(event) => event.stopPropagation()}
            onSubmit={confirmEdit}
          >
            <h2 id="edit-client-title">Edit {pendingEdit.full_name}</h2>
            <p>The email is the login, so it stays {pendingEdit.email}.</p>
            {editError && (
              <p className="form-error" role="alert">
                {editError}
              </p>
            )}
            <label className="field" htmlFor="edit_full_name">
              Name
              <input
                id="edit_full_name"
                name="full_name"
                value={editForm.full_name}
                onChange={updateEditField}
                required
              />
            </label>
            <label className="field" htmlFor="edit_company_name">
              Company
              <input
                id="edit_company_name"
                name="company_name"
                value={editForm.company_name}
                onChange={updateEditField}
              />
            </label>
            <div className="confirm-actions">
              <button className="btn btn-secondary" type="button" onClick={closeEditDialog} disabled={savingEdit}>
                Cancel
              </button>
              <button className="btn" type="submit" disabled={savingEdit}>
                {savingEdit ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
      {pendingDelete && (
        <div className="preview-backdrop" onMouseDown={closeDeleteDialog}>
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-client-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="delete-client-title">
              Delete{" "}
              {pendingDelete.length === 1
                ? pendingDelete[0].full_name
                : `${pendingDelete.length} clients`}
              ?
            </h2>
            <p>Their document requests and uploaded files will be removed. This cannot be undone.</p>
            <div className="confirm-actions">
              <button className="btn btn-secondary" type="button" onClick={closeDeleteDialog} disabled={deleting}>
                Cancel
              </button>
              <button className="btn btn-danger" type="button" onClick={confirmDelete} disabled={deleting}>
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
