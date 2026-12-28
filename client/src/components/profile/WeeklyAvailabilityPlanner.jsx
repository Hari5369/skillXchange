import { useState } from 'react';
import Button from '../common/Button';

export const PLANNER_WEEKDAYS = [
  { dayOfWeek: 1, label: 'Monday', short: 'Mon' },
  { dayOfWeek: 2, label: 'Tuesday', short: 'Tue' },
  { dayOfWeek: 3, label: 'Wednesday', short: 'Wed' },
  { dayOfWeek: 4, label: 'Thursday', short: 'Thu' },
  { dayOfWeek: 5, label: 'Friday', short: 'Fri' },
  { dayOfWeek: 6, label: 'Saturday', short: 'Sat' },
  { dayOfWeek: 0, label: 'Sunday', short: 'Sun' },
];

export const DEFAULT_WEEKLY_AVAILABILITY = PLANNER_WEEKDAYS.map(({ dayOfWeek }) => ({
  dayOfWeek,
  enabled: true,
  startTime: '09:00',
  endTime: '21:00',
  periods: [{ startTime: '09:00', endTime: '21:00' }],
}));

export function normalizeAvailabilityForPlanner(rawAvailability) {
  if (!Array.isArray(rawAvailability) || rawAvailability.length === 0) {
    return DEFAULT_WEEKLY_AVAILABILITY;
  }

  const byDay = new Map(rawAvailability.map((d) => [d.dayOfWeek, d]));
  return PLANNER_WEEKDAYS.map(({ dayOfWeek }) => {
    const entry = byDay.get(dayOfWeek);
    if (!entry) {
      return {
        dayOfWeek,
        enabled: true,
        startTime: '09:00',
        endTime: '21:00',
        periods: [{ startTime: '09:00', endTime: '21:00' }],
      };
    }

    const periods =
      Array.isArray(entry.periods) && entry.periods.length > 0
        ? entry.periods.map((p) => ({
            startTime: p.startTime || '09:00',
            endTime: p.endTime || '21:00',
          }))
        : entry.enabled
          ? [
              {
                startTime: entry.startTime || '09:00',
                endTime: entry.endTime || '21:00',
              },
            ]
          : [];

    return {
      dayOfWeek,
      enabled: Boolean(entry.enabled),
      startTime: periods[0]?.startTime || entry.startTime || '09:00',
      endTime: periods[periods.length - 1]?.endTime || entry.endTime || '21:00',
      periods,
    };
  });
}

function validatePlanner(availability) {
  const sortedSchedule = [];

  for (const dayMeta of PLANNER_WEEKDAYS) {
    const entry = availability.find((d) => d.dayOfWeek === dayMeta.dayOfWeek);
    if (!entry) continue;

    if (!entry.enabled) {
      sortedSchedule.push({
        dayOfWeek: entry.dayOfWeek,
        enabled: false,
        startTime: '09:00',
        endTime: '21:00',
        periods: [],
      });
      continue;
    }

    const periods = entry.periods || [];
    if (periods.length === 0) {
      return {
        error: `Add at least one time period for ${dayMeta.label} or mark it as Day Off.`,
      };
    }

    for (const p of periods) {
      if (!p.startTime || !p.endTime) {
        return { error: `Complete all start and end times for ${dayMeta.label}.` };
      }
      if (p.startTime >= p.endTime) {
        return {
          error: `End time must be later than start time for ${dayMeta.label}.`,
        };
      }
    }

    const sortedPeriods = [...periods].sort((a, b) =>
      a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime)
    );

    for (let i = 1; i < sortedPeriods.length; i += 1) {
      if (sortedPeriods[i].startTime < sortedPeriods[i - 1].endTime) {
        return {
          error: `Overlapping time periods are not allowed on ${dayMeta.label}.`,
        };
      }
    }

    sortedSchedule.push({
      dayOfWeek: entry.dayOfWeek,
      enabled: true,
      startTime: sortedPeriods[0].startTime,
      endTime: sortedPeriods[sortedPeriods.length - 1].endTime,
      periods: sortedPeriods,
    });
  }

  return { value: sortedSchedule };
}

function ClockIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-5 w-5 text-slate-900"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3"
      />
    </svg>
  );
}

