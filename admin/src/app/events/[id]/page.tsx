'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ExternalLink,
  MapPin,
  PauseCircle,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  ReasonDialog,
  StatusBadge,
  TableSkeleton,
  ToastBanner,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { formatCurrency, formatDate, formatDateTime, formatTime12h, humanizeEnum } from '@/lib/format';

interface EventDetail {
  id: string;
  title: string;
  description: string | null;
  city: string;
  state: string | null;
  venueName: string | null;
  fullAddress: string;
  latitude: number | null;
  longitude: number | null;
  eventDate: string;
  startTime: string;
  endTime: string;
  workersRequired: number;
  confirmedWorkersCount: number;
  remainingVacancies: number;
  salaryAmount: number;
  salaryBasis: string;
  foodAvailable: boolean;
  uniformAvailable: boolean;
  accommodationAvailable: boolean;
  status: string;
  cancellationReason: string | null;
  deletedAt: string | null;
  eventCategory: { name: string };
  ownerProfile: {
    businessName: string;
    fullName: string;
    user: { id: string; mobileNumber: string; email: string | null; status: string };
  };
  roleRequirements: Array<{
    id: string;
    categoryName: string;
    workersNeeded: number;
    confirmedCount: number;
    remainingVacancies: number;
    salaryAmount: number;
  }>;
  applications: Array<{
    id: string;
    status: string;
    appliedRoleName: string | null;
    appliedSalary: number | null;
    appliedAt: string;
    workerProfile: { userId: string; fullName: string; city: string | null; experienceYears: number };
    attendance: { status: string; markedAt: string | null; notes: string | null } | null;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    createdAt: string;
    changedByUser: { role: string; email: string | null } | null;
  }>;
  reports: Array<{
    id: string;
    reason: string;
    status: string;
    createdAt: string;
    reporterUser: { role: string; mobileNumber: string };
  }>;
}

