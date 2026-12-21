import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function getUpstreamBaseUrl(): string {
  return (
    process.env.BACKEND_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    'http://localhost:3000/api/v1'
  ).replace(/\/+$/, '');
}

const ALLOWED_PREFIXES = ['auth', 'admin', 'users', 'notifications', 'health'];

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const segments = (path || []).filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((s) => s === '.' || s === '..' || s.includes('\\')) ||
    !ALLOWED_PREFIXES.includes(segments[0])
  ) {
    return NextResponse.json(
      { success: false, statusCode: 400, message: 'Invalid API proxy path' },
      { status: 400 },
    );
  }

  const upstreamBase = getUpstreamBaseUrl();
  const safePath = segments.map((s) => encodeURIComponent(s)).join('/');
  const search = req.nextUrl.search || '';
  const targetUrl = `${upstreamBase}/${safePath}${search}`;

  const headers = new Headers();
  const auth = req.headers.get('authorization');
  if (auth) headers.set('authorization', auth);
  const contentType = req.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const accept = req.headers.get('accept');
  if (accept) headers.set('accept', accept);
  const xff = req.headers.get('x-forwarded-for');
  if (xff) headers.set('x-forwarded-for', xff);

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstreamRes = await fetch(targetUrl, {
      method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      cache: 'no-store',
    });

    const responseHeaders = new Headers();
    const resContentType = upstreamRes.headers.get('content-type');
    if (resContentType) responseHeaders.set('content-type', resContentType);
    const resDisposition = upstreamRes.headers.get('content-disposition');
    if (resDisposition) responseHeaders.set('content-disposition', resDisposition);
    responseHeaders.set('cache-control', 'no-store');
    responseHeaders.set('referrer-policy', 'no-referrer');

    const payload = await upstreamRes.arrayBuffer();
    return new NextResponse(payload, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach backend API';
    return NextResponse.json(
      {
        success: false,
        statusCode: 502,
        message: `Backend API unreachable (${message}). Please verify the server is running and try again.`,
      },
      { status: 502 },
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PATCH = proxyRequest;
export const PUT = proxyRequest;
export const DELETE = proxyRequest;
