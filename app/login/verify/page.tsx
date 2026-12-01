import { verifyCodeAction } from '../actions';
import { btn, input, label } from '@/components/ui';

export default async function Verify({ searchParams }: { searchParams: Promise<{ email?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="text-2xl font-semibold text-navy">Enter your code</h1>
      <p className="mt-1 text-sm text-slate-600">If {sp.email ?? 'that email'} is registered, a 6-digit code was sent. It expires in 10 minutes.</p>
      {sp.error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">That code is not valid. Check it or request a new one.</p>}
      <form action={verifyCodeAction} className="mt-6 space-y-3">
        <input type="hidden" name="email" value={sp.email ?? ''} />
        <div>
          <label htmlFor="code" className={label}>6-digit code</label>
          <input id="code" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus autoComplete="one-time-code" className={`${input} tracking-widest`} />
        </div>
        <button className={`${btn} w-full`}>Sign in</button>
      </form>
      <a href="/login" className="mt-4 block text-sm text-slate-600 underline">Use a different email</a>
    </main>
  );
}
