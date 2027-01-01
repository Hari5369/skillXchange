const crypto = require('crypto');
const { AccessToken, RoomServiceClient } = require('livekit-server-sdk');
const ApiError = require('../utils/apiError');

function getLiveKitConfig() {
  const url = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;

  if (!url || !apiKey || !apiSecret) {
    throw new ApiError(
      500,
      'LIVEKIT_CONFIG_ERROR',
      'LiveKit configuration is incomplete'
    );
  }

  return { url, apiKey, apiSecret };
}

function generateOpaqueRoomName() {
  return `room_${crypto.randomBytes(16).toString('hex')}`;
}

function generateOpaqueIdentity() {
  return `usr_${crypto.randomBytes(16).toString('hex')}`;
}

function deriveParticipantIdentity({ roomName, role }) {
  const { apiSecret } = getLiveKitConfig();
  const digest = crypto
    .createHmac('sha256', apiSecret)
    .update(`${roomName}:${role}`)
    .digest('hex')
    .slice(0, 32);
  return `usr_${digest}`;
}

function createRoomServiceClient() {
  const { url, apiKey, apiSecret } = getLiveKitConfig();
  return new RoomServiceClient(url, apiKey, apiSecret);
}

const DEFAULT_TTL_SECONDS = 120;
const MAX_TTL_SECONDS = 300;

async function createRoom({ roomName = generateOpaqueRoomName(), maxParticipants = 2 } = {}) {
  const client = createRoomServiceClient();
  const safeMax = Math.max(1, Math.min(2, Number(maxParticipants) || 2));
  try {
    return await client.createRoom({
      name: roomName,
      maxParticipants: safeMax,
    });
  } catch (err) {
    throw new ApiError(502, 'LIVEKIT_ERROR', 'Failed to create LiveKit room');
  }
}

function isRoomNotFoundError(err) {
  if (!err) return false;
  if (err.status === 404 || err.statusCode === 404 || err.code === 404) {
    return true;
  }
  if (typeof err.code === 'string' && err.code.toLowerCase() === 'not_found') {
    return true;
  }
  if (typeof err.message === 'string' && /not_found|does not exist/i.test(err.message)) {
    return true;
  }
  return false;
}

async function deleteRoom(roomName) {
  if (!roomName || typeof roomName !== 'string') {
    throw new ApiError(400, 'VALIDATION_ERROR', 'roomName is required');
  }
  const client = createRoomServiceClient();
  try {
    return await client.deleteRoom(roomName);
  } catch (err) {
    if (isRoomNotFoundError(err)) {
      return { deleted: true, alreadyDeleted: true };
    }
    console.error('LiveKit deleteRoom original error:', {
      name: err?.name,
      message: err?.message,
      code: err?.code,
      status: err?.status,
      statusCode: err?.statusCode,
    });
    throw new ApiError(502, 'LIVEKIT_ERROR', 'Failed to delete LiveKit room');
  }
}

async function generateRoomToken({
  roomName,
  identity = generateOpaqueIdentity(),
  ttlSeconds = DEFAULT_TTL_SECONDS,
} = {}) {
  if (!roomName || typeof roomName !== 'string') {
    throw new ApiError(400, 'VALIDATION_ERROR', 'roomName is required');
  }
  const ttl = Number(ttlSeconds);
  if (!Number.isFinite(ttl) || ttl <= 0 || ttl > MAX_TTL_SECONDS) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `ttlSeconds must be between 1 and ${MAX_TTL_SECONDS}`
    );
  }

  const { apiKey, apiSecret } = getLiveKitConfig();
  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    ttl,
  });

  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

module.exports = {
  getLiveKitConfig,
  generateOpaqueRoomName,
  generateOpaqueIdentity,
  deriveParticipantIdentity,
  createRoom,
  deleteRoom,
  generateRoomToken,
};
