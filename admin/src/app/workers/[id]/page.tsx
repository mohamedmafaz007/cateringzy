'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Edit3,
  Eye,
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
  ToastBanner,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';

interface WorkerDetail {
  id: string;
  mobileNumber: string;
  email: string | null;
  status: string;
  isMobileVerified: boolean;
  isLocked: boolean;
  failedLoginCount: number;
  lastLoginAt: string | null;
  createdAt: string;
  attendanceSummary: {
    present: number;
    absent: number;
    unmarked: number;
    reliabilityPercent: number | null;
  };
  workerProfile: {
    id: string;
    fullName: string;
    currentLocation: string;
    city: string | null;
    state: string | null;
    address: string;
    experienceYears: number;
    profileCompletionPercent: number;
    languagesKnown: string[];
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    categoryAssignments: Array<{ workerCategory: { id: string; name: string } }>;
    applications: Array<{
      id: string;
      status: string;
      appliedRoleName: string | null;
      appliedAt: string;
      event: { id: string; title: string; city: string; eventDate: string; status: string };
      attendance: { status: string; markedAt: string | null } | null;
    }>;
  } | null;
  _count: {
    sessions: number;
    deviceTokens: number;
    reportsAgainstUser: number;
  };
  recentReports: Array<{ id: string; reason: string; status: string; createdAt: string }>;
  recentAuditLogs: Array<{ id: string; action: string; createdAt: string }>;
}

