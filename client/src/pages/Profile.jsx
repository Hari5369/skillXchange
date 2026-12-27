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
  startTime: '09:00',
  endTime: '21:00',
}));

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
        setAvailability(
          [...data.user.availability].sort((a, b) => a.dayOfWeek - b.dayOfWeek)
        );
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

  const handleAvailabilityChange = (dayOfWeek, field, value) => {
    setAvailabilityMsg({ type: '', text: '' });
    setAvailability((prev) =>
      prev.map((item) =>
        item.dayOfWeek === dayOfWeek ? { ...item, [field]: value } : item
      )
    );
  };

  const handleSaveAvailability = async (e) => {
    e.preventDefault();
    setAvailabilityMsg({ type: '', text: '' });

    for (const entry of availability) {
      if (entry.enabled && entry.startTime >= entry.endTime) {
        const dayLabel = WEEKDAYS.find((d) => d.dayOfWeek === entry.dayOfWeek)?.label || `Day ${entry.dayOfWeek}`;
        setAvailabilityMsg({
          type: 'error',
          text: `Start time must be before end time for ${dayLabel}.`,
        });
        return;
      }
    }

    setSavingAvailability(true);
    try {
      const { data } = await api.patch('/users/me', { availability });
      if (Array.isArray(data.user?.availability)) {
        setAvailability(
          [...data.user.availability].sort((a, b) => a.dayOfWeek - b.dayOfWeek)
        );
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
                  <h2 className="text-lg font-semibold text-charcoal">Weekly Availability (IST)</h2>
                  <p className="text-xs text-charcoal/60">
                    Set the days and hours students can book your sessions.
                  </p>
                </div>

                <form onSubmit={handleSaveAvailability} className="space-y-3">
                  <div className="space-y-2">
                    {availability.map((entry) => {
                      const dayLabel =
                        WEEKDAYS.find((d) => d.dayOfWeek === entry.dayOfWeek)?.label ||
                        `Day ${entry.dayOfWeek}`;
                      return (
                        <div
                          key={entry.dayOfWeek}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-charcoal/10 bg-white p-2.5"
                        >
                          <label className="flex items-center gap-2 text-sm font-medium text-charcoal min-w-[110px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={entry.enabled}
                              onChange={(e) =>
                                handleAvailabilityChange(
                                  entry.dayOfWeek,
                                  'enabled',
                                  e.target.checked
                                )
                              }
                              className="h-4 w-4 rounded border-charcoal/30"
                            />
                            {dayLabel}
                          </label>

                          <div className="flex items-center gap-1.5 text-sm">
                            <input
                              type="time"
                              aria-label={`${dayLabel} start time`}
                              value={entry.startTime}
                              disabled={!entry.enabled}
                              onChange={(e) =>
                                handleAvailabilityChange(
                                  entry.dayOfWeek,
                                  'startTime',
                                  e.target.value
                                )
                              }
                              className="rounded border border-charcoal/20 px-2 py-1 text-xs text-charcoal disabled:opacity-40"
                            />
                            <span className="text-charcoal/50">–</span>
                            <input
                              type="time"
                              aria-label={`${dayLabel} end time`}
                              value={entry.endTime}
                              disabled={!entry.enabled}
                              onChange={(e) =>
                                handleAvailabilityChange(
                                  entry.dayOfWeek,
                                  'endTime',
                                  e.target.value
                                )
                              }
                              className="rounded border border-charcoal/20 px-2 py-1 text-xs text-charcoal disabled:opacity-40"
                            />
                          </div>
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
