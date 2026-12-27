const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: true,
    select: false,
  },
  bio: {
    type: String,
    default: '',
    maxlength: 300,
  },
  learnTags: {
    type: [String],
    default: [],
    set: (tags) => (Array.isArray(tags) ? tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : []),
  },
  ratingAvg: {
    type: Number,
    default: 0,
  },
  ratingCount: {
    type: Number,
    default: 0,
  },
  sessionsTaught: {
    type: Number,
    default: 0,
  },
  role: {
    type: String,
    enum: ['student', 'admin'],
    default: 'student',
  },
  availability: {
    type: [
      {
        _id: false,
        dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
        enabled: { type: Boolean, required: true, default: true },
        startTime: { type: String, required: true, default: '09:00' },
        endTime: { type: String, required: true, default: '21:00' },
      },
    ],
    default: undefined,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

userSchema.pre('save', async function (next) {
  if (!this.isModified('passwordHash')) return next();
  this.passwordHash = await bcrypt.hash(this.passwordHash, 10);
  next();
});

userSchema.methods.comparePassword = function (plainPassword) {
  return bcrypt.compare(plainPassword, this.passwordHash);
};

module.exports = mongoose.model('User', userSchema);
