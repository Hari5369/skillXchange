const nodeCrypto = require('crypto');
const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');

jest.mock('../src/services/livekitService', () => ({
  getLiveKitConfig: jest.fn(() => ({
    url: 'wss://livekit.example.com',
    apiKey: 'lk_key',
    apiSecret: 'lk_secret',
  })),
  generateOpaqueRoomName: jest.fn(() => `room_${crypto.randomUUID().replace(/-/g, '')}`),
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
const VideoKeyExchange = require('../src/models/VideoKeyExchange');

function makeP256PublicKeyBase64() {
  const ecdh = nodeCrypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return ecdh.getPublicKey().toString('base64');
}

beforeAll(async () => {
  await startTestDb();
  await VideoSession.init();
  await VideoKeyExchange.init();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await VideoKeyExchange.deleteMany({});
  await VideoSession.deleteMany({});
  await Session.deleteMany({});
  await Skill.deleteMany({});
  await User.deleteMany({});
});

async function setupActiveSession() {
  const tRes = await request(app).post('/api/auth/register').send({
    name: 'Teacher',
    email: `t-${crypto.randomUUID()}@college.edu`,
    password: 'password123',
  });
  const lRes = await request(app).post('/api/auth/register').send({
    name: 'Learner',
    email: `l-${crypto.randomUUID()}@college.edu`,
    password: 'password123',
  });
  const oRes = await request(app).post('/api/auth/register').send({
    name: 'Outsider',
    email: `o-${crypto.randomUUID()}@college.edu`,
    password: 'password123',
  });

  const skill = await Skill.create({
    owner: tRes.body.user.id,
    name: 'Security',
    category: 'Programming',
    level: 'beginner',
    basePrice: 10000,
  });

  const session = await Session.create({
    teacher: tRes.body.user.id,
    learner: lRes.body.user.id,
    skill: skill._id,
    scheduledAt: new Date(Date.now() - 5 * 60 * 1000),
    durationMinutes: 60,
    status: 'confirmed',
    basePrice: 10000,
  });

  await request(app)
    .post(`/api/sessions/${session._id}/video/join`)
    .set('Authorization', `Bearer ${tRes.body.token}`)
    .send({});

  return {
    teacher: tRes.body,
    learner: lRes.body,
    outsider: oRes.body,
    session,
  };
}

describe('Video Key Exchange Relay', () => {
  it('completes full state machine: waiting_for_peer -> verification_pending -> verified', async () => {
    const { teacher, learner, outsider, session } = await setupActiveSession();
    const pubT = makeP256PublicKeyBase64();
    const pubL = makeP256PublicKeyBase64();

    const tSub = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ publicKey: pubT });
    expect(tSub.status).toBe(200);
    expect(tSub.body.exchange.status).toBe('waiting_for_peer');
    expect(tSub.body.exchange.teacherPublicKey).toBe(pubT);
    expect(tSub.body.exchange.learnerPublicKey).toBeNull();

    // Idempotent repeat
    const tRepeat = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ publicKey: pubT });
    expect(tRepeat.status).toBe(200);
    expect(tRepeat.body.exchange.exchangeId).toBe(tSub.body.exchange.exchangeId);

    // Conflicting key rejected with 409
    const tConflict = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ publicKey: makeP256PublicKeyBase64() });
    expect(tConflict.status).toBe(409);

    // Outsider rejected
    const oSub = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ publicKey: makeP256PublicKeyBase64() });
    expect(oSub.status).toBe(403);

    // Learner submits
    const lSub = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ publicKey: pubL });
    expect(lSub.status).toBe(200);
    expect(lSub.body.exchange.exchangeId).toBe(tSub.body.exchange.exchangeId);
    expect(lSub.body.exchange.status).toBe('verification_pending');

    // Teacher confirms -> still verification_pending
    const tConf = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange/confirm`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ exchangeId: tSub.body.exchange.exchangeId });
    expect(tConf.status).toBe(200);
    expect(tConf.body.exchange.status).toBe('verification_pending');

    // Learner confirms -> verified
    const lConf = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange/confirm`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ exchangeId: tSub.body.exchange.exchangeId });
    expect(lConf.status).toBe(200);
    expect(lConf.body.exchange.status).toBe('verified');
  });

  it('rejects invalid public keys, handles abort, and invalidates on cancellation', async () => {
    const { teacher, learner, session } = await setupActiveSession();

    const badKey = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ publicKey: 'invalid-key' });
    expect(badKey.status).toBe(400);

    const pubT = makeP256PublicKeyBase64();
    const sub = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ publicKey: pubT });

    const abortRes = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange/abort`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ exchangeId: sub.body.exchange.exchangeId });
    expect(abortRes.status).toBe(200);
    expect(abortRes.body.exchange.status).toBe('closed');

    // Confirming closed exchange fails
    const confClosed = await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange/confirm`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ exchangeId: sub.body.exchange.exchangeId });
    expect(confClosed.status).toBe(409);

    // Cancellation invalidates active exchange
    await request(app)
      .post(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ publicKey: pubT });

    const cancelRes = await request(app)
      .post(`/api/sessions/${session._id}/cancel`)
      .set('Authorization', `Bearer ${learner.token}`);
    expect(cancelRes.status).toBe(200);

    const afterCancel = await request(app)
      .get(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(afterCancel.status).toBe(403);
  });

  it('handles concurrent submissions, concurrent confirmations, rescheduling, and cleanup_pending rooms', async () => {
    const { teacher, learner, session } = await setupActiveSession();
    const pubT = makeP256PublicKeyBase64();
    const pubL = makeP256PublicKeyBase64();

    // Concurrent teacher + learner key submission
    const [tRes, lRes] = await Promise.all([
      request(app)
        .post(`/api/sessions/${session._id}/video/key-exchange`)
        .set('Authorization', `Bearer ${teacher.token}`)
        .send({ publicKey: pubT }),
      request(app)
        .post(`/api/sessions/${session._id}/video/key-exchange`)
        .set('Authorization', `Bearer ${learner.token}`)
        .send({ publicKey: pubL }),
    ]);

    expect(tRes.status).toBe(200);
    expect(lRes.status).toBe(200);
    expect(tRes.body.exchange.exchangeId).toBe(lRes.body.exchange.exchangeId);

    const exchangeId = tRes.body.exchange.exchangeId;

    // Concurrent confirmations
    const [c1, c2] = await Promise.all([
      request(app)
        .post(`/api/sessions/${session._id}/video/key-exchange/confirm`)
        .set('Authorization', `Bearer ${teacher.token}`)
        .send({ exchangeId }),
      request(app)
        .post(`/api/sessions/${session._id}/video/key-exchange/confirm`)
        .set('Authorization', `Bearer ${learner.token}`)
        .send({ exchangeId }),
    ]);
    expect(c1.status).toBe(200);
    expect(c2.status).toBe(200);

    const finalGet = await request(app)
      .get(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(finalGet.status).toBe(200);
    expect(finalGet.body.exchange.status).toBe('verified');

    // cleanup_pending VideoSession rejects key exchange
    await VideoSession.updateOne(
      { session: session._id },
      { $set: { status: 'cleanup_pending' } }
    );
    const pendingRes = await request(app)
      .get(`/api/sessions/${session._id}/video/key-exchange`)
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(pendingRes.status).toBe(409);

    // Reschedule invalidates exchange
    await VideoSession.updateOne(
      { session: session._id },
      { $set: { status: 'active' } }
    );
    const reschedRes = await request(app)
      .post(`/api/sessions/${session._id}/reschedule`)
      .set('Authorization', `Bearer ${learner.token}`)
      .send({ scheduledAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString() });
    expect(reschedRes.status).toBe(200);

    const closedEx = await VideoKeyExchange.findOne({ exchangeId }).lean();
    expect(closedEx.status).toBe('closed');
  });
});
