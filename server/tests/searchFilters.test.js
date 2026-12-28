const request = require('supertest');
const { startTestDb, stopTestDb } = require('./setup');
const app = require('../src/app');
const User = require('../src/models/User');
const Skill = require('../src/models/Skill');

beforeAll(async () => {
  await startTestDb();
});

afterAll(async () => {
  await stopTestDb();
});

beforeEach(async () => {
  await Skill.deleteMany({});
  await User.deleteMany({});
});

async function registerTeacher(email, name, ratingAvg = 0) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'password123',
  });
  if (ratingAvg > 0) {
    await User.findByIdAndUpdate(res.body.user.id, { ratingAvg, ratingCount: 1 });
  }
  return { token: res.body.token, user: res.body.user };
}

describe('Skill search filters, sorting, and pagination', () => {
  it('filters by minPrice, maxPrice, level, and minRating', async () => {
    const tHigh = await registerTeacher('high@college.edu', 'High', 4.8);
    const tLow = await registerTeacher('low@college.edu', 'Low', 2.5);

    await Skill.create([
      {
        owner: tHigh.user.id,
        name: 'Beginner Cheap',
        category: 'Programming',
        level: 'beginner',
        basePrice: 10000,
      },
      {
        owner: tHigh.user.id,
        name: 'Advanced Expensive',
        category: 'Programming',
        level: 'advanced',
        basePrice: 50000,
      },
      {
        owner: tLow.user.id,
        name: 'Beginner Low Rated',
        category: 'Programming',
        level: 'beginner',
        basePrice: 20000,
      },
    ]);

    const res = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${tHigh.token}`)
      .query({ level: 'beginner', minPrice: 5000, maxPrice: 25000, minRating: 4 });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.items[0].skill.name).toBe('Beginner Cheap');
  });

  it('sorts by price_asc, price_desc, and rating', async () => {
    const t1 = await registerTeacher('t1@college.edu', 'T1', 3.0);
    const t2 = await registerTeacher('t2@college.edu', 'T2', 4.9);

    await Skill.create([
      {
        owner: t1.user.id,
        name: 'Cheap',
        category: 'Programming',
        level: 'beginner',
        basePrice: 10000,
      },
      {
        owner: t2.user.id,
        name: 'Expensive Top Rated',
        category: 'Programming',
        level: 'beginner',
        basePrice: 40000,
      },
    ]);

    const asc = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${t1.token}`)
      .query({ sort: 'price_asc' });
    expect(asc.status).toBe(200);
    expect(asc.body.items.map((i) => i.skill.name)).toEqual(['Cheap', 'Expensive Top Rated']);

    const desc = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${t1.token}`)
      .query({ sort: 'price_desc' });
    expect(desc.status).toBe(200);
    expect(desc.body.items.map((i) => i.skill.name)).toEqual(['Expensive Top Rated', 'Cheap']);

    const rated = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${t1.token}`)
      .query({ sort: 'rating' });
    expect(rated.status).toBe(200);
    expect(rated.body.items.map((i) => i.skill.name)).toEqual(['Expensive Top Rated', 'Cheap']);
  });

  it('paginates with default limit 12 and supports page=2', async () => {
    const t = await registerTeacher('p@college.edu', 'Paginated');
    const docs = Array.from({ length: 15 }, (_, idx) => ({
      owner: t.user.id,
      name: `Skill ${idx + 1}`,
      category: 'Programming',
      level: 'beginner',
      basePrice: 10000 + idx * 100,
    }));
    await Skill.insertMany(docs);

    const page1 = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${t.token}`);
    expect(page1.status).toBe(200);
    expect(page1.body.count).toBe(15);
    expect(page1.body.items).toHaveLength(12);

    const page2 = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${t.token}`)
      .query({ page: 2, limit: 12 });
    expect(page2.status).toBe(200);
    expect(page2.body.count).toBe(15);
    expect(page2.body.items).toHaveLength(3);
  });

  it('rejects invalid filter or sort parameters', async () => {
    const t = await registerTeacher('v@college.edu', 'Validator');
    const badSort = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${t.token}`)
      .query({ sort: 'invalid' });
    expect(badSort.status).toBe(400);

    const badRange = await request(app)
      .get('/api/skills')
      .set('Authorization', `Bearer ${t.token}`)
      .query({ minPrice: 50000, maxPrice: 10000 });
    expect(badRange.status).toBe(400);
  });
});
