import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';
import Avatar from '../components/common/Avatar';
import Badge from '../components/common/Badge';
import Spinner from '../components/common/Spinner';
import SkillCard from '../components/skills/SkillCard';
import RatingList from '../components/ratings/RatingList';
import api from '../api/axios';

export default function TeacherProfile() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [ratings, setRatings] = useState({ items: [], ratingAvg: 0, ratingCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api.get(`/users/${id}/public`), api.get(`/users/${id}/ratings`)])
      .then(([pubRes, ratRes]) => {
        if (active) {
          setData(pubRes.data);
          setRatings(ratRes.data);
        }
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error?.message || 'Teacher not found');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <PageShell>
      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : error ? (
        <p className="mono" style={{ padding: '48px 0', color: 'var(--accent)' }}>{error}</p>
      ) : (
        <div className="page">
          <span className="crumb">tutors / <b>{data.user.name}</b></span>

          <div className="tp">
            <div>
              <div className="who" style={{ marginTop: 22 }}>
                <Avatar src={data.user.avatar} name={data.user.name} size="lg" />
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h1>{data.user.name}</h1>
                    {data.priceSummary?.isNewTeacher && <Badge variant="accent">new teacher</Badge>}
                  </div>
                  <div className="who__meta">
                    {data.user.username ? `@${data.user.username}` : ''}
                    {data.user.username && data.user.studyYear ? ' · ' : ''}
                    {data.user.studyYear ? `Year ${data.user.studyYear} student` : ''}
                  </div>
                  <div className="who__meta">
                    <b>
                      {data.user.ratingAvg ? data.user.ratingAvg.toFixed(1) : 'no ratings yet'}
                    </b>
                    {' · '}
                    {data.user.ratingCount} review{data.user.ratingCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>

              {data.user.bio && <p className="bio">{data.user.bio}</p>}

              <div style={{ marginTop: 36 }}>
                <span className="eyebrow">skills offered</span>
                {data.skills.map((item) => (
                  <SkillCard
                    key={item.skill._id}
                    skill={item.skill}
                    teacher={data.user}
                    price={item.price}
                    bookTo={`/book/${item.skill._id}`}
                  />
                ))}
              </div>

              <div style={{ marginTop: 36 }}>
                <span className="eyebrow">ratings</span>
                <div style={{ marginTop: 14 }}>
                  <RatingList
                    items={ratings.items}
                    ratingAvg={ratings.ratingAvg}
                    ratingCount={ratings.ratingCount}
                  />
                </div>
              </div>
            </div>

          </div>
        </div>
      )}
    </PageShell>
  );
}
