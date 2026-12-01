import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { PRIORITIES, TASK_STATUSES } from '@/lib/db/schema';
import { audit } from '@/lib/audit';
import { buildSearchText } from '@/lib/search-text';

export const taskInput = z.object({
  clientId: z.string().min(1),
  engagementId: z.string().optional().transform((v) => v || null),
  itemId: z.string().optional().transform((v) => v || null),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000).optional().transform((v) => v || null),
  assigneeAdminId: z.string().optional().transform((v) => v || null),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  dueDate: z.preprocess((v) => (v ? new Date(String(v)) : null), z.date().nullable()),
});

export async function createTask(actorId: string, raw: Record<string, unknown>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const p = taskInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Invalid input' };
  const v = p.data;
  const [row] = await getDb()
    .insert(schema.tasks)
    .values({ ...v, createdById: actorId, searchText: buildSearchText(v.title, v.description) })
    .returning({ id: schema.tasks.id });
  await audit({ actorId, clientId: v.clientId, entityType: 'task', entityId: row.id, action: 'task.created', diff: { title: v.title } });
  return { ok: true, id: row.id };
}

export async function setTaskStatus(actorId: string, taskId: string, status: (typeof TASK_STATUSES)[number]): Promise<void> {
  const [t] = await getDb()
    .update(schema.tasks)
    .set({ status, completedAt: status === 'DONE' ? new Date() : null, updatedAt: new Date() })
    .where(eq(schema.tasks.id, taskId))
    .returning({ clientId: schema.tasks.clientId });
  if (t) await audit({ actorId, clientId: t.clientId, entityType: 'task', entityId: taskId, action: 'task.status_changed', diff: { status } });
}
