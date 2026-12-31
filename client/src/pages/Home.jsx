import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';
import Spinner from '../components/common/Spinner';
import api from '../api/axios';
import { formatINR } from '../utils/money';

const STEPS = [
  { n: '01', title: 'Pick a skill' },
  { n: '02', title: 'Book a slot' },
  { n: '03', title: 'Pay in test mode' },
  { n: '04', title: 'Rate and earn a discount' },
];

function getInitials(name) {
  return String(name || 'S')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export default function Home() {
  const navigate = useNavigate();
  const [heroQuery, setHeroQuery] = useState('');
  const [featured, setFeatured] = useState([]);
  const [loadingFeatured, setLoadingFeatured] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get('/public/featured-teachers')
      .then((res) => {
        if (active) setFeatured(res.data.items || []);
      })
      .catch(() => {
        if (active) setFeatured([]);
      })
      .finally(() => {
        if (active) setLoadingFeatured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const trimmed = heroQuery.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  const cards = featured.map((item) => {
    const teacherId = item.teacher?.id || item.teacher?._id;
    return (
      <Link
        key={item.skill._id}
        to={teacherId ? `/teachers/${teacherId}` : `/book/${item.skill._id}`}
        className="skill"
      >
        <span className="skill__arrow">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M7 17 17 7M8.6 7H17v8.4" />
          </svg>
        </span>
        <span className="skill__mono">{getInitials(item.teacher?.name)}</span>
        <span className="skill__text">
          <span className="skill__name">{item.skill.name}</span>
          <span className="skill__label">
            {item.teacher?.name || 'Student'}
            {item.price?.effectivePrice ? ` · ${formatINR(item.price.effectivePrice)}` : ''}
          </span>
        </span>
      </Link>
    );
  });

  return (
    <PageShell>
      <section className="hero2">
        <Link to="/search" className="newpill">
          <b>New</b>
          <span>teachers keep 100% of their first session</span>
          <i aria-hidden="true">→</i>
        </Link>

        <h1>
          Learn from peers.
          <br />
          Teach what you know.
        </h1>

        <p className="hero2__body">
          Book 1-on-1 skill sessions with fellow students, at student rates.
        </p>

        <form onSubmit={handleHeroSearch} className="sform">
          <input
            type="text"
            value={heroQuery}
            onChange={(e) => setHeroQuery(e.target.value)}
            placeholder="What do you want to learn?"
            aria-label="Search skills"
          />
          <button type="submit" className="pill pill--solid">get started</button>
        </form>

        {loadingFeatured ? (
          <div className="flex justify-center" style={{ padding: '40px 0' }}>
            <Spinner />
          </div>
        ) : featured.length === 0 ? (
          <div className="flex justify-center" style={{ marginTop: 34 }}>
            <Link to="/register" className="pill pill--ghost">be the first to teach</Link>
          </div>
        ) : (
          <div className="strip">
            <div className="track">
              {cards}
              <span aria-hidden="true" style={{ display: 'contents' }}>{cards}</span>
            </div>
          </div>
        )}
      </section>

      <section className="how" id="how">
        <div className="how__head">
          <span className="rule" />
          <span className="eyebrow">how it works</span>
          <h2>Four steps, one session.</h2>
        </div>

        <div className="steps">
          {STEPS.map((step) => (
            <div key={step.n} className="card">
              <span className="step__n">{step.n}</span>
              <h3>{step.title}</h3>
            </div>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
