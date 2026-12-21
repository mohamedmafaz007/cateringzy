'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Search } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  CsvExportButton,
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
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatDateTime, humanizeEnum } from '@/lib/format';

interface ReportRow {
  id: string;
  targetType: string;
  targetUserId: string | null;
  targetEventId: string | null;
  reason: string;
  details: string | null;
  status: string;
  adminNotes: string | null;
  createdAt: string;
  reporterUser: { id: string; role: string; mobileNumber: string };
  targetUser: { id: string; role: string; mobileNumber: string; status: string } | null;
  targetEvent: { id: string; title: string; status: string } | null;
}

interface ReportDetail extends ReportRow {
  priorReportsAgainstTarget: number;
}

function ReportsContent() {
  const params = useSearchParams();
  const qc = useQueryClient();

  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('status') || '');
  const [targetType, setTargetType] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [resolveForm, setResolveForm] = useState({
    status: 'RESOLVED',
    actionTaken: 'NONE',
    adminNotes: '',
  });

  const query = useQuery({
    queryKey: ['admin-reports', q, status, targetType, page],
    queryFn: () =>
      apiFetch<PaginatedResult<ReportRow>>(
        `/admin/reports${buildQuery({ q, status, targetType, page, limit: 20 })}`,
      ),
  });

  const detailQuery = useQuery({
    queryKey: ['admin-report-detail', selectedId],
    queryFn: () => apiFetch<ReportDetail>(`/admin/reports/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const resolveMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admin/reports/${selectedId}`, {
        method: 'PATCH',
        body: JSON.stringify(resolveForm),
      }),
    onSuccess: () => {
      setSelectedId(null);
      setToast({ type: 'success', message: 'Report updated and moderation action logged.' });
      void qc.invalidateQueries({ queryKey: ['admin-reports'] });
      void qc.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const openReport = (r: ReportRow) => {
    setSelectedId(r.id);
    setResolveForm({
      status: r.status === 'OPEN' ? 'RESOLVED' : r.status,
      actionTaken: 'NONE',
      adminNotes: r.adminNotes || '',
    });
  };

  return (
    <AdminShell>
      <PageHeader
        title="Safety Reports"
        subtitle="Review user & event complaints and take atomic suspend/cancel moderation actions."
        actions={<CsvExportButton entity="reports" />}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-light" />
            <Input
              placeholder="Search report reason or details..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
          </Select>
          <Select
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Targets</option>
            <option value="USER">User</option>
            <option value="EVENT">Event</option>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="No safety reports found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-surface-border bg-surface-bg text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Reporter</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {query.data.items.map((r) => (
                    <tr key={r.id} className="hover:bg-surface-bg/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">{r.reason}</div>
                        {r.details && (
                          <div className="max-w-xs truncate text-xs text-ink-muted">{r.details}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <StatusBadge status={r.targetType} label={humanizeEnum(r.targetType)} />
                        <div className="mt-1 text-ink-muted">
                          {r.targetEvent ? (
                            <Link href={`/events/${r.targetEvent.id}`} className="text-brand hover:underline">
                              {r.targetEvent.title}
                            </Link>
                          ) : r.targetUser ? (
                            <span>
                              {r.targetUser.role} • {r.targetUser.mobileNumber}
                            </span>
                          ) : (
                            '—'
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted">
                        <div>{r.reporterUser.role}</div>
                        <div className="font-mono">{r.reporterUser.mobileNumber}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                        {formatDateTime(r.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="secondary" size="sm" onClick={() => openReport(r)}>
                          <Eye className="h-3.5 w-3.5" />
                          Review
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={query.data.meta} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title="Review & Resolve Safety Report"
        maxWidth="max-w-xl"
      >
        {detailQuery.isLoading ? (
          <TableSkeleton rows={4} cols={2} />
        ) : detailQuery.data ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-surface-border bg-surface-bg p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink">{detailQuery.data.reason}</span>
                <StatusBadge status={detailQuery.data.status} />
              </div>
              {detailQuery.data.details && (
                <p className="text-ink-muted leading-relaxed">{detailQuery.data.details}</p>
              )}
              <p className="pt-1 text-ink-muted">
                Prior reports against this target:{' '}
                <strong className="text-ink">{detailQuery.data.priorReportsAgainstTarget}</strong>
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">New Report Status</label>
                <Select
                  className="w-full"
                  value={resolveForm.status}
                  onChange={(e) => setResolveForm((f) => ({ ...f, status: e.target.value }))}
                >
                  <option value="OPEN">Open</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="DISMISSED">Dismissed</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Moderation Action</label>
                <Select
                  className="w-full"
                  value={resolveForm.actionTaken}
                  onChange={(e) => setResolveForm((f) => ({ ...f, actionTaken: e.target.value }))}
                >
                  <option value="NONE">No account/event action</option>
                  {detailQuery.data.targetUserId && (
                    <option value="SUSPEND_TARGET_USER">Suspend target user (atomic)</option>
                  )}
                  {detailQuery.data.targetEventId && (
                    <option value="CANCEL_TARGET_EVENT">Cancel target event (atomic)</option>
                  )}
                </Select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Admin Resolution Notes</label>
              <Textarea
                rows={3}
                value={resolveForm.adminNotes}
                onChange={(e) => setResolveForm((f) => ({ ...f, adminNotes: e.target.value }))}
                placeholder="Document findings and rationale..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setSelectedId(null)}>
                Cancel
              </Button>
              <Button loading={resolveMut.isPending} onClick={() => resolveMut.mutate()}>
                Save Resolution
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </AdminShell>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-bg" />}>
      <ReportsContent />
    </Suspense>
  );
}

