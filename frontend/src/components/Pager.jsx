export default function Pager({ offset, limit, total, onPage }) {
  if (total <= limit) return null;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.ceil(total / limit);
  return (
    <div className="pager">
      <span className="muted">
        {offset + 1}–{Math.min(offset + limit, total)} of {total}
      </span>
      <div className="pager-actions">
        <button
          className="btn btn-secondary"
          type="button"
          disabled={offset === 0}
          onClick={() => onPage(Math.max(offset - limit, 0))}
        >
          Previous
        </button>
        <span>
          Page {page} of {pages}
        </span>
        <button
          className="btn btn-secondary"
          type="button"
          disabled={offset + limit >= total}
          onClick={() => onPage(offset + limit)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
