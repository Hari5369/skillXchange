const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');
const app = require('../src/app');
const User = require('../src/models/User');
const Skill = require('../src/models/Skill');
const Session = require('../src/models/Session');
const Payment = require('../src/models/Payment');

beforeAll(async () => {
  await startTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await Payment.deleteMany({});
  await Session.deleteMany({});
  await Skill.deleteMany({});
  await User.deleteMany({});
});

async function registerUser(email, name) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'password123',
  });
  return { token: res.body.token, user: res.body.user };
}

describe('My Sessions retrieval & paymentStatus', () => {
  it('returns learner, teacher, and all sessions with paymentStatus and enforces auth', async () => {
    const teacher = await registerUser('teacher@college.edu', 'Teacher');
    const learner = await registerUser('learner@college.edu', 'Learner');
    const outsider = await registerUser('outsider@college.edu', 'Outsider');

    const skill = await Skill.create({
      owner: teacher.user.id,
      name: 'React',
      category: 'Programming',
      level: 'beginner',
      basePrice: 20000,
    });

    const upcomingSession = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      durationMinutes: 60,
      status: 'confirmed',
      basePrice: 20000,
    });

    const completedSession = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      durationMinutes: 60,
      status: 'completed',
      basePrice: 20000,
    });

    await Payment.create({
      session: upcomingSession._id,
      payer: learner.user.id,
      amount: 20000,
      orderId: 'order_123',
      status: 'paid',
    });

    const unauth = await request(app).get('/api/sessions');
    expect(unauth.status).toBe(401);

    const learnerRes = await request(app)
      .get('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .query({ role: 'learner' });
    expect(learnerRes.status).toBe(200);
    expect(learnerRes.body.items).toHaveLength(2);
    const paidItem = learnerRes.body.items.find(
      (i) => i._id === upcomingSession._id.toString()
    );
    expect(paidItem.paymentStatus).toBe('paid');

    const teacherRes = await request(app)
      .get('/api/sessions')
      .set('Authorization', `Bearer ${teacher.token}`)
      .query({ role: 'teacher' });
    expect(teacherRes.status).toBe(200);
    expect(teacherRes.body.items).toHaveLength(2);

    const allRes = await request(app)
      .get('/api/sessions')
      .set('Authorization', `Bearer ${learner.token}`)
      .query({ role: 'all' });
    expect(allRes.status).toBe(200);
    expect(allRes.body.items).toHaveLength(2);

    const outsiderRes = await request(app)
      .get('/api/sessions')
      .set('Authorization', `Bearer ${outsider.token}`)
      .query({ role: 'all' });
    expect(outsiderRes.status).toBe(200);
    expect(outsiderRes.body.items).toHaveLength(0);

    const completedItem = learnerRes.body.items.find(
      (i) => i._id === completedSession._id.toString()
    );
    expect(completedItem.paymentStatus).toBeNull();
  });
});
