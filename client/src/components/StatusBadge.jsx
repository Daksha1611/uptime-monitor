const LABELS = { up: 'Up', down: 'Down', pending: 'Pending', paused: 'Paused' };

export default function StatusBadge({ status, active = true }) {
  const key = active ? status : 'paused';
  return (
    <span className={`badge badge-${key}`}>
      <span className="badge-dot" aria-hidden="true" />
      {LABELS[key]}
    </span>
  );
}