export default function WorkerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [revealed, setRevealed] = useState<{ mobileNumber: string; email: string | null } | null>(null);
  const [dialog, setDialog] = useState<null | 'suspend' | 'deactivate' | 'verify' | 'edit'>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    currentLocation: '',
    city: '',
    state: '',
    address: '',
    experienceYears: 0,
  });

  const query = useQuery({
    queryKey: ['admin-worker', id],
    queryFn: () => apiFetch<WorkerDetail>(`/admin/workers/${id}`),
  });

  const worker = query.data;
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['admin-worker', id] });
    void qc.invalidateQueries({ queryKey: ['admin-workers'] });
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
      setToast({ type: 'success', message: 'Worker account status updated.' });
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

  const revokeMut = useMutation({
    mutationFn: () =>
      apiFetch<{ revokedCount: number }>(`/admin/users/${id}/revoke-sessions`, { method: 'POST' }),
    onSuccess: (res) => {
      setToast({ type: 'success', message: `Revoked ${res.revokedCount} session(s).` });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const deactivateMut = useMutation({
    mutationFn: (reason: string) =>
      apiFetch(`/admin/users/${id}/deactivate`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Worker account deactivated.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const verifyMut = useMutation({
    mutationFn: (reason: string) =>
      apiFetch(`/admin/users/${id}/verify-mobile`, {
        method: 'PATCH',
        body: JSON.stringify({ verified: !worker?.isMobileVerified, reason }),
      }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Verification flag updated.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const editMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admin/workers/${id}`, { method: 'PATCH', body: JSON.stringify(editForm) }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Worker profile updated.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const openEdit = () => {
    if (!worker?.workerProfile) return;
    setEditForm({
      fullName: worker.workerProfile.fullName || '',
      currentLocation: worker.workerProfile.currentLocation || '',
      city: worker.workerProfile.city || '',
      state: worker.workerProfile.state || '',
      address: worker.workerProfile.address || '',
      experienceYears: worker.workerProfile.experienceYears || 0,
    });
    setDialog('edit');
  };

  return (
    <AdminShell>
      <div className="mb-4">
        <Link
          href="/workers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-brand"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Workers
        </Link>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {query.isLoading ? (
        <Card>
          <TableSkeleton rows={6} cols={4} />
        </Card>
      ) : query.isError || !worker ? (
        <Card>
          <ErrorState
            message={(query.error as Error)?.message || 'Worker account not found.'}
            onRetry={() => void query.refetch()}
          />
        </Card>
      ) : (
        <>
          <PageHeader
            title={worker.workerProfile?.fullName || 'Catering Worker'}
            subtitle={`${worker.workerProfile?.city || 'Unknown city'} • Joined ${formatDate(worker.createdAt)}`}
            actions={
              <>
                {worker.workerProfile && (
                  <Button variant="secondary" onClick={openEdit}>
                    <Edit3 className="h-4 w-4" />
                    Edit
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setDialog('verify')}>
                  <ShieldCheck className="h-4 w-4" />
                  {worker.isMobileVerified ? 'Unverify' : 'Verify Mobile'}
                </Button>
                {worker.isLocked && (
                  <Button variant="secondary" loading={unlockMut.isPending} onClick={() => unlockMut.mutate()}>
                    <Unlock className="h-4 w-4" />
                    Unlock
                  </Button>
                )}
                <Button variant="secondary" loading={revokeMut.isPending} onClick={() => revokeMut.mutate()}>
                  <LogOut className="h-4 w-4" />
                  Force Logout
                </Button>
                {worker.status === 'ACTIVE' ? (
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
                {worker.status !== 'DEACTIVATED' && (
                  <Button variant="secondary" onClick={() => setDialog('deactivate')}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                    Deactivate
                  </Button>
                )}
              </>
            }
          />

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink">Profile & Contact</h2>
                <StatusBadge status={worker.status} />
              </div>

              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Phone</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs">
                    {revealed ? (
                      <span className="font-semibold text-brand">{revealed.mobileNumber}</span>
                    ) : (
                      <span>Protected</span>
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
                <div className="flex items-center justify-between">
                  <dt className="text-ink-muted">Experience</dt>
                  <dd className="font-semibold">{worker.workerProfile?.experienceYears ?? 0} years</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-ink-muted">Completion</dt>
                  <dd className="font-semibold text-brand">
                    {worker.workerProfile?.profileCompletionPercent ?? 0}%
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-ink-muted">Verified</dt>
                  <dd>
                    <StatusBadge
                      status={worker.isMobileVerified ? 'VERIFIED' : 'PENDING'}
                      label={worker.isMobileVerified ? 'Yes' : 'No'}
                    />
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-ink-muted">Active Sessions</dt>
                  <dd className="font-semibold">{worker._count.sessions}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-ink-muted">Last Login</dt>
                  <dd className="text-xs text-ink-muted">{formatDateTime(worker.lastLoginAt)}</dd>
                </div>
              </dl>

              {worker.workerProfile && (
                <>
                  <div className="border-t border-surface-border pt-3 space-y-2">
                    <p className="text-xs font-semibold text-ink">Service Categories</p>
                    <div className="flex flex-wrap gap-1.5">
                      {worker.workerProfile.categoryAssignments.map((c) => (
                        <span
                          key={c.workerCategory.id}
                          className="rounded-full bg-brand-light px-2.5 py-0.5 text-[11px] font-semibold text-brand"
                        >
                          {c.workerCategory.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-surface-border pt-3 space-y-1.5">
                    <p className="text-xs font-semibold text-ink">Languages</p>
                    <p className="text-xs text-ink-muted">
                      {worker.workerProfile.languagesKnown.join(', ') || '—'}
                    </p>
                  </div>

                  <div className="border-t border-surface-border pt-3 text-xs space-y-1">
                    <p className="font-semibold text-ink">Address</p>
                    <p className="text-ink-muted">{worker.workerProfile.address || worker.workerProfile.currentLocation}</p>
                    <p className="pt-2 font-semibold text-ink">Emergency Contact</p>
                    <p className="text-ink-muted">
                      {worker.workerProfile.emergencyContactName || '—'}{' '}
                      {worker.workerProfile.emergencyContactPhone
                        ? `(${worker.workerProfile.emergencyContactPhone})`
                        : ''}
                    </p>
                  </div>
                </>
              )}
            </Card>

            <div className="lg:col-span-2 space-y-6">
              <div className="grid gap-4 sm:grid-cols-4">
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Reliability</p>
                  <p className="mt-1 text-xl font-bold text-brand">
                    {worker.attendanceSummary.reliabilityPercent !== null
                      ? `${worker.attendanceSummary.reliabilityPercent}%`
                      : '—'}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Present Shifts</p>
                  <p className="mt-1 text-xl font-bold text-emerald-700">
                    {worker.attendanceSummary.present}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Absent Shifts</p>
                  <p className="mt-1 text-xl font-bold text-red-600">
                    {worker.attendanceSummary.absent}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-ink-muted">Reports Against</p>
                  <p className="mt-1 text-xl font-bold text-ink">
                    {worker._count.reportsAgainstUser}
                  </p>
                </Card>
              </div>

              <Card className="overflow-hidden">
                <div className="border-b border-surface-border px-5 py-3.5">
                  <h2 className="text-sm font-bold text-ink">Application & Attendance History</h2>
                </div>
                {!worker.workerProfile?.applications.length ? (
                  <EmptyState title="No applications submitted yet" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-surface-bg text-left text-ink-muted">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Event</th>
                          <th className="px-4 py-2.5 font-semibold">Role</th>
                          <th className="px-4 py-2.5 font-semibold">Date</th>
                          <th className="px-4 py-2.5 font-semibold">Application</th>
                          <th className="px-4 py-2.5 font-semibold">Attendance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-border">
                        {worker.workerProfile.applications.map((a) => (
                          <tr key={a.id} className="hover:bg-surface-bg/70">
                            <td className="px-4 py-2.5">
                              <Link
                                href={`/events/${a.event.id}`}
                                className="font-semibold text-brand hover:underline"
                              >
                                {a.event.title}
                              </Link>
                              <div className="text-ink-muted">{a.event.city}</div>
                            </td>
                            <td className="px-4 py-2.5">{a.appliedRoleName || 'General Staff'}</td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {formatDate(a.event.eventDate)}
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge status={a.status} />
                            </td>
                            <td className="px-4 py-2.5">
                              {a.attendance ? <StatusBadge status={a.attendance.status} /> : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          </div>
        </>
      )}

      <ReasonDialog
        open={dialog === 'suspend'}
        title="Suspend Catering Worker"
        description="Suspending immediately revokes active sessions and blocks job applications."
        confirmLabel="Suspend Account"
        loading={statusMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => statusMut.mutate({ status: 'SUSPENDED', reason })}
      />
      <ReasonDialog
        open={dialog === 'deactivate'}
        title="Deactivate Worker Account"
        description="Soft-deactivates the worker account and logs them out everywhere."
        confirmLabel="Deactivate Account"
        loading={deactivateMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => deactivateMut.mutate(reason)}
      />
      <ReasonDialog
        open={dialog === 'verify'}
        title={worker?.isMobileVerified ? 'Unverify Mobile Number' : 'Manually Verify Mobile'}
        description="Overrides mobile verification status directly with an audit log."
        confirmLabel="Apply Override"
        confirmVariant="primary"
        loading={verifyMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => verifyMut.mutate(reason)}
      />
      <Modal open={dialog === 'edit'} onClose={() => setDialog(null)} title="Edit Worker Profile">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Full Name</label>
            <Input
              value={editForm.fullName}
              onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">City</label>
              <Input
                value={editForm.city}
                onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Experience (Years)</label>
              <Input
                type="number"
                min={0}
                max={60}
                value={editForm.experienceYears}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, experienceYears: Number(e.target.value) || 0 }))
                }
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Current Location</label>
            <Input
              value={editForm.currentLocation}
              onChange={(e) => setEditForm((f) => ({ ...f, currentLocation: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Address</label>
            <Input
              value={editForm.address}
              onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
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

