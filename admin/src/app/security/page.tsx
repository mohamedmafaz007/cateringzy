'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, LogOut, Unlock } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
  ToastBanner,
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

interface SessionRow {
  id: string;
  deviceInfo: string | null;
  ipAddress: string | null;
  expiresAt: string;
  createdAt: string;
  user: { id: string; role: string; mobileNumber: string; status: string };
}

interface LockedAccount {
  id: string;
  role: string;
  mobileNumber: string;
  failedLoginCount: number;
  lockedUntil: string;
}

export default function SecurityPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ['admin-sessions', page],
    queryFn: () =>
      apiFetch<PaginatedResult<SessionRow>>(
        `/admin/sessions${buildQuery({ activeOnly: true, page, limit: 20 })}`,
      ),
  });

  const lockedQuery = useQuery({
    queryKey: ['admin-locked-accounts'],
    queryFn: () => apiFetch<LockedAccount[]>('/admin/security/locked-accounts'),
  });

  const revokeMut = useMutation({
    mutationFn: (sessionId: string) => apiFetch(`/admin/sessions/${sessionId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setToast({ type: 'success', message: 'Session revoked immediately.' });
      void qc.invalidateQueries({ queryKey: ['admin-sessions'] });
      void qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const unlockMut = useMutation({
    mutationFn: (userId: string) => apiFetch(`/admin/users/${userId}/unlock`, { method: 'POST' }),
    onSuccess: () => {
      setToast({ type: 'success', message: 'Account unlocked.' });
      void qc.invalidateQueries({ queryKey: ['admin-locked-accounts'] });
      void qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  return (
    <AdminShell>
      <PageHeader
        title="Sessions & Security"
        subtitle="Inspect active platform sessions and release brute-force-locked accounts."
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {/* Locked Accounts */}
      <Card className="mb-6 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-surface-border px-5 py-3.5">
          <Lock className="h-4 w-4 text-red-600" />
          <h2 className="text-sm font-bold text-ink">Temporarily Locked Accounts</h2>
        </div>
        {lockedQuery.isLoading ? (
          <TableSkeleton rows={3} cols={4} />
        ) : !lockedQuery.data?.length ? (
          <div className="px-5 py-6 text-xs text-ink-muted">No accounts are currently locked.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface-bg text-left font-semibold uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Phone (Masked)</th>
                  <th className="px-4 py-2.5 text-right">Failed Attempts</th>
                  <th className="px-4 py-2.5">Locked Until</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {lockedQuery.data.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={u.role} />
                    </td>
                    <td className="px-4 py-2.5 font-mono">{u.mobileNumber}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-red-600">
                      {u.failedLoginCount}
                    </td>
                    <td className="px-4 py-2.5">{formatDateTime(u.lockedUntil)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={unlockMut.isPending}
                        onClick={() => unlockMut.mutate(u.id)}
                      >
                        <Unlock className="h-3.5 w-3.5" />
                        Unlock
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Active Sessions */}
      <Card className="overflow-hidden">
        <div className="border-b border-surface-border px-5 py-3.5">
          <h2 className="text-sm font-bold text-ink">Active Platform Sessions</h2>
        </div>
        {sessionsQuery.isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : sessionsQuery.isError ? (
          <ErrorState message={(sessionsQuery.error as Error).message} onRetry={() => void sessionsQuery.refetch()} />
        ) : !sessionsQuery.data?.items.length ? (
          <EmptyState title="No active sessions found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-surface-border bg-surface-bg text-left font-semibold uppercase text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Device Info</th>
                    <th className="px-4 py-3">IP Address</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3">Expires</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {sessionsQuery.data.items.map((s) => (
                    <tr key={s.id} className="hover:bg-surface-bg/70">
                      <td className="px-4 py-3">
                        <StatusBadge status={s.user.role} />
                        <div className="mt-1 font-mono text-ink-muted">{s.user.mobileNumber}</div>
                      </td>
                      <td className="px-4 py-3 text-ink-muted max-w-[240px] truncate">
                        {s.deviceInfo || 'Unknown device'}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink-muted">{s.ipAddress || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(s.createdAt)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(s.expiresAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="danger"
                          size="sm"
                          loading={revokeMut.isPending}
                          onClick={() => revokeMut.mutate(s.id)}
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={sessionsQuery.data.meta} onPageChange={setPage} />
          </>
        )}
      </Card>
    </AdminShell>
  );
}

