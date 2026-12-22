// Supabase Edge Function: send-receipt-email
// Requires secrets in Supabase Dashboard -> Edge Functions -> Secrets:
//   RESEND_API_KEY      (e.g. re_...)
//   RECEIPT_FROM_EMAIL  (e.g. "GYM OS Receipts <receipts@yourdomain.com>")
//   ALLOWED_ORIGIN      (optional, defaults to https://thegymsaas.vercel.app)
//
// Hardened:
// - Restricts CORS origin (no wildcard '*')
// - Verifies recipient email belongs to a real member in the caller's own gym
// - Never trusts caller-supplied HTML (renders escaped plain-text template server-side)

import { createClient } from 'jsr:@supabase/supabase-js@2';

const DEFAULT_ALLOWED_ORIGIN = 'https://thegymsaas.vercel.app';
const MAX_ATTACHMENT_BASE64_LENGTH = 7_000_000; // ~5 MB binary PDF
const MAX_SUBJECT_LENGTH = 160;
const MAX_TEXT_LENGTH = 8_000;

function getCorsHeaders(req: Request): Record<string, string> {
  const configured = Deno.env.get('ALLOWED_ORIGIN')?.trim() || DEFAULT_ALLOWED_ORIGIN;
  const reqOrigin = req.headers.get('Origin')?.trim() || '';
  const allowedList = configured.split(',').map((o) => o.trim()).filter(Boolean);
  const allowOrigin =
    reqOrigin && (allowedList.includes(reqOrigin) || reqOrigin === 'http://localhost:5173')
      ? reqOrigin
      : allowedList[0] || DEFAULT_ALLOWED_ORIGIN;

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildSafeReceiptHtml(gymName: string, bodyText: string): string {
  const escapedGym = escapeHtml(gymName || 'GYM OS');
  const escapedBody = escapeHtml(bodyText).replace(/\r?\n/g, '<br />');
  return [
    '<!doctype html><html><body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a;background:#f8fafc;padding:24px;">',
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">',
    `<h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">${escapedGym}</h2>`,
    `<p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">${escapedBody}</p>`,
    '</div></body></html>',
  ].join('');
}

function jsonResponse(req: Request, body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  const resendKey = Deno.env.get('RESEND_API_KEY')?.trim();
  const fromEmail = Deno.env.get('RECEIPT_FROM_EMAIL')?.trim();
  if (!resendKey || !fromEmail) {
    return jsonResponse(
      req,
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
    return jsonResponse(req, { error: 'Missing authorization header' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const sb = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userErr } = await sb.auth.getUser();
  if (userErr || !userData.user) {
    return jsonResponse(req, { error: 'Unauthorized' }, 401);
  }

  const { data: profile } = await sb
    .from('user_profiles')
    .select('gym_id, role, active')
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();

  if (!profile || !profile.active || !['owner', 'manager', 'receptionist'].includes(profile.role)) {
    return jsonResponse(
      req,
      { error: 'Forbidden: Only active gym owners, managers, or receptionists can send member emails.' },
      403,
    );
  }

  let payload: {
    to?: string;
    memberId?: string;
    subject?: string;
    text?: string;
    pdfBase64?: string;
    pdfFilename?: string;
  };
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(req, { error: 'Invalid JSON request body' }, 400);
  }

  const requestedTo = String(payload.to ?? '').trim().toLowerCase();
  const memberId = String(payload.memberId ?? '').trim();
  const subject = String(payload.subject ?? '').trim().slice(0, MAX_SUBJECT_LENGTH);
  const text = String(payload.text ?? '').trim().slice(0, MAX_TEXT_LENGTH);
  const pdfBase64 = typeof payload.pdfBase64 === 'string' ? payload.pdfBase64.trim() : '';
  const rawFilename = typeof payload.pdfFilename === 'string' ? payload.pdfFilename.trim() : '';

  if (!subject || !text) {
    return jsonResponse(req, { error: 'Email subject and plain text content are required.' }, 400);
  }
  if (pdfBase64 && pdfBase64.length > MAX_ATTACHMENT_BASE64_LENGTH) {
    return jsonResponse(req, { error: 'PDF attachment exceeds 5 MB limit.' }, 400);
  }

  // Validate recipient strictly against a real member inside the caller's own gym workspace
  let memberQuery = sb
    .from('members')
    .select('id, email')
    .eq('gym_id', profile.gym_id);

  if (memberId) {
    memberQuery = memberQuery.eq('id', memberId);
  } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedTo)) {
    memberQuery = memberQuery.ilike('email', requestedTo);
  } else {
    return jsonResponse(req, { error: 'A valid member recipient is required.' }, 400);
  }

  const { data: member } = await memberQuery.maybeSingle();
  const verifiedTo = String(member?.email ?? '').trim().toLowerCase();
  if (!verifiedTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(verifiedTo)) {
    return jsonResponse(
      req,
      { error: 'Recipient does not match any member email in your gym workspace.' },
      403,
    );
  }

  const { data: gym } = await sb
    .from('gyms')
    .select('name')
    .eq('id', profile.gym_id)
    .maybeSingle();

  const safeFilename = (rawFilename || 'Receipt.pdf').replace(/[^a-zA-Z0-9._-]+/g, '-');
  const finalFilename = safeFilename.toLowerCase().endsWith('.pdf')
    ? safeFilename
    : `${safeFilename}.pdf`;

  const emailBody: Record<string, unknown> = {
    from: fromEmail,
    to: [verifiedTo],
    subject,
    text,
    html: buildSafeReceiptHtml(String(gym?.name ?? 'GYM OS'), text),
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
    return jsonResponse(req, { error: `Email delivery failed: ${errText.slice(0, 240)}` }, 502);
  }

  const result = await resendResp.json().catch(() => ({}));
  return jsonResponse(req, { sent: true, id: result?.id ?? null }, 200);
});
