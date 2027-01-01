
const mongoose = require('mongoose');
const Session = require('../models/Session');
const Skill = require('../models/Skill');
const User = require('../models/User');
const Payment = require('../models/Payment');
const Discount = require('../models/Discount');
const env = require('../config/env');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const publicUser = require('../utils/publicUser');
const { quote } = require('../services/pricingService');
const { loadSettings } = require('../config/settings');
const { zonedDateTimeToUtc } = require('../utils/time');
const {
  getDayOfWeekForDateStr,
  getDayAvailability,
  isWithinAvailability,
  getEffectiveAvailability,
  formatDateStrInTz,
  addDaysToDateStr,
} = require('../utils/availability');
const { refundForCancellation } = require('../services/refundService');
const { createNotification } = require('../services/notificationService');
const {
  closeVideoRoom,
  invalidateVideoRoomOnReschedule,
} = require('../services/videoLifecycleService');
const razorpayClient = require('../services/razorpayClient');

const ACTIVE_HOLD_STATUSES = ['pending_payment', 'confirmed'];

const ALLOWED_DURATIONS = [30, 60, 90, 120];
const MAX_SESSION_DURATION_MINUTES = 120;
const SLOT_INTERVAL_MINUTES = 60;

function isValidDuration(durationMinutes) {
  return ALLOWED_DURATIONS.includes(Number(durationMinutes));
}

function getSafeDuration(durationMinutes) {
  return isValidDuration(durationMinutes)
    ? Number(durationMinutes)
    : MAX_SESSION_DURATION_MINUTES;
}

function sessionsOverlap(startA, endA, startB, endB) {
  return (
    startA.getTime() < endB.getTime() &&
    endA.getTime() > startB.getTime()
  );
}

async function findTeacherConflicts(
  teacherId,
  startDate,
  endDate,
  excludeSessionId = null
) {
  const earliestPossibleStart = new Date(
    startDate.getTime() -
    MAX_SESSION_DURATION_MINUTES * 60 * 1000
  );

  const filter = {
    teacher: teacherId,
    status: { $in: ACTIVE_HOLD_STATUSES },
    scheduledAt: {
      $gte: earliestPossibleStart,
      $lt: endDate,
    },
  };

  if (excludeSessionId) {
    filter._id = { $ne: excludeSessionId };
  }

  const existingSessions = await Session.find(filter)
    .select('scheduledAt durationMinutes')
    .lean();

  return existingSessions.some((existing) => {
    const existingStart = new Date(existing.scheduledAt);
    const safeDuration = getSafeDuration(existing.durationMinutes);

    const existingEnd = new Date(
      existingStart.getTime() + safeDuration * 60 * 1000
    );

    return sessionsOverlap(
      startDate,
      endDate,
      existingStart,
      existingEnd
    );
  });
}

async function expireStaleSessions() {
  const cutoff = new Date(
    Date.now() - env.unpaidSessionTtlMinutes * 60 * 1000
  );

  await Session.updateMany(
    {
      status: 'pending_payment',
      createdAt: { $lt: cutoff },
    },
    {
      $set: {
        status: 'expired',
        slotHeld: null,
      },
    }
  );
}

