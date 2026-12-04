// Renders the requirements library as a single review page (navy/gold, print-friendly).
// Usage: pnpm tsx scripts/library-review.ts > /path/review.html
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { elapsedDays, library, type LibraryEntry, type Track } from '@/lib/library/schema';

const lib = library.parse(JSON.parse(readFileSync(path.join(process.cwd(), 'seed/library/ksia-l3-v2.json'), 'utf8')));
const byRef = new Map(lib.entries.map((e) => [e.ref, e]));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// Longest elapsed chain ending at each entry (only authored entries count; missing ones count 0 until written).
function critical(track: Track) {
  const memo = new Map<string, { days: number; chain: string[] }>();
  const longest = (ref: string): { days: number; chain: string[] } => {
    const hit = memo.get(ref); if (hit) return hit;
    const e = byRef.get(ref); if (!e) return { days: 0, chain: [] };
    let best = { days: 0, chain: [] as string[] };
    for (const d of e.dependsOn) { const r = longest(d); if (r.days > best.days) best = r; }
    const out = { days: best.days + elapsedDays(e, track), chain: [...best.chain, ref] };
    memo.set(ref, out); return out;
  };
  return lib.entries.filter((e) => e.kind === 'CERTIFICATE').map((e) => longest(e.ref)).sort((a, b) => b.days - a.days)[0]!;
}
const crit = critical('STANDARD');
const fastCrit = critical('FAST');

const ROLE: Record<string, string> = { DRAFT: 'We draft', CONFIGURE: 'We configure', COORDINATE: 'We coordinate', VERIFY: 'We verify' };
const depLink = (d: string) => byRef.has(d) ? `<a href="#${d}">${d}</a>` : `<span class="pending" title="Not written yet">${d}</span>`;
const card = (e: LibraryEntry) => `
<article id="${e.ref}" class="card">
  <header><span class="ref">${e.ref}</span>${e.origin === 'ADDED' ? '<span class="tag add">Added by us</span>' : ''}<h3>${esc(e.title)}</h3></header>
  <p class="src"><b>Source asks:</b> ${esc(e.sourceRequirement)}${e.questionRef ? ` <span class="muted">(Q ${esc(e.questionRef)})</span>` : ''}</p>
  <p><b>Auditor is testing:</b> ${esc(e.intent)}</p>
  <div class="cols">
    <div><h4>Acceptance criteria (all must pass)</h4><ol>${e.acceptance.map((a) => `<li>${esc(a)}</li>`).join('')}</ol></div>
    <div><h4>Evidence required</h4><ul>${e.evidence.map((v) => `<li><b>${esc(v.name)}</b> — ${esc(v.format)}${v.signedBy ? `; signed by ${esc(v.signedBy)}` : ''}${v.freshness ? `; <i>${esc(v.freshness)}</i>` : ''}</li>`).join('')}</ul>
    <h4>Rejected if</h4><ul class="rej">${e.rejectIf.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>
  </div>
  <div class="meta">
    <span><b>Client owner:</b> ${esc(e.clientOwner)}</span><span><b>Our role:</b> ${ROLE[e.ourRole]}</span>
    <span><b>Done by:</b> ${e.performedBy === 'VENDOR' ? `Vendor: ${esc(e.vendorType ?? '')}` : e.performedBy === 'CLIENT' ? 'Client' : 'Us'}</span>
    <span><b>Time:</b> ${e.effortDays} d our work + ${e.waitDays} d client sign-off${e.vendorDays ? ` + ${e.vendorDays} d vendor` : ''}${e.operatingDays ? ` + ${e.operatingDays} d records building up` : ''} = <b>${elapsedDays(e)} d</b>${e.fast ? ` · <b>fast track ${elapsedDays(e, 'FAST')} d</b>` : ''}</span>
    <span><b>Needs first:</b> ${e.dependsOn.length ? e.dependsOn.map(depLink).join(', ') : '—'}</span>
  </div>
  <details><summary>AI reviewer checks (${e.aiChecks.length})</summary><ul>${e.aiChecks.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></details>
  ${e.notes ? `<p class="note">${esc(e.notes)}</p>` : ''}
</article>`;

