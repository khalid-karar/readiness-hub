import { requireAdmin } from '@/lib/session';
import { Card, Empty, Flash, btn, btnGhost, input, label } from '@/components/ui';
import { listVendors } from '@/lib/services/vendors';
import { VENDOR_SERVICES, VENDOR_SERVICE_LABEL, type VendorService } from '@/lib/library/schema';
import { createVendorAction, saveVendorServiceAction, setVendorActiveAction, setVendorServiceActiveAction } from '../../actions';

export default async function VendorsPage({ searchParams }: { searchParams: Promise<{ flash?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const vendors = await listVendors();
  const coverage = VENDOR_SERVICES.map((s) => ({ s, n: vendors.filter((v) => v.isActive && v.services.some((x) => x.service === s && x.isActive)).length }));
  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-navy">Vendors</h1>
        <p className="text-sm text-slate-600">Contracted vendors for independent work, and how long each takes. When you choose a vendor in an engagement&apos;s Plan tab, its days drive that client&apos;s timeline.</p>
      </div>
      <Flash message={sp.flash} />

      <Card title="Coverage by service">
        <ul className="grid gap-2 text-sm sm:grid-cols-2">{coverage.map(({ s, n }) => (
          <li key={s} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-1.5">
            <span>{VENDOR_SERVICE_LABEL[s]}</span>
            <span className={n ? 'text-green-700' : 'font-medium text-red-700'}>{n ? `${n} vendor${n > 1 ? 's' : ''}` : 'No vendor yet'}</span>
          </li>))}</ul>
      </Card>

      {vendors.length === 0 ? <Card><Empty>No vendors yet. Add your first vendor below.</Empty></Card> : vendors.map((v) => (
        <Card key={v.id} title={<span className={v.isActive ? '' : 'text-slate-400 line-through'}>{v.name}</span>}
          action={<form action={setVendorActiveAction}><input type="hidden" name="vendorId" value={v.id} /><input type="hidden" name="active" value={v.isActive ? '0' : '1'} /><button className="text-xs underline">{v.isActive ? 'Deactivate vendor' : 'Reactivate vendor'}</button></form>}>
          <p className="mb-2 text-xs text-slate-500">{[v.contactName, v.email, v.phone].filter(Boolean).join(' · ') || 'No contact details'}{v.notes ? ` · ${v.notes}` : ''}</p>
          <table className="mb-3 w-full text-sm">
            <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1">Service</th><th>Standard days</th><th>Fast-track days</th><th>Notes</th><th /></tr></thead>
            <tbody>{v.services.length === 0 ? <tr><td colSpan={5} className="py-2 text-slate-500">No services yet.</td></tr> : v.services.map((s) => (
              <tr key={s.id} className={`border-b border-slate-100 ${s.isActive ? '' : 'text-slate-400'}`}>
                <td className="py-1.5">{VENDOR_SERVICE_LABEL[s.service as VendorService] ?? s.service}</td>
                <td className="tabular-nums">{s.standardDays}</td><td className="tabular-nums">{s.fastDays}</td><td className="text-xs">{s.notes}</td>
                <td className="text-right"><form action={setVendorServiceActiveAction}><input type="hidden" name="vendorServiceId" value={s.id} /><input type="hidden" name="active" value={s.isActive ? '0' : '1'} /><button className="text-xs underline">{s.isActive ? 'Deactivate' : 'Reactivate'}</button></form></td>
              </tr>))}</tbody>
          </table>
          <form action={saveVendorServiceAction} className="grid items-end gap-2 sm:grid-cols-6">
            <input type="hidden" name="vendorId" value={v.id} />
            <div className="sm:col-span-2"><label className={label} htmlFor={`svc-${v.id}`}>Service</label>
              <select id={`svc-${v.id}`} name="service" className={input}>{VENDOR_SERVICES.map((s) => <option key={s} value={s}>{VENDOR_SERVICE_LABEL[s]}</option>)}</select></div>
            <div><label className={label} htmlFor={`std-${v.id}`}>Standard days</label><input id={`std-${v.id}`} name="standardDays" type="number" min={0} required className={input} /></div>
            <div><label className={label} htmlFor={`fast-${v.id}`}>Fast-track days</label><input id={`fast-${v.id}`} name="fastDays" type="number" min={0} required className={input} /></div>
            <div><label className={label} htmlFor={`note-${v.id}`}>Notes</label><input id={`note-${v.id}`} name="notes" placeholder="e.g. expedite fee" className={input} /></div>
            <button className={btnGhost}>Add or update service</button>
          </form>
        </Card>
      ))}

      <Card title="Add a vendor">
        <form action={createVendorAction} className="grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="v-name">Vendor name</label><input id="v-name" name="name" required className={input} /></div>
          <div><label className={label} htmlFor="v-contact">Contact person</label><input id="v-contact" name="contactName" className={input} /></div>
          <div><label className={label} htmlFor="v-email">Email</label><input id="v-email" name="email" type="email" className={input} /></div>
          <div><label className={label} htmlFor="v-phone">Phone</label><input id="v-phone" name="phone" className={input} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="v-notes">Notes</label><input id="v-notes" name="notes" placeholder="Framework agreement, accreditation, license number…" className={input} /></div>
          <div><button className={btn}>Add vendor</button></div>
        </form>
      </Card>
    </div>
  );
}
