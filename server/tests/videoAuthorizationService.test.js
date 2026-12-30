const mongoose = require('mongoose');
const { authorizeVideoAccess } = require('../src/services/videoAuthorizationService');

describe('videoAuthorizationService', () => {
  const teacherId = new mongoose.Types.ObjectId();
  const learnerId = new mongoose.Types.ObjectId();
  const outsiderId = new mongoose.Types.ObjectId();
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

  it('authorizes the session teacher within the confirmed window', () => {
    const res = authorizeVideoAccess({
      user: { _id: teacherId },
      session: makeSession(),
      now: activeNow,
    });
    expect(res.role).toBe('teacher');
    expect(res.remainingSeconds).toBe(45 * 60);
    expect(res.scheduleFingerprint).toBe('2026-06-01T10:00:00.000Z_60');
  });

  it('authorizes the session learner within the confirmed window', () => {
    const res = authorizeVideoAccess({
      user: { _id: learnerId },
      session: makeSession(),
      now: activeNow,
    });
    expect(res.role).toBe('learner');
    expect(res.remainingSeconds).toBe(45 * 60);
  });

  it('rejects authenticated non-participants', () => {
    expect(() =>
      authorizeVideoAccess({
        user: { _id: outsiderId },
        session: makeSession(),
        now: activeNow,
      })
    ).toThrow('You are not a participant in this session');
  });

  it('rejects missing session', () => {
    expect(() =>
      authorizeVideoAccess({
        user: { _id: teacherId },
        session: null,
        now: activeNow,
      })
    ).toThrow('Session not found');
  });

  it('rejects cancelled, pending, completed, and expired sessions', () => {
    for (const status of [
      'pending_payment',
      'completed',
      'cancelled_by_learner',
      'cancelled_by_teacher',
      'expired',
    ]) {
      expect(() =>
        authorizeVideoAccess({
          user: { _id: teacherId },
          session: makeSession({ status }),
          now: activeNow,
        })
      ).toThrow(`Video calling is not available for a session that is ${status}`);
    }
  });

  it('rejects early joins before scheduledAt', () => {
    const earlyNow = new Date('2026-06-01T09:59:59.000Z').getTime();
    expect(() =>
      authorizeVideoAccess({
        user: { _id: learnerId },
        session: makeSession(),
        now: earlyNow,
      })
    ).toThrow('Session has not started yet');
  });

  it('rejects expired joins at or after session end time', () => {
    const endNow = new Date('2026-06-01T11:00:00.000Z').getTime();
    expect(() =>
      authorizeVideoAccess({
        user: { _id: teacherId },
        session: makeSession(),
        now: endNow,
      })
    ).toThrow('Session has already ended');
  });

  it('changes scheduleFingerprint when a session is rescheduled', () => {
    const before = authorizeVideoAccess({
      user: { _id: teacherId },
      session: makeSession(),
      now: activeNow,
    });
    const rescheduledAt = new Date('2026-06-02T10:00:00.000Z');
    const after = authorizeVideoAccess({
      user: { _id: teacherId },
      session: makeSession({ scheduledAt: rescheduledAt }),
      now: new Date('2026-06-02T10:15:00.000Z').getTime(),
    });
    expect(before.scheduleFingerprint).not.toBe(after.scheduleFingerprint);
  });
});
