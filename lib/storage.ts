import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getEnv } from '@/lib/env';

/** Netlify Blobs store (preview hosting only; production on Oracle uses S3-compatible Object Storage). */
async function blobs() {
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name: 'evidence', consistency: 'strong' });
}

export type Download = { kind: 'redirect'; url: string } | { kind: 'bytes'; data: Buffer };

let s3: S3Client | undefined;
function client(): S3Client {
  const env = getEnv();
  return (s3 ??= new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
  }));
}

function localPath(key: string): string {
  const root = path.resolve(getEnv().LOCAL_STORAGE_DIR);
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new Error('Invalid storage key');
  return full;
}

export async function putObject(key: string, body: Buffer, mime: string): Promise<void> {
  const env = getEnv();
  if (env.STORAGE_DRIVER === 'local') {
    const p = localPath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body);
    return;
  }
  if (env.STORAGE_DRIVER === 'netlify') {
    await (await blobs()).set(key, new Uint8Array(body).buffer as ArrayBuffer, { metadata: { mime } });
    return;
  }
  await client().send(new PutObjectCommand({ Bucket: env.S3_BUCKET_EVIDENCE, Key: key, Body: body, ContentType: mime }));
}

/** Presigned URL (5 minutes) for S3; raw bytes for the local dev driver. Callers must check the session first. */
export async function getDownload(key: string, fileName: string, mime: string): Promise<Download> {
  const env = getEnv();
  if (env.STORAGE_DRIVER === 'local') return { kind: 'bytes', data: await readFile(localPath(key)) };
  if (env.STORAGE_DRIVER === 'netlify') return { kind: 'bytes', data: await getObjectBytes(key) };
  const url = await getSignedUrl(
    client(),
    new GetObjectCommand({
      Bucket: env.S3_BUCKET_EVIDENCE,
      Key: key,
      ResponseContentType: mime,
      ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    }),
    { expiresIn: 300 },
  );
  return { kind: 'redirect', url };
}

/** Reads an object's bytes (server-side only, e.g. for the AI evidence reviewer). Never log the result. */
export async function getObjectBytes(key: string): Promise<Buffer> {
  const env = getEnv();
  if (env.STORAGE_DRIVER === 'local') return readFile(localPath(key));
  if (env.STORAGE_DRIVER === 'netlify') {
    const data = await (await blobs()).get(key, { type: 'arrayBuffer' });
    if (!data) throw new Error('Object not found');
    return Buffer.from(data);
  }
  const res = await client().send(new GetObjectCommand({ Bucket: env.S3_BUCKET_EVIDENCE, Key: key }));
  return Buffer.from(await res.Body!.transformToByteArray());
}
