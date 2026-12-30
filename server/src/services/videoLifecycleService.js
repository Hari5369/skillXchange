const VideoSession = require('../models/VideoSession');
const { authorizeVideoAccess } = require('./videoAuthorizationService');
const {
  generateOpaqueRoomName,
  createRoom,
  deleteRoom,
} = require('./livekitService');
const { invalidateKeyExchangesForSession } = require('./videoKeyExchangeService');

async function ensureVideoRoom({ user, session, now = Date.now() } = {}) {
  const auth = authorizeVideoAccess({ user, session, now });

  const existing = await VideoSession.findOne({ session: session._id });
  if (
    existing &&
    existing.status === 'active' &&
    new Date(existing.expiresAt).getTime() > now
  ) {
    return {
      roomName: existing.roomName,
      role: auth.role,
      startsAt: auth.startsAt,
      endsAt: auth.endsAt,
      remainingSeconds: auth.remainingSeconds,
    };
  }

  const roomName = generateOpaqueRoomName();
  await createRoom({ roomName, maxParticipants: 2 });

  await VideoSession.findOneAndUpdate(
    { session: session._id },
    {
      $set: {
        roomName,
        status: 'active',
        expiresAt: auth.endsAt,
        closedAt: null,
      },
    },
    { upsert: true, new: true }
  );

  return {
    roomName,
    role: auth.role,
    startsAt: auth.startsAt,
    endsAt: auth.endsAt,
    remainingSeconds: auth.remainingSeconds,
  };
}

async function closeVideoRoom(sessionId) {
  await invalidateKeyExchangesForSession(sessionId);
  const videoSession = await VideoSession.findOne({ session: sessionId });
  if (!videoSession || videoSession.status === 'closed') {
    return videoSession;
  }

  try {
    await deleteRoom(videoSession.roomName);
    videoSession.status = 'closed';
    videoSession.closedAt = new Date();
  } catch (err) {
    console.error('LiveKit deleteRoom failed; marking cleanup_pending:', err.message);
    videoSession.status = 'cleanup_pending';
  }

  await videoSession.save();
  return videoSession;
}

async function invalidateVideoRoomOnReschedule(sessionId) {
  return closeVideoRoom(sessionId);
}

async function cleanupExpiredVideoRooms(now = Date.now()) {
  const pendingOrExpired = await VideoSession.find({
    $or: [
      { status: 'cleanup_pending' },
      { status: 'active', expiresAt: { $lte: new Date(now) } },
    ],
  });

  let closedCount = 0;
  for (const vs of pendingOrExpired) {
    await invalidateKeyExchangesForSession(vs.session, now);
    try {
      await deleteRoom(vs.roomName);
      vs.status = 'closed';
      vs.closedAt = new Date(now);
      await vs.save();
      closedCount += 1;
    } catch (err) {
      console.error('LiveKit deleteRoom failed during cleanup:', err.message);
      if (vs.status !== 'cleanup_pending') {
        vs.status = 'cleanup_pending';
        await vs.save();
      }
    }
  }

  return { closedCount };
}

function computeEffectiveTokenTtl(remainingSeconds, requestedTtlSeconds = 120) {
  const remaining = Math.floor(Number(remainingSeconds));
  if (!Number.isFinite(remaining) || remaining <= 0) {
    throw new Error('Session has already ended');
  }
  const requested = Number(requestedTtlSeconds);
  if (!Number.isFinite(requested) || requested <= 0 || requested > 300) {
    throw new Error('requestedTtlSeconds must be between 1 and 300');
  }
  return Math.min(requested, remaining, 300);
}

function startVideoCleanupScheduler(intervalMs = 30000) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await cleanupExpiredVideoRooms();
    } catch (err) {
      console.error('Scheduled video room cleanup failed:', err.message);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return {
    stop() {
      clearInterval(timer);
    },
    tick,
  };
}

module.exports = {
  ensureVideoRoom,
  closeVideoRoom,
  invalidateVideoRoomOnReschedule,
  cleanupExpiredVideoRooms,
  computeEffectiveTokenTtl,
  startVideoCleanupScheduler,
};
