'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Edit3,
  Eye,
  KeyRound,
  LogOut,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Unlock,
} from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  ReasonDialog,
  StatusBadge,
  TableSkeleton,
  Textarea,
  ToastBanner,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { formatCurrency, formatDate, formatDateTime, humanizeEnum } from '@/lib/format';

interface OwnerDetail {
  id: string;
  mobileNumber: string;
  email: string | null;
  status: string;
  isMobileVerified: boolean;
  isLocked: boolean;
  failedLoginCount: number;
  lastLoginAt: string | null;
  createdAt: string;
  ownerProfile: {
    id: string;
    fullName: string;
    businessName: string;
    businessAddress: string;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    businessDescription: string | null;
    events: Array<{
      id: string;
      title: string;
      city: string;
      eventDate: string;
      status: string;
      workersRequired: number;
      confirmedWorkersCount: number;
      salaryAmount: number | string;
      salaryBasis: string;
      eventCategory: { name: string };
      _count: { applications: number };
    }>;
  } | null;
  _count: {
    sessions: number;
    deviceTokens: number;
    reportsSubmitted: number;
    reportsAgainstUser: number;
  };
  stats: {
    totalEvents: number;
    cancelledEvents: number;
    cancellationRatePercent: number;
    totalConfirmedHired: number;
  };
  recentReports: Array<{
    id: string;
    targetType: string;
    reason: string;
    status: string;
    createdAt: string;
  }>;
  recentAuditLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    ipAddress: string | null;
  }>;
}

