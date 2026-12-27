const { zonedDateTimeToUtc } = require('./time');

const DEFAULT_START_TIME = '09:00';
const DEFAULT_END_TIME = '21:00';
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

const WEEKDAY_MAP = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getDefaultAvailability() {
  return Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    enabled: true,
    startTime: DEFAULT_START_TIME,
    endTime: DEFAULT_END_TIME,
  }));
}

function parseTimeToMinutes(timeStr) {
  if (typeof timeStr !== 'string' || !TIME_REGEX.test(timeStr)) {
    return null;
  }
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

function validateAndNormalizeAvailability(availability) {
  if (!Array.isArray(availability) || availability.length !== 7) {
    return { error: 'Availability must be an array of 7 weekday entries (0-6)' };
  }

  const seenDays = new Set();
  const normalized = [];

  for (const entry of availability) {
    if (!entry || typeof entry !== 'object') {
      return { error: 'Each availability entry must be an object' };
    }

    const dayOfWeek = Number(entry.dayOfWeek);
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      return { error: 'dayOfWeek must be an integer between 0 and 6' };
    }

    if (seenDays.has(dayOfWeek)) {
      return { error: `Duplicate dayOfWeek: ${dayOfWeek}` };
    }
    seenDays.add(dayOfWeek);

    if (typeof entry.enabled !== 'boolean') {
      return { error: 'enabled must be a boolean' };
    }

    const startTime = entry.startTime ?? DEFAULT_START_TIME;
    const endTime = entry.endTime ?? DEFAULT_END_TIME;

    const startMinutes = parseTimeToMinutes(startTime);
    const endMinutes = parseTimeToMinutes(endTime);

    if (startMinutes === null || endMinutes === null) {
      return { error: 'startTime and endTime must be in HH:MM (24-hour) format' };
    }

    if (entry.enabled && startMinutes >= endMinutes) {
      return { error: `startTime must be before endTime for day ${dayOfWeek}` };
    }

    normalized.push({
      dayOfWeek,
      enabled: entry.enabled,
      startTime,
      endTime,
    });
  }

  normalized.sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  return { value: normalized };
}

function getEffectiveAvailability(availability) {
  if (!Array.isArray(availability) || availability.length === 0) {
    return getDefaultAvailability();
  }

  const byDay = new Map();
  for (const entry of availability) {
    if (entry && Number.isInteger(entry.dayOfWeek) && entry.dayOfWeek >= 0 && entry.dayOfWeek <= 6) {
      byDay.set(entry.dayOfWeek, {
        dayOfWeek: entry.dayOfWeek,
        enabled: Boolean(entry.enabled),
        startTime: entry.startTime || DEFAULT_START_TIME,
        endTime: entry.endTime || DEFAULT_END_TIME,
      });
    }
  }

  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    return (
      byDay.get(dayOfWeek) || {
        dayOfWeek,
        enabled: true,
        startTime: DEFAULT_START_TIME,
        endTime: DEFAULT_END_TIME,
      }
    );
  });
}

function getZonedDateInfo(date, timeZone = 'Asia/Kolkata') {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    dayOfWeek: WEEKDAY_MAP[parts.weekday],
  };
}

function getDayOfWeekForDateStr(dateStr, timeZone = 'Asia/Kolkata') {
  const noonUtc = zonedDateTimeToUtc(dateStr, 12, timeZone);
  return getZonedDateInfo(noonUtc, timeZone).dayOfWeek;
}

function getDayAvailability(availability, dayOfWeek) {
  const effective = getEffectiveAvailability(availability);
  return effective.find((entry) => entry.dayOfWeek === dayOfWeek);
}

function isWithinAvailability(availability, startDate, endDate, timeZone = 'Asia/Kolkata') {
  const { dateStr, dayOfWeek } = getZonedDateInfo(startDate, timeZone);
  const dayConfig = getDayAvailability(availability, dayOfWeek);

  if (!dayConfig || !dayConfig.enabled) {
    return false;
  }

  const [startHour, startMinute] = dayConfig.startTime.split(':').map(Number);
  const [endHour, endMinute] = dayConfig.endTime.split(':').map(Number);

  const windowStart = zonedDateTimeToUtc(dateStr, startHour, timeZone, startMinute);
  const windowEnd = zonedDateTimeToUtc(dateStr, endHour, timeZone, endMinute);

  return startDate.getTime() >= windowStart.getTime() && endDate.getTime() <= windowEnd.getTime();
}

module.exports = {
  DEFAULT_START_TIME,
  DEFAULT_END_TIME,
  getDefaultAvailability,
  validateAndNormalizeAvailability,
  getEffectiveAvailability,
  getDayOfWeekForDateStr,
  getDayAvailability,
  isWithinAvailability,
};