function computeSlotsForDay({ dateStr, dayConfig, durationMinutes, taken, now = Date.now(), timeZone = env.slotTimezone }) {
  if (!dayConfig || !dayConfig.enabled) {
    return [];
  }

  const ranges = Array.isArray(dayConfig.ranges) && dayConfig.ranges.length > 0
    ? dayConfig.ranges
    : [{ startTime: dayConfig.startTime, endTime: dayConfig.endTime }];

  const durationMs = durationMinutes * 60 * 1000;
  const slotIntervalMs = SLOT_INTERVAL_MINUTES * 60 * 1000;
  const seenStarts = new Set();
  const slots = [];

  for (const range of ranges) {
    const [startHour, startMinute] = range.startTime.split(':').map(Number);
    const [endHour, endMinute] = range.endTime.split(':').map(Number);

    const rangeStart = zonedDateTimeToUtc(dateStr, startHour, timeZone, startMinute);
    const rangeEnd = zonedDateTimeToUtc(dateStr, endHour, timeZone, endMinute);

    for (
      let timestamp = rangeStart.getTime();
      timestamp + durationMs <= rangeEnd.getTime();
      timestamp += slotIntervalMs
    ) {
      if (seenStarts.has(timestamp)) continue;
      seenStarts.add(timestamp);

      const startAt = new Date(timestamp);
      const endAt = new Date(timestamp + durationMs);

      const isPast = endAt.getTime() <= now;
      const isBooked = taken.some((session) => {
        const existingStart = new Date(session.scheduledAt);
        const safeDuration = getSafeDuration(session.durationMinutes);
        const existingEnd = new Date(existingStart.getTime() + safeDuration * 60 * 1000);
        return sessionsOverlap(startAt, endAt, existingStart, existingEnd);
      });

      let status = 'available';
      if (isPast) status = 'past';
      else if (isBooked) status = 'booked';

      slots.push({
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        available: status === 'available',
        booked: isBooked,
        isPast,
        isBooked,
        status,
      });
    }
  }

  slots.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  return slots;
}

