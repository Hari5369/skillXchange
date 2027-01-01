import Button from './Button';

export default function EmptyState({ icon, message, actionLabel, onAction }) {
  return (
    <div className="card text-center" style={{ padding: 32 }}>
      {icon && <div className="mb-2 text-2xl text-muted">{icon}</div>}
      <p className="text-muted" style={{ fontSize: 15 }}>{message}</p>
      {actionLabel && onAction && (
        <div className="mt-4 flex justify-center">
          <Button onClick={onAction}>{actionLabel}</Button>
        </div>
      )}
    </div>
  );
}
