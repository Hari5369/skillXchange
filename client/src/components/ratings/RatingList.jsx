import { formatDate } from '../../utils/format';

export default function RatingList({ items = [], ratingAvg = 0, ratingCount = 0 }) {
  return (
    <div>
      <p className="mono" style={{ marginBottom: 6 }}>
        {ratingCount > 0
          ? `${Number(ratingAvg).toFixed(1)} average · ${ratingCount} rating${ratingCount === 1 ? '' : 's'}`
          : 'no ratings yet'}
      </p>

      {items.length > 0 && (
        <div>
          {items.map((r) => (
            <div key={r._id} className="ratingrow">
              <div>
                <div className="flex items-center gap-2">
                  <span style={{ fontWeight: 700, letterSpacing: '-.02em' }}>{r.learner?.name || 'Student'}</span>
                  <span className="mono" style={{ color: 'var(--accent)' }}>{'★'.repeat(r.score)}</span>
                </div>
                {r.comment && (
                  <p style={{ marginTop: 4, fontSize: 14, color: 'var(--muted)' }}>{r.comment}</p>
                )}
              </div>
              <span className="mono">{formatDate(r.createdAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
