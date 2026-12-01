/**
 * Cross-Tenant Row Level Security (RLS) Verification Script
 *
 * Tests Gym A vs Gym B isolation using ONLY the public publishable key (no service-role key).
 * Requires supabase/migrations/001_initial_schema.sql to be applied on the target Supabase project,
 * and either existing test users via env vars OR auto-confirm enabled in Supabase Auth.
 *
 * Usage:
 *   node --env-file=.env.local tests/rls_isolation_test.mjs
 */

import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL?.trim();
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.');
  process.exit(1);
}

function makeClient() {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function ensureGymUser(label, email, password, gymName, phone) {
  const client = makeClient();
  let signInRes = await client.auth.signInWithPassword({ email, password });

  if (signInRes.error || !signInRes.data.session) {
    const signUpRes = await client.auth.signUp({
      email,
      password,
      options: { data: { full_name: `${label} Owner` } },
    });
    if (signUpRes.error) {
      throw new Error(`${label} signUp failed: ${signUpRes.error.message}`);
    }
    if (!signUpRes.data.session) {
      throw new Error(
        `${label} created but requires email confirmation. Either confirm the test user or provide confirmed credentials via TEST_GYM_A_EMAIL / TEST_GYM_B_EMAIL.`,
      );
    }
  }

  const { data: profile } = await client
    .from('user_profiles')
    .select('gym_id')
    .maybeSingle();

  let gymId = profile?.gym_id;
  if (!gymId) {
    const { data: createdGymId, error: rpcErr } = await client.rpc('create_gym_workspace', {
      p_gym_name: gymName,
      p_city: 'Bengaluru',
      p_phone: phone,
      p_owner_name: `${label} Owner`,
      p_seed_starter_plans: true,
    });
    if (rpcErr) {
      throw new Error(`${label} workspace creation failed: ${rpcErr.message}`);
    }
    gymId = createdGymId;
  }

  return { client, gymId };
}

async function main() {
  const probe = makeClient();
  const { error: schemaErr } = await probe.from('gyms').select('id').limit(1);
  if (schemaErr && schemaErr.code === 'PGRST205') {
    console.error(
      'BLOCKED: public.gyms does not exist yet. Apply supabase/migrations/001_initial_schema.sql in Supabase SQL Editor first.',
    );
    process.exit(2);
  }

  const runId = Date.now();
  const emailA = process.env.TEST_GYM_A_EMAIL ?? `rls_gym_a_${runId}@example.com`;
  const passA = process.env.TEST_GYM_A_PASSWORD ?? 'TestPass#1234';
  const emailB = process.env.TEST_GYM_B_EMAIL ?? `rls_gym_b_${runId}@example.com`;
  const passB = process.env.TEST_GYM_B_PASSWORD ?? 'TestPass#1234';

  const gymA = await ensureGymUser('Gym A', emailA, passA, 'Alpha Fitness Test', '9800000001');
  const gymB = await ensureGymUser('Gym B', emailB, passB, 'Beta Barbell Test', '9800000002');

  assert.notEqual(gymA.gymId, gymB.gymId, 'Gym A and Gym B must have distinct gym_ids');

  // 1. Gym A creates a member & payment in its own tenant
  const { data: memberA, error: createErr } = await gymA.client
    .from('members')
    .insert({
      gym_id: gymA.gymId,
      member_code: 'AUTO',
      full_name: 'Tenant A Member',
      phone: `98${String(runId).slice(-8)}`,
      status: 'active',
    })
    .select('*')
    .single();
  assert.equal(createErr, null, `Gym A member create failed: ${createErr?.message}`);
  assert.equal(memberA.gym_id, gymA.gymId);

  const { data: payA, error: payErr } = await gymA.client
    .from('payments')
    .insert({
      gym_id: gymA.gymId,
      member_id: memberA.id,
      receipt_number: 'AUTO',
      entry_type: 'payment',
      amount_paise: 150000,
      payment_date: '2026-12-01',
      method: 'upi',
      reference: 'RLS-TEST',
      notes: 'Isolation test',
    })
    .select('*')
    .single();
  assert.equal(payErr, null, `Gym A payment create failed: ${payErr?.message}`);

  // 2. Gym B attempts to READ Gym A's gym, members, and payments
  const { data: bSeesMembers } = await gymB.client
    .from('members')
    .select('id')
    .eq('id', memberA.id);
  assert.equal(bSeesMembers?.length ?? 0, 0, 'Gym B must NOT read Gym A members');

  const { data: bSeesPayments } = await gymB.client
    .from('payments')
    .select('id')
    .eq('id', payA.id);
  assert.equal(bSeesPayments?.length ?? 0, 0, 'Gym B must NOT read Gym A payments');

  // 3. Gym B attempts to INSERT a member claiming Gym A's gym_id
  const { error: spoofErr } = await gymB.client.from('members').insert({
    gym_id: gymA.gymId,
    member_code: 'SPOOF-1',
    full_name: 'Spoofed Member',
    phone: '9700000099',
    status: 'active',
  });
  assert.ok(spoofErr, 'Gym B inserting with Gym A gym_id must be rejected by RLS');

  // 4. Gym B attempts to UPDATE Gym A's member
  const { data: bUpdated } = await gymB.client
    .from('members')
    .update({ full_name: 'Tampered' })
    .eq('id', memberA.id)
    .select('id');
  assert.equal(bUpdated?.length ?? 0, 0, 'Gym B must NOT update Gym A member');

  // 5. Financial immutability: Gym A itself cannot UPDATE or DELETE a payment row
  const { error: updatePayErr } = await gymA.client
    .from('payments')
    .update({ amount_paise: 100 })
    .eq('id', payA.id);
  assert.ok(updatePayErr, 'Payments must reject UPDATE mutations');

  const { error: deletePayErr } = await gymA.client
    .from('payments')
    .delete()
    .eq('id', payA.id);
  assert.ok(deletePayErr, 'Payments must reject DELETE mutations');

  // 6. Unauthenticated anon client cannot read any tenant records
  const anon = makeClient();
  const { data: anonMembers } = await anon.from('members').select('id').limit(5);
  assert.equal(anonMembers?.length ?? 0, 0, 'Anonymous requests must read 0 member rows');

  console.log('PASS: All cross-tenant isolation and payment immutability checks succeeded.');
}

main().catch((err) => {
  console.error('FAIL:', err.message);
  process.exit(1);
});
