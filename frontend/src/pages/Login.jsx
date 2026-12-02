import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice] = useState(location.state?.notice || "");
  const [submitting, setSubmitting] = useState(false);

  if (loading) return <p className="empty">Loading…</p>;
  if (user) return <Navigate to={user.role === "client" ? "/client" : "/staff"} replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await login(email, password);
      navigate(data.role === "client" ? "/client" : "/staff");
    } catch (err) {
      setError(err.message || "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <h1 className="brand">IntakeFlow</h1>
        <p className="tagline">Stop chasing clients for documents.</p>
        <h2 className="form-title">Sign in</h2>
        {notice && <p className="notice">{notice}</p>}
        <form onSubmit={handleSubmit}>
          <label className="field" htmlFor="email">
            Email
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@firm.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="field" htmlFor="password">
            Password
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-block" type="submit" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <p className="login-alt">
          <Link className="text-link" to="/register">
            New firm? Create an owner account
          </Link>
          <Link className="text-link" to="/forgot-password">
            Forgot your password?
          </Link>
        </p>
      </section>
    </main>
  );
}
