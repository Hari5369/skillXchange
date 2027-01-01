import Button from '../common/Button';
import { formatDateTime, formatDuration } from '../../utils/format';

export default function BookingPanel({ skill, teacher, price, selectedSlot, onConfirm, loading, error }) {
  const effectiveRupees = Math.round((price?.effectivePrice ?? skill?.basePrice ?? 0) / 100);
  const baseRupees = Math.round((price?.basePrice ?? skill?.basePrice ?? 0) / 100);
  const isBoosted = (price?.effectivePrice ?? 0) < (price?.basePrice ?? 0);

  return (
    <aside className="book">
      <div className="book__top">
        <div>
          <b>{skill?.name}</b>
          <span>{teacher?.name} · {formatDuration(skill?.durationMinutes)}</span>
        </div>
        <div className="price">
          ₹{effectiveRupees}
          <small>{isBoosted ? `was ₹${baseRupees}` : 'total'}</small>
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <span className="mono" style={{ fontSize: 9.5 }}>slot</span>
        <p style={{ marginTop: 6, fontSize: 16, fontWeight: 700, letterSpacing: '-.02em' }}>
          {selectedSlot ? formatDateTime(selectedSlot.startAt) : 'Pick a date and time'}
        </p>
      </div>

      {error && (
        <p className="mono" style={{ marginTop: 14, color: 'var(--accent)' }}>{error}</p>
      )}

      <Button onClick={onConfirm} disabled={!selectedSlot} loading={loading} className="w-full" style={{ marginTop: 18 }}>
        Continue
      </Button>
    </aside>
  );
}
