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

interface OwnerRow {
  id: string;
  mobileNumber: string;
  email: string | null;
  status: string;
  isMobileVerified: boolean;
  isLocked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  ownerProfile: {
    id: string;
    fullName: string;
    businessName: string;
    city: string | null;
    state: string | null;
    _count: { events: number };
  } | null;
}

export default function OwnersPage() {
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [status, setStatus] = useState('');
  const [verified, setVerified] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin-owners', q, city, status, verified, sortBy, page],
    queryFn: () =>
      apiFetch<PaginatedResult<OwnerRow>>(
        `/admin/owners${buildQuery({ q, city, status, verified, sortBy, page, limit: 20 })}`,
      ),
  });

  const resetFilters = () => {
    setQ('');
    setCity('');
    setStatus('');
    setVerified('');
    setSortBy('createdAt');
    setPage(1);
  };

  return (
    <AdminShell>
      <PageHeader
        title="Catering Owners"
        subtitle="Manage registered catering businesses. Phone numbers are masked in lists; reveal on the detail page (audited)."
        actions={<CsvExportButton entity="owners" />}
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-light" />
            <Input
              placeholder="Search business, owner, email, phone..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Input
            placeholder="Filter by city"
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
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </Select>
          <Select
            value={verified}
            onChange={(e) => {
              setVerified(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Any Verification</option>
            <option value="true">Verified</option>
            <option value="false">Unverified</option>
          </Select>
          <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="createdAt">Newest First</option>
            <option value="businessName">Business Name</option>
            <option value="lastLoginAt">Last Login</option>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState
            title="No catering owners found"
            description="No owner accounts match your current filters."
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
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">Phone (Masked)</th>
                    <th className="px-4 py-3">City</th>
                    <th className="px-4 py-3 text-right">Events</th>
                    <th className="px-4 py-3">Verification</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {query.data.items.map((owner) => (
                    <tr key={owner.id} className="hover:bg-surface-bg/70 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">
                          {owner.ownerProfile?.businessName || 'No business profile'}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {owner.ownerProfile?.fullName || owner.email || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink-muted">
                        {owner.mobileNumber}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted">
                        {owner.ownerProfile?.city || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {owner.ownerProfile?._count.events ?? 0}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={owner.isMobileVerified ? 'VERIFIED' : 'PENDING'}
                          label={owner.isMobileVerified ? 'Verified' : 'Unverified'}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={owner.status} />
                          {owner.isLocked && (
                            <span title="Temporarily locked">
                              <Lock className="h-3.5 w-3.5 text-red-600" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">
                        {formatDate(owner.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/owners/${owner.id}`}>
                          <Button variant="secondary" size="sm">
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </Button>
                        </Link>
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

