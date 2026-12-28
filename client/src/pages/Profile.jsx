import { useEffect, useState } from 'react';
import PageShell from '../components/layout/PageShell';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import EmptyState from '../components/common/EmptyState';
import SkillCard from '../components/skills/SkillCard';
import SkillForm from '../components/skills/SkillForm';
import SkillTag from '../components/skills/SkillTag';
import ProfileDetailsForm from '../components/profile/ProfileDetailsForm';
import api from '../api/axios';
import useAuth from '../hooks/useAuth';

const WEEKDAYS = [
  { dayOfWeek: 0, label: 'Sunday' },
  { dayOfWeek: 1, label: 'Monday' },
  { dayOfWeek: 2, label: 'Tuesday' },
  { dayOfWeek: 3, label: 'Wednesday' },
  { dayOfWeek: 4, label: 'Thursday' },
  { dayOfWeek: 5, label: 'Friday' },
  { dayOfWeek: 6, label: 'Saturday' },
];

const DEFAULT_AVAILABILITY = WEEKDAYS.map(({ dayOfWeek }) => ({
  dayOfWeek,
  enabled: true,
  ranges: [{ startTime: '09:00', endTime: '21:00' }],
}));

function normalizeAvailabilityForEditor(list) {
  if (!Array.isArray(list) || list.length !== 7) {
    return DEFAULT_AVAILABILITY;
  }
  return [...list]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
    .map((entry) => {
      const ranges =
        Array.isArray(entry.ranges) && entry.ranges.length > 0
          ? entry.ranges.map((r) => ({
              startTime: r.startTime || '09:00',
              endTime: r.endTime || '21:00',
            }))
          : [
              {
                startTime: entry.startTime || '09:00',
                endTime: entry.endTime || '21:00',
              },
            ];
      return {
        dayOfWeek: entry.dayOfWeek,
        enabled: Boolean(entry.enabled),
        ranges,
      };
    });
}

