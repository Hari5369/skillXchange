const crypto = require('crypto');
const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');

jest.mock('../src/services/emailService', () => ({
  sendPasswordResetEmail: jest.fn().mockResolvedValue({ sent: true }),
}));

const app = require('../src/app');
const User = require('../src/models/User');
const { sendPasswordResetEmail } = require('../src/services/emailService');

beforeAll(async () => {
  await startTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await User.deleteMany({});
});

describe('Forgot Password & Password Reset (#54)', () => {
  it('returns generic 200 for unknown email without sending mail', async () => {
    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@college.edu' });

    expect(res.status).toBe(200);
    expect(res.body.message).toContain('If an account with that email exists');
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('stores hashed token, resets password, prevents reuse, and allows login with new password', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@college.edu',
      password: 'oldpassword123',
    });

    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'alice@college.edu' });
    expect(forgotRes.status).toBe(200);
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);

    const { resetUrl } = sendPasswordResetEmail.mock.calls[0][0];
    const rawToken = new URL(resetUrl).searchParams.get('token');
    expect(rawToken).toBeTruthy();

    const userInDb = await User.findOne({ email: 'alice@college.edu' }).select(
      '+passwordResetTokenHash +passwordResetExpiresAt'
    );
    expect(userInDb.passwordResetTokenHash).toBeTruthy();
    expect(userInDb.passwordResetTokenHash).not.toBe(rawToken);

    // Reset password
    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, password: 'newpassword123' });
    expect(resetRes.status).toBe(200);

    // Reused token rejected
    const reuseRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, password: 'anotherpassword123' });
    expect(reuseRes.status).toBe(400);

    // Old password rejected, new password succeeds
    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@college.edu', password: 'oldpassword123' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@college.edu', password: 'newpassword123' });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.token).toBeTruthy();
  });

  it('rejects expired and invalid reset tokens', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@college.edu',
      password: 'password123',
    });

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await User.updateOne(
      { email: 'bob@college.edu' },
      {
        $set: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: new Date(Date.now() - 60 * 1000),
        },
      }
    );

    const expiredRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, password: 'newpassword123' });
    expect(expiredRes.status).toBe(400);

    const invalidRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'invalid-token', password: 'newpassword123' });
    expect(invalidRes.status).toBe(400);
  });
});
