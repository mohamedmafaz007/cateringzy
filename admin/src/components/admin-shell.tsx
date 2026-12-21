'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Bell,
  Building2,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  FileSearch,
  Flag,
  Globe,
  HardHat,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Tags,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { cn } from './ui';

interface NavItem {
  href: string;
  en: string;
  ta: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  en: string;
  ta: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    en: 'Command',
    ta: 'கட்டுப்பாடு',
    items: [
      { href: '/', en: 'Executive Dashboard', ta: 'முகப்பு பலகை', icon: LayoutDashboard },
    ],
  },
  {
    en: 'Marketplace',
    ta: 'சந்தை',
    items: [
      { href: '/owners', en: 'Catering Owners', ta: 'உரிமையாளர்கள்', icon: Building2 },
      { href: '/workers', en: 'Catering Workers', ta: 'பணியாளர்கள்', icon: HardHat },
      { href: '/events', en: 'Events', ta: 'நிகழ்வுகள்', icon: CalendarDays },
      { href: '/applications', en: 'Applications', ta: 'விண்ணப்பங்கள்', icon: ClipboardList },
      { href: '/attendance', en: 'Attendance', ta: 'வருகை', icon: CheckSquare },
      { href: '/categories', en: 'Master Categories', ta: 'வகைகள்', icon: Tags },
    ],
  },
  {
    en: 'Trust & Ops',
    ta: 'பாதுகாப்பு & இயக்கம்',
    items: [
      { href: '/reports', en: 'Safety Reports', ta: 'புகார்கள்', icon: Flag },
      { href: '/verifications', en: 'Verifications & OTP', ta: 'சரிபார்ப்பு & OTP', icon: ShieldCheck },
      { href: '/notifications', en: 'Notifications', ta: 'அறிவிப்புகள்', icon: Bell },
      { href: '/security', en: 'Sessions & Security', ta: 'பாதுகாப்பு', icon: ShieldAlert },
      { href: '/audit-logs', en: 'Audit Logs', ta: 'தணிக்கை பதிவுகள்', icon: FileSearch },
      { href: '/system', en: 'System Health', ta: 'கணினி நிலை', icon: Activity },
      { href: '/settings', en: 'Admin Settings', ta: 'அமைப்புகள்', icon: Settings },
    ],
  },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { session, ready, locale, toggleLocale, t, logout } = useAuth();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!ready || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-bg">
        <div className="flex flex-col items-center gap-3 text-ink-muted">
          <Loader2 className="h-7 w-7 animate-spin text-brand" />
          <span className="text-sm font-medium">Loading Cateringzy Admin...</span>
        </div>
      </div>
    );
  }

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-brand-dark text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 ring-2 ring-brand-gold/80">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Cateringzy" className="h-full w-full object-contain" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight text-white">Cateringzy</p>
          <p className="text-[11px] font-medium text-brand-gold">Super Admin Portal</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.en}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-white/45">
              {t(group.en, group.ta)}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-brand text-white shadow-sm ring-1 ring-white/10'
                        : 'text-white/75 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-brand-gold' : 'text-white/60')} />
                    <span className="truncate">{t(item.en, item.ta)}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 rounded-lg bg-white/5 px-3 py-2">
          <p className="truncate text-xs font-semibold text-white">
            {session.user.email || session.user.mobileNumber}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-brand-gold">
            {session.user.role}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/90 hover:bg-white/15 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t('Sign Out', 'வெளியேறு')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface-bg flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-ink/50" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 flex w-64 max-w-[80vw] flex-col">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1 text-white/80 hover:bg-white/10"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-surface-border bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-ink-muted">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-ink">Cateringzy Control Plane</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLocale}
              className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-surface-bg px-3 py-1 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors"
              title="Switch language"
            >
              <Globe className="h-3.5 w-3.5 text-brand" />
              <span className={locale === 'en' ? 'text-brand' : 'text-ink-muted'}>EN</span>
              <span className="text-ink-light">/</span>
              <span className={locale === 'ta' ? 'text-brand' : 'text-ink-muted'}>தமிழ்</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

