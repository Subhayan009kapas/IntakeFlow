import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiFetch } from "../api/client";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = (params.get("token") || "").trim();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token: token.trim(), password }),
      });
      navigate("/login", {
        state: { notice: "Password updated. Sign in with your email and new password." },
      });
    } catch (err) {
      setError(err.message || "Could not reset password");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <h1 className="brand">IntakeFlow</h1>
        <p className="tagline">Choose a new password for your account.</p>
        <h2 className="form-title">Reset password</h2>
        {!token ? (
          <p className="form-error" role="alert">
            Open the reset link to choose a new password.
          </p>
        ) : (
        <form onSubmit={handleSubmit}>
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
            Confirm password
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
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-block" type="submit" disabled={saving}>
            {saving ? "Saving..." : "Update password"}
          </button>
        </form>
        )}
        <p className="login-alt">
          <Link className="text-link" to="/login">
            Back to sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
