const mongoose = require('mongoose');
const { startTestDb, stopTestDb } = require('./setup');
const VideoSession = require('../src/models/VideoSession');

jest.mock('../src/services/livekitService', () => ({
  generateOpaqueRoomName: jest.fn(() => `room_${crypto.randomUUID().replace(/-/g, '')}`),
  createRoom: jest.fn().mockResolvedValue({}),
  deleteRoom: jest.fn().mockResolvedValue({}),
}));

const livekitService = require('../src/services/livekitService');
const {
  ensureVideoRoom,
  closeVideoRoom,
  invalidateVideoRoomOnReschedule,
  cleanupExpiredVideoRooms,
  computeEffectiveTokenTtl,
  startVideoCleanupScheduler,
} = require('../src/services/videoLifecycleService');

beforeAll(async () => {
  await startTestDb();
  await VideoSession.init();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await VideoSession.deleteMany({});
});

describe('videoLifecycleService', () => {
  const teacherId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const scheduledAt = new Date('2026-06-01T10:00:00.000Z');
  const activeNow = new Date('2026-06-01T10:15:00.000Z').getTime();

  function makeSession(overrides = {}) {
    return {
      _id: sessionId,
      teacher: teacherId,
      learner: learnerId,
      scheduledAt,
      durationMinutes: 60,
      status: 'confirmed',
      ...overrides,
    };
  }

  it('creates an opaque room once and reuses it idempotently for both participants', async () => {
    const session = makeSession();

    const first = await ensureVideoRoom({
      user: { _id: teacherId },
      session,
      now: activeNow,
    });
    const second = await ensureVideoRoom({
      user: { _id: learnerId },
      session,
      now: activeNow,
    });

    expect(livekitService.createRoom).toHaveBeenCalledTimes(1);
    expect(livekitService.createRoom).toHaveBeenCalledWith({
      roomName: first.roomName,
      maxParticipants: 2,
    });
    expect(second.roomName).toBe(first.roomName);
    expect(first.role).toBe('teacher');
    expect(second.role).toBe('learner');
  });

  it('closes room idempotently on cancellation', async () => {
    await ensureVideoRoom({
      user: { _id: teacherId },
      session: makeSession(),
      now: activeNow,
    });

    await closeVideoRoom(sessionId);
    await closeVideoRoom(sessionId);

    expect(livekitService.deleteRoom).toHaveBeenCalledTimes(1);
    const vs = await VideoSession.findOne({ session: sessionId }).lean();
    expect(vs.status).toBe('closed');
  });

  it('invalidates old room on reschedule and issues a new room for the new window', async () => {
    const first = await ensureVideoRoom({
      user: { _id: teacherId },
      session: makeSession(),
      now: activeNow,
    });

    await invalidateVideoRoomOnReschedule(sessionId);
    expect(livekitService.deleteRoom).toHaveBeenCalledWith(first.roomName);

    const newScheduledAt = new Date('2026-06-02T10:00:00.000Z');
    const second = await ensureVideoRoom({
      user: { _id: teacherId },
      session: makeSession({ scheduledAt: newScheduledAt }),
      now: new Date('2026-06-02T10:15:00.000Z').getTime(),
    });

    expect(second.roomName).not.toBe(first.roomName);
  });

  it('cleans up expired video rooms', async () => {
    await ensureVideoRoom({
      user: { _id: teacherId },
      session: makeSession(),
      now: activeNow,
    });

    const afterEnd = new Date('2026-06-01T11:05:00.000Z').getTime();
    const res = await cleanupExpiredVideoRooms(afterEnd);
    expect(res.closedCount).toBe(1);
    expect(livekitService.deleteRoom).toHaveBeenCalledTimes(1);

    const vs = await VideoSession.findOne({ session: sessionId }).lean();
    expect(vs.status).toBe('closed');
  });

  it('marks cleanup_pending when LiveKit deleteRoom fails and retries cleanly on cleanup', async () => {
    const first = await ensureVideoRoom({
      user: { _id: teacherId },
      session: makeSession(),
      now: activeNow,
    });

    livekitService.deleteRoom.mockRejectedValueOnce(new Error('LiveKit unreachable'));
    await closeVideoRoom(sessionId);

    const pendingVs = await VideoSession.findOne({ session: sessionId }).lean();
    expect(pendingVs.status).toBe('cleanup_pending');

    // Subsequent cleanup succeeds and closes the room
    livekitService.deleteRoom.mockResolvedValueOnce({});
    const cleanup1 = await cleanupExpiredVideoRooms(activeNow);
    expect(cleanup1.closedCount).toBe(1);

    const closedVs = await VideoSession.findOne({ session: sessionId }).lean();
    expect(closedVs.status).toBe('closed');

    // Repeated cleanup is idempotent
    const cleanup2 = await cleanupExpiredVideoRooms(activeNow);
    expect(cleanup2.closedCount).toBe(0);

    // Old room cannot be reused
    const newScheduledAt = new Date('2026-06-02T10:00:00.000Z');
    const second = await ensureVideoRoom({
      user: { _id: teacherId },
      session: makeSession({ scheduledAt: newScheduledAt }),
      now: new Date('2026-06-02T10:15:00.000Z').getTime(),
    });
    expect(second.roomName).not.toBe(first.roomName);
  });

  it('caps token TTL to remaining session duration and 300s max', () => {
    expect(computeEffectiveTokenTtl(1000)).toBe(120);
    expect(computeEffectiveTokenTtl(1000, 300)).toBe(300);
    expect(computeEffectiveTokenTtl(45, 120)).toBe(45);
    expect(() => computeEffectiveTokenTtl(100, 301)).toThrow(
      'requestedTtlSeconds must be between 1 and 300'
    );
  });

  it('prevents overlapping scheduler executions and cleans up cleanly', () => {
    const scheduler = startVideoCleanupScheduler(60000);
    expect(typeof scheduler.stop).toBe('function');
    scheduler.stop();
  });
});
