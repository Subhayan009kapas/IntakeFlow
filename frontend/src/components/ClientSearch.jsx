import { useEffect, useId, useRef, useState } from "react";
import { apiFetch } from "../api/client";

export default function ClientSearch({ id, selected, onSelect }) {
  const listId = useId();
  const boxRef = useRef(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "8", is_active: "true" });
        const term = query.trim();
        if (term) params.set("q", term);
        const data = await apiFetch(`/clients?${params}`);
        if (cancelled) return;
        setOptions(data.items);
        setActive(0);
        setError("");
      } catch (err) {
        if (cancelled) return;
        setOptions([]);
        setError(err.message || "Could not search clients");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [open, query]);

  useEffect(() => {
    function onPointerDown(event) {
      if (!boxRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  function choose(client) {
    onSelect(client);
    setQuery("");
    setOpen(false);
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(options.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const display = open || !selected ? query : `${selected.full_name} — ${selected.email}`;
  const activeId = options[active] ? `${listId}-${options[active].id}` : undefined;

  return (
    <div className="combo" ref={boxRef}>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? activeId : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Search by name or email"
        value={display}
        onChange={(event) => {
          setQuery(event.target.value);
          onSelect(null);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          setQuery(selected ? selected.full_name : query);
        }}
        onKeyDown={handleKeyDown}
      />
      {selected && !open && (
        <button
          className="combo-clear"
          type="button"
          aria-label="Clear selected client"
          onClick={() => onSelect(null)}
        >
          ×
        </button>
      )}
      {open && (
        <ul className="combo-list" id={listId} role="listbox">
          <li className="combo-caption">
            {query.trim() ? "Matching clients" : "Recent clients"}
          </li>
          {loading && <li className="combo-empty">Searching…</li>}
          {!loading && error && <li className="combo-empty">{error}</li>}
          {!loading && !error && options.length === 0 && (
            <li className="combo-empty">No clients match.</li>
          )}
          {!loading &&
            !error &&
            options.map((client, index) => (
              <li key={client.id} role="presentation">
                <button
                  id={`${listId}-${client.id}`}
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className={index === active ? "combo-option active" : "combo-option"}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(client)}
                >
                  {client.full_name}
                  <small>
                    {client.email}
                    {client.company_name ? ` · ${client.company_name}` : ""}
                  </small>
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
