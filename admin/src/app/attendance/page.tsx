'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Search } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Card,
  CsvExportButton,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';

interface AttendanceRow {
  id: string;
  status: string;
  notes: string | null;
  markedAt: string | null;
  event: {
    id: string;
    title: string;
    city: string;
    eventDate: string;
    status: string;
    ownerProfile: { businessName: string };
  };
  workerProfile: { userId: string; fullName: string; city: string | null };
  markedByUser: { role: string } | null;
}

function AttendanceContent() {
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [city, setCity] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(params.get('overdue') === 'true');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin-attendance', q, status, city, overdueOnly, page],
    queryFn: () =>
      apiFetch<PaginatedResult<AttendanceRow>>(
        `/admin/attendance${buildQuery({
          q,
          status,
          city,
          overdueUnmarkedOnly: overdueOnly ? true : undefined,
          page,
          limit: 20,
        })}`,
      ),
  });

  return (
    <AdminShell>
      <PageHeader
        title="Attendance Monitoring"
        subtitle="Audit shift attendance logs and spot overdue unmarked past events."
        actions={<CsvExportButton entity="attendance" />}
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-light" />
            <Input
              placeholder="Search event or worker name..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Input
            placeholder="Filter city"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
          />
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="PRESENT">Present</option>
            <option value="ABSENT">Absent</option>
            <option value="UNMARKED">Unmarked</option>
          </Select>
        </div>
        <div className="mt-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => {
                setOverdueOnly(e.target.checked);
                setPage(1);
              }}
              className="rounded border-surface-border text-brand focus:ring-brand"
            />
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            Show overdue unmarked shifts only (past event date)
          </label>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="No attendance records found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-surface-border bg-surface-bg text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Worker</th>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Event Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Notes</th>
                    <th className="px-4 py-3">Marked At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {query.data.items.map((a) => (
                    <tr key={a.id} className="hover:bg-surface-bg/70">
                      <td className="px-4 py-3">
                        <Link
                          href={`/workers/${a.workerProfile.userId}`}
                          className="font-semibold text-brand hover:underline"
                        >
                          {a.workerProfile.fullName}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/events/${a.event.id}`}
                          className="font-semibold text-ink hover:text-brand hover:underline"
                        >
                          {a.event.title}
                        </Link>
                        <div className="text-xs text-ink-muted">
                          {a.event.ownerProfile.businessName} • {a.event.city}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {formatDate(a.event.eventDate)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted max-w-[200px] truncate">
                        {a.notes || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                        {a.markedAt ? `${formatDateTime(a.markedAt)} (${a.markedByUser?.role || '—'})` : 'Not marked'}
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
    </AdminShell>
  );
}

export default function AttendancePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-bg" />}>
      <AttendanceContent />
    </Suspense>
  );
}

