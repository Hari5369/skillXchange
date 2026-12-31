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
    <div className="sess">
      <div>
        <div className="sess__t">
          {session.skill?.name || 'Skill session'} <span>· {otherPerson?.name || 'Participant'}</span>
        </div>
        <div className="sess__meta">
          {formatDateTime(session.scheduledAt)} · {session.durationMinutes || 60} min
          {otherPerson?.ratingCount > 0
            ? ` · ${otherPerson.ratingAvg} ★ (${otherPerson.ratingCount})`
            : ''}
        </div>
        {session.refundAmount > 0 && (
          <div className="sess__meta" style={{ color: 'var(--accent)' }}>
            Refunded {formatINR(session.refundAmount)}
          </div>
        )}
      </div>

      <div className="sess__side">
        <div className="sess__tags">
          {statusBadge(session.status)}
          <Badge variant="muted">{roleLabel}</Badge>
          {session.paymentStatus && <Badge variant="muted">payment: {session.paymentStatus}</Badge>}
        </div>
        <Link to={`/sessions/${session._id}`} className="linkline">details</Link>
      </div>
    </div>
  );
}
