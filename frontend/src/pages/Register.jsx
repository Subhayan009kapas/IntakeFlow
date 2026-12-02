import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

export default function Register() {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();
  const [organizationName, setOrganizationName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (loading) return <p className="empty">Loading…</p>;
  if (user) return <Navigate to={user.role === "client" ? "/client" : "/staff"} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await register({
        organizationName: organizationName.trim(),
        fullName: fullName.trim(),
        email: email.trim(),
        password,
      });
      navigate("/staff");
    } catch (err) {
      setError(err.message || "Could not create your account");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <h1 className="brand">IntakeFlow</h1>
        <p className="tagline">Create your firm and start collecting documents.</p>
        <h2 className="form-title">Create owner account</h2>
        <form onSubmit={handleSubmit}>
          <label className="field" htmlFor="organization_name">
            Firm name
            <input
              id="organization_name"
              name="organization_name"
              autoComplete="organization"
              placeholder="Acme Accounting"
              value={organizationName}
              onChange={(event) => setOrganizationName(event.target.value)}
              required
            />
          </label>
          <label className="field" htmlFor="full_name">
            Your name
            <input
              id="full_name"
              name="full_name"
              autoComplete="name"
              placeholder="Riya Sharma"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />
          </label>
          <label className="field" htmlFor="email">
            Work email
            <input
              id="email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@firm.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="field" htmlFor="password">
            Password
            <input
              id="password"
              type="password"
              name="password"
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
              name="confirm_password"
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
          <button className="btn btn-block" type="submit" disabled={submitting}>
            {submitting ? "Creating account..." : "Create account"}
          </button>
        </form>
        <p className="login-alt">
          <Link className="text-link" to="/login">
            Already have an account? Sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
