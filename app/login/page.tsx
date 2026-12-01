import { requestCodeAction } from './actions';
import { btn, input, label } from '@/components/ui';

export default function Login() {
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="text-2xl font-semibold text-navy">Readiness Hub</h1>
      <p className="mt-1 text-sm text-slate-600">Sign in with a one-time code sent to your email.</p>
      <form action={requestCodeAction} className="mt-6 space-y-3">
        <div>
          <label htmlFor="email" className={label}>Email</label>
          <input id="email" name="email" type="email" required autoFocus autoComplete="email" className={input} />
        </div>
        <button className={`${btn} w-full`}>Send code</button>
      </form>
    </main>
  );
}
