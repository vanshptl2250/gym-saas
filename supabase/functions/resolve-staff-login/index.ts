// Supabase Edge Function: resolve-staff-login
// Rate-limited, audited server-side resolver for multi-gym staff accounts
// sharing the same display email address. Replaces direct anonymous execution
// of public.resolve_staff_auth_email.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const DEFAULT_ALLOWED_ORIGIN = 'https://thegymsaas.vercel.app';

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

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(req, { error: 'Server configuration missing' }, 503);
  }

  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, { error: 'Invalid JSON payload' }, 400);
  }

  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
    return jsonResponse(req, { authEmail: null }, 200);
  }

  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    '';

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const { data, error } = await adminClient.rpc('resolve_staff_auth_email_rate_limited', {
    p_email: email,
    p_password: password,
    p_ip: ip,
  });

  if (error) {
    if (error.message?.toLowerCase().includes('too many failed login attempts')) {
      return jsonResponse(req, { error: error.message }, 429);
    }
    return jsonResponse(req, { authEmail: null }, 200);
  }

  return jsonResponse(
    req,
    { authEmail: typeof data === 'string' && data ? data : null },
    200,
  );
});
