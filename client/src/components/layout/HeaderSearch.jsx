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
    <div className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-lg border border-charcoal/15 bg-white text-charcoal shadow-lg">
      {loading && items.length === 0 ? (
        <p className="px-4 py-4 text-xs text-charcoal/60">Searching...</p>
      ) : items.length === 0 ? (
        <p className="px-4 py-4 text-xs text-charcoal/60">No skills match</p>
      ) : (
        <ul className="max-h-80 divide-y divide-charcoal/10 overflow-y-auto">
          {items.map((item) => {
            const amount = priceOf(item.price);
            return (
              <li key={item.skill?._id || item.skill?.slug}>
                <button
                  type="button"
                  onClick={() => openTeacher(item)}
                  className="flex w-full flex-col gap-0.5 px-4 py-2.5 text-left transition hover:bg-charcoal/5"
                >
                  <span className="text-sm font-semibold text-charcoal">
                    {item.skill?.name}
                  </span>
                  <span className="text-[11px] text-charcoal/60">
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
        className="w-full border-t border-charcoal/10 px-4 py-2.5 text-left text-xs font-semibold text-accent hover:bg-charcoal/5"
      >
        See all results
      </button>
    </div>
  ) : null;

  return (
    <div ref={wrapRef} className="flex flex-1 items-center justify-end md:justify-center">
      <form onSubmit={handleSubmit} className="relative hidden w-full max-w-sm md:block">
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onFocus={() => {
            if (term.trim()) setOpen(true);
          }}
          placeholder="Search mentors by skill"
          aria-label="Search mentors by skill"
          className="w-full rounded-full border border-offwhite/20 bg-offwhite/10 px-4 py-2 text-sm text-offwhite placeholder:text-offwhite/50 focus:border-offwhite/40 focus:outline-none"
        />
        {dropdown}
      </form>

      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        aria-label="Search mentors by skill"
        aria-expanded={mobileOpen}
        className="flex h-9 w-9 items-center justify-center rounded-full text-offwhite/85 transition hover:bg-offwhite/10 hover:text-offwhite md:hidden"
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
        <div className="absolute inset-x-0 top-full z-50 border-t border-offwhite/15 bg-charcoal px-4 py-3 md:hidden">
          <form onSubmit={handleSubmit} className="relative">
            <input
              ref={mobileInputRef}
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Search mentors by skill"
              aria-label="Search mentors by skill"
              className="w-full rounded-full border border-offwhite/20 bg-offwhite/10 px-4 py-2 text-sm text-offwhite placeholder:text-offwhite/50 focus:border-offwhite/40 focus:outline-none"
            />
            {dropdown}
          </form>
        </div>
      )}
    </div>
  );
}
