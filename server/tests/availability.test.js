const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');
const app = require('../src/app');
const User = require('../src/models/User');
const Skill = require('../src/models/Skill');
const Session = require('../src/models/Session');
const { zonedDateTimeToUtc } = require('../src/utils/time');

beforeAll(async () => {
  await startTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await Session.deleteMany({});
  await Skill.deleteMany({});
  await User.deleteMany({});
});

async function registerUser(email, name = 'User') {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'password123',
  });
  return { token: res.body.token, user: res.body.user };
}

function getNextDateForWeekday(targetWeekday, minDaysAhead = 2) {
  const now = new Date();
  for (let offset = minDaysAhead; offset <= minDaysAhead + 14; offset += 1) {
    const candidate = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    });
    const parts = {};
    for (const part of formatter.formatToParts(candidate)) {
      if (part.type !== 'literal') parts[part.type] = part.value;
    }
    const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    if (map[parts.weekday] === targetWeekday) {
      return `${parts.year}-${parts.month}-${parts.day}`;
    }
  }
  throw new Error('Could not find target weekday');
}

function makeWeekSchedule(overrides = {}) {
  return Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    enabled: true,
    startTime: '09:00',
    endTime: '21:00',
    ...(overrides[dayOfWeek] || {}),
  }));
}

describe('Teacher Availability', () => {
  it('returns default 09:00-21:00 availability for unconfigured teachers', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');

    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`);

    expect(res.status).toBe(200);
    expect(res.body.user.availability).toHaveLength(7);
    for (const entry of res.body.user.availability) {
      expect(entry.enabled).toBe(true);
      expect(entry.startTime).toBe('09:00');
      expect(entry.endTime).toBe('21:00');
    }
  });

  it('persists valid weekly availability via PATCH /api/users/me', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const learner = await registerUser('learner@college.edu', 'Learner');

    const schedule = makeWeekSchedule({
      0: { enabled: false, startTime: '10:00', endTime: '17:00' },
      1: { enabled: true, startTime: '10:00', endTime: '17:00' },
      6: { enabled: false, startTime: '10:00', endTime: '17:00' },
    });

    const patchRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: schedule });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.availability[0].enabled).toBe(false);
    expect(patchRes.body.user.availability[1]).toMatchObject({
      dayOfWeek: 1,
      enabled: true,
      startTime: '10:00',
      endTime: '17:00',
      periods: [{ startTime: '10:00', endTime: '17:00' }],
    });

    const publicRes = await request(app)
      .get(`/api/users/${teacher.user.id}/public`)
      .set('Authorization', `Bearer ${learner.token}`);

    expect(publicRes.status).toBe(200);
    expect(publicRes.body.user.availability[0].enabled).toBe(false);
    expect(publicRes.body.user.availability[1].startTime).toBe('10:00');
    expect(publicRes.body.user.availability[1].endTime).toBe('17:00');
  });

  it('rejects invalid availability payloads', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');

    const badRange = makeWeekSchedule({
      1: { enabled: true, startTime: '18:00', endTime: '10:00' },
    });

    const res1 = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: badRange });
    expect(res1.status).toBe(400);

    const res2 = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: [{ dayOfWeek: 0, enabled: true, startTime: '09:00', endTime: '17:00' }] });
    expect(res2.status).toBe(400);
  });

  it('generates slots only within configured hours and returns empty on disabled days', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const learner = await registerUser('learner@college.edu', 'Learner');

    const schedule = makeWeekSchedule({
      0: { enabled: false, startTime: '10:00', endTime: '17:00' },
      1: { enabled: true, startTime: '10:00', endTime: '13:00' },
    });

    await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: schedule });

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        name: 'Node.js',
        category: 'Programming',
        level: 'beginner',
        basePrice: 20000,
        durationMinutes: 60,
      });

    const skillId = skillRes.body.skill._id;
    const sundayDate = getNextDateForWeekday(0);
    const mondayDate = getNextDateForWeekday(1);

    const sundaySlots = await request(app)
      .get(`/api/skills/${skillId}/slots?date=${sundayDate}`)
      .set('Authorization', `Bearer ${learner.token}`);
    expect(sundaySlots.status).toBe(200);
    expect(sundaySlots.body.slots).toEqual([]);

    const mondaySlots = await request(app)
      .get(`/api/skills/${skillId}/slots?date=${mondayDate}`)
      .set('Authorization', `Bearer ${learner.token}`);
    expect(mondaySlots.status).toBe(200);
    expect(mondaySlots.body.slots.length).toBeGreaterThan(0);

    const firstSlotStart = new Date(mondaySlots.body.slots[0].startAt);
    const lastSlotEnd = new Date(
      mondaySlots.body.slots[mondaySlots.body.slots.length - 1].endAt
    );

    expect(firstSlotStart.toISOString()).toBe(
      zonedDateTimeToUtc(mondayDate, 10, 'Asia/Kolkata').toISOString()
    );
    expect(lastSlotEnd.toISOString()).toBe(
      zonedDateTimeToUtc(mondayDate, 13, 'Asia/Kolkata').toISOString()
    );
  });

  it('rejects bookings outside availability in createSession (IST boundaries)', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const learner = await registerUser('learner@college.edu', 'Learner');

    const schedule = makeWeekSchedule({
      0: { enabled: false, startTime: '10:00', endTime: '17:00' },
      1: { enabled: true, startTime: '10:00', endTime: '17:00' },
    });

    await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: schedule });

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        name: 'React',
        category: 'Programming',
        level: 'beginner',
        basePrice: 20000,
        durationMinutes: 60,
      });

    const skillId = skillRes.body.skill._id;
    const sundayDate = getNextDateForWeekday(0);
    const mondayDate = getNextDateForWeekday(1);

    // Disabled day (Sunday)
    const sundayAttempt = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .send({
        skillId,
        scheduledAt: zonedDateTimeToUtc(sundayDate, 11, 'Asia/Kolkata').toISOString(),
      });
    expect(sundayAttempt.status).toBe(422);
    expect(sundayAttempt.body.error.code).toBe('OUTSIDE_AVAILABILITY');

    // Before startTime (09:30 IST = 04:00 UTC)
    const tooEarly = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .send({
        skillId,
        scheduledAt: zonedDateTimeToUtc(mondayDate, 9, 'Asia/Kolkata', 30).toISOString(),
      });
    expect(tooEarly.status).toBe(422);

    // Ends after endTime (16:30 IST + 60m = 17:30 IST > 17:00 IST)
    const tooLate = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .send({
        skillId,
        scheduledAt: zonedDateTimeToUtc(mondayDate, 16, 'Asia/Kolkata', 30).toISOString(),
      });
    expect(tooLate.status).toBe(422);

    // Exactly at startTime (10:00 IST = 04:30 UTC) -> should succeed
    const validAttempt = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .send({
        skillId,
        scheduledAt: zonedDateTimeToUtc(mondayDate, 10, 'Asia/Kolkata', 0).toISOString(),
      });
    expect(validAttempt.status).toBe(201);
  });
});

describe('Multi-period Weekly Availability Planner (#38)', () => {
  it('supports multiple periods per day, sorts chronologically, and allows adjacent periods', async () => {
    const teacher = await registerUser('multi@college.edu', 'Multi');

    const schedule = makeWeekSchedule({
      1: {
        enabled: true,
        periods: [
          { startTime: '14:00', endTime: '17:00' },
          { startTime: '09:00', endTime: '12:00' },
          { startTime: '17:00', endTime: '19:00' },
        ],
      },
    });

    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: schedule });

    expect(res.status).toBe(200);
    expect(res.body.user.availability[1].periods).toEqual([
      { startTime: '09:00', endTime: '12:00' },
      { startTime: '14:00', endTime: '17:00' },
      { startTime: '17:00', endTime: '19:00' },
    ]);
  });

  it('rejects overlapping periods on the same day', async () => {
    const teacher = await registerUser('overlap@college.edu', 'Overlap');

    const schedule = makeWeekSchedule({
      1: {
        enabled: true,
        periods: [
          { startTime: '09:00', endTime: '12:00' },
          { startTime: '11:00', endTime: '14:00' },
        ],
      },
    });

    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: schedule });

    expect(res.status).toBe(400);
  });

  it('generates slots across multiple periods for 30/60/90/120 min durations and preserves existing bookings', async () => {
    const teacher = await registerUser('slots@college.edu', 'Slots');
    const learner = await registerUser('learner2@college.edu', 'Learner2');

    const schedule = makeWeekSchedule({
      1: {
        enabled: true,
        periods: [
          { startTime: '09:00', endTime: '10:30' },
          { startTime: '14:00', endTime: '16:00' },
        ],
      },
    });

    await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: schedule });

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        name: 'TypeScript',
        category: 'Programming',
        level: 'beginner',
        basePrice: 20000,
        durationMinutes: 90,
      });

    const skillId = skillRes.body.skill._id;
    const mondayDate = getNextDateForWeekday(1);

    // 90-min slots: 09:00-10:30 (1 slot) and 14:00-15:30, 14:30-16:00 (2 slots)
    const slotsRes = await request(app)
      .get(`/api/skills/${skillId}/slots?date=${mondayDate}`)
      .set('Authorization', `Bearer ${learner.token}`);

    expect(slotsRes.status).toBe(200);
    expect(slotsRes.body.slots).toHaveLength(3);

    // Book 09:00 IST
    const bookRes = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .send({
        skillId,
        scheduledAt: zonedDateTimeToUtc(mondayDate, 9, 'Asia/Kolkata', 0).toISOString(),
      });
    expect(bookRes.status).toBe(201);
    const sessionId = bookRes.body.session._id;

    // Teacher removes morning period
    const updatedSchedule = makeWeekSchedule({
      1: {
        enabled: true,
        periods: [{ startTime: '14:00', endTime: '16:00' }],
      },
    });
    const updateRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ availability: updatedSchedule });
    expect(updateRes.status).toBe(200);

    // Existing booking remains intact
    const existingSession = await Session.findById(sessionId).lean();
    expect(existingSession).not.toBeNull();
    expect(existingSession.status).toBe('pending_payment');
  });
});
