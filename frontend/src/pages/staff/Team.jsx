import { useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import RowMenu from "../../components/RowMenu";

const emptyForm = { full_name: "", email: "" };

const ROLE_LABELS = { owner: "Owner", staff: "Staff" };
const STATUS_LABELS = {
  invited: "Invited",
  active: "Active",
  inactive: "Inactive",
};

export default function Team() {
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const [members, setMembers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [pendingRemove, setPendingRemove] = useState(null);
  const [removing, setRemoving] = useState(false);

  async function loadTeam() {
    const data = await apiFetch("/team");
    setMembers(data);
  }

  useEffect(() => {
    loadTeam()
      .catch((err) => setError(err.message || "Could not load the team"))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!pendingRemove) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !removing) setPendingRemove(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingRemove, removing]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  function inviteNotice(result) {
    return result.emailed
      ? `Invite sent to ${result.email}.`
      : `Invite saved for ${result.email}. Email is not configured, so the link is in the API terminal.`;
  }

  async function handleInvite(event) {
    event.preventDefault();
    if (!isOwner) return;
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const result = await apiFetch("/team", {
        method: "POST",
        body: JSON.stringify({
          full_name: form.full_name,
          email: form.email,
        }),
      });
      setForm(emptyForm);
      setNotice(inviteNotice(result));
      await loadTeam();
    } catch (err) {
      setError(err.message || "Could not invite staff");
    } finally {
      setSaving(false);
    }
  }

  async function handleResend(member) {
    if (!isOwner) return;
    setError("");
    setNotice("");
    setBusyId(member.id);
    try {
      const result = await apiFetch(`/team/${member.id}/invite`, { method: "POST" });
      setNotice(inviteNotice(result));
      await loadTeam();
    } catch (err) {
      setError(err.message || "Could not send the invite");
    } finally {
      setBusyId("");
    }
  }

  async function handleStatus(member, isActive) {
    if (!isOwner) return;
    setError("");
    setNotice("");
    setBusyId(member.id);
    try {
      await apiFetch(`/team/${member.id}/status`, {
        method: "POST",
        body: JSON.stringify({ is_active: isActive }),
      });
      setNotice(
        isActive
          ? `${member.full_name} can sign in again.`
          : `${member.full_name} can no longer sign in.`,
      );
      await loadTeam();
    } catch (err) {
      setError(err.message || "Could not update staff status");
    } finally {
      setBusyId("");
    }
  }

  async function confirmRemove() {
    if (!pendingRemove || !isOwner) return;
    setError("");
    setNotice("");
    setRemoving(true);
    try {
      await apiFetch(`/team/${pendingRemove.id}`, { method: "DELETE" });
      setNotice(`Removed invite for ${pendingRemove.full_name}.`);
      setPendingRemove(null);
      await loadTeam();
    } catch (err) {
      setError(err.message || "Could not remove staff");
      setPendingRemove(null);
    } finally {
      setRemoving(false);
    }
  }

  function menuItemsFor(member) {
    if (!isOwner || member.role !== "staff") return [];
    const items = [];
    if (member.status === "invited") {
      items.push({
        label: "Invite again",
        onClick: () => handleResend(member),
        disabled: busyId === member.id,
      });
      items.push({
        label: "Remove invite",
        danger: true,
        separated: true,
        onClick: () => setPendingRemove(member),
      });
    } else if (member.status === "active") {
      items.push({
        label: "Deactivate",
        danger: true,
        onClick: () => handleStatus(member, false),
        disabled: busyId === member.id,
      });
    } else if (member.status === "inactive") {
      items.push({
        label: "Activate",
        onClick: () => handleStatus(member, true),
        disabled: busyId === member.id,
      });
    }
    return items;
  }

  return (
    <section>
      <header className="page-header">
        <h1>Team</h1>
        <p className="muted">
          {isOwner
            ? "Invite colleagues, deactivate people who leave, and remove invites that were never accepted."
            : "People who work in this firm. Only the owner can invite or deactivate staff."}
        </p>
      </header>

      {isOwner && (
        <form className="panel form-row team-form" onSubmit={handleInvite}>
          <label className="field" htmlFor="staff_name">
            Name
            <input
              id="staff_name"
              name="full_name"
              value={form.full_name}
              onChange={updateField}
              required
            />
          </label>
          <label className="field" htmlFor="staff_email">
            Email
            <input
              id="staff_email"
              name="email"
              type="email"
              value={form.email}
              onChange={updateField}
              required
            />
          </label>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? "Inviting..." : "Invite"}
          </button>
        </form>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="notice">{notice}</p>}

      <div className="list-bar">
        <p className="result-meta">
          {loaded ? `${members.length} member${members.length === 1 ? "" : "s"}` : "Loading team…"}
        </p>
      </div>

      <div className="panel">
        {!loaded ? (
          <p className="empty">Loading team…</p>
        ) : members.length === 0 ? (
          <p className="empty">No team members yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th className="status-col">Status</th>
                {isOwner && <th className="action-col">Action</th>}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const items = menuItemsFor(member);
                return (
                  <tr key={member.id}>
                    <td>{member.full_name}</td>
                    <td>{member.email}</td>
                    <td>{ROLE_LABELS[member.role] || member.role}</td>
                    <td className="status-col">
                      <span
                        className={
                          member.status === "active" ? "status-pill" : "status-pill inactive"
                        }
                      >
                        {STATUS_LABELS[member.status] || member.status}
                      </span>
                    </td>
                    {isOwner && (
                      <td className="action-col">
                        {items.length > 0 ? (
                          <RowMenu items={items} busy={busyId === member.id} />
                        ) : null}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {pendingRemove && (
        <div className="preview-backdrop" onMouseDown={() => !removing && setPendingRemove(null)}>
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-staff-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="remove-staff-title">Remove {pendingRemove.full_name}?</h2>
            <p>
              This deletes the pending invite for {pendingRemove.email}. They will need a new invite
              to join later.
            </p>
            <div className="confirm-actions">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setPendingRemove(null)}
                disabled={removing}
              >
                Keep invite
              </button>
              <button className="btn btn-danger" type="button" onClick={confirmRemove} disabled={removing}>
                {removing ? "Removing..." : "Remove invite"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
