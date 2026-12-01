'use client';
export default function PrintButton() {
  return <button onClick={() => window.print()} className="rounded-md bg-navy px-3 py-1.5 text-sm font-medium text-white">Print / Save as PDF</button>;
}
