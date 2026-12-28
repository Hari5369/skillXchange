const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');
const app = require('../src/app');
const User = require('../src/models/User');
const Skill = require('../src/models/Skill');
const Session = require('../src/models/Session');
const { zonedDateTimeToUtc } = require('../src/utils/time');
const { formatDateStrInTz, addDaysToDateStr } = require('../src/utils/availability');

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

async function registerUser(email) {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Test User',
    email,
    password: 'password123',
  });
  return { token: res.body.token, user: res.body.user };
}

function fullWeekWithRanges(dayOfWeek, ranges) {
  return Array.from({ length: 7 }, (_, d) => ({
    dayOfWeek: d,
    enabled: true,
    ranges: d === dayOfWeek ? ranges : [{ startTime: '09:00', endTime: '21:00' }],
  }));
}

describe('Issues #31, #26, #25, #23 — Availability, Slots & Discovery', () => {
  it('#31: supports multiple ranges per weekday and rejects overlapping or invalid ranges', async () => {
    const teacher = await registerUser('t31@college.edu');

    // Overlapping ranges rejected
    const overlapRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        availability: fullWeekWithRanges(1, [
          { startTime: '09:00', endTime: '12:00' },
          { startTime: '11:00', endTime: '14:00' },
        ]),
      });
    expect(overlapRes.status).toBe(400);

    // Zero-duration rejected
    const zeroRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        availability: fullWeekWithRanges(1, [{ startTime: '10:00', endTime: '10:00' }]),
      });
    expect(zeroRes.status).toBe(400);

    // Valid multiple ranges accepted
    const okRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        availability: fullWeekWithRanges(1, [
          { startTime: '09:00', endTime: '11:00' },
          { startTime: '13:00', endTime: '15:00' },
          { startTime: '18:00', endTime: '20:00' },
        ]),
      });
    expect(okRes.status).toBe(200);
    const mon = okRes.body.user.availability.find((d) => d.dayOfWeek === 1);
    expect(mon.ranges).toHaveLength(3);
  });

  it('#26 & #25: uses actual skill duration, distinguishes booked vs available, and ignores cancelled/expired', async () => {
    const teacher = await registerUser('t26@college.edu');
    const learner = await registerUser('l26@college.edu');

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        name: 'System Design 90',
        category: 'Programming',
        level: 'intermediate',
        basePrice: 50000,
        durationMinutes: 90,
      });
    expect(skillRes.status).toBe(201);
    const skillId = skillRes.body.skill._id;

    const tomorrowStr = addDaysToDateStr(formatDateStrInTz(new Date(), 'Asia/Kolkata'), 1, 'Asia/Kolkata');

    // Book 10:00 IST (90 mins -> 10:00 to 11:30)
    const bookedStart = zonedDateTimeToUtc(tomorrowStr, 10, 'Asia/Kolkata', 0);
    await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skillId,
      scheduledAt: bookedStart,
      durationMinutes: 90,
      status: 'confirmed',
      basePrice: 50000,
      slotHeld: true,
    });

    // Cancelled session at 14:00 should NOT block
    await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skillId,
      scheduledAt: zonedDateTimeToUtc(tomorrowStr, 14, 'Asia/Kolkata', 0),
      durationMinutes: 90,
      status: 'cancelled_by_learner',
      basePrice: 50000,
      slotHeld: null,
    });

    // Expired pending_payment at 16:00 should NOT block
    await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skillId,
      scheduledAt: zonedDateTimeToUtc(tomorrowStr, 16, 'Asia/Kolkata', 0),
      durationMinutes: 90,
      status: 'pending_payment',
      basePrice: 50000,
      slotHeld: true,
      createdAt: new Date(Date.now() - 120 * 60 * 1000),
    });

    const slotsRes = await request(app)
      .get(`/api/skills/${skillId}/slots?date=${tomorrowStr}`)
      .set('Authorization', `Bearer ${learner.token}`);
    expect(slotsRes.status).toBe(200);
    expect(slotsRes.body.durationMinutes).toBe(90);

    const slot10 = slotsRes.body.slots.find(
      (s) => s.startAt === zonedDateTimeToUtc(tomorrowStr, 10, 'Asia/Kolkata', 0).toISOString()
    );
    const slot11 = slotsRes.body.slots.find(
      (s) => s.startAt === zonedDateTimeToUtc(tomorrowStr, 11, 'Asia/Kolkata', 0).toISOString()
    );
    const slot14 = slotsRes.body.slots.find(
      (s) => s.startAt === zonedDateTimeToUtc(tomorrowStr, 14, 'Asia/Kolkata', 0).toISOString()
    );
    const slot16 = slotsRes.body.slots.find(
      (s) => s.startAt === zonedDateTimeToUtc(tomorrowStr, 16, 'Asia/Kolkata', 0).toISOString()
    );

    expect(slot10.available).toBe(false);
    expect(slot10.booked).toBe(true);
    expect(slot10.status).toBe('booked');
    expect(slot11.available).toBe(false); // overlaps 10:00-11:30
    expect(slot11.status).toBe('booked');
    expect(slot14.available).toBe(true);
    expect(slot16.available).toBe(true);
  });

  it('#23: exposes availabilitySummary on search and teacher public profile', async () => {
    const teacher = await registerUser('t23@college.edu');
    const learner = await registerUser('l23@college.edu');

    await request(app)
      .post('/api/skills')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        name: 'Python Mentoring',
        category: 'Programming',
        level: 'beginner',
        basePrice: 30000,
        durationMinutes: 60,
      });

    const searchRes = await request(app)
      .get('/api/skills?q=python')
      .set('Authorization', `Bearer ${learner.token}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items[0].availabilitySummary.hasAvailability).toBe(true);
    expect(searchRes.body.items[0].availabilitySummary.nextAvailableAt).toBeTruthy();

    const profileRes = await request(app)
      .get(`/api/users/${teacher.user.id}/public`)
      .set('Authorization', `Bearer ${learner.token}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.availability).toHaveLength(7);
    expect(profileRes.body.skills[0].availabilitySummary.hasAvailability).toBe(true);
  });

  it('formatDateStrInTz formats dates across timezones and boundaries', () => {
    const { formatDateStrInTz } = require('../src/utils/availability');
    const boundaryUtc = new Date('2026-06-15T20:00:00.000Z'); // 01:30 IST on June 16, 16:00 EDT on June 15
    expect(formatDateStrInTz(boundaryUtc, 'Asia/Kolkata')).toBe('2026-06-16');
    expect(formatDateStrInTz(boundaryUtc, 'America/New_York')).toBe('2026-06-15');
    expect(formatDateStrInTz(boundaryUtc, 'UTC')).toBe('2026-06-15');
  });
});
