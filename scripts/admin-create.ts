import { getPool } from '@/lib/db';
import { createAdmin } from '@/lib/admins';

// Break-glass: pnpm admin:create you@company.com "Your Name"
async function main() {
  const [email, ...name] = process.argv.slice(2);
  if (!email || !name.length) { console.error('usage: admin:create <email> <name>'); process.exit(2); }
  const r = await createAdmin(null, email, name.join(' '));
  console.log(r.ok ? `created ${email}` : `failed: ${r.error}`);
  await getPool().end();
  process.exit(r.ok ? 0 : 1);
}
main();
