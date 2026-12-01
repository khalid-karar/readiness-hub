import { getPool } from '@/lib/db';
import { normalize } from '@/lib/normalize';

export type SearchHit = { type: 'client' | 'engagement' | 'item' | 'document' | 'task'; id: string; title: string; subtitle: string; clientCode: string; href: string };
export type SearchResults = { query: string; scopedTo: string | null; groups: Record<SearchHit['type'], SearchHit[]> };

const PREFIX: Record<string, SearchHit['type']> = { c: 'client', d: 'document', t: 'task', i: 'item' };
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/**
 * One query across clients, engagements, items, documents and tasks.
 * "acme mfa" scopes to client ACME; "d:", "t:", "i:", "c:" restrict the result type.
 */
export async function search(rawQuery: string, limit = 8): Promise<SearchResults> {
  const empty = (): SearchResults['groups'] => ({ client: [], engagement: [], item: [], document: [], task: [] });
  let q = rawQuery.trim().slice(0, 120);
  let only: SearchHit['type'] | null = null;
  const m = q.match(/^([cdti]):\s*(.*)$/i);
  if (m) { only = PREFIX[m[1].toLowerCase()]; q = m[2]; }
  let tokens = normalize(q).split(' ').filter(Boolean).slice(0, 6);
  if (!tokens.length) return { query: rawQuery, scopedTo: null, groups: empty() };

  const pool = getPool();
  let scopeId: string | null = null;
  let scopeCode: string | null = null;
  if (tokens.length > 1) {
    const { rows } = await pool.query<{ id: string; short_code: string }>('select id, short_code from clients where lower(short_code) = $1 limit 1', [tokens[0]]);
    if (rows[0]) { scopeId = rows[0].id; scopeCode = rows[0].short_code; tokens = tokens.slice(1); }
  }
  const patterns = tokens.map((t) => `%${escapeLike(t)}%`);
  const first = tokens[0];
  const where = (col: string, startIdx: number) => patterns.map((_, i) => `${col} like $${startIdx + i}`).join(' and ');
  const groups = empty();
  const want = (t: SearchHit['type']) => !only || only === t;
  const jobs: Promise<void>[] = [];

  if (want('client') && !scopeId) {
    jobs.push(pool.query(
      `select id, name, short_code, slug, coalesce(sector,'') as sector from clients
       where status <> 'ARCHIVED' and ${where('search_text', 3)}
       order by (lower(short_code) = $1) desc, name limit $2`,
      [first, limit, ...patterns],
    ).then(({ rows }) => { groups.client = rows.map((r) => ({ type: 'client', id: r.id, title: r.name, subtitle: r.sector || 'Client', clientCode: r.short_code, href: `/c/${r.slug}` })); }));
  }
  const scopeSql = (alias: string, idx: number) => (scopeId ? `and ${alias}.id = $${idx}` : '');
  const scopeParam = scopeId ? [scopeId] : [];
  const sIdx = 3 + patterns.length;

  if (want('engagement')) {
    jobs.push(pool.query(
      `select e.id, e.name, c.short_code, c.slug from engagements e join clients c on c.id = e.client_id
       where c.status <> 'ARCHIVED' and $1::text <> '' and ${where('e.search_text', 3)} ${scopeSql('c', sIdx)} order by e.created_at desc limit $2`,
      [first, limit, ...patterns, ...scopeParam],
    ).then(({ rows }) => { groups.engagement = rows.map((r) => ({ type: 'engagement', id: r.id, title: r.name, subtitle: 'Engagement', clientCode: r.short_code, href: `/c/${r.slug}/e/${r.id}` })); }));
  }
  if (want('item')) {
    jobs.push(pool.query(
      `select i.id, i.ref, i.title, i.status, c.short_code, c.slug, e.id as eid from items i
       join engagements e on e.id = i.engagement_id join clients c on c.id = e.client_id
       where c.status <> 'ARCHIVED' and ${where('i.search_text', 3)} ${scopeSql('c', sIdx)}
       order by (coalesce(i.ref,'') like $1 || '%') desc, i.sort_order limit $2`,
      [first, limit, ...patterns, ...scopeParam],
    ).then(({ rows }) => { groups.item = rows.map((r) => ({ type: 'item', id: r.id, title: r.title, subtitle: `${r.ref ?? ''} · ${String(r.status).replace(/_/g, ' ').toLowerCase()}`.replace(/^ · /, ''), clientCode: r.short_code, href: `/c/${r.slug}/e/${r.eid}?tab=tracker&item=${r.id}` })); }));
  }
  if (want('document')) {
    jobs.push(pool.query(
      `select d.id, d.title, d.status, c.short_code, c.slug from documents d join clients c on c.id = d.client_id
       where c.status <> 'ARCHIVED' and $1::text <> '' and ${where('d.search_text', 3)} ${scopeSql('c', sIdx)} order by d.updated_at desc limit $2`,
      [first, limit, ...patterns, ...scopeParam],
    ).then(({ rows }) => { groups.document = rows.map((r) => ({ type: 'document', id: r.id, title: r.title, subtitle: `Document · ${String(r.status).toLowerCase()}`, clientCode: r.short_code, href: `/c/${r.slug}/documents?doc=${r.id}` })); }));
  }
  if (want('task')) {
    jobs.push(pool.query(
      `select t.id, t.title, t.status, c.short_code, c.slug from tasks t join clients c on c.id = t.client_id
       where c.status <> 'ARCHIVED' and $1::text <> '' and ${where('t.search_text', 3)} ${scopeSql('c', sIdx)} order by t.updated_at desc limit $2`,
      [first, limit, ...patterns, ...scopeParam],
    ).then(({ rows }) => { groups.task = rows.map((r) => ({ type: 'task', id: r.id, title: r.title, subtitle: `Task · ${String(r.status).toLowerCase()}`, clientCode: r.short_code, href: `/c/${r.slug}/tasks?task=${r.id}` })); }));
  }
  await Promise.all(jobs);
  return { query: rawQuery, scopedTo: scopeCode, groups };
}
