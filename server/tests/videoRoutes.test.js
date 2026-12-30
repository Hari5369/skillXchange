const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');

jest.mock('../src/services/livekitService', () => ({
  getLiveKitConfig: jest.fn(() => ({
    url: 'wss://livekit.example.com',
    apiKey: 'lk_key',
    apiSecret: 'lk_secret',
  })),
  generateOpaqueRoomName: jest.fn(() => `room_${crypto.randomUUID().replace(/-/g, '')}`),
  generateOpaqueIdentity: jest.fn(() => `usr_${crypto.randomUUID().replace(/-/g, '')}`),
  deriveParticipantIdentity: jest.fn(({ roomName, role }) => `usr_${roomName}_${role}`),
  createRoom: jest.fn().mockResolvedValue({}),
  deleteRoom: jest.fn().mockResolvedValue({}),
  generateRoomToken: jest.fn().mockResolvedValue('mock.livekit.jwt'),
}));

const app = require('../src/app');
const User = require('../src/models/User');
const Skill = require('../src/models/Skill');
const Session = require('../src/models/Session');
const VideoSession = require('../src/models/VideoSession');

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

describe('Video Calling API Routes', () => {
  it('allows teacher and learner to join, check status, and leave without closing room', async () => {
    const teacher = await registerUser('t@college.edu', 'Teacher');
    const learner = await registerUser('l@college.edu', 'Learner');
    const outsider = await registerUser('o@college.edu', 'Outsider');

    const skill = await Skill.create({
      owner: teacher.user.id,
      name: 'Math',
      category: 'Academics',
      level: 'beginner',
      basePrice: 10000,
    });

    const session = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() - 5 * 60 * 1000),
      durationMinutes: 60,
      status: 'confirmed',
      basePrice: 10000,
    });

    const tJoin = await request(app)
      .post(`/api/sessions/${session._id}/video/join`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({});
    expect(tJoin.status).toBe(200);
    expect(tJoin.body.url).toBe('wss://livekit.example.com');
    expect(tJoin.body.token).toBe('mock.livekit.jwt');
    expect(tJoin.body.role).toBe('teacher');
    expect(tJoin.body.ttlSeconds).toBe(120);

    const lJoin = await request(app)
      .post(`/api/sessions/${session._id}/video/join`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ ttlSeconds: 300 });
    expect(lJoin.status).toBe(200);
    expect(lJoin.body.role).toBe('learner');
    expect(lJoin.body.roomName).toBe(tJoin.body.roomName);
    expect(lJoin.body.ttlSeconds).toBe(300);

    // Outsider rejected on join, status, leave
    const oJoin = await request(app)
      .post(`/api/sessions/${session._id}/video/join`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({});
    expect(oJoin.status).toBe(403);

    const oStatus = await request(app)
      .get(`/api/sessions/${session._id}/video/status`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(oStatus.status).toBe(403);

    const tStatus = await request(app)
      .get(`/api/sessions/${session._id}/video/status`)
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(tStatus.status).toBe(200);
    expect(tStatus.body.status).toBe('active');
    expect(tStatus.body.canJoin).toBe(true);
    expect(tStatus.body.token).toBeUndefined();

    const lLeave = await request(app)
      .post(`/api/sessions/${session._id}/video/leave`)
      .set('Authorization', `Bearer ${learner.token}`);
    expect(lLeave.status).toBe(200);
    expect(lLeave.body.left).toBe(true);

    // Room remains active for teacher
    const vs = await VideoSession.findOne({ session: session._id }).lean();
    expect(vs.status).toBe('active');
  });

  it('rejects early, expired, cancelled, and invalid TTL joins', async () => {
    const teacher = await registerUser('t2@college.edu', 'Teacher2');
    const learner = await registerUser('l2@college.edu', 'Learner2');
    const skill = await Skill.create({
      owner: teacher.user.id,
      name: 'Physics',
      category: 'Academics',
      level: 'beginner',
      basePrice: 10000,
    });

    const earlySession = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() + 60 * 60 * 1000),
      durationMinutes: 60,
      status: 'confirmed',
      basePrice: 10000,
    });
    const earlyRes = await request(app)
      .post(`/api/sessions/${earlySession._id}/video/join`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({});
    expect(earlyRes.status).toBe(403);

    const expiredSession = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() - 120 * 60 * 1000),
      durationMinutes: 60,
      status: 'confirmed',
      basePrice: 10000,
    });
    const expiredRes = await request(app)
      .post(`/api/sessions/${expiredSession._id}/video/join`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({});
    expect(expiredRes.status).toBe(403);

    const cancelledSession = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() - 5 * 60 * 1000),
      durationMinutes: 60,
      status: 'cancelled_by_learner',
      basePrice: 10000,
    });
    const cancelledRes = await request(app)
      .post(`/api/sessions/${cancelledSession._id}/video/join`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({});
    expect(cancelledRes.status).toBe(403);

    const activeSession = await Session.create({
      teacher: teacher.user.id,
      learner: learner.user.id,
      skill: skill._id,
      scheduledAt: new Date(Date.now() - 5 * 60 * 1000),
      durationMinutes: 60,
      status: 'confirmed',
      basePrice: 10000,
    });
    const badTtl = await request(app)
      .post(`/api/sessions/${activeSession._id}/video/join`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ ttlSeconds: 500 });
    expect(badTtl.status).toBe(400);
  });
});
