import { NextResponse, type NextRequest } from 'next/server';

/** Cheap gate: no session cookie means no access. Real validation happens in requireAdmin(). */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const open = pathname === '/login' || pathname.startsWith('/login/') || pathname === '/api/health';
  if (open || req.cookies.has('rh_session')) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