export default function OwnerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [revealed, setRevealed] = useState<{ mobileNumber: string; email: string | null } | null>(null);
  const [dialog, setDialog] = useState<
    null | 'suspend' | 'deactivate' | 'verify-override' | 'edit'
  >(null);

  const [editForm, setEditForm] = useState({
    fullName: '',
    businessName: '',
    businessAddress: '',
    city: '',
    state: '',
    postalCode: '',
    businessDescription: '',
  });

  const query = useQuery({
    queryKey: ['admin-owner', id],
    queryFn: () => apiFetch<OwnerDetail>(`/admin/owners/${id}`),
  });

  const owner = query.data;

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['admin-owner', id] });
    void qc.invalidateQueries({ queryKey: ['admin-owners'] });
  };

  const revealMut = useMutation({
    mutationFn: () =>
      apiFetch<{ mobileNumber: string; email: string | null }>(`/admin/users/${id}/reveal-contact`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      setRevealed(data);
      setToast({ type: 'success', message: 'Contact revealed and logged in audit trail.' });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const statusMut = useMutation({
    mutationFn: (payload: { status: 'ACTIVE' | 'SUSPENDED'; reason?: string }) =>
      apiFetch(`/admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Account status updated.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const unlockMut = useMutation({
    mutationFn: () => apiFetch(`/admin/users/${id}/unlock`, { method: 'POST' }),
    onSuccess: () => {
      setToast({ type: 'success', message: 'Account unlocked.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const revokeSessionsMut = useMutation({
    mutationFn: () =>
      apiFetch<{ revokedCount: number }>(`/admin/users/${id}/revoke-sessions`, { method: 'POST' }),
    onSuccess: (res) => {
      setToast({ type: 'success', message: `Revoked ${res.revokedCount} active session(s).` });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const deactivateMut = useMutation({
    mutationFn: (reason: string) =>
      apiFetch(`/admin/users/${id}/deactivate`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Account deactivated and all sessions revoked.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const verifyOverrideMut = useMutation({
    mutationFn: (reason: string) =>
      apiFetch(`/admin/users/${id}/verify-mobile`, {
        method: 'PATCH',
        body: JSON.stringify({ verified: !owner?.isMobileVerified, reason }),
      }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Mobile verification flag updated.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const editMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admin/owners/${id}`, { method: 'PATCH', body: JSON.stringify(editForm) }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Owner profile updated.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const openEditModal = () => {
    if (!owner?.ownerProfile) return;
    setEditForm({
      fullName: owner.ownerProfile.fullName || '',
      businessName: owner.ownerProfile.businessName || '',
      businessAddress: owner.ownerProfile.businessAddress || '',
      city: owner.ownerProfile.city || '',
      state: owner.ownerProfile.state || '',
      postalCode: owner.ownerProfile.postalCode || '',
      businessDescription: owner.ownerProfile.businessDescription || '',
    });
    setDialog('edit');
  };

  return (
    <AdminShell>
      <div className="mb-4">
        <Link
          href="/owners"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-brand"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Owners
        </Link>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {query.isLoading ? (
        <Card>
          <TableSkeleton rows={6} cols={4} />
        </Card>
      ) : query.isError || !owner ? (
        <Card>
          <ErrorState
            message={(query.error as Error)?.message || 'Owner account not found.'}
            onRetry={() => void query.refetch()}
          />
        </Card>
      ) : (
        <>
          <PageHeader
            title={owner.ownerProfile?.businessName || 'Catering Owner'}
            subtitle={`Owner: ${owner.ownerProfile?.fullName || '—'} • Joined ${formatDate(owner.createdAt)}`}
            actions={
              <>
                {owner.ownerProfile && (
                  <Button variant="secondary" onClick={openEditModal}>
                    <Edit3 className="h-4 w-4" />
                    Edit Profile
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setDialog('verify-override')}>
                  <ShieldCheck className="h-4 w-4" />
                  {owner.isMobileVerified ? 'Unverify Mobile' : 'Mark Verified'}
                </Button>
                {owner.isLocked && (
                  <Button
                    variant="secondary"
                    loading={unlockMut.isPending}
                    onClick={() => unlockMut.mutate()}
                  >
                    <Unlock className="h-4 w-4" />
                    Unlock
                  </Button>
                )}
                <Button
                  variant="secondary"
                  loading={revokeSessionsMut.isPending}
                  onClick={() => revokeSessionsMut.mutate()}
                >
                  <LogOut className="h-4 w-4" />
                  Force Logout
                </Button>
                {owner.status === 'ACTIVE' ? (
                  <Button variant="danger" onClick={() => setDialog('suspend')}>
                    <ShieldOff className="h-4 w-4" />
                    Suspend
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    loading={statusMut.isPending}
                    onClick={() => statusMut.mutate({ status: 'ACTIVE' })}
                  >
                    Reactivate
                  </Button>
                )}
                {owner.status !== 'DEACTIVATED' && (
                  <Button variant="secondary" onClick={() => setDialog('deactivate')}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                    Deactivate
                  </Button>
                )}
              </>
            }
          />

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Profile & Contact */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink">Account & Contact</h2>
                <StatusBadge status={owner.status} />
              </div>

              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Phone</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs">
                    {revealed ? (
                      <span className="font-semibold text-brand">{revealed.mobileNumber}</span>
                    ) : (
                      <span className="text-ink">Protected</span>
                    )}
                    {!revealed && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={revealMut.isPending}
                        onClick={() => revealMut.mutate()}
                      >
                        <Eye className="h-3 w-3" />
                        Reveal
                      </Button>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Email</dt>
                  <dd className="truncate text-xs text-ink">
                    {revealed ? revealed.email || '—' : owner.email || '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Mobile Verified</dt>
                  <dd>
                    <StatusBadge
                      status={owner.isMobileVerified ? 'VERIFIED' : 'PENDING'}
                      label={owner.isMobileVerified ? 'Yes' : 'No'}
                    />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Failed Logins</dt>
                  <dd className="font-semibold text-ink">{owner.failedLoginCount}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Active Sessions</dt>
                  <dd className="font-semibold text-ink">{owner._count.sessions}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">FCM Devices</dt>
                  <dd className="font-semibold text-ink">{owner._count.deviceTokens}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Last Login</dt>
                  <dd className="text-xs text-ink-muted">{formatDateTime(owner.lastLoginAt)}</dd>
                </div>
              </dl>

              {owner.ownerProfile && (
                <div className="border-t border-surface-border pt-3 text-xs space-y-1.5">
                  <p className="font-semibold text-ink">Business Address</p>
                  <p className="text-ink-muted">{owner.ownerProfile.businessAddress}</p>
                  <p className="text-ink-muted">
                    {[owner.ownerProfile.city, owner.ownerProfile.state, owner.ownerProfile.postalCode]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </p>
                  {owner.ownerProfile.businessDescription && (
                    <p className="pt-2 text-ink-muted">{owner.ownerProfile.businessDescription}</p>
                  )}
                </div>
              )}
            </Card>

            {/* Right 2 Columns */}
            <div className="lg:col-span-2 space-y-6">
              <div className="grid gap-4 sm:grid-cols-4">
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Total Events</p>
                  <p className="mt-1 text-xl font-bold text-ink">{owner.stats.totalEvents}</p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Confirmed Hires</p>
                  <p className="mt-1 text-xl font-bold text-brand">
                    {owner.stats.totalConfirmedHired}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Cancel Rate</p>
                  <p className="mt-1 text-xl font-bold text-ink">
                    {owner.stats.cancellationRatePercent}%
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Reports Against</p>
                  <p className="mt-1 text-xl font-bold text-red-600">
                    {owner._count.reportsAgainstUser}
                  </p>
                </Card>
              </div>

              <Card className="overflow-hidden">
                <div className="border-b border-surface-border px-5 py-3.5">
                  <h2 className="text-sm font-bold text-ink">Events Hosted</h2>
                </div>
                {!owner.ownerProfile?.events.length ? (
                  <EmptyState title="No events hosted yet" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-surface-bg text-left text-ink-muted">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Event</th>
                          <th className="px-4 py-2.5 font-semibold">Date</th>
                          <th className="px-4 py-2.5 font-semibold">Wage</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Filled</th>
                          <th className="px-4 py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-border">
                        {owner.ownerProfile.events.map((ev) => (
                          <tr key={ev.id} className="hover:bg-surface-bg/70">
                            <td className="px-4 py-2.5">
                              <Link
                                href={`/events/${ev.id}`}
                                className="font-semibold text-brand hover:underline"
                              >
                                {ev.title}
                              </Link>
                              <div className="text-ink-muted">
                                {ev.eventCategory.name} • {ev.city}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {formatDate(ev.eventDate)}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {formatCurrency(ev.salaryAmount)} / {humanizeEnum(ev.salaryBasis).replace('Per ', '')}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {ev.confirmedWorkersCount}/{ev.workersRequired}
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge status={ev.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <div className="grid gap-6 md:grid-cols-2">
                <Card className="p-5">
                  <h2 className="mb-3 text-sm font-bold text-ink">Recent Reports</h2>
                  {!owner.recentReports.length ? (
                    <p className="text-xs text-ink-muted">No reports linked to this account.</p>
                  ) : (
                    <div className="space-y-2">
                      {owner.recentReports.map((r) => (
                        <div key={r.id} className="rounded-lg border border-surface-border p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">{r.reason}</span>
                            <StatusBadge status={r.status} />
                          </div>
                          <p className="mt-1 text-ink-muted">{formatDateTime(r.createdAt)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-ink-muted" />
                    <h2 className="text-sm font-bold text-ink">Recent Audit Logs</h2>
                  </div>
                  {!owner.recentAuditLogs.length ? (
                    <p className="text-xs text-ink-muted">No audit logs recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {owner.recentAuditLogs.slice(0, 8).map((l) => (
                        <div key={l.id} className="flex items-center justify-between gap-2 border-b border-surface-border pb-2 text-xs last:border-0">
                          <span className="font-mono text-[11px] font-medium text-ink truncate">
                            {l.action}
                          </span>
                          <span className="shrink-0 text-ink-light">{formatDate(l.createdAt)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Dialogs */}
      <ReasonDialog
        open={dialog === 'suspend'}
        title="Suspend Catering Owner"
        description="Suspending immediately revokes active sessions and disables push notifications."
        confirmLabel="Suspend Account"
        loading={statusMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => statusMut.mutate({ status: 'SUSPENDED', reason })}
      />

      <ReasonDialog
        open={dialog === 'deactivate'}
        title="Deactivate Owner Account"
        description="Soft-deactivates the account and logs the user out across all devices."
        confirmLabel="Deactivate Account"
        loading={deactivateMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => deactivateMut.mutate(reason)}
      />

      <ReasonDialog
        open={dialog === 'verify-override'}
        title={owner?.isMobileVerified ? 'Unverify Mobile Number' : 'Manually Verify Mobile Number'}
        description="Overrides mobile verification status directly. A reason is required for audit compliance."
        confirmLabel="Apply Override"
        confirmVariant="primary"
        loading={verifyOverrideMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => verifyOverrideMut.mutate(reason)}
      />

      <Modal open={dialog === 'edit'} onClose={() => setDialog(null)} title="Edit Owner Profile">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Full Name</label>
            <Input
              value={editForm.fullName}
              onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Business Name</label>
            <Input
              value={editForm.businessName}
              onChange={(e) => setEditForm((f) => ({ ...f, businessName: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Business Address</label>
            <Input
              value={editForm.businessAddress}
              onChange={(e) => setEditForm((f) => ({ ...f, businessAddress: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">City</label>
              <Input
                value={editForm.city}
                onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">State</label>
              <Input
                value={editForm.state}
                onChange={(e) => setEditForm((f) => ({ ...f, state: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Postal Code</label>
              <Input
                value={editForm.postalCode}
                onChange={(e) => setEditForm((f) => ({ ...f, postalCode: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Description</label>
            <Textarea
              rows={3}
              value={editForm.businessDescription}
              onChange={(e) => setEditForm((f) => ({ ...f, businessDescription: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button loading={editMut.isPending} onClick={() => editMut.mutate()}>
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}

