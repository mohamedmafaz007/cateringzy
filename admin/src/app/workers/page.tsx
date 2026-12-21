'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Eye, Lock, Search } from 'lucide-react';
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
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatDate } from '@/lib/format';

interface WorkerRow {
  id: string;
  mobileNumber: string;
  email: string | null;
  status: string;
  isMobileVerified: boolean;
  isLocked: boolean;
  createdAt: string;
  workerProfile: {
    id: string;
    fullName: string;
    city: string | null;
    experienceYears: number;
    profileCompletionPercent: number;
    languagesKnown: string[];
    categoryAssignments: Array<{ workerCategory: { name: string; slug: string } }>;
    _count: { applications: number; attendances: number };
  } | null;
}

interface WorkerCategory {
  id: string;
  name: string;
  slug: string;
}

export default function WorkersPage() {
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [status, setStatus] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [language, setLanguage] = useState('');
  const [minCompletion, setMinCompletion] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [page, setPage] = useState(1);

  const catsQuery = useQuery({
    queryKey: ['admin-worker-categories'],
    queryFn: () => apiFetch<WorkerCategory[]>('/admin/worker-categories'),
  });

  const query = useQuery({
    queryKey: ['admin-workers', q, city, status, categorySlug, language, minCompletion, sortBy, page],
    queryFn: () =>
      apiFetch<PaginatedResult<WorkerRow>>(
        `/admin/workers${buildQuery({
          q,
          city,
          status,
          categorySlug,
          language,
          minCompletion,
          sortBy,
          page,
          limit: 20,
        })}`,
      ),
  });

  const resetFilters = () => {
    setQ('');
    setCity('');
    setStatus('');
    setCategorySlug('');
    setLanguage('');
    setMinCompletion('');
    setPage(1);
  };

  return (
    <AdminShell>
      <PageHeader
        title="Catering Workers"
        subtitle="Inspect service staff profiles, skills, completion rates, and application reliability."
        actions={<CsvExportButton entity="workers" />}
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-light" />
            <Input
              placeholder="Search worker name, email, phone, city..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={categorySlug}
            onChange={(e) => {
              setCategorySlug(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {(catsQuery.data ?? []).map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input
            placeholder="Language (e.g. Tamil)"
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value);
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
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </Select>
          <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="createdAt">Newest First</option>
            <option value="fullName">Name</option>
            <option value="experienceYears">Experience</option>
            <option value="profileCompletionPercent">Profile %</option>
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Input
            placeholder="City filter"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
            className="max-w-[180px]"
          />
          <Select
            value={minCompletion}
            onChange={(e) => {
              setMinCompletion(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Any Completion %</option>
            <option value="50">50%+ complete</option>
            <option value="80">80%+ complete</option>
            <option value="100">100% complete</option>
          </Select>
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            Reset
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState
            title="No catering workers found"
            description="No worker accounts match your current filters."
            action={
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-surface-border bg-surface-bg text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Worker</th>
                    <th className="px-4 py-3">Phone (Masked)</th>
                    <th className="px-4 py-3">Skills</th>
                    <th className="px-4 py-3 text-right">Exp</th>
                    <th className="px-4 py-3">Profile</th>
                    <th className="px-4 py-3 text-right">Apps</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {query.data.items.map((worker) => {
                    const pct = worker.workerProfile?.profileCompletionPercent ?? 0;
                    const skills = worker.workerProfile?.categoryAssignments ?? [];
                    return (
                      <tr key={worker.id} className="hover:bg-surface-bg/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-ink">
                            {worker.workerProfile?.fullName || 'Incomplete profile'}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {worker.workerProfile?.city || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-muted">
                          {worker.mobileNumber}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {skills.slice(0, 2).map((s) => (
                              <span
                                key={s.workerCategory.slug}
                                className="rounded bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium text-ink"
                              >
                                {s.workerCategory.name}
                              </span>
                            ))}
                            {skills.length > 2 && (
                              <span className="text-[11px] text-ink-muted">
                                +{skills.length - 2}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          {worker.workerProfile?.experienceYears ?? 0}y
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 min-w-[90px]">
                            <div className="h-1.5 flex-1 rounded-full bg-surface-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-brand"
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-semibold tabular-nums">{pct}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {worker.workerProfile?._count.applications ?? 0}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <StatusBadge status={worker.status} />
                            {worker.isLocked && <Lock className="h-3.5 w-3.5 text-red-600" />}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                          {formatDate(worker.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link href={`/workers/${worker.id}`}>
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

