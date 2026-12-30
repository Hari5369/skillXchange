const crypto = require('crypto');
const VideoSession = require('../models/VideoSession');
const VideoKeyExchange = require('../models/VideoKeyExchange');
const ApiError = require('../utils/apiError');
const { authorizeVideoAccess } = require('./videoAuthorizationService');
const { deriveParticipantIdentity } = require('./livekitService');

const EXCHANGE_TTL_SECONDS = 120;
const MAX_PUBLIC_KEY_BASE64_LEN = 200;

function validateP256PublicKeyBase64(publicKey) {
  if (
    typeof publicKey !== 'string' ||
    publicKey.trim() === '' ||
    publicKey.length > MAX_PUBLIC_KEY_BASE64_LEN
  ) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid publicKey format');
  }

  let buf;
  try {
    buf = Buffer.from(publicKey, 'base64');
  } catch {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid publicKey base64 encoding');
  }

  // Uncompressed P-256 EC point is 65 bytes starting with 0x04
  if (buf.length !== 65 || buf[0] !== 0x04 || buf.toString('base64') !== publicKey) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'publicKey must be a valid uncompressed P-256 key');
  }
}

async function requireActiveVideoSession(sessionId, now) {
  const videoSession = await VideoSession.findOne({ session: sessionId }).lean();
  if (!videoSession || videoSession.status !== 'active') {
    throw new ApiError(
      409,
      'VIDEO_SESSION_UNAVAILABLE',
      'No active video room for this session'
    );
  }
  if (new Date(videoSession.expiresAt).getTime() <= now) {
    throw new ApiError(403, 'SESSION_ENDED', 'Video session has expired');
  }
  return videoSession;
}

function sanitizeExchange(doc, role) {
  return {
    exchangeId: doc.exchangeId,
    roomName: doc.roomName,
    role,
    teacherIdentity: doc.teacherIdentity,
    learnerIdentity: doc.learnerIdentity,
    status: doc.status,
    teacherPublicKey: doc.teacherPublicKey,
    learnerPublicKey: doc.learnerPublicKey,
    teacherConfirmed: doc.teacherConfirmed,
    learnerConfirmed: doc.learnerConfirmed,
    expiresAt: doc.expiresAt,
  };
}

async function expireIfStale(doc, now) {
  if (doc && doc.status !== 'closed' && new Date(doc.expiresAt).getTime() <= now) {
    await VideoKeyExchange.updateOne(
      { _id: doc._id, status: { $ne: 'closed' } },
      { $set: { status: 'closed', closedAt: new Date(now) } }
    );
    return true;
  }
  return false;
}

async function getOrCreateOpenExchange({ session, videoSession, now }) {
  let existing = await VideoKeyExchange.findOne({
    session: session._id,
    roomName: videoSession.roomName,
    status: { $ne: 'closed' },
  });

  if (existing) {
    if (await expireIfStale(existing, now)) {
      throw new ApiError(410, 'EXCHANGE_EXPIRED', 'Key exchange has expired');
    }
    return existing;
  }

  const teacherIdentity = deriveParticipantIdentity({
    roomName: videoSession.roomName,
    role: 'teacher',
  });
  const learnerIdentity = deriveParticipantIdentity({
    roomName: videoSession.roomName,
    role: 'learner',
  });

  try {
    return await VideoKeyExchange.create({
      exchangeId: crypto.randomUUID(),
      session: session._id,
      roomName: videoSession.roomName,
      teacherIdentity,
      learnerIdentity,
      status: 'waiting_for_peer',
      expiresAt: new Date(now + EXCHANGE_TTL_SECONDS * 1000),
    });
  } catch (err) {
    if (err.code === 11000) {
      return VideoKeyExchange.findOne({
        session: session._id,
        roomName: videoSession.roomName,
        status: { $ne: 'closed' },
      });
    }
    throw err;
  }
}

