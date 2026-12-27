import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import useAuth from '../../hooks/useAuth';
import Button from '../common/Button';

const POLL_INTERVAL_MS = 60000;

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const dropdownRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchNotifications = useCallback(async ({ silent = false } = {}) => {
    if (!user) return;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
    } catch {
      if (!silent) {
        setError('Could not load notifications.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setOpen(false);
      return;
    }

    fetchNotifications();
    const timer = setInterval(() => {
      fetchNotifications({ silent: true });
    }, POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [user, fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      fetchNotifications();
    }
  };

  const handleNotificationClick = async (notification) => {
    if (!notification.read) {
      try {
        await api.post(`/notifications/${notification._id}/read`);
        setNotifications((prev) =>
          prev.map((item) =>
            item._id === notification._id ? { ...item, read: true } : item
          )
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch {
        // Keep UI usable even if mark-as-read fails temporarily
      }
    }

    setOpen(false);
    if (typeof notification.link === 'string' && notification.link.startsWith('/')) {
      navigate(notification.link);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="bg-charcoal text-offwhite">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <Link to="/" className="text-lg font-semibold tracking-tight text-offwhite">
          SkillXchange
        </Link>

        <div className="flex items-center gap-4 text-sm">
          {user ? (
            <>
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={handleToggle}
                  aria-label="Notifications"
                  aria-expanded={open}
                  className="relative flex h-9 w-9 items-center justify-center rounded-full text-offwhite/85 transition hover:bg-offwhite/10 hover:text-offwhite focus:outline-none focus:ring-2 focus:ring-accent"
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
                      d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                    />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none text-white">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>

                {open && (
                  <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-charcoal/15 bg-white text-charcoal shadow-lg">
                    <div className="flex items-center justify-between border-b border-charcoal/10 px-4 py-2.5">
                      <span className="text-sm font-semibold">Notifications</span>
                      {unreadCount > 0 && (
                        <span className="text-xs text-charcoal/60">
                          {unreadCount} unread
                        </span>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto">
                      {loading && notifications.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-charcoal/60">
                          Loading notifications...
                        </p>
                      ) : error ? (
                        <p className="px-4 py-6 text-center text-xs text-red-600">
                          {error}
                        </p>
                      ) : notifications.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-charcoal/60">
                          No notifications yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-charcoal/10">
                          {notifications.map((item) => (
                            <li key={item._id}>
                              <button
                                type="button"
                                onClick={() => handleNotificationClick(item)}
                                className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-charcoal/5 ${
                                  item.read ? 'bg-white' : 'bg-accent/5'
                                }`}
                              >
                                <span
                                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                    item.read ? 'bg-transparent' : 'bg-accent'
                                  }`}
                                />
                                <div className="min-w-0 flex-1">
                                  <p
                                    className={`text-xs leading-snug ${
                                      item.read
                                        ? 'font-normal text-charcoal/75'
                                        : 'font-semibold text-charcoal'
                                    }`}
                                  >
                                    {item.message}
                                  </p>
                                  {item.createdAt && (
                                    <p className="mt-1 text-[11px] text-charcoal/50">
                                      {new Date(item.createdAt).toLocaleString()}
                                    </p>
                                  )}
                                </div>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Link to="/dashboard" className="text-offwhite/80 hover:text-offwhite">
                {user.name}
              </Link>
              <Button
                variant="outline"
                onClick={handleLogout}
                className="border-offwhite/30 text-offwhite hover:bg-offwhite/10"
              >
                Logout
              </Button>
            </>
          ) : (
            <>
              <Link to="/login" className="text-offwhite/80 hover:text-offwhite">
                Login
              </Link>
              <Link
                to="/register"
                className="rounded-control bg-accent px-4 py-2 font-semibold text-offwhite hover:opacity-90"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