export default function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [dialog, setDialog] = useState<null | 'pause' | 'cancel' | 'delete'>(null);

  const query = useQuery({
    queryKey: ['admin-event', id],
    queryFn: () => apiFetch<EventDetail>(`/admin/events/${id}`),
  });

  const ev = query.data;
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['admin-event', id] });
    void qc.invalidateQueries({ queryKey: ['admin-events'] });
  };

  const pauseMut = useMutation({
    mutationFn: (reason: string) =>
      apiFetch(`/admin/events/${id}/pause`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Event paused and owner notified.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const cancelMut = useMutation({
    mutationFn: (reason: string) =>
      apiFetch(`/admin/events/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Event cancelled and stakeholders notified.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const restoreMut = useMutation({
    mutationFn: () => apiFetch(`/admin/events/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      setToast({ type: 'success', message: 'Event restored.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const deleteMut = useMutation({
    mutationFn: (reason: string) =>
      apiFetch(`/admin/events/${id}`, { method: 'DELETE', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      setDialog(null);
      setToast({ type: 'success', message: 'Event soft-deleted.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const mapsUrl = ev
    ? ev.latitude && ev.longitude
      ? `https://www.google.com/maps/search/?api=1&query=${ev.latitude},${ev.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          [ev.venueName, ev.fullAddress, ev.city].filter(Boolean).join(', '),
        )}`
    : null;

  return (
    <AdminShell>
      <div className="mb-4">
        <Link
          href="/events"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-brand"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Events
        </Link>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      {query.isLoading ? (
        <Card>
          <TableSkeleton rows={6} cols={4} />
        </Card>
      ) : query.isError || !ev ? (
        <Card>
          <ErrorState
            message={(query.error as Error)?.message || 'Event not found.'}
            onRetry={() => void query.refetch()}
          />
        </Card>
      ) : (
        <>
          <PageHeader
            title={ev.title}
            subtitle={`${ev.ownerProfile.businessName} • ${ev.eventCategory.name} • ${formatDate(ev.eventDate)}`}
            actions={
              <>
                {ev.status === 'PUBLISHED' && !ev.deletedAt && (
                  <Button variant="secondary" onClick={() => setDialog('pause')}>
                    <PauseCircle className="h-4 w-4 text-amber-600" />
                    Pause
                  </Button>
                )}
                {(ev.status === 'PAUSED' || ev.deletedAt) && (
                  <Button
                    variant="primary"
                    loading={restoreMut.isPending}
                    onClick={() => restoreMut.mutate()}
                  >
                    <RotateCcw className="h-4 w-4" />
                    Restore
                  </Button>
                )}
                {ev.status !== 'CANCELLED' && ev.status !== 'COMPLETED' && !ev.deletedAt && (
                  <Button variant="danger" onClick={() => setDialog('cancel')}>
                    <XCircle className="h-4 w-4" />
                    Cancel Event
                  </Button>
                )}
                {!ev.deletedAt && (
                  <Button variant="secondary" onClick={() => setDialog('delete')}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                    Soft Delete
                  </Button>
                )}
              </>
            }
          />

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Left Info Column */}
            <div className="space-y-6">
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-ink">Event Details</h2>
                  <StatusBadge status={ev.status} />
                </div>

                {ev.cancellationReason && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <strong>Cancellation Reason:</strong> {ev.cancellationReason}
                  </div>
                )}

                <dl className="space-y-2.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">Owner</dt>
                    <dd className="text-right">
                      <Link
                        href={`/owners/${ev.ownerProfile.user.id}`}
                        className="font-semibold text-brand hover:underline"
                      >
                        {ev.ownerProfile.businessName}
                      </Link>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">Date</dt>
                    <dd className="font-medium">{formatDate(ev.eventDate)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">Timing</dt>
                    <dd className="font-medium">
                      {formatTime12h(ev.startTime)} – {formatTime12h(ev.endTime)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">Base Wage</dt>
                    <dd className="font-bold text-brand">
                      {formatCurrency(ev.salaryAmount)} / {humanizeEnum(ev.salaryBasis).replace('Per ', '')}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-muted">Staffing</dt>
                    <dd className="font-semibold">
                      {ev.confirmedWorkersCount} / {ev.workersRequired} filled ({ev.remainingVacancies} open)
                    </dd>
                  </div>
                </dl>

                <div className="border-t border-surface-border pt-3 space-y-1.5 text-xs">
                  <div className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                    <div>
                      <p className="font-semibold text-ink">{ev.venueName || ev.city}</p>
                      <p className="text-ink-muted">{ev.fullAddress}</p>
                    </div>
                  </div>
                  {mapsUrl && (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 pt-1 font-semibold text-brand hover:underline"
                    >
                      Open in Google Maps
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="border-t border-surface-border pt-3 flex flex-wrap gap-1.5 text-[11px]">
                  <StatusBadge status={ev.foodAvailable ? 'ACTIVE' : 'DRAFT'} label={ev.foodAvailable ? 'Food Provided' : 'No Food'} />
                  <StatusBadge status={ev.uniformAvailable ? 'ACTIVE' : 'DRAFT'} label={ev.uniformAvailable ? 'Uniform' : 'No Uniform'} />
                  <StatusBadge status={ev.accommodationAvailable ? 'ACTIVE' : 'DRAFT'} label={ev.accommodationAvailable ? 'Stay Provided' : 'No Stay'} />
                </div>

                {ev.description && (
                  <p className="border-t border-surface-border pt-3 text-xs text-ink-muted leading-relaxed">
                    {ev.description}
                  </p>
                )}
              </Card>

              <Card className="p-5">
                <h2 className="mb-3 text-sm font-bold text-ink">Status History</h2>
                {!ev.statusHistory.length ? (
                  <p className="text-xs text-ink-muted">No status transitions recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {ev.statusHistory.map((h) => (
                      <div key={h.id} className="border-l-2 border-brand/30 pl-3 text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-ink">
                          <span>{h.fromStatus ? humanizeEnum(h.fromStatus) : 'Created'}</span>
                          <span>→</span>
                          <span className="text-brand">{humanizeEnum(h.toStatus)}</span>
                        </div>
                        {h.reason && <p className="mt-0.5 text-ink-muted">{h.reason}</p>}
                        <p className="mt-0.5 text-[11px] text-ink-light">
                          {formatDateTime(h.createdAt)} • {h.changedByUser?.role || 'SYSTEM'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* Right Wide Column */}
            <div className="lg:col-span-2 space-y-6">
              {ev.roleRequirements.length > 0 && (
                <Card className="p-5">
                  <h2 className="mb-3 text-sm font-bold text-ink">Role-wise Staffing Requirements</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {ev.roleRequirements.map((r) => {
                      const pct =
                        r.workersNeeded > 0
                          ? Math.min(100, Math.round((r.confirmedCount / r.workersNeeded) * 100))
                          : 0;
                      return (
                        <div key={r.id} className="rounded-lg border border-surface-border bg-surface-bg p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-ink">{r.categoryName}</span>
                            <span className="text-xs font-semibold text-brand">
                              {formatCurrency(r.salaryAmount)}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 rounded-full bg-surface-border overflow-hidden">
                            <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                          </div>
                          <p className="mt-1 text-[11px] text-ink-muted">
                            {r.confirmedCount} / {r.workersNeeded} confirmed ({r.remainingVacancies} left)
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              <Card className="overflow-hidden">
                <div className="border-b border-surface-border px-5 py-3.5">
                  <h2 className="text-sm font-bold text-ink">
                    Applications & Attendance ({ev.applications.length})
                  </h2>
                </div>
                {!ev.applications.length ? (
                  <EmptyState title="No applications for this event yet" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-surface-bg text-left text-ink-muted">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Worker</th>
                          <th className="px-4 py-2.5 font-semibold">Role</th>
                          <th className="px-4 py-2.5 font-semibold">Wage</th>
                          <th className="px-4 py-2.5 font-semibold">Application</th>
                          <th className="px-4 py-2.5 font-semibold">Attendance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-border">
                        {ev.applications.map((a) => (
                          <tr key={a.id} className="hover:bg-surface-bg/70">
                            <td className="px-4 py-2.5">
                              <Link
                                href={`/workers/${a.workerProfile.userId}`}
                                className="font-semibold text-brand hover:underline"
                              >
                                {a.workerProfile.fullName}
                              </Link>
                              <div className="text-ink-muted">
                                {a.workerProfile.city || '—'} • {a.workerProfile.experienceYears}y exp
                              </div>
                            </td>
                            <td className="px-4 py-2.5">{a.appliedRoleName || 'General Staff'}</td>
                            <td className="px-4 py-2.5">
                              {a.appliedSalary ? formatCurrency(a.appliedSalary) : 'Base'}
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

              {ev.reports.length > 0 && (
                <Card className="p-5">
                  <h2 className="mb-3 text-sm font-bold text-red-700">
                    Linked Safety Reports ({ev.reports.length})
                  </h2>
                  <div className="space-y-2">
                    {ev.reports.map((r) => (
                      <div key={r.id} className="flex items-center justify-between rounded-lg border border-red-100 bg-red-50/50 p-3 text-xs">
                        <div>
                          <p className="font-semibold text-ink">{r.reason}</p>
                          <p className="text-ink-muted">
                            By {r.reporterUser.role} ({r.reporterUser.mobileNumber}) • {formatDate(r.createdAt)}
                          </p>
                        </div>
                        <StatusBadge status={r.status} />
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </div>
        </>
      )}

      <ReasonDialog
        open={dialog === 'pause'}
        title="Pause Event Applications"
        description="Temporarily stops workers from applying while retaining confirmed shifts."
        confirmLabel="Pause Event"
        loading={pauseMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => pauseMut.mutate(reason)}
      />
      <ReasonDialog
        open={dialog === 'cancel'}
        title="Force-Cancel Event"
        description="Cancels this event immediately and notifies the owner and all pending/accepted workers."
        confirmLabel="Cancel Event"
        loading={cancelMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => cancelMut.mutate(reason)}
      />
      <ReasonDialog
        open={dialog === 'delete'}
        title="Soft-Delete Event"
        description="Hides this event from listings while preserving audit & attendance records. It can be restored later."
        confirmLabel="Soft Delete"
        loading={deleteMut.isPending}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => deleteMut.mutate(reason)}
      />
    </AdminShell>
  );
}

