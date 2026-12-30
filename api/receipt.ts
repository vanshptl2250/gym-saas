const DEFAULT_SUPABASE_URL = 'https://vpsqkqvkdofllkjdyzxv.supabase.co';

function sanitizeSegment(raw: string | string[] | undefined, maxLen: number): string {
  const val = Array.isArray(raw) ? raw[0] : raw;
  return (val ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
}

export default async function handler(
  req: {
    method?: string;
    query?: Record<string, string | string[] | undefined>;
  },
  res: {
    status: (code: number) => { send: (body: Buffer | string) => void };
    setHeader: (name: string, value: string) => void;
  },
) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(405).send('Method Not Allowed');
    return;
  }

  const gymSlug = sanitizeSegment(req.query?.gym, 80).toLowerCase();
  const memberCode = sanitizeSegment(req.query?.member, 40);
  const receiptNumber = sanitizeSegment(req.query?.invoice, 60);

  if (!gymSlug || !memberCode || !receiptNumber) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(400).send('Invalid receipt link.');
    return;
  }

  const baseUrl = (process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const fnUrl =
    `${baseUrl}/functions/v1/get-receipt-pdf` +
    `?gym=${encodeURIComponent(gymSlug)}` +
    `&member=${encodeURIComponent(memberCode)}` +
    `&invoice=${encodeURIComponent(receiptNumber)}`;

  try {
    const upstream = await fetch(fnUrl, { method: req.method || 'GET' });
    if (!upstream.ok) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(upstream.status).send(upstream.status === 404 ? 'Receipt not found.' : 'Unable to load receipt.');
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/pdf';
    const disposition =
      upstream.headers.get('content-disposition') ||
      `inline; filename="Receipt-${receiptNumber}.pdf"`;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', disposition);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'HEAD') {
      res.status(200).send('');
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.status(200).send(buf);
  } catch {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(502).send('Unable to fetch receipt right now.');
  }
}
