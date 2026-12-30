const mongoose = require('mongoose');

const EXCHANGE_STATUSES = [
  'waiting_for_peer',
  'keys_exchanged',
  'verification_pending',
  'verified',
  'closed',
];

const videoKeyExchangeSchema = new mongoose.Schema({
  exchangeId: {
    type: String,
    required: true,
    unique: true,
  },
  session: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Session',
    required: true,
    index: true,
  },
  roomName: {
    type: String,
    required: true,
    trim: true,
  },
  teacherIdentity: {
    type: String,
    required: true,
  },
  learnerIdentity: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: EXCHANGE_STATUSES,
    default: 'waiting_for_peer',
    index: true,
  },
  teacherPublicKey: {
    type: String,
    default: null,
  },
  learnerPublicKey: {
    type: String,
    default: null,
  },
  teacherConfirmed: {
    type: Boolean,
    default: false,
  },
  learnerConfirmed: {
    type: Boolean,
    default: false,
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

videoKeyExchangeSchema.index(
  { session: 1, roomName: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['waiting_for_peer', 'keys_exchanged', 'verification_pending', 'verified'] },
    },
  }
);

module.exports = mongoose.model('VideoKeyExchange', videoKeyExchangeSchema);