function formatNextSlotLabel(iso, dateStr, todayStr, tomorrowStr, timeZone = env.slotTimezone) {
  const timeText = new Date(iso).toLocaleTimeString('en-IN', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  });
  if (dateStr === todayStr) return `Today, ${timeText}`;
  if (dateStr === tomorrowStr) return `Tomorrow, ${timeText}`;
  const dayText = new Date(iso).toLocaleDateString('en-IN', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${dayText}, ${timeText}`;
}

async function getNextAvailableSummaryMap(entries, { maxDays = 14 } = {}) {
  const summaryMap = new Map();
  if (!Array.isArray(entries) || entries.length === 0) return summaryMap;

  await expireStaleSessions();

  const teacherIds = [...new Set(entries.map((e) => String(e.teacherId)).filter(Boolean))];
  const now = Date.now();
  const todayStr = formatDateStrInTz(new Date(now), env.slotTimezone);
  const tomorrowStr = addDaysToDateStr(todayStr, 1, env.slotTimezone);
  const rangeStart = new Date(zonedDateTimeToUtc(todayStr, 0, env.slotTimezone).getTime() - MAX_SESSION_DURATION_MINUTES * 60 * 1000);
  const lastDateStr = addDaysToDateStr(todayStr, maxDays, env.slotTimezone);
  const rangeEnd = zonedDateTimeToUtc(lastDateStr, 0, env.slotTimezone);

  const [teachers, sessions] = await Promise.all([
    User.find({ _id: { $in: teacherIds } }).select('availability').lean(),
    Session.find({
      teacher: { $in: teacherIds },
      status: { $in: ACTIVE_HOLD_STATUSES },
      scheduledAt: { $gte: rangeStart, $lt: rangeEnd },
    }).select('teacher scheduledAt durationMinutes').lean(),
  ]);

  const teacherMap = new Map(teachers.map((t) => [t._id.toString(), t]));
  const sessionsByTeacher = new Map();
  for (const s of sessions) {
    const tid = s.teacher.toString();
    if (!sessionsByTeacher.has(tid)) sessionsByTeacher.set(tid, []);
    sessionsByTeacher.get(tid).push(s);
  }

  for (const entry of entries) {
    const tid = String(entry.teacherId);
    const durationMinutes = isValidDuration(entry.durationMinutes) ? Number(entry.durationMinutes) : 60;
    const teacher = teacherMap.get(tid);
    const effective = getEffectiveAvailability(teacher?.availability);
    const taken = sessionsByTeacher.get(tid) || [];

    let found = null;
    for (let d = 0; d < maxDays; d += 1) {
      const dateStr = addDaysToDateStr(todayStr, d, env.slotTimezone);
      const dayOfWeek = getDayOfWeekForDateStr(dateStr, env.slotTimezone);
      const dayConfig = effective.find((x) => x.dayOfWeek === dayOfWeek);
      const slots = computeSlotsForDay({ dateStr, dayConfig, durationMinutes, taken, now });
      const firstOpen = slots.find((s) => s.available);
      if (firstOpen) {
        found = {
          hasAvailability: true,
          nextAvailableAt: firstOpen.startAt,
          dayTag: d === 0 ? 'today' : d === 1 ? 'tomorrow' : 'later',
          nextAvailableLabel: formatNextSlotLabel(firstOpen.startAt, dateStr, todayStr, tomorrowStr),
        };
        break;
      }
    }

    summaryMap.set(
      entry.key,
      found || {
        hasAvailability: false,
        nextAvailableAt: null,
        dayTag: 'none',
        nextAvailableLabel: null,
      }
    );
  }

  return summaryMap;
}

async function buildSlots(
  teacherId,
  dateStr,
  thirdArg = null,
  fourthArg = undefined
) {
  await expireStaleSessions();

  let durationMinutes = 60;
  let excludeSessionId = null;

  if (isValidDuration(thirdArg)) {
    durationMinutes = Number(thirdArg);

    if (fourthArg !== undefined && fourthArg !== null && !isValidDuration(fourthArg)) {
      excludeSessionId = fourthArg;
    } else if (isValidDuration(fourthArg)) {
      durationMinutes = Number(fourthArg);
    }
  } else {
    excludeSessionId = thirdArg;

    if (isValidDuration(fourthArg)) {
      durationMinutes = Number(fourthArg);
    }
  }

  if (!isValidDuration(durationMinutes)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid session duration'
    );
  }

  const dayStart = zonedDateTimeToUtc(
    dateStr,
    0,
    env.slotTimezone
  );

  const dayEndExclusive = zonedDateTimeToUtc(
    dateStr,
    24,
    env.slotTimezone
  );

  const earliestPossibleStart = new Date(
    dayStart.getTime() -
    MAX_SESSION_DURATION_MINUTES * 60 * 1000
  );

  const filter = {
    teacher: teacherId,
    status: { $in: ACTIVE_HOLD_STATUSES },
    scheduledAt: {
      $gte: earliestPossibleStart,
      $lt: dayEndExclusive,
    },
  };

  if (
    excludeSessionId &&
    mongoose.Types.ObjectId.isValid(excludeSessionId)
  ) {
    filter._id = { $ne: excludeSessionId };
  }

  const [taken, teacher] = await Promise.all([
    Session.find(filter).select('scheduledAt durationMinutes').lean(),
    User.findById(teacherId).select('availability').lean(),
  ]);

  const dayOfWeek = getDayOfWeekForDateStr(dateStr, env.slotTimezone);
  const dayConfig = getDayAvailability(teacher?.availability, dayOfWeek);

  if (!dayConfig || !dayConfig.enabled || !Array.isArray(dayConfig.periods) || dayConfig.periods.length === 0) {
    return [];
  }

  const now = Date.now();
  const slots = [];
  const seenStarts = new Set();

  const durationMs = durationMinutes * 60 * 1000;
  const slotIntervalMs = SLOT_INTERVAL_MINUTES * 60 * 1000;

  for (const period of dayConfig.periods) {
    const [startHour, startMinute] = period.startTime.split(':').map(Number);
    const [endHour, endMinute] = period.endTime.split(':').map(Number);

    const periodStart = zonedDateTimeToUtc(
      dateStr,
      startHour,
      env.slotTimezone,
      startMinute
    );

    const periodEnd = zonedDateTimeToUtc(
      dateStr,
      endHour,
      env.slotTimezone,
      endMinute
    );

    for (
      let timestamp = periodStart.getTime();
      timestamp + durationMs <= periodEnd.getTime();
      timestamp += slotIntervalMs
    ) {
      if (seenStarts.has(timestamp)) continue;
      seenStarts.add(timestamp);

      const startAt = new Date(timestamp);
      const endAt = new Date(timestamp + durationMs);

      const isPast = endAt.getTime() <= now;
      const isBooked = taken.some((session) => {
        const existingStart = new Date(session.scheduledAt);
        const safeDuration = getSafeDuration(
          session.durationMinutes
        );

        const existingEnd = new Date(
          existingStart.getTime() + safeDuration * 60 * 1000
        );

        return sessionsOverlap(
          startAt,
          endAt,
          existingStart,
          existingEnd
        );
      });

      const available = !isPast && !isBooked;
      let status = 'available';
      if (isPast) status = 'past';
      else if (isBooked) status = 'booked';

      slots.push({
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        available,
        booked: isBooked,
        isPast,
        isBooked,
        status,
      });
    }
  }

  slots.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

  return slots;
}

const createSession = asyncHandler(async (req, res) => {
  await expireStaleSessions();

  const { skillId, scheduledAt } = req.body;

  if (!mongoose.Types.ObjectId.isValid(skillId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Skill not found');
  }

  const startDate = new Date(scheduledAt);

  if (Number.isNaN(startDate.getTime())) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid scheduledAt date',
      { scheduledAt: 'Invalid scheduledAt date' }
    );
  }

  if (startDate.getTime() <= Date.now()) {
    throw new ApiError(
      422,
      'PAST_SLOT',
      'Scheduled time must be in the future'
    );
  }

  const skill = await Skill.findById(skillId);

  if (!skill || !skill.isActive) {
    throw new ApiError(404, 'NOT_FOUND', 'Skill not found');
  }

  if (skill.owner.toString() === req.user._id.toString()) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'You cannot book your own skill'
    );
  }

  const durationMinutes = Number(skill.durationMinutes);

  if (!isValidDuration(durationMinutes)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid skill duration'
    );
  }

  const endDate = new Date(
    startDate.getTime() + durationMinutes * 60 * 1000
  );

  const conflict = await findTeacherConflicts(
    skill.owner,
    startDate,
    endDate
  );

  if (conflict) {
    throw new ApiError(
      409,
      'SLOT_TAKEN',
      'That slot is already held'
    );
  }

  const [teacher, settings] = await Promise.all([
    User.findById(skill.owner),
    loadSettings(),
  ]);

  if (!isWithinAvailability(teacher?.availability, startDate, endDate, env.slotTimezone)) {
    throw new ApiError(
      422,
      'OUTSIDE_AVAILABILITY',
      "Requested time is outside the teacher's availability"
    );
  }

  const price = await quote({
    skill,
    teacher,
    learner: req.user,
    settings,
  });

  let session;

  try {
    session = await Session.create({
      teacher: skill.owner,
      learner: req.user._id,
      skill: skill._id,
      scheduledAt: startDate,
      durationMinutes,
      status: 'pending_payment',
      basePrice: skill.basePrice,
      boostApplied: price.boostAmount,
      discountApplied: price.discountAmount || null,
      appliedDiscountId: price.discountId || null,
      slotHeld: true,
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(
        409,
        'SLOT_TAKEN',
        'That slot is already held'
      );
    }

    throw err;
  }

  await createNotification({
    user: skill.owner,
    type: 'session_booked',
    message: `A student booked a new session for "${skill.name}".`,
    link: `/sessions/${session._id}`,
  });

  res.status(201).json({ session, price });
});

const listMine = asyncHandler(async (req, res) => {
  await expireStaleSessions();

  const role = req.query.role || 'learner';

  if (role !== 'learner' && role !== 'teacher' && role !== 'all') {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'role must be learner, teacher, or all'
    );
  }

  const filter =
    role === 'all'
      ? { $or: [{ teacher: req.user._id }, { learner: req.user._id }] }
      : role === 'teacher'
        ? { teacher: req.user._id }
        : { learner: req.user._id };

  const items = await Session.find(filter)
    .sort({ scheduledAt: -1 })
    .populate(
      'teacher',
      'name bio ratingAvg ratingCount sessionsTaught'
    )
    .populate(
      'learner',
      'name bio ratingAvg ratingCount sessionsTaught'
    )
    .populate('skill', 'name category level durationMinutes')
    .lean();

  const sessionIds = items.map((s) => s._id);
  const payments =
    sessionIds.length > 0
      ? await Payment.find({ session: { $in: sessionIds } })
          .select('session status')
          .lean()
      : [];
  const paymentBySession = new Map(
    payments.map((p) => [p.session.toString(), p.status])
  );

  const sanitized = items.map((s) => ({
    ...s,
    teacher: publicUser(s.teacher),
    learner: publicUser(s.learner),
    paymentStatus: paymentBySession.get(s._id.toString()) || null,
  }));

  res.status(200).json({
    items: sanitized,
    count: sanitized.length,
  });
});

const getOne = asyncHandler(async (req, res) => {
  await expireStaleSessions();

  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const session = await Session.findById(id).lean();

  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const callerId = req.user._id.toString();

  if (
    session.teacher.toString() !== callerId &&
    session.learner.toString() !== callerId
  ) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'You are not a participant in this session'
    );
  }

  const [teacher, learner, skill, payment] = await Promise.all([
    User.findById(session.teacher).lean(),
    User.findById(session.learner).lean(),
    Skill.findById(session.skill).lean(),
    Payment.findOne({ session: session._id }).lean(),
  ]);

  res.status(200).json({
    session,
    teacher: publicUser(teacher),
    learner: publicUser(learner),
    skill,
    payment: payment || null,
  });
});

const cancelSession = asyncHandler(async (req, res) => {
  await expireStaleSessions();

  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const session = await Session.findById(id);

  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const callerId = req.user._id.toString();
  const isLearner = session.learner.toString() === callerId;
  const isTeacher = session.teacher.toString() === callerId;

  if (!isLearner && !isTeacher) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'Only a participant can cancel this session'
    );
  }

  if (
    session.status !== 'pending_payment' &&
    session.status !== 'confirmed'
  ) {
    throw new ApiError(
      409,
      'INVALID_STATE',
      `Cannot cancel a session that is ${session.status}`
    );
  }

  const cancelledBy = isTeacher ? 'teacher' : 'learner';
  let payment = null;
  let refundAmount = 0;

  if (session.status === 'confirmed') {
    payment = await Payment.findOne({ session: session._id });

    const calc = refundForCancellation({
      session,
      payment,
      cancelledBy,
    });

    refundAmount = calc.refundAmount;

    if (payment) {
      if (payment.paymentId && refundAmount > 0) {
        await razorpayClient.refundPayment({
          paymentId: payment.paymentId,
          amount: refundAmount,
        });
      }

      payment.refundAmount = refundAmount;
      payment.status = calc.paymentStatus;
      payment.teacherPayout = calc.teacherPayout;

      await payment.save();
    }
  }

  session.status = isTeacher
    ? 'cancelled_by_teacher'
    : 'cancelled_by_learner';

  session.cancelledAt = new Date();
  session.refundAmount = refundAmount;
  session.slotHeld = null;

  await session.save();

  try {
    await closeVideoRoom(session._id);
  } catch (err) {
    console.error('Failed to close video room on cancellation:', err.message);
  }

  await createNotification({
    user: isTeacher ? session.learner : session.teacher,
    type: 'session_cancelled',
    message: isTeacher
      ? 'Your session was cancelled by the teacher.'
      : 'Your session was cancelled by the learner.',
    link: `/sessions/${session._id}`,
    dedupe: true,
  });

  if (session.appliedDiscountId) {
    const discount = await Discount.findById(
      session.appliedDiscountId
    );

    if (
      discount &&
      discount.status === 'used' &&
      discount.usedOnSession &&
      discount.usedOnSession.toString() === session._id.toString()
    ) {
      const isExpired =
        discount.expiresAt &&
        new Date(discount.expiresAt).getTime() <= Date.now();

      discount.status = isExpired ? 'expired' : 'active';
      discount.usedOnSession = null;

      await discount.save();
    }
  }

  res.status(200).json({
    session,
    refundAmount,
    payment,
  });
});

const markAttendance = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const session = await Session.findById(id);

  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  if (session.learner.toString() !== req.user._id.toString()) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'Only the learner can mark attendance'
    );
  }

  if (session.status === 'completed' || session.learnerAttended) {
    throw new ApiError(
      409,
      'ALREADY_COMPLETED',
      'Attendance already marked'
    );
  }

  if (session.status !== 'confirmed') {
    throw new ApiError(
      409,
      'INVALID_STATE',
      'Only confirmed sessions can be marked attended'
    );
  }

  if (new Date(session.scheduledAt).getTime() > Date.now()) {
    throw new ApiError(
      422,
      'TOO_EARLY',
      'Cannot mark attendance before the scheduled time'
    );
  }

  session.learnerAttended = true;
  session.status = 'completed';

  await session.save();

  try {
    await closeVideoRoom(session._id);
  } catch (err) {
    console.error('Failed to close video room on cancellation:', err.message);
  }

  await User.findByIdAndUpdate(session.teacher, {
    $inc: { sessionsTaught: 1 },
  });

  res.status(200).json({ session });
});

const rescheduleSession = asyncHandler(async (req, res) => {
  await expireStaleSessions();

  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  const session = await Session.findById(id);

  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', 'Session not found');
  }

  if (session.learner.toString() !== req.user._id.toString()) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'Only the learner can reschedule this session'
    );
  }

  if (session.status !== 'confirmed') {
    throw new ApiError(
      409,
      'INVALID_STATE',
      `Cannot reschedule a session that is ${session.status}`
    );
  }

  const startDate = new Date(req.body.scheduledAt);

  if (Number.isNaN(startDate.getTime())) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid scheduledAt date'
    );
  }

  if (startDate.getTime() <= Date.now()) {
    throw new ApiError(
      422,
      'PAST_SLOT',
      'Scheduled time must be in the future'
    );
  }

  const durationMinutes = Number(session.durationMinutes);

  if (!isValidDuration(durationMinutes)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Invalid session duration'
    );
  }

  const endDate = new Date(
    startDate.getTime() + durationMinutes * 60 * 1000
  );

  const conflict = await findTeacherConflicts(
    session.teacher,
    startDate,
    endDate,
    session._id
  );

  if (conflict) {
    throw new ApiError(
      409,
      'SLOT_TAKEN',
      'That slot is already held'
    );
  }

  const previousScheduledAt = session.scheduledAt;
  session.scheduledAt = startDate;

  try {
    await session.save();

  try {
    await closeVideoRoom(session._id);
  } catch (err) {
    console.error('Failed to close video room on cancellation:', err.message);
  }
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(
        409,
        'SLOT_TAKEN',
        'That slot is already held'
      );
    }

    throw err;
  }

  if (new Date(previousScheduledAt).getTime() !== startDate.getTime()) {
    try {
      await invalidateVideoRoomOnReschedule(session._id);
    } catch (err) {
      console.error('Failed to invalidate video room on reschedule:', err.message);
    }
    const fmt = new Intl.DateTimeFormat('en-IN', {
      timeZone: env.slotTimezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const oldSchedule = fmt.format(new Date(previousScheduledAt));
    const newSchedule = fmt.format(startDate);

    await createNotification({
      user: session.teacher,
      type: 'session_rescheduled',
      message: `Your session has been rescheduled! The previous schedule was ${oldSchedule}, and the new schedule is ${newSchedule}.`,
      link: `/sessions/${session._id}`,
    });
  }

  res.status(200).json({ session });
});

module.exports = {
  buildSlots,
  getNextAvailableSummaryMap,
  expireStaleSessions,
  createSession,
  listMine,
  getOne,
  cancelSession,
  rescheduleSession,
  markAttendance,
};
