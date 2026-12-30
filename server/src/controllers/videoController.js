const mongoose = require('mongoose');
const Session = require('../models/Session');
const VideoSession = require('../models/VideoSession');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  getLiveKitConfig,
  deriveParticipantIdentity,
  generateRoomToken,
} = require('../services/livekitService');
const {
  ensureVideoRoom,
  computeEffectiveTokenTtl,
} = require('../services/videoLifecycleService');
const {
  submitPublicKey,
  getKeyExchange,
  confirmKeyExchange,
  abortKeyExchange,
} = require('../services/videoKeyExchangeService');

function assertParticipant(session, userId) {
  const uid = userId.toString();
  if (session.teacher.toString() === uid) return 'teacher';
  if (session.learner.toString() === uid) return 'learner';
  throw new ApiError(403, 'FORBIDDEN', 'You are not a participant in this session');
}

const joinVideo = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const session = await Session.findById(sessionId);
  const room = await ensureVideoRoom({ user: req.user, session });

  let ttlSeconds;
  try {
    ttlSeconds = computeEffectiveTokenTtl(
      room.remainingSeconds,
      req.body?.ttlSeconds
    );
  } catch (err) {
    throw new ApiError(400, 'VALIDATION_ERROR', err.message);
  }

  const { url } = getLiveKitConfig();
  const identity = deriveParticipantIdentity({
    roomName: room.roomName,
    role: room.role,
  });
  const token = await generateRoomToken({
    roomName: room.roomName,
    identity,
    ttlSeconds,
  });

  res.status(200).json({
    url,
    token,
    roomName: room.roomName,
    role: room.role,
    expiresAt: room.endsAt,
    ttlSeconds,
  });
});

const getVideoStatus = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const session = await Session.findById(sessionId).lean();
  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  assertParticipant(session, req.user._id);

  const videoSession = await VideoSession.findOne({ session: session._id }).lean();
  const startsAt = new Date(session.scheduledAt);
  const endsAt = new Date(startsAt.getTime() + Number(session.durationMinutes) * 60 * 1000);
  const now = Date.now();
  const canJoin =
    session.status === 'confirmed' &&
    now >= startsAt.getTime() &&
    now < endsAt.getTime();

  res.status(200).json({
    status: videoSession?.status || 'not_started',
    canJoin,
    startsAt,
    endsAt,
  });
});

const leaveVideo = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const session = await Session.findById(sessionId).lean();
  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  assertParticipant(session, req.user._id);

  res.status(200).json({ left: true });
});

const submitVideoKeyExchange = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }
  const session = await Session.findById(sessionId);
  const exchange = await submitPublicKey({
    user: req.user,
    session,
    publicKey: req.body?.publicKey,
  });
  res.status(200).json({ exchange });
});

const getVideoKeyExchange = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }
  const session = await Session.findById(sessionId);
  const exchange = await getKeyExchange({ user: req.user, session });
  res.status(200).json({ exchange });
});

const confirmVideoKeyExchange = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }
  const session = await Session.findById(sessionId);
  const exchange = await confirmKeyExchange({
    user: req.user,
    session,
    exchangeId: req.body?.exchangeId,
  });
  res.status(200).json({ exchange });
});

const abortVideoKeyExchange = asyncHandler(async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }
  const session = await Session.findById(sessionId);
  const exchange = await abortKeyExchange({
    user: req.user,
    session,
    exchangeId: req.body?.exchangeId,
  });
  res.status(200).json({ exchange });
});

module.exports = {
  joinVideo,
  getVideoStatus,
  leaveVideo,
  submitVideoKeyExchange,
  getVideoKeyExchange,
  confirmVideoKeyExchange,
  abortVideoKeyExchange,
};
