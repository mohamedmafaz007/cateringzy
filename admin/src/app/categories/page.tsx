'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Plus, Power } from 'lucide-react';
import { AdminShell } from '@/components/admin-shell';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  StatusBadge,
  TableSkeleton,
  Textarea,
  ToastBanner,
  cn,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  _count: { events?: number; workerAssignments?: number };
}

export default function CategoriesPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'event' | 'worker'>('event');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({ name: '', slug: '', description: '' });

  const endpoint = tab === 'event' ? '/admin/event-categories' : '/admin/worker-categories';

  const query = useQuery({
    queryKey: ['admin-categories', tab],
    queryFn: () => apiFetch<CategoryRow[]>(endpoint),
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['admin-categories'] });
    void qc.invalidateQueries({ queryKey: ['admin-event-categories'] });
    void qc.invalidateQueries({ queryKey: ['admin-worker-categories'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          description: form.description.trim() || undefined,
        }),
      }),
    onSuccess: () => {
      setCreateOpen(false);
      setForm({ name: '', slug: '', description: '' });
      setToast({ type: 'success', message: 'Category created successfully.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const updateMut = useMutation({
    mutationFn: (payload: { id: string; name?: string; description?: string; isActive?: boolean }) =>
      apiFetch(`${endpoint}/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          isActive: payload.isActive,
        }),
      }),
    onSuccess: () => {
      setEditing(null);
      setToast({ type: 'success', message: 'Category updated.' });
      invalidate();
    },
    onError: (e: Error) => setToast({ type: 'error', message: e.message }),
  });

  const openEdit = (cat: CategoryRow) => {
    setEditing(cat);
    setForm({ name: cat.name, slug: cat.slug, description: cat.description || '' });
  };

  return (
    <AdminShell>
      <PageHeader
        title="Master Categories"
        subtitle="Manage event types and worker skill roles available across the Cateringzy mobile app."
        actions={
          <Button
            onClick={() => {
              setForm({ name: '', slug: '', description: '' });
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add {tab === 'event' ? 'Event' : 'Worker'} Category
          </Button>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setTab('event')}
          className={cn(
            'rounded-lg border px-4 py-2 text-sm font-semibold transition-colors',
            tab === 'event'
              ? 'border-brand bg-brand text-white'
              : 'border-surface-border bg-white text-ink-muted hover:bg-surface-muted',
          )}
        >
          Event Categories
        </button>
        <button
          type="button"
          onClick={() => setTab('worker')}
          className={cn(
            'rounded-lg border px-4 py-2 text-sm font-semibold transition-colors',
            tab === 'worker'
              ? 'border-brand bg-brand text-white'
              : 'border-surface-border bg-white text-ink-muted hover:bg-surface-muted',
          )}
        >
          Worker Skill Categories
        </button>
      </div>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : query.isError ? (
          <ErrorState message={(query.error as Error).message} onRetry={() => void query.refetch()} />
        ) : !query.data?.length ? (
          <EmptyState title="No categories found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-surface-border bg-surface-bg text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Usage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {query.data.map((cat) => (
                  <tr key={cat.id} className="hover:bg-surface-bg/70">
                    <td className="px-4 py-3 font-semibold text-ink">{cat.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-muted">{cat.slug}</td>
                    <td className="px-4 py-3 text-xs text-ink-muted max-w-xs truncate">
                      {cat.description || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {tab === 'event' ? cat._count.events ?? 0 : cat._count.workerAssignments ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={cat.isActive ? 'ACTIVE' : 'DEACTIVATED'}
                        label={cat.isActive ? 'Active' : 'Inactive'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => openEdit(cat)}>
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={updateMut.isPending}
                          onClick={() => updateMut.mutate({ id: cat.id, isActive: !cat.isActive })}
                        >
                          <Power className="h-3.5 w-3.5" />
                          {cat.isActive ? 'Disable' : 'Enable'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`Create ${tab === 'event' ? 'Event' : 'Worker'} Category`}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Category Name *</label>
            <Input
              placeholder="e.g. Outdoor Gala Service"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Slug (optional)</label>
            <Input
              placeholder="auto-generated from name"
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Description</label>
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createMut.isPending}
              disabled={form.name.trim().length < 2}
              onClick={() => createMut.mutate()}
            >
              Create Category
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit Category: ${editing?.name || ''}`}
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Category Name</label>
            <Input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Description</label>
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              loading={updateMut.isPending}
              disabled={!editing || form.name.trim().length < 2}
              onClick={() =>
                editing &&
                updateMut.mutate({
                  id: editing.id,
                  name: form.name.trim(),
                  description: form.description.trim(),
                })
              }
            >
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}

