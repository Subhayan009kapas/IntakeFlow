import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api/client";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const result = await apiFetch("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setNotice(result.message);
    } catch (err) {
      setError(err.message || "Could not start a password reset");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <h1 className="brand">IntakeFlow</h1>
        <p className="tagline">Staff and clients use the same page. No one else has to reset it for you.</p>
        <h2 className="form-title">Forgot password</h2>
        <form onSubmit={handleSubmit}>
          <label className="field" htmlFor="email">
            Email
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@firm.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {notice && <p className="notice">{notice}</p>}
          <button className="btn btn-block" type="submit" disabled={saving}>
            {saving ? "Sending..." : "Send reset link"}
          </button>
        </form>
        <p className="login-alt">
          <Link className="text-link" to="/login">
            Back to sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
