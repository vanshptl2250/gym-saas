import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

function sanitizeSegment(raw: string | null, maxLen: number): string {
  return (raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const url = new URL(req.url);
  const gymSlug = sanitizeSegment(url.searchParams.get('gym'), 80).toLowerCase();
  const memberCode = sanitizeSegment(url.searchParams.get('member'), 40);
  const receiptNumber = sanitizeSegment(url.searchParams.get('invoice'), 60);

  if (!gymSlug || !memberCode || !receiptNumber) {
    return new Response('Invalid receipt link.', { status: 400 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response('Receipt service not configured.', { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: row, error: rowErr } = await admin
    .from('receipt_share_links')
    .select('storage_path, receipt_number')
    .eq('gym_slug', gymSlug)
    .eq('member_code', memberCode)
    .ilike('receipt_number', receiptNumber)
    .maybeSingle();

  if (rowErr || !row?.storage_path) {
    return new Response('Receipt not found.', { status: 404 });
  }

  const { data: pdfBlob, error: dlErr } = await admin.storage
    .from('receipt-pdfs')
    .download(row.storage_path);

  if (dlErr || !pdfBlob) {
    return new Response('Receipt PDF unavailable.', { status: 404 });
  }

  const safeFilename = String(row.receipt_number || receiptNumber).replace(/[^a-zA-Z0-9_-]/g, '-');
  const bytes = await pdfBlob.arrayBuffer();

  return new Response(req.method === 'HEAD' ? null : bytes, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="Receipt-${safeFilename}.pdf"`,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
