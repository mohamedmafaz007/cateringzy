'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Clock, Send, Smartphone, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
  Textarea,
  ToastBanner,
  cn,
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatDateTime, humanizeEnum } from '@/lib/format';

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
  user: { id: string; role: string; mobileNumber: string };
}

interface DeviceTokenResponse {
  summary: Array<{ platform: string; isActive: boolean; count: number }>;
  items: Array<{
    id: string;
    platform: string;
    isActive: boolean;
    tokenPreview: string;
    lastUsedAt: string;
    user: { id: string; role: string; mobileNumber: string };
  }>;
  meta: PaginatedResult<unknown>['meta'];
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'history' | 'tokens'>('history');
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);

  const [form, setForm] = useState({
    audience: 'ALL',
    city: '',
    title: '',
    body: '',
  });
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  const historyQuery = useQuery({
    queryKey: ['admin-notifications', page],
    queryFn: () =>
      apiFetch<PaginatedResult<NotificationRow>>(`/admin/notifications${buildQuery({ page, limit: 20 })}`),
    enabled: tab === 'history',
  });

  const tokensQuery = useQuery({
    queryKey: ['admin-device-tokens', page],
    queryFn: () =>
      apiFetch<DeviceTokenResponse>(`/admin/device-tokens${buildQuery({ page, limit: 20 })}`),
    enabled: tab === 'tokens',
  });

  const broadcastMut = useMutation({
    mutationFn: (dryRun: boolean) =>
      apiFetch<{ dryRun: boolean; recipientCount?: number; sentCount?: number }>(
        '/admin/notifications/broadcast',
        {
          method: 'POST',
          body: JSON.stringify({
            audience: form.audience,
            city: form.city.trim() || undefined,
            title: form.title.trim(),
            body: form.body.trim(),
            dryRun,
          }),
        },
      ),
    onSuccess: (res) => {
      if (res.dryRun) {
        setPreviewCount(res.recipientCount ?? 0);
      } else {
        setComposeOpen(false);
        setPreviewCount(null);
        setForm({ audience: 'ALL', city: '', title: '', body: '' });
        setToast({ type: 'success', message: `Broadcast sent to ${res.sentCount ?? 0} user(s).` });
        void qc.invalidateQueries({ queryKey: ['admin-notifications'] });
      }
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const pruneMut = useMutation({
    mutationFn: () => apiFetch<{ deletedCount: number }>('/admin/device-tokens/prune', { method: 'POST' }),
    onSuccess: (res) => {
      setToast({ type: 'success', message: `Pruned ${res.deletedCount} inactive device token(s).` });
      void qc.invalidateQueries({ queryKey: ['admin-device-tokens'] });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const reminderMut = useMutation({
    mutationFn: () => apiFetch('/notifications/reminders/dispatch', { method: 'POST' }),
    onSuccess: () => {
      setToast({ type: 'success', message: '1-hour upcoming event reminder sweep triggered.' });
      void qc.invalidateQueries({ queryKey: ['admin-notifications'] });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  return (
    <AdminShell>
      <PageHeader
        title="Notifications & Push Tokens"
        subtitle="Audit notification delivery, send targeted announcements, trigger 1-hour reminder sweeps, and prune stale FCM tokens."
        actions={
          <>
            <Button
              variant="secondary"
              loading={reminderMut.isPending}
              onClick={() => reminderMut.mutate()}
            >
              <Clock className="h-4 w-4" />
              Run 1h Reminder Sweep
            </Button>
            <Button
              onClick={() => {
                setPreviewCount(null);
                setComposeOpen(true);
              }}
            >
              <Send className="h-4 w-4" />
              Send Broadcast
            </Button>
          </>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('history');
              setPage(1);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold',
              tab === 'history'
                ? 'border-brand bg-brand text-white'
                : 'border-surface-border bg-white text-ink-muted hover:bg-surface-muted',
            )}
          >
            <Bell className="h-3.5 w-3.5" />
            Notification History
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('tokens');
              setPage(1);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold',
              tab === 'tokens'
                ? 'border-brand bg-brand text-white'
                : 'border-surface-border bg-white text-ink-muted hover:bg-surface-muted',
            )}
          >
            <Smartphone className="h-3.5 w-3.5" />
            FCM Device Tokens
          </button>
        </div>

        {tab === 'tokens' && (
          <Button variant="secondary" size="sm" loading={pruneMut.isPending} onClick={() => pruneMut.mutate()}>
            <Trash2 className="h-3.5 w-3.5" />
            Prune Inactive Tokens
          </Button>
        )}
      </div>

      {tab === 'tokens' && tokensQuery.data && tokensQuery.data.summary.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-3">
          {tokensQuery.data.summary.map((s) => (
            <Card key={`${s.platform}-${String(s.isActive)}`} className="px-4 py-2.5 text-xs flex items-center gap-2">
              <span className="font-bold text-ink">{s.platform}</span>
              <StatusBadge status={s.isActive ? 'ACTIVE' : 'DEACTIVATED'} label={s.isActive ? 'Active' : 'Inactive'} />
              <span className="font-bold text-brand tabular-nums">{s.count}</span>
            </Card>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        {tab === 'history' ? (
          historyQuery.isLoading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : historyQuery.isError ? (
            <ErrorState message={(historyQuery.error as Error).message} onRetry={() => void historyQuery.refetch()} />
          ) : !historyQuery.data?.items.length ? (
            <EmptyState title="No notifications sent yet" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-surface-border bg-surface-bg text-left font-semibold uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-4 py-3">Title & Message</th>
                      <th className="px-4 py-3">Recipient</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Read</th>
                      <th className="px-4 py-3">Sent At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {historyQuery.data.items.map((n) => (
                      <tr key={n.id} className="hover:bg-surface-bg/70">
                        <td className="px-4 py-3 max-w-md">
                          <div className="font-semibold text-ink">{n.title}</div>
                          <div className="truncate text-ink-muted">{n.body}</div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={n.user.role} />
                          <div className="mt-1 font-mono text-[11px] text-ink-muted">
                            {n.user.mobileNumber}
                          </div>
                        </td>
                        <td className="px-4 py-3">{humanizeEnum(n.type)}</td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            status={n.isRead ? 'ACTIVE' : 'PENDING'}
                            label={n.isRead ? 'Read' : 'Unread'}
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(n.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination meta={historyQuery.data.meta} onPageChange={setPage} />
            </>
          )
        ) : tokensQuery.isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : tokensQuery.isError ? (
          <ErrorState message={(tokensQuery.error as Error).message} onRetry={() => void tokensQuery.refetch()} />
        ) : !tokensQuery.data?.items.length ? (
          <EmptyState title="No FCM device tokens registered" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-surface-border bg-surface-bg text-left font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Token Preview</th>
                    <th className="px-4 py-3">Platform</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Last Used</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {tokensQuery.data.items.map((tk) => (
                    <tr key={tk.id} className="hover:bg-surface-bg/70">
                      <td className="px-4 py-3 font-mono text-ink-muted">{tk.tokenPreview}</td>
                      <td className="px-4 py-3 font-semibold">{tk.platform}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={tk.user.role} />{' '}
                        <span className="ml-1 font-mono text-ink-muted">{tk.user.mobileNumber}</span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={tk.isActive ? 'ACTIVE' : 'DEACTIVATED'} label={tk.isActive ? 'Active' : 'Inactive'} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(tk.lastUsedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={tokensQuery.data.meta} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Modal open={composeOpen} onClose={() => setComposeOpen(false)} title="Send Broadcast Notification">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Audience</label>
              <Select
                className="w-full"
                value={form.audience}
                onChange={(e) => {
                  setForm((f) => ({ ...f, audience: e.target.value }));
                  setPreviewCount(null);
                }}
              >
                <option value="ALL">All Active Users</option>
                <option value="OWNER">Catering Owners Only</option>
                <option value="WORKER">Catering Workers Only</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">City Filter (optional)</label>
              <Input
                placeholder="e.g. Chennai"
                value={form.city}
                onChange={(e) => {
                  setForm((f) => ({ ...f, city: e.target.value }));
                  setPreviewCount(null);
                }}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Title *</label>
            <Input
              placeholder="Announcement title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Message *</label>
            <Textarea
              rows={3}
              placeholder="Write a clear message for users..."
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
            />
          </div>
          {previewCount !== null && (
            <div className="rounded-lg border border-brand/20 bg-brand-light px-3 py-2 text-xs text-brand font-semibold">
              Preview: This broadcast will reach {previewCount} active user(s).
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              loading={broadcastMut.isPending}
              disabled={!form.title.trim() || !form.body.trim()}
              onClick={() => broadcastMut.mutate(true)}
            >
              Preview Audience
            </Button>
            <Button
              loading={broadcastMut.isPending}
              disabled={!form.title.trim() || !form.body.trim()}
              onClick={() => broadcastMut.mutate(false)}
            >
              <Send className="h-4 w-4" />
              Send Now
            </Button>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}

