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
    ranges: [{ startTime: DEFAULT_START_TIME, endTime: DEFAULT_END_TIME }],
  }));
}

function parseTimeToMinutes(timeStr) {
  if (typeof timeStr !== 'string' || !TIME_REGEX.test(timeStr)) {
    return null;
  }
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

function extractEntryRanges(entry) {
  if (Array.isArray(entry.ranges) && entry.ranges.length > 0) {
    return entry.ranges;
  }
  return [
    {
      startTime: entry.startTime ?? DEFAULT_START_TIME,
      endTime: entry.endTime ?? DEFAULT_END_TIME,
    },
  ];
}

function validateAndNormalizeRanges(ranges, dayOfWeek, enabled) {
  if (!Array.isArray(ranges) || ranges.length === 0) {
    if (!enabled) {
      return {
        value: [{ startTime: DEFAULT_START_TIME, endTime: DEFAULT_END_TIME }],
      };
    }
    return { error: `At least one time range is required for enabled day ${dayOfWeek}` };
  }

  const parsed = [];
  for (const r of ranges) {
    if (!r || typeof r !== 'object') {
      return { error: `Each time range for day ${dayOfWeek} must be an object` };
    }
    const startTime = r.startTime;
    const endTime = r.endTime;
    const startMinutes = parseTimeToMinutes(startTime);
    const endMinutes = parseTimeToMinutes(endTime);

    if (startMinutes === null || endMinutes === null) {
      return { error: 'startTime and endTime must be in HH:MM (24-hour) format' };
    }
    if (enabled && startMinutes >= endMinutes) {
      return { error: `startTime must be before endTime for day ${dayOfWeek}` };
    }
    if (!enabled && startMinutes > endMinutes) {
      return { error: `startTime must be before endTime for day ${dayOfWeek}` };
    }
    parsed.push({ startTime, endTime, startMinutes, endMinutes });
  }

  parsed.sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);

  if (enabled) {
    for (let i = 1; i < parsed.length; i += 1) {
      if (parsed[i].startMinutes < parsed[i - 1].endMinutes) {
        return {
          error: `Availability ranges overlap on day ${dayOfWeek} (${parsed[i - 1].startTime}-${parsed[i - 1].endTime} and ${parsed[i].startTime}-${parsed[i].endTime})`,
        };
      }
    }
  }

  return {
    value: parsed.map(({ startTime, endTime }) => ({ startTime, endTime })),
  };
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

    const rawRanges = extractEntryRanges(entry);
    const rangeResult = validateAndNormalizeRanges(rawRanges, dayOfWeek, entry.enabled);
    if (rangeResult.error) {
      return { error: rangeResult.error };
    }

    const ranges = rangeResult.value;
    normalized.push({
      dayOfWeek,
      enabled: entry.enabled,
      startTime: ranges[0].startTime,
      endTime: ranges[0].endTime,
      ranges,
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
      const rawRanges = extractEntryRanges(entry).filter(
        (r) =>
          r &&
          parseTimeToMinutes(r.startTime) !== null &&
          parseTimeToMinutes(r.endTime) !== null &&
          parseTimeToMinutes(r.startTime) < parseTimeToMinutes(r.endTime)
      );
      const sortedRanges =
        rawRanges.length > 0
          ? [...rawRanges]
              .map((r) => ({ startTime: r.startTime, endTime: r.endTime }))
              .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime))
          : [{ startTime: entry.startTime || DEFAULT_START_TIME, endTime: entry.endTime || DEFAULT_END_TIME }];

      byDay.set(entry.dayOfWeek, {
        dayOfWeek: entry.dayOfWeek,
        enabled: Boolean(entry.enabled),
        startTime: sortedRanges[0].startTime,
        endTime: sortedRanges[0].endTime,
        ranges: sortedRanges,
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
        ranges: [{ startTime: DEFAULT_START_TIME, endTime: DEFAULT_END_TIME }],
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

  const ranges = Array.isArray(dayConfig.ranges) && dayConfig.ranges.length > 0
    ? dayConfig.ranges
    : [{ startTime: dayConfig.startTime, endTime: dayConfig.endTime }];

  return ranges.some((range) => {
    const [startHour, startMinute] = range.startTime.split(':').map(Number);
    const [endHour, endMinute] = range.endTime.split(':').map(Number);

    const windowStart = zonedDateTimeToUtc(dateStr, startHour, timeZone, startMinute);
    const windowEnd = zonedDateTimeToUtc(dateStr, endHour, timeZone, endMinute);

    return startDate.getTime() >= windowStart.getTime() && endDate.getTime() <= windowEnd.getTime();
  });
}

function formatDateStrInTz(date, timeZone = 'Asia/Kolkata') {
  return getZonedDateInfo(date, timeZone).dateStr;
}

function addDaysToDateStr(dateStr, offsetDays, timeZone = 'Asia/Kolkata') {
  const [year, month, day] = dateStr.split('-').map(Number);
  const base = new Date(Date.UTC(year, month - 1, day + offsetDays, 12, 0, 0));
  return formatDateStrInTz(base, timeZone);
}

module.exports = {
  DEFAULT_START_TIME,
  DEFAULT_END_TIME,
  getDefaultAvailability,
  parseTimeToMinutes,
  validateAndNormalizeAvailability,
  getEffectiveAvailability,
  getDayOfWeekForDateStr,
  getDayAvailability,
  isWithinAvailability,
  formatDateStrInTz,
  addDaysToDateStr,
};
