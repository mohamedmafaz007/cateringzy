'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Eye, Search } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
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
  cn,
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatCurrency, formatDate, formatTime12h, humanizeEnum } from '@/lib/format';

interface EventRow {
  id: string;
  title: string;
  city: string;
  state: string | null;
  venueName: string | null;
  eventDate: string;
  startTime: string;
  endTime: string;
  workersRequired: number;
  confirmedWorkersCount: number;
  remainingVacancies: number;
  salaryAmount: number;
  salaryBasis: string;
  status: string;
  deletedAt: string | null;
  eventCategory: { id: string; name: string };
  ownerProfile: { userId: string; businessName: string; fullName: string };
  _count: { applications: number; reports: number };
}

interface EventCategory {
  id: string;
  name: string;
}

const STATUS_TABS = ['', 'PUBLISHED', 'ONGOING', 'PAUSED', 'DRAFT', 'COMPLETED', 'CANCELLED'];

export default function EventsPage() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [hasOpenVacancies, setHasOpenVacancies] = useState(false);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [sortBy, setSortBy] = useState('createdAt');
  const [page, setPage] = useState(1);

  const catsQuery = useQuery({
    queryKey: ['admin-event-categories'],
    queryFn: () => apiFetch<EventCategory[]>('/admin/event-categories'),
  });

  const query = useQuery({
    queryKey: ['admin-events', status, q, city, categoryId, hasOpenVacancies, includeDeleted, sortBy, page],
    queryFn: () =>
      apiFetch<PaginatedResult<EventRow>>(
        `/admin/events${buildQuery({
          status,
          q,
          city,
          categoryId,
          hasOpenVacancies: hasOpenVacancies ? true : undefined,
          includeDeleted: includeDeleted ? true : undefined,
          sortBy,
          page,
          limit: 20,
        })}`,
      ),
  });

  return (
    <AdminShell>
      <PageHeader
        title="Events Oversight"
        subtitle="Monitor catering events, staffing progress, wage bases, and moderation actions."
        actions={<CsvExportButton entity="events" />}
      />

      {/* Status Tabs */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {STATUS_TABS.map((s) => (
          <button
            key={s || 'ALL'}
            type="button"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors border',
              status === s
                ? 'bg-brand text-white border-brand'
                : 'bg-white text-ink-muted border-surface-border hover:bg-surface-muted',
            )}
          >
            {s ? humanizeEnum(s) : 'All Events'}
          </button>
        ))}
      </div>

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-light" />
            <Input
              placeholder="Search event title, venue, city, or business..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {(catsQuery.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input
            placeholder="City"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
          />
          <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="createdAt">Newest Created</option>
            <option value="eventDate">Event Date</option>
            <option value="salaryAmount">Wage Amount</option>
            <option value="workersRequired">Team Size</option>
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={hasOpenVacancies}
              onChange={(e) => {
                setHasOpenVacancies(e.target.checked);
                setPage(1);
              }}
              className="rounded border-surface-border text-brand focus:ring-brand"
            />
            Open vacancies only
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeDeleted}
              onChange={(e) => {
                setIncludeDeleted(e.target.checked);
                setPage(1);
              }}
              className="rounded border-surface-border text-brand focus:ring-brand"
            />
            Include soft-deleted
          </label>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="No events match your filters" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-surface-border bg-surface-bg text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Event & Business</th>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">City</th>
                    <th className="px-4 py-3">Wage</th>
                    <th className="px-4 py-3">Staffing</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {query.data.items.map((ev) => {
                    const fillPct =
                      ev.workersRequired > 0
                        ? Math.min(100, Math.round((ev.confirmedWorkersCount / ev.workersRequired) * 100))
                        : 0;
                    return (
                      <tr key={ev.id} className="hover:bg-surface-bg/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-ink">{ev.title}</div>
                          <div className="text-xs text-ink-muted">
                            {ev.ownerProfile.businessName} • {ev.eventCategory.name}
                          </div>
                          {ev.deletedAt && (
                            <span className="mt-0.5 inline-block rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              Soft-deleted
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <div className="font-medium text-ink">{formatDate(ev.eventDate)}</div>
                          <div className="text-ink-muted">
                            {formatTime12h(ev.startTime)} – {formatTime12h(ev.endTime)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-muted">{ev.city}</td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className="font-semibold text-ink">{formatCurrency(ev.salaryAmount)}</span>
                          <span className="text-ink-muted">
                            {' '}
                            / {humanizeEnum(ev.salaryBasis).replace('Per ', '')}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 min-w-[100px]">
                            <div className="h-1.5 flex-1 rounded-full bg-surface-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-brand"
                                style={{ width: `${fillPct}%` }}
                              />
                            </div>
                            <span className="text-xs font-semibold tabular-nums">
                              {ev.confirmedWorkersCount}/{ev.workersRequired}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-ink-muted">
                            {ev._count.applications} apps
                            {ev._count.reports > 0 && (
                              <span className="ml-2 font-semibold text-red-600">
                                {ev._count.reports} report(s)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={ev.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link href={`/events/${ev.id}`}>
                            <Button variant="secondary" size="sm">
                              <Eye className="h-3.5 w-3.5" />
                              Inspect
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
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

