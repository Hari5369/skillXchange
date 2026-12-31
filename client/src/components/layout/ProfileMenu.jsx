import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';
import Avatar from '../common/Avatar';

const panelStyle = {
  position: 'absolute',
  right: 0,
  zIndex: 60,
  marginTop: 10,
  width: 220,
  overflow: 'hidden',
  background: 'var(--card)',
  border: '1px solid var(--line-2)',
  borderRadius: 16,
  boxShadow: '0 30px 60px -46px rgba(42,18,38,.6)',
  color: 'var(--ink)',
};

const rowStyle = {
  display: 'block',
  width: '100%',
  padding: '10px 16px',
  textAlign: 'left',
  fontFamily: 'var(--ff-mono)',
  fontWeight: 700,
  fontSize: 11,
  letterSpacing: '.14em',
  textTransform: 'uppercase',
  color: 'var(--muted)',
};

export default function ProfileMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const items = [
    { to: '/profile', label: 'view profile' },
    { to: '/sessions', label: 'my sessions' },
    { to: '/dashboard', label: 'dashboard' },
    { to: '/#how', label: 'how it works' },
  ];
  if (user.role === 'admin') {
    items.push({ to: '/admin', label: 'admin panel' });
  }

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div style={{ position: 'relative' }} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        style={{ display: 'flex', alignItems: 'center', borderRadius: 999 }}
      >
        <Avatar src={user.avatar} name={user.name} size="sm" />
      </button>

      {open && (
        <div ref={wrapRef} role="menu" aria-label="Account" style={panelStyle}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)' }}>
            <p style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-.02em' }}>{user.name}</p>
            <p style={{ marginTop: 4, fontFamily: 'var(--ff-mono)', fontSize: 9, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              {user.email}
            </p>
          </div>

          <div style={{ padding: '6px 0' }}>
            {items.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                role="menuitem"
                onClick={() => setOpen(false)}
                style={rowStyle}
              >
                {item.label}
              </Link>
            ))}
            <button type="button" role="menuitem" onClick={handleLogout} style={{ ...rowStyle, borderTop: '1px solid var(--line)' }}>
              log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
