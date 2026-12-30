const ApiError = require('../utils/apiError');

function extractId(ref) {
  if (!ref) return null;
  if (typeof ref === 'string') return ref;
  if (ref._id) return ref._id.toString();
  if (ref.id) return ref.id.toString();
  return ref.toString();
}

function authorizeVideoAccess({ user, session, now = Date.now() } = {}) {
  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const userId = extractId(user);
  if (!userId) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  const teacherId = extractId(session.teacher);
  const learnerId = extractId(session.learner);

  let role = null;
  if (userId === teacherId) {
    role = 'teacher';
  } else if (userId === learnerId) {
    role = 'learner';
  } else {
    throw new ApiError(403, 'FORBIDDEN', 'You are not a participant in this session');
  }

  if (session.status !== 'confirmed') {
    throw new ApiError(
      403,
      'VIDEO_NOT_PERMITTED',
      `Video calling is not available for a session that is ${session.status}`
    );
  }

  const startsAt = new Date(session.scheduledAt);
  const durationMinutes = Number(session.durationMinutes);
  if (Number.isNaN(startsAt.getTime()) || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid session schedule');
  }

  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60 * 1000);

  if (now < startsAt.getTime()) {
    throw new ApiError(403, 'SESSION_NOT_STARTED', 'Session has not started yet');
  }

  if (now >= endsAt.getTime()) {
    throw new ApiError(403, 'SESSION_ENDED', 'Session has already ended');
  }

  const remainingSeconds = Math.max(1, Math.floor((endsAt.getTime() - now) / 1000));

  return {
    role,
    sessionId: extractId(session),
    startsAt,
    endsAt,
    remainingSeconds,
    scheduleFingerprint: `${startsAt.toISOString()}_${durationMinutes}`,
  };
}

module.exports = { authorizeVideoAccess };
