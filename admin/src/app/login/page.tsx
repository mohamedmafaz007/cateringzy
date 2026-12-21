'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Lock, Shield } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { Button, Input } from '@/components/ui';

function LoginFormInner() {
  const { login } = useAuth();
  const searchParams = useSearchParams();
  const expired = searchParams.get('expired') === '1';

  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!mobileNumber.trim() || !password) {
      setError('Please enter your admin mobile number and password.');
      return;
    }
    setLoading(true);
    try {
      await login(mobileNumber, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface-bg">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between bg-brand-dark p-12 text-white relative overflow-hidden">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full opacity-20"
          style={{
            background: 'radial-gradient(circle, #F6B926 0%, transparent 70%)',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 ring-2 ring-brand-gold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Cateringzy" className="h-full w-full object-contain" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Cateringzy</h1>
            <p className="text-xs font-medium text-brand-gold tracking-wider uppercase">
              Connect • Hire • Serve
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-brand-gold">
            <Shield className="h-3.5 w-3.5" />
            Single-Tier Super Admin Console
          </div>
          <h2 className="text-3xl font-bold leading-tight">
            Centralized oversight for owners, staff, events & trust operations.
          </h2>
          <p className="text-sm text-white/75 leading-relaxed">
            Monitor live staffing demand, verify attendance reliability, moderate safety reports,
            manage categories, inspect WhatsApp verification health, and audit every admin action.
          </p>
        </div>

        <div className="relative z-10 text-xs text-white/50">
          Restricted internal console • All access attempts are logged and audited.
        </div>
      </div>

      {/* Right Login Card */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="mb-4 flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-white p-1 shadow-sm ring-2 ring-brand/20 lg:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Cateringzy" className="h-full w-full object-contain" />
            </div>
            <h1 className="text-2xl font-bold text-ink">Admin Sign In</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Sign in with your Cateringzy <code className="rounded bg-surface-muted px-1 py-0.5 text-xs">ADMIN</code> account credentials.
            </p>
          </div>

          {expired && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Your admin session expired. Please sign in again to continue.</span>
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-surface-border bg-white p-6 shadow-sm"
          >
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Admin Mobile Number
              </label>
              <Input
                type="tel"
                placeholder="+919876543210"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                autoComplete="username"
                required
              />
              <p className="mt-1 text-[11px] text-ink-light">
                Include country code (e.g. +91...) matching your seeded admin account.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Password</label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter admin password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-light hover:text-ink"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" size="lg" loading={loading} className="w-full mt-2">
              <Lock className="h-4 w-4" />
              Sign In to Admin Portal
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-ink-light">
            No public signup is available. Admin accounts are provisioned via backend bootstrap only.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-bg" />}>
      <LoginFormInner />
    </Suspense>
  );
}

