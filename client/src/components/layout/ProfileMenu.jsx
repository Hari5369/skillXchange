import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';
import Avatar from '../common/Avatar';

export default function ProfileMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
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

  useEffect(() => {
    if (open) menuRef.current?.focus();
  }, [open]);

  if (!user) return null;

  const items = [
    { to: '/profile', label: 'View profile' },
    { to: '/sessions', label: 'My sessions' },
    { to: '/dashboard', label: 'Dashboard' },
  ];
  if (user.role === 'admin') {
    items.push({ to: '/admin', label: 'Admin panel' });
  }

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="relative" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="flex items-center rounded-full"
      >
        <Avatar src={user.avatar} name={user.name} size="sm" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          tabIndex={-1}
          aria-label="Account"
          className="panel" style={{ width: 210 }}
        >
          <div className="panel__head" style={{ display: "block" }}>
            <p className="truncate" style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-.02em" }}>{user.name}</p>
            <p className="mono truncate" style={{ marginTop: 4, fontSize: 9 }}>{user.email}</p>
          </div>

          <ul style={{ padding: "6px 0" }}>
            {items.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="mono block hover:text-accent" style={{ padding: "10px 16px" }}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>

          <div style={{ borderTop: "1px solid var(--line)" }}>
            <button
              type="button"
              role="menuitem"
              onClick={handleLogout}
              className="mono block w-full text-left hover:text-accent" style={{ padding: "10px 16px" }}
            >
              Logout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
