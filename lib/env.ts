import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url(),
  SESSION_PEPPER: z.string().min(16),
  OTP_PEPPER: z.string().min(16),
  BOOTSTRAP_ADMIN_EMAIL: z.string().optional(),
  EMAIL_DRIVER: z.enum(['smtp', 'dev']).default('smtp'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().min(1),
  STORAGE_DRIVER: z.enum(['s3', 'local', 'netlify']).default('s3'), // netlify = Netlify Blobs, for the Netlify preview only
  LOCAL_STORAGE_DIR: z.string().default('.dev-storage'),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('me-riyadh-1'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET_EVIDENCE: z.string().default('rh-evidence'),
  S3_BUCKET_BACKUPS: z.string().default('rh-backups'),
  SETTINGS_KEY: z.string().min(32).optional(), // encrypts stored secrets such as the AI API key
}).superRefine((v, ctx) => {
  if (v.EMAIL_DRIVER === 'smtp' && !v.SMTP_HOST) ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'required when EMAIL_DRIVER=smtp' });
  if (v.STORAGE_DRIVER === 's3') {
    for (const k of ['S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
      if (!v[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'required when STORAGE_DRIVER=s3' });
    }
  }
  if (process.env.NODE_ENV === 'production') {
    if (v.EMAIL_DRIVER === 'dev') ctx.addIssue({ code: 'custom', path: ['EMAIL_DRIVER'], message: 'dev driver is not allowed in production' });
    if (v.STORAGE_DRIVER === 'local') ctx.addIssue({ code: 'custom', path: ['STORAGE_DRIVER'], message: 'local driver is not allowed in production' });
  }
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Parsed lazily so `next build` works without secrets. */
export function getEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (source !== process.env) return schema.parse(source);
  return (cached ??= schema.parse(source));
}
