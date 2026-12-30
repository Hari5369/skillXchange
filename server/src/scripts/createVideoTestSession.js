require('dotenv').config();
const mongoose = require('mongoose');
const connectDb = require('../config/db');
const User = require('../models/User');
const Skill = require('../models/Skill');
const Session = require('../models/Session');

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run video test session script in production.');
  process.exit(1);
}

async function cleanup(sessionId) {
  if (!sessionId || !mongoose.Types.ObjectId.isValid(sessionId)) {
    console.error('Usage: node src/scripts/createVideoTestSession.js --cleanup <SESSION_ID>');
    process.exit(1);
  }

  await connectDb();
  const session = await Session.findById(sessionId);
  if (!session) {
    console.error('Test session not found.');
    await mongoose.disconnect();
    process.exit(1);
  }

  if (session.durationMinutes !== 30 || session.slotHeld !== null) {
    console.error('Refusing to delete: session does not match test-session marker.');
    await mongoose.disconnect();
    process.exit(1);
  }

  await Session.deleteOne({ _id: session._id });
  console.log(`Deleted test session: ${session._id}`);
  await mongoose.disconnect();
}

async function create() {
  const tutorEmail = process.env.VIDEO_TEST_TUTOR_EMAIL;
  const learnerEmail = process.env.VIDEO_TEST_LEARNER_EMAIL;

  if (!tutorEmail || !learnerEmail) {
    console.error('Set VIDEO_TEST_TUTOR_EMAIL and VIDEO_TEST_LEARNER_EMAIL environment variables.');
    process.exit(1);
  }

  await connectDb();

  const [tutor, learner] = await Promise.all([
    User.findOne({ email: tutorEmail.trim().toLowerCase() }),
    User.findOne({ email: learnerEmail.trim().toLowerCase() }),
  ]);

  if (!tutor || !learner) {
    console.error('Tutor or learner user not found for the provided emails.');
    await mongoose.disconnect();
    process.exit(1);
  }

  if (tutor._id.toString() === learner._id.toString()) {
    console.error('Tutor and learner must be different users.');
    await mongoose.disconnect();
    process.exit(1);
  }

  const skill = await Skill.findOne({ owner: tutor._id, isActive: true });
  if (!skill) {
    console.error('Tutor has no active skill. Create an active skill for the tutor first.');
    await mongoose.disconnect();
    process.exit(1);
  }

  const now = Date.now();
  const existing = await Session.findOne({
    teacher: tutor._id,
    learner: learner._id,
    skill: skill._id,
    status: 'confirmed',
    durationMinutes: 30,
    slotHeld: null,
    scheduledAt: { $gt: new Date(now - 30 * 60 * 1000) },
  });

  if (existing) {
    const endsAt = new Date(new Date(existing.scheduledAt).getTime() + 30 * 60 * 1000);
    console.log('Existing active test session found:');
    console.log(`Session ID: ${existing._id}`);
    console.log(`Tutor: ${tutor.email}`);
    console.log(`Learner: ${learner.email}`);
    console.log(`Scheduled At: ${existing.scheduledAt.toISOString()}`);
    console.log(`Ends At: ${endsAt.toISOString()}`);
    console.log(`Local URL: http://localhost:5173/sessions/${existing._id}`);
    await mongoose.disconnect();
    return;
  }

  const scheduledAt = new Date(now - 60 * 1000);
  const endsAt = new Date(scheduledAt.getTime() + 30 * 60 * 1000);

  const session = await Session.create({
    teacher: tutor._id,
    learner: learner._id,
    skill: skill._id,
    scheduledAt,
    durationMinutes: 30,
    status: 'confirmed',
    basePrice: skill.basePrice,
    boostApplied: 0,
    slotHeld: null,
  });

  console.log(`Session ID: ${session._id}`);
  console.log(`Tutor: ${tutor.email}`);
  console.log(`Learner: ${learner.email}`);
  console.log(`Scheduled At: ${scheduledAt.toISOString()}`);
  console.log(`Ends At: ${endsAt.toISOString()}`);
  console.log(`Local URL: http://localhost:5173/sessions/${session._id}`);

  await mongoose.disconnect();
}

const args = process.argv.slice(2);
if (args[0] === '--cleanup') {
  cleanup(args[1]).catch(async (err) => {
    console.error(err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
} else {
  create().catch(async (err) => {
    console.error(err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
}
