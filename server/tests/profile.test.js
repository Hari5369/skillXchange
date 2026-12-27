const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');
const app = require('../src/app');
const User = require('../src/models/User');

beforeAll(async () => {
  await startTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await User.deleteMany({});
});

async function register(name, email) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'password123',
  });
  return res.body;
}

describe('Profile details', () => {
  it('saves username, phone, gender, date of birth, year of study and photo', async () => {
    const { token } = await register('Anshika Rai', 'anshika@college.edu');
    const avatar = 'data:image/jpeg;base64,AAAA';

    const res = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        username: '@Anshika_04',
        phone: '98765 43210',
        gender: 'female',
        dateOfBirth: '2004-04-04',
        studyYear: '3',
        avatar,
      });

    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('anshika_04');
    expect(res.body.user.phone).toBe('9876543210');
    expect(res.body.user.gender).toBe('female');
    expect(res.body.user.studyYear).toBe('3');
    expect(res.body.user.avatar).toBe(avatar);
    expect(res.body.user.dateOfBirth).toContain('2004-04-04');

    const me = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(me.body.user.username).toBe('anshika_04');
    expect(me.body.user.phone).toBe('9876543210');
  });

  it('shows photo, username and year of study publicly but never contact or personal details', async () => {
    const teacher = await register('Teacher One', 'teacher1@college.edu');
    const learner = await register('Learner One', 'learner1@college.edu');

    await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({
        username: 'teacher_one',
        phone: '9876543210',
        gender: 'male',
        dateOfBirth: '2003-01-02',
        studyYear: '4',
        avatar: 'data:image/png;base64,AAAA',
      });

    const pub = await request(app)
      .get(`/api/users/${teacher.user.id}/public`)
      .set('Authorization', `Bearer ${learner.token}`);

    expect(pub.status).toBe(200);
    expect(pub.body.user.username).toBe('teacher_one');
    expect(pub.body.user.studyYear).toBe('4');
    expect(pub.body.user.avatar).toContain('data:image/png');
    expect(pub.body.user.phone).toBeUndefined();
    expect(pub.body.user.email).toBeUndefined();
    expect(pub.body.user.gender).toBeUndefined();
    expect(pub.body.user.dateOfBirth).toBeUndefined();
  });

  it('rejects a username that is already taken', async () => {
    const first = await register('First User', 'first@college.edu');
    const second = await register('Second User', 'second@college.edu');

    const firstSave = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${first.token}`)
      .send({ username: 'same_name' });
    expect(firstSave.status).toBe(200);

    const duplicate = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${second.token}`)
      .send({ username: 'same_name' });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('USERNAME_TAKEN');
    expect(duplicate.body.error.fields.username).toBeDefined();
  });

  it('rejects a short phone number, a future date of birth and an unknown year of study', async () => {
    const { token } = await register('Bad Data', 'bad@college.edu');

    const phone = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '12345' });
    expect(phone.status).toBe(400);
    expect(phone.body.error.fields.phone).toBeDefined();

    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const dob = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ dateOfBirth: future });
    expect(dob.status).toBe(400);
    expect(dob.body.error.fields.dateOfBirth).toBeDefined();

    const year = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ studyYear: '5' });
    expect(year.status).toBe(400);
    expect(year.body.error.fields.studyYear).toBeDefined();
  });
});
