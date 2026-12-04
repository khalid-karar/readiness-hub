import { requireAdmin } from '@/lib/session';
import { Card, Flash, btn, btnGhost, input, label } from '@/components/ui';
import { fmtDateTime } from '@/lib/ui';
import { baseUrl, getAiSettings, settingsKeyAvailable } from '@/lib/services/ai-settings';
import { saveAiSettingsAction, testAiConnectionAction } from '../../actions';

export default async function AiSettingsPage({ searchParams }: { searchParams: Promise<{ flash?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const s = await getAiSettings();
  const keyOk = settingsKeyAvailable();
  const t = s.lastTest;
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-xl font-semibold text-navy">AI settings</h1>
      <p className="text-sm text-slate-600">Oracle OCI Generative AI (Cohere) through the OpenAI-compatible endpoint. Keep the region in Saudi Arabia so client evidence stays in the Kingdom.</p>
      <Flash message={sp.flash} />
      {!keyOk && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">SETTINGS_KEY is not set on the server. Add it to the .env file (32+ random characters) and restart before saving an API key.</p>}

      <Card title="Connection">
        <form action={saveAiSettingsAction} className="grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="ai-region">Region</label>
            <input id="ai-region" name="region" required defaultValue={s.region} className={input} />
            <p className="mt-1 text-xs text-slate-500">Saudi Arabia Central is <code>me-riyadh-1</code>.</p></div>
          <div><label className={label} htmlFor="ai-model">Model or dedicated endpoint ID</label>
            <input id="ai-model" name="model" required defaultValue={s.model} placeholder="e.g. cohere.command-a-03-2025 or endpoint OCID" className={input} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="ai-project">Project OCID <span className="font-normal text-slate-400">(optional, only if Oracle requires it)</span></label>
            <input id="ai-project" name="projectId" defaultValue={s.projectId ?? ''} className={input} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="ai-key">API key</label>
            <input id="ai-key" name="apiKey" type="password" autoComplete="off" placeholder={s.keyLast4 ? `Saved, ending in ${s.keyLast4}. Leave empty to keep it.` : 'Paste the OCI Generative AI API key'} className={input} disabled={!keyOk} />
            <p className="mt-1 text-xs text-slate-500">Stored encrypted. It is never shown again or written to logs.</p></div>
          <div className="sm:col-span-2 flex items-center gap-3">
            <button className={btn}>Save settings</button>
            <span className="truncate text-xs text-slate-400">Calls {baseUrl(s.region)}/chat/completions</span>
          </div>
        </form>
      </Card>

      <Card title="Connection test">
        <form action={testAiConnectionAction} className="flex flex-wrap items-center gap-3">
          <button className={btnGhost} disabled={!s.model || !s.keyLast4}>Test connection</button>
          {t ? (
            <span className={`rounded-md px-2 py-1 text-sm ring-1 ${t.ok ? 'bg-green-50 text-green-800 ring-green-200' : 'bg-red-50 text-red-800 ring-red-200'}`}>
              {t.ok ? 'Success' : 'Failed'} · {t.message} · {t.ms} ms · {fmtDateTime(new Date(t.at))}
            </span>
          ) : <span className="text-sm text-slate-500">Not tested since the last change.</span>}
        </form>
        <p className="mt-2 text-xs text-slate-500">Sends one short message (“Reply with the single word OK.”). No client data is sent.</p>
      </Card>
    </div>
  );
}
