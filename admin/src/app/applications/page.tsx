'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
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
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';

interface ApplicationRow {
  id: string;
  status: string;
  appliedRoleName: string | null;
  appliedSalary: number | null;
  appliedAt: string;
  event: {
    id: string;
    title: string;
    city: string;
    eventDate: string;
    status: string;
    ownerProfile: { businessName: string };
  };
  workerProfile: {
    userId: string;
    fullName: string;
    city: string | null;
    experienceYears: number;
  };
  attendance: { status: string; markedAt: string | null } | null;
}

export default function ApplicationsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin-applications', q, status, city, page],
    queryFn: () =>
      apiFetch<PaginatedResult<ApplicationRow>>(
        `/admin/applications${buildQuery({ q, status, city, page, limit: 20 })}`,
      ),
  });

  return (
    <AdminShell>
      <PageHeader
        title="Applications"
        subtitle="Cross-platform staffing application tracker across all owners, workers, and roles."
        actions={<CsvExportButton entity="applications" />}
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-light" />
            <Input
              placeholder="Search event, worker, or role..."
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
            <option value="PENDING">Pending</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="REJECTED">Rejected</option>
            <option value="WITHDRAWN">Withdrawn</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="COMPLETED">Completed</option>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="No applications found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-surface-border bg-surface-bg text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Worker</th>
                    <th className="px-4 py-3">Event & Business</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Offered Wage</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Attendance</th>
                    <th className="px-4 py-3">Applied</th>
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
                        <div className="text-xs text-ink-muted">
                          {a.workerProfile.city || '—'} • {a.workerProfile.experienceYears}y
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/events/${a.event.id}`}
                          className="font-semibold text-ink hover:text-brand hover:underline"
                        >
                          {a.event.title}
                        </Link>
                        <div className="text-xs text-ink-muted">
                          {a.event.ownerProfile.businessName} • {a.event.city} ({formatDate(a.event.eventDate)})
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">{a.appliedRoleName || 'General Staff'}</td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {a.appliedSalary ? formatCurrency(a.appliedSalary) : 'Event Base'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3">
                        {a.attendance ? <StatusBadge status={a.attendance.status} /> : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                        {formatDateTime(a.appliedAt)}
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

