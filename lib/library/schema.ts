// Requirements library: the reusable "puzzle board" every engagement is laid against.
// One entry per requirement. Authored once in seed/library/*.json, reviewed by the team,
// then imported as the framework's templates. Clients never see this.
import { z } from 'zod';

/** Who on our side does the work for this piece. */
export const OUR_ROLES = ['DRAFT', 'CONFIGURE', 'COORDINATE', 'VERIFY'] as const;
/** Where the requirement comes from: the KSIA source index, or added by us because a certificate needs it. */
export const ORIGINS = ['SOURCE', 'ADDED'] as const;
/** Who produces the piece: our team, a contracted vendor, or the client itself (e.g. HR records). */
export const PERFORMERS = ['US', 'VENDOR', 'CLIENT'] as const;
/** Services we buy from contracted vendors. Each vendor entry in the library names one. */
export const VENDOR_SERVICES = ['INTERNAL_AUDIT', 'ISO27001_CB', 'ISO22301', 'VAPT', 'MSSP', 'FIRE_SAFETY', 'INDEPENDENT_AUDIT'] as const;
export type VendorService = (typeof VENDOR_SERVICES)[number];
export const VENDOR_SERVICE_LABEL: Record<VendorService, string> = {
  INTERNAL_AUDIT: 'ISMS internal audit',
  ISO27001_CB: 'ISO/IEC 27001 certification body',
  ISO22301: 'ISO 22301 certification / BCM assessment',
  VAPT: 'Penetration testing (VAPT)',
  MSSP: 'Managed SOC / SIEM (MSSP)',
  FIRE_SAFETY: 'Fire suppression certification',
  INDEPENDENT_AUDIT: 'Independent cybersecurity audit',
};
export const ENTRY_KINDS = ['DOCUMENT', 'CERTIFICATE', 'TECH_EVIDENCE'] as const;

export const evidenceSpec = z.object({
  name: z.string().min(3),
  format: z.string().min(2),            // e.g. "Signed PDF", "Screenshot (PNG)", "XLSX register"
  freshness: z.string().optional(),     // e.g. "Dated within the last 12 months"
  signedBy: z.string().optional(),      // e.g. "CEO"
});

export const libraryEntry = z.object({
  ref: z.string().regex(/^(DOC|CERT|TECH|SUP)-\d{2}$/),
  origin: z.enum(ORIGINS),
  kind: z.enum(ENTRY_KINDS),
  domain: z.number().int().min(0).max(21),           // 0 = cross-domain (certificates / support items)
  questionRef: z.string().optional(),
  title: z.string().min(3),
  sourceRequirement: z.string().min(3),              // what the source literally asks for (or why we added it)
  intent: z.string().min(10),                        // what the auditor is really testing
  acceptance: z.array(z.string().min(8)).min(2),     // testable pass criteria: all must be true
  evidence: z.array(evidenceSpec).min(1),
  rejectIf: z.array(z.string().min(5)).min(1),       // common reasons an auditor rejects it
  dependsOn: z.array(z.string()).default([]),
  clientOwner: z.string().min(2),
  ourRole: z.enum(OUR_ROLES),
  performedBy: z.enum(PERFORMERS),
  vendorType: z.string().optional(),                 // human description of the vendor needed
  vendorService: z.enum(VENDOR_SERVICES).optional(), // required when performedBy is VENDOR; links to vendor setup
  effortDays: z.number().min(0),                     // our hands-on working days
  waitDays: z.number().min(0),                       // client approvals, signatures, meetings
  vendorDays: z.number().min(0),                     // third-party elapsed time (booking, testing, issuing)
  operatingDays: z.number().min(0),                  // records must accumulate this long before it counts
  aiChecks: z.array(z.string().min(5)).min(1),       // what the AI reviewer verifies in an uploaded file
  /** VIP fast-track values: pre-contracted vendors with expedite SLAs, 48-hour client sign-off, compressed operating periods. */
  fast: z.object({ waitDays: z.number().min(0), vendorDays: z.number().min(0), operatingDays: z.number().min(0) }).partial().optional(),
  notes: z.string().optional(),
}).refine((e) => e.performedBy !== 'VENDOR' || Boolean(e.vendorType && e.vendorService), { message: 'vendorType and vendorService are required when performedBy is VENDOR', path: ['vendorService'] });

/** Calendar days from start to done for one piece, once its prerequisites are done. */
export type Track = 'STANDARD' | 'FAST';
type Timed = { effortDays: number; waitDays: number; vendorDays: number; operatingDays: number; fast?: Partial<Record<'waitDays' | 'vendorDays' | 'operatingDays', number>> };
export function timing(e: Timed, track: Track = 'STANDARD') {
  const f = track === 'FAST' ? e.fast ?? {} : {};
  return { effortDays: e.effortDays, waitDays: f.waitDays ?? e.waitDays, vendorDays: f.vendorDays ?? e.vendorDays, operatingDays: f.operatingDays ?? e.operatingDays };
}
export const elapsedDays = (e: Timed, track: Track = 'STANDARD') => {
  const t = timing(e, track);
  return t.effortDays + t.waitDays + t.operatingDays + t.vendorDays;
};

export const library = z.object({
  framework: z.string(),
  version: z.string(),
  status: z.enum(['DRAFT', 'APPROVED']),
  entries: z.array(libraryEntry),
});

export type LibraryEntry = z.infer<typeof libraryEntry>;
export type Library = z.infer<typeof library>;
