import { Link } from 'react-router-dom';
import Badge from '../common/Badge';
import { formatDateTime } from '../../utils/format';
import { formatINR } from '../../utils/money';

function statusBadge(status) {
  if (status === 'confirmed') return <Badge variant="accent">confirmed</Badge>;
  if (status === 'completed') return <Badge variant="charcoal">completed</Badge>;
  return <Badge variant="muted">{status}</Badge>;
}

export default function SessionCard({ session, role, currentUserId }) {
  const resolvedRole =
    role === 'all' && currentUserId
      ? (session.teacher?.id || session.teacher?._id) === currentUserId
        ? 'teacher'
        : 'learner'
      : role;
  const otherPerson = resolvedRole === 'teacher' ? session.learner : session.teacher;
  const roleLabel = resolvedRole === 'teacher' ? 'Tutor' : 'Learner';

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-charcoal/15 bg-offwhite p-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-charcoal">
            {session.skill?.name || 'Skill session'} · {otherPerson?.name || 'Participant'}
          </p>
          <Badge variant="muted">{roleLabel}</Badge>
        </div>

        {otherPerson?.ratingCount > 0 && (
          <p className="text-xs text-charcoal/65">
            Rating: {otherPerson.ratingAvg} ★ ({otherPerson.ratingCount})
          </p>
        )}

        <p className="text-xs text-charcoal/70">
          {formatDateTime(session.scheduledAt)} · {session.durationMinutes || 60} min
        </p>

        {session.refundAmount > 0 && (
          <p className="text-xs font-semibold text-charcoal">
            Refunded {formatINR(session.refundAmount)}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {statusBadge(session.status)}
        {session.paymentStatus && (
          <Badge variant="muted">payment: {session.paymentStatus}</Badge>
        )}
        <Link
          to={`/sessions/${session._id}`}
          className="ml-1 text-xs font-semibold text-charcoal underline"
        >
          Details
        </Link>
      </div>
    </div>
  );
}
