'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { apiFetch, loadSession, saveSession, StoredAdminSession } from './api';

interface AuthContextValue {
  session: StoredAdminSession | null;
  ready: boolean;
  locale: 'en' | 'ta';
  toggleLocale: () => void;
  t: (en: string, ta: string) => string;
  login: (mobileNumber: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<StoredAdminSession | null>(null);
  const [ready, setReady] = useState(false);
  const [locale, setLocale] = useState<'en' | 'ta'>('en');
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const existing = loadSession();
    setSession(existing);
    setReady(true);
    const savedLocale =
      typeof window !== 'undefined' ? localStorage.getItem('cateringzy_admin_locale') : null;
    if (savedLocale === 'ta') setLocale('ta');
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!session && pathname !== '/login') {
      router.replace('/login');
    } else if (session && pathname === '/login') {
      router.replace('/');
    }
  }, [ready, session, pathname, router]);

  const login = async (mobileNumber: string, password: string) => {
    const normalizedPhone = mobileNumber.replace(/[\s\-()]/g, '');
    const data = await apiFetch<{
      accessToken: string;
      refreshToken: string;
      user: StoredAdminSession['user'];
    }>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({
        mobileNumber: normalizedPhone,
        password,
        expectedRole: 'ADMIN',
        deviceInfo: 'Cateringzy Admin Web Portal',
      }),
    });

    if (data.user.role !== 'ADMIN') {
      throw new Error('This portal is restricted to Cateringzy Admin accounts only.');
    }

    const next: StoredAdminSession = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
    };
    saveSession(next);
    setSession(next);
    router.replace('/');
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    } finally {
      saveSession(null);
      setSession(null);
      router.replace('/login');
    }
  };

  const toggleLocale = () => {
    setLocale((prev) => {
      const next = prev === 'en' ? 'ta' : 'en';
      if (typeof window !== 'undefined') {
        localStorage.setItem('cateringzy_admin_locale', next);
      }
      return next;
    });
  };

  const t = (en: string, ta: string) => (locale === 'ta' ? ta : en);

  return (
    <AuthContext.Provider value={{ session, ready, locale, toggleLocale, t, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

