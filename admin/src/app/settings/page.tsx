'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, LogOut, Shield, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  Input,
  PageHeader,
  StatusBadge,
  TableSkeleton,
  ToastBanner,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDateTime } from '@/lib/format';

interface MySession {
  id: string;
  deviceInfo: string | null;
  ipAddress: string | null;
  expiresAt: string;
  createdAt: string;
}

export default function SettingsPage() {
  const { session, logout } = useAuth();
  const qc = useQueryClient();

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const mySessionsQuery = useQuery({
    queryKey: ['admin-my-sessions'],
    queryFn: () => apiFetch<MySession[]>('/users/sessions'),
  });

  const changePwMut = useMutation({
    mutationFn: () =>
      apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      }),
    onSuccess: () => {
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setToast({ type: 'success', message: 'Password updated successfully.' });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const revokeMySessionMut = useMutation({
    mutationFn: (sessionId: string) => apiFetch(`/users/sessions/${sessionId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setToast({ type: 'success', message: 'Session revoked.' });
      void qc.invalidateQueries({ queryKey: ['admin-my-sessions'] });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) {
      setToast({ type: 'error', message: 'New password must be at least 8 characters.' });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setToast({ type: 'error', message: 'New password and confirmation do not match.' });
      return;
    }
    changePwMut.mutate();
  };

  return (
    <AdminShell>
      <PageHeader
        title="Admin Settings"
        subtitle="Manage your Super Admin profile, password, and active browser sessions."
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-brand" />
            <h2 className="text-sm font-bold text-ink">Current Admin Account</h2>
          </div>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-muted">Role</dt>
              <dd><StatusBadge status={session?.user.role} /></dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-muted">Mobile Number</dt>
              <dd className="font-mono text-xs">{session?.user.mobileNumber}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-muted">Email</dt>
              <dd className="text-xs">{session?.user.email || '—'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-muted">Status</dt>
              <dd><StatusBadge status={session?.user.status} /></dd>
            </div>
          </dl>
          <div className="pt-2 border-t border-surface-border">
            <Button variant="secondary" onClick={() => void logout()}>
              <LogOut className="h-4 w-4" />
              Sign Out of This Browser
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-brand" />
            <h2 className="text-sm font-bold text-ink">Change Password</h2>
          </div>
          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Current Password</label>
              <Input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">New Password (min 8 chars)</label>
              <Input
                type="password"
                required
                minLength={8}
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Confirm New Password</label>
              <Input
                type="password"
                required
                value={pwForm.confirmPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, confirmPassword: e.target.value }))}
              />
            </div>
            <Button type="submit" loading={changePwMut.isPending}>
              Update Password
            </Button>
          </form>
        </Card>
      </div>

      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-surface-border px-5 py-3.5">
          <h2 className="text-sm font-bold text-ink">My Active Sessions</h2>
        </div>
        {mySessionsQuery.isLoading ? (
          <TableSkeleton rows={3} cols={4} />
        ) : !mySessionsQuery.data?.length ? (
          <div className="px-5 py-6 text-xs text-ink-muted">No active sessions returned.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface-bg text-left font-semibold uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5">Device</th>
                  <th className="px-4 py-2.5">IP Address</th>
                  <th className="px-4 py-2.5">Created</th>
                  <th className="px-4 py-2.5">Expires</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {mySessionsQuery.data.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5">{s.deviceInfo || 'Browser session'}</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">{s.ipAddress || '—'}</td>
                    <td className="px-4 py-2.5">{formatDateTime(s.createdAt)}</td>
                    <td className="px-4 py-2.5">{formatDateTime(s.expiresAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={revokeMySessionMut.isPending}
                        onClick={() => revokeMySessionMut.mutate(s.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        Revoke
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </AdminShell>
  );
}

