import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Briefcase,
  LogOut,
  LayoutDashboard,
  UserCircle,
  Bell,
  Menu,
  X,
  Globe,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { getDashboardByRole } from '../ProtectedRoute';

export default function Navbar() {
  const { t, i18n } = useTranslation();
  const { isAuthenticated, user, role, logout } = useAuth();
  const { notifications, unreadCount, markAllRead } = useSocket();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/login');
  };

  const toggleLanguage = () => {
    const next = i18n.language === 'hi' ? 'en' : 'hi';
    i18n.changeLanguage(next);
    localStorage.setItem('skillbridge_lang', next);
  };

  const toggleNotifications = () => {
    setNotifOpen((prev) => !prev);
    if (!notifOpen) {
      markAllRead();
    }
  };

  return (
    <nav className="bg-white/95 backdrop-blur border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Briefcase className="w-5 h-5" />
          </div>
          <span className="text-lg font-bold text-slate-900 tracking-tight">
            Skill<span className="text-indigo-600">Bridge</span>
          </span>
        </Link>

        {/* Desktop Links */}
        <div className="hidden md:flex items-center gap-3">
          {/* Language Switcher (EN / HI) */}
          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-2 rounded-xl transition"
            title="Switch Language"
          >
            <Globe className="w-3.5 h-3.5 text-indigo-600" />
            <span>{i18n.language === 'hi' ? 'हिंदी' : 'EN'}</span>
          </button>

          {isAuthenticated ? (
            <>
              <Link
                to={getDashboardByRole(role)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3.5 py-2 rounded-xl transition"
              >
                <LayoutDashboard className="w-4 h-4" />
                {t('dashboard')}
              </Link>

              <Link
                to="/profile"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-indigo-600 hover:bg-slate-100 px-3 py-2 rounded-xl transition"
              >
                {user?.profileImage ? (
                  <img
                    src={user.profileImage}
                    alt={user.name}
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <UserCircle className="w-4 h-4" />
                )}
                {t('profile')}
              </Link>

              {/* Notification Bell */}
              <div className="relative">
                <button
                  onClick={toggleNotifications}
                  className="relative p-2 text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition"
                  aria-label="Notifications"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-white" />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 py-2 z-50">
                    <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Live Notifications
                      </span>
                      <button
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-indigo-600 hover:underline"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-slate-500">
                          No real-time updates yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div key={n.id} className="px-4 py-3 hover:bg-slate-50">
                            <p className="text-xs font-semibold text-slate-900">
                              {n.title}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <span className="text-xs text-slate-500 pl-1 border-l border-slate-200">
                {user?.name} ({role})
              </span>

              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 rounded-xl transition"
              >
                <LogOut className="w-4 h-4" />
                {t('logout')}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="text-sm font-medium text-slate-700 hover:text-indigo-600 px-3.5 py-2 rounded-xl transition"
              >
                {t('login')}
              </Link>
              <Link
                to="/signup"
                className="text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-xl shadow-sm transition"
              >
                {t('signup')}
              </Link>
            </>
          )}
        </div>

        {/* Mobile Controls */}
        <div className="flex md:hidden items-center gap-2">
          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-lg"
          >
            <Globe className="w-3.5 h-3.5 text-indigo-600" />
            <span>{i18n.language === 'hi' ? 'HI' : 'EN'}</span>
          </button>

          {isAuthenticated && (
            <button
              onClick={toggleNotifications}
              className="relative p-2 text-slate-600 hover:bg-slate-100 rounded-xl"
              aria-label="Mobile Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-white" />
              )}
            </button>
          )}

          <button
            onClick={() => setMobileOpen((prev) => !prev)}
            className="p-2 text-slate-700 hover:bg-slate-100 rounded-xl"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Notification Panel */}
      {notifOpen && isAuthenticated && (
        <div className="md:hidden border-t border-slate-100 bg-slate-50 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">
              Live Notifications
            </span>
            <button
              onClick={() => setNotifOpen(false)}
              className="text-xs text-indigo-600 font-medium"
            >
              Close
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">No real-time updates yet.</p>
          ) : (
            notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="bg-white p-3 rounded-xl border border-slate-200">
                <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Mobile Hamburger Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          {isAuthenticated ? (
            <>
              <div className="px-3 py-2 text-xs text-slate-500 border-b border-slate-100 pb-3">
                Signed in as <strong className="text-slate-900">{user?.name}</strong> (
                <span className="capitalize">{role}</span>)
              </div>
              <Link
                to={getDashboardByRole(role)}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-indigo-600 bg-indigo-50"
              >
                <LayoutDashboard className="w-4 h-4" />
                {t('dashboard')}
              </Link>
              <Link
                to="/profile"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <UserCircle className="w-4 h-4" />
                {t('profile')}
              </Link>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="w-4 h-4" />
                {t('logout')}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {t('login')}
              </Link>
              <Link
                to="/signup"
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 text-center"
              >
                {t('signup')}
              </Link>
            </>
          )}
        </div>
      )}
    </nav>
  );
}
