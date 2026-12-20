// Supabase Edge Function: send-receipt-email
// Requires secrets in Supabase Dashboard -> Edge Functions -> Secrets:
//   RESEND_API_KEY      (e.g. re_...)
//   RECEIPT_FROM_EMAIL  (e.g. "GYM OS Receipts <receipts@yourdomain.com>")
//
// Sends payment invoices (with optional PDF attachment) and membership renewal confirmations
// directly to the member's email address without opening a browser draft.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_ATTACHMENT_BASE64_LENGTH = 7_000_000; // ~5 MB binary PDF

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const resendKey = Deno.env.get('RESEND_API_KEY')?.trim();
  const fromEmail = Deno.env.get('RECEIPT_FROM_EMAIL')?.trim();
  if (!resendKey || !fromEmail) {
    return jsonResponse(
      {
        code: 'EMAIL_NOT_CONFIGURED',
        error:
          'Direct email sending is not configured yet. Add RESEND_API_KEY and RECEIPT_FROM_EMAIL in Supabase Edge Function Secrets.',
      },
      503,
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return jsonResponse({ error: 'Missing authorization header' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const sb = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userErr } = await sb.auth.getUser();
  if (userErr || !userData.user) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const { data: profile } = await sb
    .from('user_profiles')
    .select('gym_id, role, active')
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();

  if (!profile || !profile.active || !['owner', 'manager', 'receptionist'].includes(profile.role)) {
    return jsonResponse(
      { error: 'Forbidden: Only active gym owners, managers, or receptionists can send member emails.' },
      403,
    );
  }

  let payload: {
    to?: string;
    subject?: string;
    html?: string;
    text?: string;
    gymName?: string;
    pdfBase64?: string;
    pdfFilename?: string;
  };
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  const to = String(payload.to ?? '').trim().toLowerCase();
  const subject = String(payload.subject ?? '').trim();
  const html = String(payload.html ?? '');
  const text = String(payload.text ?? '');
  const pdfBase64 = typeof payload.pdfBase64 === 'string' ? payload.pdfBase64.trim() : '';
  const rawFilename = typeof payload.pdfFilename === 'string' ? payload.pdfFilename.trim() : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return jsonResponse({ error: 'Invalid recipient email address' }, 400);
  }
  if (!subject || (!html && !text)) {
    return jsonResponse({ error: 'Email subject and content are required' }, 400);
  }
  if (pdfBase64 && pdfBase64.length > MAX_ATTACHMENT_BASE64_LENGTH) {
    return jsonResponse({ error: 'PDF attachment exceeds 5 MB limit.' }, 400);
  }

  const safeFilename = (rawFilename || 'Receipt.pdf').replace(/[^a-zA-Z0-9._-]+/g, '-');
  const finalFilename = safeFilename.toLowerCase().endsWith('.pdf')
    ? safeFilename
    : `${safeFilename}.pdf`;

  const emailBody: Record<string, unknown> = {
    from: fromEmail,
    to: [to],
    subject,
    html: html || undefined,
    text: text || undefined,
  };

  if (pdfBase64) {
    emailBody.attachments = [
      {
        filename: finalFilename,
        content: pdfBase64,
      },
    ];
  }

  const resendResp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(emailBody),
  });

  if (!resendResp.ok) {
    const errText = await resendResp.text().catch(() => 'Email provider rejected request');
    return jsonResponse({ error: `Email delivery failed: ${errText.slice(0, 240)}` }, 502);
  }

  const result = await resendResp.json().catch(() => ({}));
  return jsonResponse({ sent: true, id: result?.id ?? null }, 200);
});