async function submitPublicKey({ user, session, publicKey, now = Date.now() } = {}) {
  validateP256PublicKeyBase64(publicKey);
  const auth = authorizeVideoAccess({ user, session, now });
  const videoSession = await requireActiveVideoSession(session._id, now);
  const exchange = await getOrCreateOpenExchange({ session, videoSession, now });

  const keyField = auth.role === 'teacher' ? 'teacherPublicKey' : 'learnerPublicKey';
  const peerField = auth.role === 'teacher' ? 'learnerPublicKey' : 'teacherPublicKey';

  if (exchange[keyField] !== null) {
    if (exchange[keyField] === publicKey) {
      return sanitizeExchange(exchange, auth.role);
    }
    throw new ApiError(409, 'KEY_CONFLICT', 'A different public key has already been submitted');
  }

  const updated = await VideoKeyExchange.findOneAndUpdate(
    {
      _id: exchange._id,
      status: { $in: ['waiting_for_peer', 'keys_exchanged'] },
      [keyField]: null,
      expiresAt: { $gt: new Date(now) },
    },
    { $set: { [keyField]: publicKey } },
    { new: true }
  );

  if (!updated) {
    const latest = await VideoKeyExchange.findById(exchange._id);
    if (!latest || latest.status === 'closed' || (await expireIfStale(latest, now))) {
      throw new ApiError(410, 'EXCHANGE_EXPIRED', 'Key exchange is closed or expired');
    }
    if (latest[keyField] === publicKey) {
      return sanitizeExchange(latest, auth.role);
    }
    throw new ApiError(409, 'KEY_CONFLICT', 'A different public key has already been submitted');
  }

  if (updated[keyField] && updated[peerField] && updated.status === 'waiting_for_peer') {
    const transitioned = await VideoKeyExchange.findOneAndUpdate(
      { _id: updated._id, status: 'waiting_for_peer' },
      { $set: { status: 'verification_pending' } },
      { new: true }
    );
    if (transitioned) {
      return sanitizeExchange(transitioned, auth.role);
    }
  }

  return sanitizeExchange(updated, auth.role);
}

async function getKeyExchange({ user, session, now = Date.now() } = {}) {
  const auth = authorizeVideoAccess({ user, session, now });
  const videoSession = await requireActiveVideoSession(session._id, now);
  const exchange = await VideoKeyExchange.findOne({
    session: session._id,
    roomName: videoSession.roomName,
    status: { $ne: 'closed' },
  });

  if (!exchange) {
    throw new ApiError(404, 'NOT_FOUND', 'No active key exchange found');
  }
  if (await expireIfStale(exchange, now)) {
    throw new ApiError(410, 'EXCHANGE_EXPIRED', 'Key exchange has expired');
  }

  return sanitizeExchange(exchange, auth.role);
}

async function confirmKeyExchange({ user, session, exchangeId, now = Date.now() } = {}) {
  if (!exchangeId || typeof exchangeId !== 'string') {
    throw new ApiError(400, 'VALIDATION_ERROR', 'exchangeId is required');
  }

  const auth = authorizeVideoAccess({ user, session, now });
  const videoSession = await requireActiveVideoSession(session._id, now);

  const exchange = await VideoKeyExchange.findOne({
    session: session._id,
    roomName: videoSession.roomName,
    exchangeId,
  });

  if (!exchange || exchange.status === 'closed') {
    throw new ApiError(409, 'EXCHANGE_CLOSED', 'Key exchange is closed');
  }
  if (await expireIfStale(exchange, now)) {
    throw new ApiError(410, 'EXCHANGE_EXPIRED', 'Key exchange has expired');
  }
  if (exchange.status !== 'verification_pending' && exchange.status !== 'verified') {
    throw new ApiError(409, 'INVALID_STATE', 'Both public keys must be exchanged before confirmation');
  }

  const confirmField = auth.role === 'teacher' ? 'teacherConfirmed' : 'learnerConfirmed';
  const updated = await VideoKeyExchange.findOneAndUpdate(
    { _id: exchange._id, status: { $in: ['verification_pending', 'verified'] } },
    { $set: { [confirmField]: true } },
    { new: true }
  );

  if (updated.teacherConfirmed && updated.learnerConfirmed && updated.status === 'verification_pending') {
    const verified = await VideoKeyExchange.findOneAndUpdate(
      { _id: updated._id, status: 'verification_pending' },
      { $set: { status: 'verified' } },
      { new: true }
    );
    if (verified) {
      return sanitizeExchange(verified, auth.role);
    }
  }

  return sanitizeExchange(updated, auth.role);
}

async function abortKeyExchange({ user, session, exchangeId, now = Date.now() } = {}) {
  const auth = authorizeVideoAccess({ user, session, now });
  const query = { session: session._id, status: { $ne: 'closed' } };
  if (exchangeId) query.exchangeId = exchangeId;

  const updated = await VideoKeyExchange.findOneAndUpdate(
    query,
    { $set: { status: 'closed', closedAt: new Date(now) } },
    { new: true }
  );

  return updated ? sanitizeExchange(updated, auth.role) : { status: 'closed', role: auth.role };
}

async function invalidateKeyExchangesForSession(sessionId, now = Date.now()) {
  await VideoKeyExchange.updateMany(
    { session: sessionId, status: { $ne: 'closed' } },
    { $set: { status: 'closed', closedAt: new Date(now) } }
  );
}

module.exports = {
  validateP256PublicKeyBase64,
  submitPublicKey,
  getKeyExchange,
  confirmKeyExchange,
  abortKeyExchange,
  invalidateKeyExchangesForSession,
};
