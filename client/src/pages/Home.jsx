import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';

const STEPS = [
  { n: '01', title: 'Pick a skill' },
  { n: '02', title: 'Book a slot' },
  { n: '03', title: 'Pay in test mode' },
  { n: '04', title: 'Rate and earn a discount' },
];

export default function Home() {
  const navigate = useNavigate();
  const [heroQuery, setHeroQuery] = useState('');

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const trimmed = heroQuery.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <PageShell>
      <section className="hero2 hero2--split">
        <div className="hero2__left">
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
        </div>

        <div className="hero2__art">
          <div className="collage">
            <div className="collage__grid" aria-hidden="true">
              <figure className="collage__t collage__t--a">
                <img src="/img/hero/hero-1.jpg" alt="" />
              </figure>
              <figure className="collage__t collage__t--b">
                <img src="/img/hero/hero-3.jpg" alt="" />
              </figure>
              <figure className="collage__t collage__t--c">
                <img src="/img/hero/hero-2.jpg" alt="" />
              </figure>
              <figure className="collage__t collage__t--d">
                <img src="/img/hero/hero-4.jpg" alt="" />
              </figure>
              <figure className="collage__t collage__t--e">
                <img src="/img/hero/hero-3.jpg" alt="" />
              </figure>
              <figure className="collage__t collage__t--f">
                <img src="/img/hero/hero-1.jpg" alt="" />
              </figure>
              <figure className="collage__t collage__t--g">
                <img src="/img/hero/hero-4.jpg" alt="" />
              </figure>
            </div>
          </div>
        </div>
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