export default function Profile() {
  const { refresh } = useAuth();
  const [profile, setProfile] = useState(null);
  const [skills, setSkills] = useState([]);
  const [learnTags, setLearnTags] = useState([]);
  const [availability, setAvailability] = useState(DEFAULT_AVAILABILITY);
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [availabilityMsg, setAvailabilityMsg] = useState({ type: '', text: '' });
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingSkill, setEditingSkill] = useState(null);

  const loadProfile = async () => {
    try {
      const { data } = await api.get('/users/me');
      setProfile(data.user);
      setSkills(data.skills || []);
      setLearnTags(data.learnTags || []);
      if (Array.isArray(data.user?.availability) && data.user.availability.length === 7) {
        setAvailability(normalizeAvailabilityForEditor(data.user.availability));
      } else {
        setAvailability(DEFAULT_AVAILABILITY);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSaveSkill = async (payload) => {
    if (editingSkill) {
      const { data } = await api.patch(`/skills/${editingSkill._id}`, payload);
      setSkills((prev) => prev.map((s) => (s._id === editingSkill._id ? data.skill : s)));
      setEditingSkill(null);
    } else {
      const { data } = await api.post('/skills', payload);
      setSkills((prev) => [data.skill, ...prev]);
      setShowForm(false);
    }
  };

  const handleDeactivate = async (skill) => {
    const { data } = await api.delete(`/skills/${skill._id}`);
    setSkills((prev) => prev.map((s) => (s._id === skill._id ? data.skill : s)));
  };

  const saveTags = async (nextTags) => {
    const { data } = await api.patch('/users/me', { learnTags: nextTags });
    setLearnTags(data.user.learnTags || []);
    await refresh();
  };

  const handleAddTag = async (e) => {
    e.preventDefault();
    const clean = tagInput.trim().toLowerCase();
    if (!clean) {
      setTagError('Enter a tag');
      return;
    }
    if (learnTags.includes(clean)) {
      setTagInput('');
      return;
    }
    setTagError('');
    await saveTags([...learnTags, clean]);
    setTagInput('');
  };

  const handleRemoveTag = async (tag) => {
    await saveTags(learnTags.filter((t) => t !== tag));
  };

  const handleToggleDay = (dayOfWeek, enabled) => {
    setAvailabilityMsg({ type: '', text: '' });
    setAvailability((prev) =>
      prev.map((item) => (item.dayOfWeek === dayOfWeek ? { ...item, enabled } : item))
    );
  };

  const handleRangeChange = (dayOfWeek, index, field, value) => {
    setAvailabilityMsg({ type: '', text: '' });
    setAvailability((prev) =>
      prev.map((item) => {
        if (item.dayOfWeek !== dayOfWeek) return item;
        const nextRanges = item.ranges.map((r, i) =>
          i === index ? { ...r, [field]: value } : r
        );
        return { ...item, ranges: nextRanges };
      })
    );
  };

  const handleAddRange = (dayOfWeek) => {
    setAvailabilityMsg({ type: '', text: '' });
    setAvailability((prev) =>
      prev.map((item) => {
        if (item.dayOfWeek !== dayOfWeek) return item;
        const last = item.ranges[item.ranges.length - 1];
        const nextStart = last?.endTime && last.endTime < '22:00' ? last.endTime : '14:00';
        const nextEnd = nextStart < '18:00' ? '18:00' : '21:00';
        return {
          ...item,
          enabled: true,
          ranges: [...item.ranges, { startTime: nextStart, endTime: nextEnd }],
        };
      })
    );
  };

  const handleRemoveRange = (dayOfWeek, index) => {
    setAvailabilityMsg({ type: '', text: '' });
    setAvailability((prev) =>
      prev.map((item) => {
        if (item.dayOfWeek !== dayOfWeek) return item;
        if (item.ranges.length <= 1) return item;
        return {
          ...item,
          ranges: item.ranges.filter((_, i) => i !== index),
        };
      })
    );
  };

  const getDayError = (entry) => {
    if (!entry.enabled) return '';
    for (const r of entry.ranges) {
      if (!r.startTime || !r.endTime || r.startTime >= r.endTime) {
        return 'Start time must be before end time.';
      }
    }
    const sorted = [...entry.ranges].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startTime < sorted[i - 1].endTime) {
        return `Overlapping ranges (${sorted[i - 1].startTime}–${sorted[i - 1].endTime} and ${sorted[i].startTime}–${sorted[i].endTime}).`;
      }
    }
    return '';
  };

  const handleSaveAvailability = async (e) => {
    e.preventDefault();
    setAvailabilityMsg({ type: '', text: '' });

    for (const entry of availability) {
      const err = getDayError(entry);
      if (err) {
        const dayLabel =
          WEEKDAYS.find((d) => d.dayOfWeek === entry.dayOfWeek)?.label ||
          `Day ${entry.dayOfWeek}`;
        setAvailabilityMsg({
          type: 'error',
          text: `${dayLabel}: ${err}`,
        });
        return;
      }
    }

    setSavingAvailability(true);
    try {
      const payload = availability.map((entry) => ({
        dayOfWeek: entry.dayOfWeek,
        enabled: entry.enabled,
        ranges: entry.ranges,
      }));
      const { data } = await api.patch('/users/me', { availability: payload });
      if (Array.isArray(data.user?.availability)) {
        setAvailability(normalizeAvailabilityForEditor(data.user.availability));
      }
      await refresh();
      setAvailabilityMsg({ type: 'success', text: 'Availability saved.' });
    } catch (err) {
      setAvailabilityMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to save availability.',
      });
    } finally {
      setSavingAvailability(false);
    }
  };

  return (
    <PageShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-charcoal">Your Profile</h1>
        </div>

        {profile && !loading && (
          <ProfileDetailsForm
            user={profile}
            onSaved={async (next) => {
              setProfile(next);
              await refresh();
            }}
          />
        )}

        {loading ? (
          <p className="text-sm text-charcoal/70">Loading profile...</p>
        ) : (
          <div className="grid gap-8 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-charcoal">Skills you teach</h2>
                {!showForm && !editingSkill && (
                  <Button onClick={() => setShowForm(true)}>Add skill</Button>
                )}
              </div>

              {(showForm || editingSkill) && (
                <SkillForm
                  initial={editingSkill}
                  onSubmit={handleSaveSkill}
                  onCancel={() => {
                    setShowForm(false);
                    setEditingSkill(null);
                  }}
                />
              )}

              {skills.length === 0 ? (
                <EmptyState
                  message="No skills yet"
                  actionLabel="Add skill"
                  onAction={() => setShowForm(true)}
                />
              ) : (
                <div className="space-y-3">
                  {skills.map((skill) => (
                    <SkillCard
                      key={skill._id}
                      skill={skill}
                      onEdit={(s) => {
                        setShowForm(false);
                        setEditingSkill(s);
                      }}
                      onDeactivate={handleDeactivate}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-charcoal">Skills you want to learn</h2>
              <form onSubmit={handleAddTag} className="flex items-start gap-2">
                <div className="flex-1">
                  <Input
                    id="learn-tag"
                    value={tagInput}
                    onChange={(e) => {
                      setTagInput(e.target.value);
                      setTagError('');
                    }}
                    error={tagError}
                    placeholder="e.g. figma"
                  />
                </div>
                <Button type="submit">Add</Button>
              </form>

              {learnTags.length === 0 ? (
                <p className="text-sm text-charcoal/60">No learn tags yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {learnTags.map((tag) => (
                    <SkillTag key={tag} tag={tag} onRemove={handleRemoveTag} />
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-charcoal/10 space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-charcoal">Teaching Schedule</h2>
                  <p className="text-xs text-charcoal/60">
                    Set your available days and time windows (IST) for student bookings.
                  </p>
                </div>

                <form onSubmit={handleSaveAvailability} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {availability.map((entry) => {
                      const dayLabel =
                        WEEKDAYS.find((d) => d.dayOfWeek === entry.dayOfWeek)?.label ||
                        `Day ${entry.dayOfWeek}`;
                      const dayError = getDayError(entry);
                      return (
                        <div
                          key={entry.dayOfWeek}
                          className={`rounded-lg border p-3 transition-colors ${
                            dayError
                              ? 'border-red-300 bg-red-50/40'
                              : entry.enabled
                              ? 'border-charcoal/15 bg-white'
                              : 'border-charcoal/10 bg-charcoal/[0.02]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 text-sm font-medium text-charcoal cursor-pointer">
                              <input
                                type="checkbox"
                                checked={entry.enabled}
                                onChange={(e) =>
                                  handleToggleDay(entry.dayOfWeek, e.target.checked)
                                }
                                className="h-4 w-4 rounded border-charcoal/30"
                              />
                              {dayLabel}
                            </label>

                            {entry.enabled ? (
                              <button
                                type="button"
                                onClick={() => handleAddRange(entry.dayOfWeek)}
                                className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                              >
                                + Add range
                              </button>
                            ) : (
                              <span className="text-xs text-charcoal/45">Unavailable</span>
                            )}
                          </div>

                          {entry.enabled && (
                            <div className="mt-2.5 space-y-2 pl-6">
                              {entry.ranges.map((range, idx) => (
                                <div
                                  key={idx}
                                  className="flex flex-wrap items-center gap-2 text-sm"
                                >
                                  <input
                                    type="time"
                                    aria-label={`${dayLabel} range ${idx + 1} start time`}
                                    value={range.startTime}
                                    onChange={(e) =>
                                      handleRangeChange(
                                        entry.dayOfWeek,
                                        idx,
                                        'startTime',
                                        e.target.value
                                      )
                                    }
                                    className="rounded border border-charcoal/20 bg-white px-2.5 py-1 text-xs text-charcoal focus:border-indigo-500 focus:outline-none"
                                  />
                                  <span className="text-charcoal/50">–</span>
                                  <input
                                    type="time"
                                    aria-label={`${dayLabel} range ${idx + 1} end time`}
                                    value={range.endTime}
                                    onChange={(e) =>
                                      handleRangeChange(
                                        entry.dayOfWeek,
                                        idx,
                                        'endTime',
                                        e.target.value
                                      )
                                    }
                                    className="rounded border border-charcoal/20 bg-white px-2.5 py-1 text-xs text-charcoal focus:border-indigo-500 focus:outline-none"
                                  />
                                  {entry.ranges.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveRange(entry.dayOfWeek, idx)}
                                      className="ml-1 text-xs text-red-600 hover:text-red-700"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                              ))}
                              {dayError && (
                                <p className="text-xs text-red-600">{dayError}</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {availabilityMsg.text && (
                    <p
                      className={`text-xs ${
                        availabilityMsg.type === 'error'
                          ? 'text-red-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {availabilityMsg.text}
                    </p>
                  )}

                  <Button type="submit" disabled={savingAvailability}>
                    {savingAvailability ? 'Saving...' : 'Save availability'}
                  </Button>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}
