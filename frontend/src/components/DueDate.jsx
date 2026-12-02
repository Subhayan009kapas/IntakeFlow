import { formatDueDate, isOverdue } from "../lib/dueDate";

export default function DueDate({ dueAt, status, remindedAt }) {
  if (!dueAt) return "—";
  return (
    <span className="due-date">
      {formatDueDate(dueAt)}
      {isOverdue(dueAt, status) && <span className="status-pill overdue">Overdue</span>}
      {remindedAt && <span className="status-pill reminded">Reminded</span>}
    </span>
  );
}