export default function WeeklyAvailabilityPlanner({
  availability,
  onChange,
  onSave,
  saving,
  message,
  onClearMessage,
}) {
  const [copySourceDay, setCopySourceDay] = useState(null);
  const [copyTargets, setCopyTargets] = useState([]);
  const [localError, setLocalError] = useState('');

  const updateDay = (dayOfWeek, updater) => {
    setLocalError('');
    onClearMessage?.();
    onChange(
      availability.map((item) =>
        item.dayOfWeek === dayOfWeek ? updater(item) : item
      )
    );
  };

  const handleToggleDay = (dayOfWeek, enabled) => {
    updateDay(dayOfWeek, (item) => ({
      ...item,
      enabled,
      periods:
        enabled && (!item.periods || item.periods.length === 0)
          ? [{ startTime: '09:00', endTime: '17:00' }]
          : item.periods,
    }));
  };

  const handlePeriodChange = (dayOfWeek, index, field, value) => {
    updateDay(dayOfWeek, (item) => ({
      ...item,
      periods: item.periods.map((p, idx) =>
        idx === index ? { ...p, [field]: value } : p
      ),
    }));
  };

  const handleAddPeriod = (dayOfWeek) => {
    updateDay(dayOfWeek, (item) => {
      const last = item.periods[item.periods.length - 1];
      const nextStart = last?.endTime && last.endTime < '22:00' ? last.endTime : '09:00';
      const nextEnd = nextStart < '17:00' ? '17:00' : '21:00';
      return {
        ...item,
        enabled: true,
        periods: [...(item.periods || []), { startTime: nextStart, endTime: nextEnd }],
      };
    });
  };

  const handleDeletePeriod = (dayOfWeek, index) => {
    updateDay(dayOfWeek, (item) => {
      const nextPeriods = item.periods.filter((_, idx) => idx !== index);
      return {
        ...item,
        enabled: nextPeriods.length > 0 ? item.enabled : false,
        periods: nextPeriods,
      };
    });
  };

  const handleClearDay = (dayOfWeek, label) => {
    if (!window.confirm(`Clear all availability periods for ${label} and set as Day Off?`)) {
      return;
    }
    updateDay(dayOfWeek, (item) => ({
      ...item,
      enabled: false,
      periods: [],
    }));
  };

  const handleApplyToWeekdays = (sourceEntry, label) => {
    if (
      !window.confirm(
        `Apply ${label}'s schedule to all weekdays (Monday–Friday)? Existing weekday schedules will be overwritten.`
      )
    ) {
      return;
    }
    setLocalError('');
    onClearMessage?.();
    const clonedPeriods = (sourceEntry.periods || []).map((p) => ({ ...p }));
    onChange(
      availability.map((item) =>
        item.dayOfWeek >= 1 && item.dayOfWeek <= 5
          ? {
              ...item,
              enabled: sourceEntry.enabled,
              periods: clonedPeriods.map((p) => ({ ...p })),
            }
          : item
      )
    );
  };

  const handleConfirmCopy = (sourceEntry) => {
    if (copyTargets.length === 0) {
      setCopySourceDay(null);
      return;
    }
    setLocalError('');
    onClearMessage?.();
    const clonedPeriods = (sourceEntry.periods || []).map((p) => ({ ...p }));
    onChange(
      availability.map((item) =>
        copyTargets.includes(item.dayOfWeek)
          ? {
              ...item,
              enabled: sourceEntry.enabled,
              periods: clonedPeriods.map((p) => ({ ...p })),
            }
          : item
      )
    );
    setCopySourceDay(null);
    setCopyTargets([]);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError('');
    const result = validatePlanner(availability);
    if (result.error) {
      setLocalError(result.error);
      return;
    }
    onChange(normalizeAvailabilityForPlanner(result.value));
    onSave(result.value);
  };

  const displayError = localError || (message.type === 'error' ? message.text : '');
  const displaySuccess = !localError && message.type === 'success' ? message.text : '';

  return (
    <div className="w-full rounded-2xl bg-white p-6 text-slate-900 shadow-sm sm:p-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6">
          <div className="flex items-center gap-2.5">
            <ClockIcon />
            <h2 className="text-xl font-bold text-slate-900">Weekly Availability</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Set your available days and working hours for each day of the week
          </p>
        </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-4">
          {PLANNER_WEEKDAYS.map(({ dayOfWeek, label }) => {
            const entry = availability.find((d) => d.dayOfWeek === dayOfWeek) || {
              dayOfWeek,
              enabled: false,
              periods: [],
            };
            const isCopying = copySourceDay === dayOfWeek;
            const periods = entry.periods || [];

            return (
              <div key={dayOfWeek} className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
                  <div className="flex min-w-[155px] items-center gap-3 pt-1">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={entry.enabled}
                      aria-label={`Toggle ${label}`}
                      onClick={() => handleToggleDay(dayOfWeek, !entry.enabled)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                        entry.enabled ? 'bg-slate-900' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          entry.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                    <span className="text-sm font-medium text-slate-900">{label}</span>
                  </div>

                  {!entry.enabled ? (
                    <div className="flex items-center pt-1">
                      <span className="text-xs font-medium text-slate-400">Day Off</span>
                    </div>
                  ) : (
                    <div className="flex-1 space-y-2">
                      {periods.map((period, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-2.5 text-sm text-slate-600 sm:flex-nowrap"
                        >
                          <span className="text-xs text-slate-500">From:</span>
                          <input
                            type="time"
                            aria-label={`${label} period ${idx + 1} start time`}
                            value={period.startTime}
                            onChange={(e) =>
                              handlePeriodChange(dayOfWeek, idx, 'startTime', e.target.value)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-400 focus:outline-none"
                          />
                          <span className="text-slate-400">-</span>
                          <span className="text-xs text-slate-500">To:</span>
                          <input
                            type="time"
                            aria-label={`${label} period ${idx + 1} end time`}
                            value={period.endTime}
                            onChange={(e) =>
                              handlePeriodChange(dayOfWeek, idx, 'endTime', e.target.value)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-slate-400 focus:outline-none"
                          />

                          {idx === 0 ? (
                            <button
                              type="button"
                              onClick={() => handleAddPeriod(dayOfWeek)}
                              title="Add Another Time Period"
                              aria-label={`Add Another Time Period for ${label}`}
                              className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100"
                            >
                              <PlusIcon />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDeletePeriod(dayOfWeek, idx)}
                              title="Remove period"
                              aria-label={`Delete period ${idx + 1} for ${label}`}
                              className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-red-500 hover:bg-red-50"
                            >
                              <TrashIcon />
                            </button>
                          )}
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-400">
                        <button
                          type="button"
                          onClick={() => {
                            setCopySourceDay(isCopying ? null : dayOfWeek);
                            setCopyTargets([]);
                          }}
                          className="hover:text-slate-700"
                        >
                          Copy to days
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyToWeekdays(entry, label)}
                          className="hover:text-slate-700"
                        >
                          Apply to Mon–Fri
                        </button>
                        <button
                          type="button"
                          onClick={() => handleClearDay(dayOfWeek, label)}
                          className="hover:text-red-600"
                        >
                          Clear day
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {isCopying && (
                  <div className="ml-0 rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-2 sm:ml-[171px]">
                    <p className="text-xs font-medium text-slate-700">
                      Copy {label}'s schedule to:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {PLANNER_WEEKDAYS.filter((d) => d.dayOfWeek !== dayOfWeek).map((d) => (
                        <label
                          key={d.dayOfWeek}
                          className="flex items-center gap-1 text-xs text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={copyTargets.includes(d.dayOfWeek)}
                            onChange={(e) =>
                              setCopyTargets((prev) =>
                                e.target.checked
                                  ? [...prev, d.dayOfWeek]
                                  : prev.filter((id) => id !== d.dayOfWeek)
                              )
                            }
                          />
                          {d.short}
                        </label>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmCopy(entry)}
                        className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Apply copy
                      </button>
                      <button
                        type="button"
                        onClick={() => setCopySourceDay(null)}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {displayError && <p className="text-xs font-medium text-red-600">{displayError}</p>}
        {displaySuccess && (
          <p className="text-xs font-medium text-emerald-700">{displaySuccess}</p>
        )}

        <div className="pt-2">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save availability'}
          </Button>
        </div>
      </form>
      </div>
    </div>
  );
}
