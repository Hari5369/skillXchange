const { startTestDb, stopTestDb } = require('./setup');
const User = require('../src/models/User');
const Skill = require('../src/models/Skill');
const Session = require('../src/models/Session');
const { buildSlots } = require('../src/controllers/sessionController');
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

afterEach(() => {
  jest.restoreAllMocks();
});

async function createTeacherWithSchedule(overrides = {}) {
  const availability = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    enabled: true,
    periods: [{ startTime: '00:00', endTime: '23:30' }],
    ...(overrides[dayOfWeek] || {}),
  }));

  return User.create({
    name: 'Teacher',
    email: `teacher-${Date.now()}@college.edu`,
    passwordHash: 'hashed',
    availability,
  });
}

describe('Slot Past/Available classification & IST timezone boundaries (#41)', () => {
  it('keeps all valid slots on a future date available (not Past)', async () => {
    const fixedNow = zonedDateTimeToUtc('2026-05-10', 15, 'Asia/Kolkata', 0).getTime();
    jest.spyOn(Date, 'now').mockReturnValue(fixedNow);

    const teacher = await createTeacherWithSchedule();
    const slots = await buildSlots(teacher._id, '2026-05-11', 60);

    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((s) => s.available && !s.isPast)).toBe(true);
  });

  it('marks slots whose endAt has passed as Past, and keeps slots whose endAt is in the future available', async () => {
    // Current time: 10:15 IST on 2026-05-10
    const fixedNow = zonedDateTimeToUtc('2026-05-10', 10, 'Asia/Kolkata', 15).getTime();
    jest.spyOn(Date, 'now').mockReturnValue(fixedNow);

    const teacher = await createTeacherWithSchedule({
      0: {
        enabled: true,
        periods: [{ startTime: '09:00', endTime: '12:00' }],
      },
    });

    const slots = await buildSlots(teacher._id, '2026-05-10', 60);
    // 09:00-10:00 -> endAt 10:00 <= 10:15 => isPast: true
    expect(slots[0].isPast).toBe(true);
    expect(slots[0].available).toBe(false);

    // 10:00-11:00 -> startAt 10:00 <= 10:15, but endAt 11:00 > 10:15 => isPast: false, available: true
    const tenAmSlot = slots.find(
      (s) => s.startAt === zonedDateTimeToUtc('2026-05-10', 10, 'Asia/Kolkata', 0).toISOString()
    );
    expect(tenAmSlot.isPast).toBe(false);
    expect(tenAmSlot.available).toBe(true);
  });

  it('marks all slots on a past date as Past', async () => {
    const fixedNow = zonedDateTimeToUtc('2026-05-10', 10, 'Asia/Kolkata', 0).getTime();
    jest.spyOn(Date, 'now').mockReturnValue(fixedNow);

    const teacher = await createTeacherWithSchedule();
    const slots = await buildSlots(teacher._id, '2026-05-09', 60);

    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((s) => s.isPast && !s.available)).toBe(true);
  });

  it('handles UTC-to-IST date boundary and early morning future slots', async () => {
    // 2026-05-10 23:30 IST == 2026-05-10 18:00 UTC
    const fixedNow = zonedDateTimeToUtc('2026-05-10', 23, 'Asia/Kolkata', 30).getTime();
    jest.spyOn(Date, 'now').mockReturnValue(fixedNow);

    const teacher = await createTeacherWithSchedule({
      1: {
        enabled: true,
        periods: [{ startTime: '00:00', endTime: '03:00' }],
      },
    });

    // 2026-05-11 is Monday (dayOfWeek 1)
    const slots = await buildSlots(teacher._id, '2026-05-11', 60);
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((s) => !s.isPast && s.available)).toBe(true);
  });

  it('keeps existing booked slots marked as isBooked and unavailable', async () => {
    const fixedNow = zonedDateTimeToUtc('2026-05-10', 8, 'Asia/Kolkata', 0).getTime();
    jest.spyOn(Date, 'now').mockReturnValue(fixedNow);

    const teacher = await createTeacherWithSchedule({
      1: {
        enabled: true,
        periods: [
          { startTime: '09:00', endTime: '11:00' },
          { startTime: '14:00', endTime: '16:00' },
        ],
      },
    });
    const learner = await User.create({
      name: 'Learner',
      email: 'learner-41@college.edu',
      passwordHash: 'hashed',
    });
    const skill = await Skill.create({
      owner: teacher._id,
      name: 'Math',
      category: 'Academics',
      level: 'beginner',
      basePrice: 10000,
    });

    await Session.create({
      teacher: teacher._id,
      learner: learner._id,
      skill: skill._id,
      scheduledAt: zonedDateTimeToUtc('2026-05-11', 9, 'Asia/Kolkata', 0),
      durationMinutes: 60,
      status: 'confirmed',
      basePrice: 10000,
    });

    const slots = await buildSlots(teacher._id, '2026-05-11', 60);
    const bookedSlot = slots.find(
      (s) => s.startAt === zonedDateTimeToUtc('2026-05-11', 9, 'Asia/Kolkata', 0).toISOString()
    );
    expect(bookedSlot.isBooked).toBe(true);
    expect(bookedSlot.isPast).toBe(false);
    expect(bookedSlot.available).toBe(false);
  });
});
