const request = require('supertest');
const mongoose = require('mongoose');
const { startTestDb, stopTestDb } = require('./setup');
const app = require('../src/app');
const User = require('../src/models/User');
const Skill = require('../src/models/Skill');
const Session = require('../src/models/Session');
const Rating = require('../src/models/Rating');
const Notification = require('../src/models/Notification');
const { createNotification } = require('../src/services/notificationService');
const { zonedDateTimeToUtc } = require('../src/utils/time');

beforeAll(async () => {
  await startTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await Notification.deleteMany({});
  await Rating.deleteMany({});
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

function getFutureDateStr(daysAhead = 2) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

describe('In-app Notifications', () => {
  it('creates a session_booked notification for the teacher and not on failed booking', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const learner = await registerUser('learner@college.edu', 'Learner');

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        name: 'Python basics',
        category: 'Programming',
        level: 'beginner',
        basePrice: 20000,
      });
    const skillId = skillRes.body.skill._id;
    const scheduledAt = zonedDateTimeToUtc(getFutureDateStr(2), 11, 'Asia/Kolkata').toISOString();

    // Failed booking (teacher booking own skill) should not create a notification
    const failRes = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ skillId, scheduledAt });
    expect(failRes.status).toBe(403);
    expect(await Notification.countDocuments()).toBe(0);

    // Valid booking should notify teacher
    const bookRes = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ skillId, scheduledAt });
    expect(bookRes.status).toBe(201);

    const teacherNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(teacherNotifs.status).toBe(200);
    expect(teacherNotifs.body.unreadCount).toBe(1);
    expect(teacherNotifs.body.notifications[0].type).toBe('session_booked');
    expect(teacherNotifs.body.notifications[0].link).toBe(`/sessions/${bookRes.body.session._id}`);

    const learnerNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${learner.token}`);
    expect(learnerNotifs.body.unreadCount).toBe(0);
    expect(learnerNotifs.body.notifications).toHaveLength(0);
  });

  it('notifies the other participant on session cancellation', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const learner = await registerUser('learner@college.edu', 'Learner');

    const skillRes = await request(app)
      .post('/api/skills')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        name: 'Guitar',
        category: 'Music',
        level: 'beginner',
        basePrice: 15000,
      });

    const bookRes = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .send({
        skillId: skillRes.body.skill._id,
        scheduledAt: zonedDateTimeToUtc(getFutureDateStr(3), 14, 'Asia/Kolkata').toISOString(),
      });
    const sessionId = bookRes.body.session._id;

    const cancelRes = await request(app)
      .post(`/api/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${learner.token}`);
    expect(cancelRes.status).toBe(200);

    const teacherNotifs = await Notification.find({
      user: teacher.user.id,
      type: 'session_cancelled',
    }).lean();
    expect(teacherNotifs).toHaveLength(1);
    expect(teacherNotifs[0].link).toBe(`/sessions/${sessionId}`);

    const learnerNotifs = await Notification.find({
      user: learner.user.id,
      type: 'session_cancelled',
    }).lean();
    expect(learnerNotifs).toHaveLength(0);
  });

  it('notifies the teacher when a learner submits a rating', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const learner = await registerUser('learner@college.edu', 'Learner');

    const skill = await Skill.create({
      owner: teacher.user.id,
      name: 'Design',
      category: 'Design',
      level: 'beginner',
      basePrice: 10000,
    });

    const session = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() - 3600 * 1000),
      durationMinutes: 60,
      status: 'completed',
      learnerAttended: true,
      basePrice: 10000,
    });

    const rateRes = await request(app)
      .post(`/api/sessions/${session._id}/rating`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ score: 5, comment: 'Great session!' });
    expect(rateRes.status).toBe(201);

    const teacherNotifs = await Notification.find({
      user: teacher.user.id,
      type: 'rating_received',
    }).lean();
    expect(teacherNotifs).toHaveLength(1);
    expect(teacherNotifs[0].message).toContain('5-star');
    expect(teacherNotifs[0].link).toBe(`/sessions/${session._id}`);
  });

  it('deduplicates notifications when dedupe is true', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const fakeSessionId = new mongoose.Types.ObjectId();

    await createNotification({
      user: teacher.user.id,
      type: 'payment_confirmed',
      message: 'Payment has been confirmed for your upcoming session.',
      link: `/sessions/${fakeSessionId}`,
      dedupe: true,
    });
    await createNotification({
      user: teacher.user.id,
      type: 'payment_confirmed',
      message: 'Payment has been confirmed for your upcoming session.',
      link: `/sessions/${fakeSessionId}`,
      dedupe: true,
    });

    const count = await Notification.countDocuments({
      user: teacher.user.id,
      type: 'payment_confirmed',
    });
    expect(count).toBe(1);
  });

  it('returns only the authenticated user latest 20 notifications and supports mark-as-read', async () => {
    const userA = await registerUser('a@college.edu', 'User A');
    const userB = await registerUser('b@college.edu', 'User B');

    const docs = Array.from({ length: 25 }, (_, i) => ({
      user: userA.user.id,
      type: 'session_booked',
      message: `Notification ${i + 1}`,
      link: `/sessions/fake-${i + 1}`,
      read: false,
      createdAt: new Date(Date.now() + i * 1000),
    }));
    await Notification.insertMany(docs);

    const otherNotif = await Notification.create({
      user: userB.user.id,
      type: 'session_booked',
      message: 'User B notification',
      link: '/sessions/other',
      read: false,
    });

    const listRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.notifications).toHaveLength(20);
    expect(listRes.body.unreadCount).toBe(25);
    expect(listRes.body.notifications[0].message).toBe('Notification 25');

    // Unauthorized attempt to mark another user's notification as read
    const forbidRes = await request(app)
      .post(`/api/notifications/${otherNotif._id}/read`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(forbidRes.status).toBe(403);

    // Invalid ID
    const badIdRes = await request(app)
      .post('/api/notifications/not-a-valid-id/read')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(badIdRes.status).toBe(404);

    // Valid mark-as-read
    const targetId = listRes.body.notifications[0]._id;
    const readRes = await request(app)
      .post(`/api/notifications/${targetId}/read`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.notification.read).toBe(true);

    const afterList = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(afterList.body.unreadCount).toBe(24);
  });
});

describe('Reschedule Notifications (#45)', () => {
  it('notifies the teacher on date change, time change, and both, and skips learner / failed / no-op reschedules', async () => {
    const teacher = await registerUser('teacher-r@college.edu', 'Teacher');
    const learner = await registerUser('learner-r@college.edu', 'Learner');

    const skill = await Skill.create({
      owner: teacher.user.id,
      name: 'Node.js',
      category: 'Programming',
      level: 'beginner',
      basePrice: 15000,
    });

    const initialDate = zonedDateTimeToUtc(getFutureDateStr(2), 10, 'Asia/Kolkata');
    const session = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: initialDate,
      durationMinutes: 60,
      status: 'confirmed',
      basePrice: 15000,
    });

    // 1. Failed reschedule (teacher cannot reschedule) -> no notification
    const failRes = await request(app)
      .post(`/api/sessions/${session._id}/reschedule`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ scheduledAt: zonedDateTimeToUtc(getFutureDateStr(3), 10, 'Asia/Kolkata').toISOString() });
    expect(failRes.status).toBe(403);
    expect(await Notification.countDocuments({ type: 'session_rescheduled' })).toBe(0);

    // 2. No-op reschedule (same timestamp) -> no notification
    const noopRes = await request(app)
      .post(`/api/sessions/${session._id}/reschedule`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ scheduledAt: initialDate.toISOString() });
    expect(noopRes.status).toBe(200);
    expect(await Notification.countDocuments({ type: 'session_rescheduled' })).toBe(0);

    // 3. Date-only change -> notifies teacher, not learner
    const dateChanged = zonedDateTimeToUtc(getFutureDateStr(3), 10, 'Asia/Kolkata');
    const resDate = await request(app)
      .post(`/api/sessions/${session._id}/reschedule`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ scheduledAt: dateChanged.toISOString() });
    expect(resDate.status).toBe(200);

    // 4. Time-only change -> notifies teacher
    const timeChanged = zonedDateTimeToUtc(getFutureDateStr(3), 14, 'Asia/Kolkata');
    const resTime = await request(app)
      .post(`/api/sessions/${session._id}/reschedule`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ scheduledAt: timeChanged.toISOString() });
    expect(resTime.status).toBe(200);

    // 5. Both date and time change -> notifies teacher
    const bothChanged = zonedDateTimeToUtc(getFutureDateStr(4), 16, 'Asia/Kolkata');
    const resBoth = await request(app)
      .post(`/api/sessions/${session._id}/reschedule`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ scheduledAt: bothChanged.toISOString() });
    expect(resBoth.status).toBe(200);

    const teacherNotifs = await Notification.find({
      user: teacher.user.id,
      type: 'session_rescheduled',
    }).lean();
    expect(teacherNotifs).toHaveLength(3);
    expect(teacherNotifs[0].message).toContain('Your session has been rescheduled!');
    expect(teacherNotifs[0].link).toBe(`/sessions/${session._id}`);

    const learnerNotifs = await Notification.find({
      user: learner.user.id,
      type: 'session_rescheduled',
    }).lean();
    expect(learnerNotifs).toHaveLength(0);
  });
});
