'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Code2, Search } from 'lucide-react';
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
  StatusBadge,
  TableSkeleton,
} from '@/components/ui';
import { apiFetch, buildQuery, PaginatedResult } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

interface AuditRow {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  metadata: unknown;
  createdAt: string;
  actorUser: { id: string; role: string; email: string | null } | null;
}

export default function AuditLogsPage() {
  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditRow | null>(null);

  const query = useQuery({
    queryKey: ['admin-audit-logs', q, entityType, page],
    queryFn: () =>
      apiFetch<PaginatedResult<AuditRow>>(
        `/admin/audit-logs${buildQuery({ q, entityType, page, limit: 30 })}`,
      ),
  });

  return (
    <AdminShell>
      <PageHeader
        title="Audit Logs"
        subtitle="Immutable record of all administrative mutations, PII reveals, exports, and security events."
        actions={<CsvExportButton entity="audit-logs" />}
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-light" />
            <Input
              placeholder="Search action, entity type, or entity ID..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Input
            placeholder="Entity type (e.g. USER, EVENT, REPORT)"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value.toUpperCase());
              setPage(1);
            }}
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={10} cols={5} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <EmptyState title="No audit logs found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-surface-border bg-surface-bg text-left font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">IP</th>
                    <th className="px-4 py-3 text-right">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {query.data.items.map((l) => (
                    <tr key={l.id} className="hover:bg-surface-bg/70">
                      <td className="px-4 py-2.5 whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                      <td className="px-4 py-2.5">
                        {l.actorUser ? (
                          <div className="flex items-center gap-1.5">
                            <StatusBadge status={l.actorUser.role} />
                            <span className="truncate max-w-[140px] text-ink-muted">
                              {l.actorUser.email || l.actorUser.id.slice(0, 8)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-ink-light">System</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-ink">{l.action}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-ink-muted">{l.entityType}</span>
                        {l.entityId && (
                          <span className="ml-1 font-mono text-[11px] text-ink-light">
                            {l.entityId.slice(0, 8)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink-muted">{l.ipAddress || '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        {l.metadata ? (
                          <Button variant="ghost" size="sm" onClick={() => setSelected(l)}>
                            <Code2 className="h-3.5 w-3.5" />
                            JSON
                          </Button>
                        ) : (
                          <span className="text-ink-light">—</span>
                        )}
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
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Audit Metadata: ${selected?.action || ''}`}
      >
        {selected && (
          <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-xs text-emerald-300">
            {JSON.stringify(selected.metadata, null, 2)}
          </pre>
        )}
      </Modal>
    </AdminShell>
  );
}

