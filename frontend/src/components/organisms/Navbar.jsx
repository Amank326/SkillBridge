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
  Blocks,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { getDashboardByRole } from '../ProtectedRoute';
import ThemeToggle from '../atoms/ThemeToggle';
import InstallAppButton from '../atoms/InstallAppButton';
import LanguageSwitcher from '../atoms/LanguageSwitcher';

export default function Navbar() {
  const { t } = useTranslation();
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

  const toggleNotifications = () => {
    setNotifOpen((prev) => !prev);
    if (!notifOpen) {
      markAllRead();
    }
  };

  return (
    <nav className="bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Briefcase className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Skill<span className="text-indigo-600 dark:text-indigo-400">Bridge</span>
          </span>
        </Link>

        {/* Desktop Links */}
        <div className="hidden md:flex items-center gap-1.5 lg:gap-2 min-w-0">
          {/* PWA Install Prompt Button */}
          <InstallAppButton compact />

          {/* Theme Switcher (Always Visible) */}
          <ThemeToggle compact />

          {/* Multi-Language Globe Switcher (EN / HI / ES / AR + RTL) */}
          <LanguageSwitcher compact />

          <Link
            to="/transparency"
            data-testid="nav-transparency-link"
            className="inline-flex items-center gap-1 text-xs lg:text-sm font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 px-2.5 py-2 rounded-xl transition whitespace-nowrap"
          >
            <Blocks className="w-4 h-4 shrink-0" />
            <span>Trust Ledger</span>
          </Link>

          {isAuthenticated ? (
            <>
              <Link
                to={getDashboardByRole(role)}
                className="inline-flex items-center gap-1 text-xs lg:text-sm font-semibold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 px-2.5 py-2 rounded-xl transition whitespace-nowrap"
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>{t('dashboard')}</span>
              </Link>

              <Link
                to="/profile"
                className="inline-flex items-center gap-1 text-xs lg:text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-2 rounded-xl transition whitespace-nowrap"
              >
                {user?.profileImage ? (
                  <img
                    src={user.profileImage}
                    alt={user.name}
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <UserCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{t('profile')}</span>
              </Link>

              <Link
                to="/security"
                className="inline-flex items-center gap-1 text-xs lg:text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-2 rounded-xl transition whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Security</span>
              </Link>

              {/* Notification Bell */}
              <div className="relative">
                <button
                  onClick={toggleNotifications}
                  className="relative p-2 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
                  aria-label="Notifications"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-slate-900" />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute end-0 mt-2 w-80 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 py-2 z-50">
                    <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Live Notifications
                      </span>
                      <button
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          No real-time updates yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div key={n.id} className="px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/70">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {n.title}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <span className="text-xs text-slate-500 dark:text-slate-400 pl-1 border-l border-slate-200 dark:border-slate-700">
                {user?.name} ({role})
              </span>

              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 px-3.5 py-2 rounded-xl transition"
              >
                <LogOut className="w-4 h-4" />
                {t('logout')}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 px-3.5 py-2 rounded-xl transition"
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
        <div className="flex md:hidden items-center gap-1 shrink-0">
          <ThemeToggle compact />

          <LanguageSwitcher compact />

          {isAuthenticated && (
            <button
              onClick={toggleNotifications}
              className="relative p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              aria-label="Mobile Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white dark:ring-slate-900" />
              )}
            </button>
          )}

          <button
            onClick={() => setMobileOpen((prev) => !prev)}
            className="p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Notification Panel */}
      {notifOpen && isAuthenticated && (
        <div className="md:hidden border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
              Live Notifications
            </span>
            <button
              onClick={() => setNotifOpen(false)}
              className="text-xs text-indigo-600 dark:text-indigo-400 font-medium"
            >
              Close
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No real-time updates yet.</p>
          ) : (
            notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{n.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Mobile Hamburger Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-4 space-y-2">
          <Link
            to="/transparency"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
          >
            <Blocks className="w-4 h-4" />
            Public Trust Ledger
          </Link>
          <div className="px-3 py-1">
            <InstallAppButton />
          </div>
          {isAuthenticated ? (
            <>
              <div className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-3">
                Signed in as <strong className="text-slate-900 dark:text-slate-100">{user?.name}</strong> (
                <span className="capitalize">{role}</span>)
              </div>
              <Link
                to={getDashboardByRole(role)}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60"
              >
                <LayoutDashboard className="w-4 h-4" />
                {t('dashboard')}
              </Link>
              <Link
                to="/profile"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <UserCircle className="w-4 h-4" />
                {t('profile')}
              </Link>
              <Link
                to="/security"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                Security &amp; Passkeys
              </Link>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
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
                className="block px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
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
