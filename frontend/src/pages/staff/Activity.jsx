import { useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import Pager from "../../components/Pager";

const PAGE_SIZE = 20;

function formatWhen(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function Activity() {
  const [events, setEvents] = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    apiFetch(`/audit?${params}`)
      .then((data) => {
        if (cancelled) return;
        setEvents(data.items);
        setTotal(data.total);
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load activity");
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [offset]);

  return (
    <section>
      <header className="page-header">
        <h1>Activity</h1>
        <p className="muted">Who changed a client, template, request, or password, and when.</p>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="list-bar">
        <p className="result-meta">
          {loaded ? `${total} event${total === 1 ? "" : "s"}` : "Loading activity…"}
        </p>
      </div>
      <div className="panel">
        {!loaded ? (
          <p className="empty">Loading activity…</p>
        ) : events.length === 0 ? (
          <p className="empty">No activity yet. Changes you make will show up here.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>What happened</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td className="when-col">{formatWhen(event.created_at)}</td>
                  <td>{event.actor_name}</td>
                  <td>{event.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Pager offset={offset} limit={PAGE_SIZE} total={total} onPage={setOffset} />
    </section>
  );
}
