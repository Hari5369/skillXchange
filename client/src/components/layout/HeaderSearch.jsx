import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import { formatINR } from '../../utils/money';

const DEBOUNCE_MS = 250;
const DROPDOWN_LIMIT = 6;

function priceOf(price) {
  if (typeof price === 'number') return price;
  return price?.effectivePrice ?? price?.basePrice ?? null;
}

export default function HeaderSearch() {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const mobileInputRef = useRef(null);

  const [term, setTerm] = useState('');
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const text = term.trim();
    if (!text) {
      setItems([]);
      setLoading(false);
      return undefined;
    }

    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/skills', {
          params: { q: text, limit: DROPDOWN_LIMIT },
        });
        if (!active) return;
        setItems(data.items || []);
        setOpen(true);
      } catch {
        if (!active) return;
        setItems([]);
        setOpen(true);
      } finally {
        if (active) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term]);

  useEffect(() => {
    if (!open && !mobileOpen) return undefined;

    const handlePointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setMobileOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, mobileOpen]);

  useEffect(() => {
    if (mobileOpen) mobileInputRef.current?.focus();
  }, [mobileOpen]);

  const closeAll = () => {
    setOpen(false);
    setMobileOpen(false);
  };

  const goToSearchPage = () => {
    const text = term.trim();
    closeAll();
    navigate(text ? `/search?q=${encodeURIComponent(text)}` : '/search');
  };

  const openTeacher = (item) => {
    const teacherId = item.teacher?._id || item.teacher?.id;
    closeAll();
    if (teacherId) navigate(`/teachers/${teacherId}`);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    goToSearchPage();
  };

  const dropdown = open ? (
    <div className="panel" style={{ left: 0, right: 0, width: "auto" }}>
      {loading && items.length === 0 ? (
        <p className="mono panel__empty">searching</p>
      ) : items.length === 0 ? (
        <p className="mono panel__empty">no skills match</p>
      ) : (
        <ul style={{ maxHeight: 320, overflowY: "auto" }}>
          {items.map((item) => {
            const amount = priceOf(item.price);
            return (
              <li key={item.skill?._id || item.skill?.slug} style={{ borderBottom: "1px solid var(--line)" }}>
                <button
                  type="button"
                  onClick={() => openTeacher(item)}
                  className="panel__row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 3 }}
                >
                  <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-.02em" }}>
                    {item.skill?.name}
                  </span>
                  <span className="mono" style={{ fontSize: 9 }}>
                    {item.teacher?.name}
                    {amount !== null ? ` · ${formatINR(amount)}` : ''}
                    {item.skill?.durationMinutes ? ` · ${item.skill.durationMinutes} min` : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={goToSearchPage}
        className="mono panel__row" style={{ color: "var(--accent)", borderTop: "1px solid var(--line)" }}
      >
        See all results
      </button>
    </div>
  ) : null;

  return (
    <div ref={wrapRef} className="header-search">
      <form onSubmit={handleSubmit} className="header-search__form">
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onFocus={() => {
            if (term.trim()) setOpen(true);
          }}
          placeholder="Search skills or mentors"
          aria-label="Search skills or mentors"
          className="header-search__input"
        />
        {dropdown}
      </form>

      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        aria-label="Search skills or mentors"
        aria-expanded={mobileOpen}
        className="header-search__mobile bell"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-5 w-5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.8}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"
          />
        </svg>
      </button>

      {mobileOpen && (
        <div className="header-search__sheet">
          <form onSubmit={handleSubmit} className="relative">
            <input
              ref={mobileInputRef}
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Search skills or mentors"
              aria-label="Search skills or mentors"
              className="header-search__input"
            />
            {dropdown}
          </form>
        </div>
      )}
    </div>
  );
}
