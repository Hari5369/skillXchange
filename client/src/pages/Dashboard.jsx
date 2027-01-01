import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';
import SessionCard from '../components/sessions/SessionCard';
import useAuth from '../hooks/useAuth';
import api from '../api/axios';
import { formatINR } from '../utils/money';

export default function Dashboard() {
  const { user } = useAuth();
  const [earnings, setEarnings] = useState(null);
  const [upcomingSessions, setUpcomingSessions] = useState([]);

  useEffect(() => {
    let active = true;
    api
      .get('/users/me/earnings')
      .then((res) => {
        if (active) setEarnings(res.data);
      })
      .catch(() => {});
    api
      .get('/sessions', { params: { role: 'all' } })
      .then((res) => {
        if (!active) return;
        const now = Date.now();
        const upcoming = (res.data.items || [])
          .filter((s) => s.status === 'confirmed' && new Date(s.scheduledAt).getTime() > now)
          .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))
          .slice(0, 3);
        setUpcomingSessions(upcoming);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <PageShell>
      <div className="page">
        <div className="phead">
          <div>
            <span className="eyebrow">dashboard</span>
            <h1>Welcome, <em>{user?.name}</em></h1>
          </div>
          {user?.role === 'admin' && (
            <Link to="/admin" className="pill pill--ghost pill--sm">admin panel</Link>
          )}
        </div>


        <div className="dash">
          <div className="stack">
            <section className="block">
              <div className="block__head">
                <h2>Upcoming sessions</h2>
                <Link to="/sessions" className="linkline">all sessions</Link>
              </div>
              {upcomingSessions.length === 0 ? (
                <p className="mono" style={{ paddingTop: 20 }}>no upcoming confirmed sessions</p>
              ) : (
                <div>
                  {upcomingSessions.map((session) => (
                    <SessionCard
                      key={session._id}
                      session={session}
                      role="all"
                      currentUserId={user?.id}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="stack">
            {earnings && (
              <section className="earn">
                <span className="mono">teacher earnings</span>
                <div className="earn__row">
                  <div>
                    <em>sessions taught</em>
                    <b>{earnings.sessionsTaught}</b>
                  </div>
                </div>
                <div className="earn__row">
                  <div>
                    <em>total payout</em>
                    <b>{formatINR(earnings.payoutTotal)}</b>
                  </div>
                </div>
              </section>
            )}

            <div className="tiles">
              <Link to="/profile" className="tile">
                <b>your profile</b>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M7 17 17 7M8.6 7H17v8.4" /></svg>
              </Link>
              <Link to="/search" className="tile">
                <b>find a mentor</b>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M7 17 17 7M8.6 7H17v8.4" /></svg>
              </Link>
              <Link to="/trial-call" className="tile">
                <b>video call room</b>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M7 17 17 7M8.6 7H17v8.4" /></svg>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
