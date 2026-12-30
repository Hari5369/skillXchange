const mongoose = require('mongoose');

const videoSessionSchema = new mongoose.Schema({
  session: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Session',
    required: true,
    unique: true,
  },
  roomName: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  status: {
    type: String,
    enum: ['active', 'cleanup_pending', 'closed'],
    default: 'active',
    index: true,
  },
  expiresAt: {
    type: Date,
    required: true,
    index: true,
  },
  closedAt: {
    type: Date,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('VideoSession', videoSessionSchema);
