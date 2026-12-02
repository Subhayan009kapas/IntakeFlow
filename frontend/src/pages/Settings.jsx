import { useState, useEffect } from "react";
import { apiFetch } from "../api/client";
import { useAuth } from "../auth/AuthContext";

const ROLE_LABELS = {
  owner: "Owner",
  staff: "Staff",
  client: "Client",
};

export default function Settings() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.full_name || "");
  const [profileError, setProfileError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [firmName, setFirmName] = useState("");
  const [firmError, setFirmError] = useState("");
  const [firmNotice, setFirmNotice] = useState("");
  const [savingFirm, setSavingFirm] = useState(false);
  const isOwner = user?.role === "owner";

  useEffect(() => {
    if (user?.role !== "owner" && user?.role !== "staff") return;
    apiFetch("/auth/organization")
      .then((org) => setFirmName(org.name || ""))
      .catch(() => { });
  }, [user?.role]);

  async function handleFirm(event) {
    event.preventDefault();
    setFirmError("");
    setFirmNotice("");
    setSavingFirm(true);
    try {
      const org = await apiFetch("/auth/organization", {
        method: "PATCH",
        body: JSON.stringify({ name: firmName }),
      });
      setFirmName(org.name);
      setFirmNotice("Firm name updated.");
    } catch (err) {
      setFirmError(err.message || "Could not update firm name");
    } finally {
      setSavingFirm(false);
    }
  }




  async function handleProfile(event) {
    event.preventDefault();
    setProfileError("");
    setProfileNotice("");
    setSavingProfile(true);
    try {
      const updated = await apiFetch("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ full_name: name }),
      });
      setUser(updated);
      setName(updated.full_name);
      setProfileNotice("Name updated.");
    } catch (err) {
      setProfileError(err.message || "Could not update your name");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePassword(event) {
    event.preventDefault();
    setPasswordError("");
    setPasswordNotice("");
    if (password !== confirm) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      const result = await apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: password,
        }),
      });
      setPasswordNotice(result.message || "Password updated.");
      setCurrentPassword("");
      setPassword("");
      setConfirm("");
    } catch (err) {
      setPasswordError(err.message || "Could not update password");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <section>
      <header className="page-header">
        <h1>Settings</h1>
        <p className="muted">Manage the account you are signed in with.</p>
      </header>

      <div className="settings-grid">

        {user?.role === "owner" && (
          <form className="panel settings-card" onSubmit={handleFirm}>
            <header>
              <h2>Firm</h2>
              <p className="muted">Shown on invites and request emails.</p>
            </header>
            <label className="field" htmlFor="settings_firm">
              Firm name
              <input
                id="settings_firm"
                value={firmName}
                onChange={(event) => setFirmName(event.target.value)}
                required
              />
            </label>
            {firmError && (
              <p className="form-error" role="alert">
                {firmError}
              </p>
            )}
            {firmNotice && <p className="notice">{firmNotice}</p>}
            <div className="settings-actions">
              <button className="btn" type="submit" disabled={savingFirm}>
                {savingFirm ? "Saving..." : "Save firm name"}
              </button>
            </div>
          </form>
        )}


        <form className="panel settings-card" onSubmit={handleProfile}>
          <header>
            <h2>Profile</h2>
            <p className="muted">Your name is shown in the sidebar and on activity.</p>
          </header>
          <label className="field" htmlFor="settings_email">
            Email
            <input id="settings_email" value={user?.email || ""} readOnly />
          </label>
          <div className="field">
            <span>Role</span>
            <div className="settings-readonly">
              <span className="status-pill">{ROLE_LABELS[user?.role] || user?.role}</span>
            </div>
          </div>
          <label className="field" htmlFor="settings_name">
            Name
            <input
              id="settings_name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
          {profileError && (
            <p className="form-error" role="alert">
              {profileError}
            </p>
          )}
          {profileNotice && <p className="notice">{profileNotice}</p>}
          <div className="settings-actions">
            <button className="btn" type="submit" disabled={savingProfile}>
              {savingProfile ? "Saving..." : "Save name"}
            </button>
          </div>
        </form>

        <form className="panel settings-card" onSubmit={handlePassword}>
          <header>
            <h2>Password</h2>
            <p className="muted">Use at least 8 characters. You stay signed in after the change.</p>
          </header>
          <label className="field" htmlFor="current_password">
            Current password
            <input
              id="current_password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </label>
          <div className="settings-split">
            <label className="field" htmlFor="new_password">
              New password
              <input
                id="new_password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <label className="field" htmlFor="confirm_password">
              Confirm new password
              <input
                id="confirm_password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
              />
            </label>
          </div>
          {passwordError && (
            <p className="form-error" role="alert">
              {passwordError}
            </p>
          )}
          {passwordNotice && <p className="notice">{passwordNotice}</p>}
          <div className="settings-actions">
            <button className="btn" type="submit" disabled={savingPassword}>
              {savingPassword ? "Saving..." : "Update password"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
