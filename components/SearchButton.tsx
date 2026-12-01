'use client';
export default function SearchButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event('rh:palette'))}
      className="flex w-full max-w-md items-center justify-between rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-500 hover:border-slate-400"
    >
      <span>Search everything…</span>
      <kbd className="rounded border border-slate-200 px-1.5 text-xs">Ctrl K</kbd>
    </button>
  );
}
