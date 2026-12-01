'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Esc closes the drawer; j / k open the next / previous item. Ignored while typing in a field. */
export default function DrawerKeys({ closeHref, prevHref, nextHref }: { closeHref: string; prevHref?: string; nextHref?: string }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
      if (e.key === 'Escape' && !typing) router.push(closeHref);
      else if (typing || e.metaKey || e.ctrlKey) return;
      else if (e.key === 'j' && nextHref) router.push(nextHref);
      else if (e.key === 'k' && prevHref) router.push(prevHref);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, closeHref, prevHref, nextHref]);
  return null;
}
