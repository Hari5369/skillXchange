import { useEffect, useMemo, useState } from 'react';
import PageShell from '../components/layout/PageShell';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import SessionCard from '../components/sessions/SessionCard';
import api from '../api/axios';
import useAuth from '../hooks/useAuth';

const CATEGORIES = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function Sessions() {
  const { user } = useAuth();
  const [role, setRole] = useState('all');
  const [category, setCategory] = useState('upcoming');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .get('/sessions', { params: { role } })
      .then((res) => {
        if (active) setItems(res.data.items || []);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.error?.message || 'Failed to load sessions.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role]);

  const filteredItems = useMemo(() => {
    const now = Date.now();
    return items.filter((s) => {
      if (category === 'upcoming') {
        return s.status === 'confirmed' && new Date(s.scheduledAt).getTime() > now;
      }
      if (category === 'completed') {
        return s.status === 'completed';
      }
      if (category === 'cancelled') {
        return (
          s.status === 'cancelled_by_learner' ||
          s.status === 'cancelled_by_teacher'
        );
      }
      return true;
    });
  }, [items, category]);

  return (
    <PageShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold text-charcoal">My Sessions</h1>

          <div className="flex flex-wrap gap-2">
            {[
              { key: 'all', label: 'All roles' },
              { key: 'learner', label: 'As learner' },
              { key: 'teacher', label: 'As tutor' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setRole(tab.key)}
                className={`rounded-control px-4 py-2 text-sm font-semibold ${
                  role === tab.key
                    ? 'bg-charcoal text-offwhite'
                    : 'border border-charcoal/20 bg-offwhite text-charcoal'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-charcoal/15 pb-3">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setCategory(cat.key)}
              className={`rounded-control px-4 py-1.5 text-xs font-semibold ${
                category === cat.key
                  ? 'bg-accent text-offwhite'
                  : 'border border-charcoal/20 bg-offwhite text-charcoal'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : error ? (
          <p className="text-sm font-semibold text-red-600">{error}</p>
        ) : filteredItems.length === 0 ? (
          <EmptyState message={`No ${category} sessions found.`} />
        ) : (
          <div className="space-y-3">
            {filteredItems.map((session) => (
              <SessionCard
                key={session._id}
                session={session}
                role={role}
                currentUserId={user?.id}
              />
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
