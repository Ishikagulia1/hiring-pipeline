import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useEffect } from 'react';

const RECRUITER_NAV = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/jobs', label: 'Job openings' },
  { to: '/applications', label: 'Applications' },
  { to: '/assignments', label: 'Interviewer assignments' },
  { to: '/alerts', label: 'Stalled alerts', badge: true },
  { to: '/users', label: 'Users' },
];
const INTERVIEWER_NAV = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/applications', label: 'My assignments' },
];

export default function AppLayout() {
  const { user, logout, alertCount, refreshAlerts } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const nav = user.role === 'recruiter' ? RECRUITER_NAV : INTERVIEWER_NAV;

  useEffect(() => { setOpen(false); if (user.role === 'recruiter') refreshAlerts(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen lg:flex">
      <header className="flex items-center justify-between bg-ink px-4 py-3 text-white lg:hidden">
        <span className="font-bold">Hiring Pipeline</span>
        <button className="rounded border border-white/30 px-3 py-1 text-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Toggle navigation">
          Menu{alertCount > 0 && user.role === 'recruiter' ? ` (${alertCount})` : ''}
        </button>
      </header>

      <aside className={`${open ? 'block' : 'hidden'} w-full shrink-0 bg-ink text-white lg:fixed lg:inset-y-0 lg:block lg:w-64`}>
        <div className="flex h-full flex-col p-4">
          <div className="mb-8 hidden px-2 pt-2 lg:block">
            <p className="text-lg font-bold tracking-tight">Hiring Pipeline</p>
            <p className="text-xs text-white/50">Acme Talent Team</p>
          </div>
          <nav className="flex-1 space-y-1" aria-label="Main">
            {nav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end}
                className={({ isActive }) => `flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'}`}>
                <span>{item.label}</span>
                {item.badge && alertCount > 0 && (
                  <span className="min-w-[1.4rem] rounded-full bg-amber-400 px-1.5 py-0.5 text-center text-xs font-bold text-ink" aria-label={`${alertCount} stalled applications`}>{alertCount}</span>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="mt-6 border-t border-white/10 pt-4">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="mb-3 text-xs capitalize text-white/50">{user.role}</p>
            <button onClick={logout} className="w-full rounded-md border border-white/20 px-3 py-2 text-sm font-medium hover:bg-white/10">Sign out</button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:ml-64 lg:py-8">
        <div className="mx-auto max-w-6xl"><Outlet /></div>
      </main>
    </div>
  );
}