const groups: [string, LibraryEntry[]][] = [
  ['Finish line: external certificates and reports', lib.entries.filter((e) => e.kind === 'CERTIFICATE')],
  ['Added by us: needed to obtain the certificates', lib.entries.filter((e) => e.origin === 'ADDED')],
  ...[...new Set(lib.entries.filter((e) => e.domain > 0).map((e) => e.domain))].sort((a, b) => a - b)
    .map((d) => [`Domain ${d}`, lib.entries.filter((e) => e.domain === d && e.origin === 'SOURCE')] as [string, LibraryEntry[]]),
];

process.stdout.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>KSIA Level 3 Requirements Library — review draft</title>
<style>
:root{--navy:#14213d;--gold:#b8892b;--bg:#f5f6fa;--card:#fff;--ink:#1c2233;--mut:#667089;--line:#dfe3ee;--red:#9b2c22}
@media (prefers-color-scheme:dark){:root{--bg:#0e1424;--card:#171f36;--ink:#e8ebf5;--mut:#9aa5c2;--line:#2b3556;--red:#ff9a8f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14.5px/1.55 system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
.top{background:#14213d;color:#fff;padding:22px 20px;border-bottom:4px solid var(--gold)}.top div{max-width:1000px;margin:auto}
.top h1{margin:0;font-size:21px}.top p{margin:4px 0 0;opacity:.85;font-size:13px}
main{max-width:1000px;margin:18px auto;padding:0 14px 50px}
.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:14px}
.sum div{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px}.sum b{display:block;font-size:24px;color:var(--gold)}
.crit{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--gold);border-radius:10px;padding:12px 14px;margin-bottom:18px}
h2{color:var(--gold);font-size:16px;text-transform:uppercase;letter-spacing:.04em;margin:26px 0 10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin-bottom:12px;scroll-margin-top:12px}
.card header{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.card h3{margin:0;font-size:16px}
.ref{background:#14213d;color:#e9c46a;border-radius:6px;padding:1px 8px;font-weight:700;font-size:12px}
.tag{border-radius:6px;padding:1px 8px;font-size:12px;font-weight:600}.add{background:#f6edd6;color:#7a5a12}
.src{color:var(--mut);font-size:13px;margin:8px 0 4px}.muted{color:var(--mut)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media(max-width:720px){.cols{grid-template-columns:1fr}}
h4{margin:10px 0 4px;font-size:13px;color:var(--mut);text-transform:uppercase;letter-spacing:.03em}
ol,ul{margin:0;padding-left:20px}li{margin:2px 0}.rej li{color:var(--red)}
.meta{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;border-top:1px solid var(--line);margin-top:10px;padding-top:8px}
.pending{color:var(--mut);border-bottom:1px dotted var(--mut)}a{color:var(--gold)}
details{margin-top:8px;font-size:13px}summary{cursor:pointer;color:var(--mut)}
.note{background:#f6edd6;color:#5c4510;border-radius:6px;padding:7px 10px;font-size:13px;margin:8px 0 0}
@media (prefers-color-scheme:dark){.note,.add{background:#2b2514;color:#e9c46a}}
@media print{.card{break-inside:avoid}details{display:none}}
</style></head><body>
<div class="top"><div><h1>KSIA Level 3 V2 — Requirements Library</h1><p>Review draft ${esc(lib.version)} · the standard every client engagement is measured against · internal use only</p></div></div>
<main>
<div class="sum">
  <div><b>${lib.entries.length}</b>requirements in the library</div>
  <div><b>${lib.entries.filter((e) => e.kind === 'CERTIFICATE').length} / 10</b>finish-line items</div>
  <div><b>${lib.entries.reduce((s, e) => s + e.acceptance.length, 0)}</b>acceptance criteria</div>
  <div><b>${lib.entries.reduce((s, e) => s + e.effortDays, 0)} d</b>our working days in these entries</div>
  <div><b>${lib.entries.filter((e) => e.performedBy === 'VENDOR').length}</b>pieces needing a contracted vendor</div>
</div>
<div class="crit"><b>VIP fast track: ${fastCrit.days} days</b> — ${fastCrit.chain.map(depLink).join(' → ')}.<br><b>Standard track: ${crit.days} days</b> — ${crit.chain.map(depLink).join(' → ')}.
<br><span class="muted">Assumes enough people to run work in parallel and the default vendor days; each engagement's Plan tab recalculates with its chosen vendors. Our own work is only part of it: client sign-offs, vendor time and record-building make up the rest.</span></div>
${groups.map(([t, es]) => es.length ? `<h2>${esc(t)}</h2>${es.map(card).join('')}` : '').join('')}
</main></body></html>`);
