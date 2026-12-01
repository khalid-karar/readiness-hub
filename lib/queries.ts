import { and, asc, desc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getDb, schema } from '@/lib/db';

export const getClientBySlug = cache(async (slug: string) => {
  const [c] = await getDb().select().from(schema.clients).where(eq(schema.clients.slug, slug));
  if (!c) notFound();
  return c;
});

export const getEngagementFor = cache(async (clientId: string, engagementId: string) => {
  const [e] = await getDb().select().from(schema.engagements).where(and(eq(schema.engagements.id, engagementId), eq(schema.engagements.clientId, clientId)));
  if (!e) notFound();
  return e;
});

export const listAdmins = cache(async () => getDb().select().from(schema.admins).orderBy(asc(schema.admins.name)));
export const listFrameworks = cache(async () => getDb().select().from(schema.frameworks).orderBy(asc(schema.frameworks.name)));
export const listEngagements = cache(async (clientId: string) =>
  getDb().select({ e: schema.engagements, fw: schema.frameworks.name }).from(schema.engagements)
    .innerJoin(schema.frameworks, eq(schema.frameworks.id, schema.engagements.frameworkId))
    .where(eq(schema.engagements.clientId, clientId)).orderBy(desc(schema.engagements.createdAt)));
