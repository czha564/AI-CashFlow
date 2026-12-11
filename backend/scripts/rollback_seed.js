/**
 * Roll back a previous seed run using a manifest JSON created by seed_leasing_broker.js.
 *
 * Usage (PowerShell):
 *   cd backend
 *   $env:SUPABASE_URL="..."
 *   $env:SUPABASE_ANON_KEY="..."
 *   $env:SUPABASE_SERVICE_ROLE_KEY="..."
 *   $env:SEED_MANIFEST="scripts/manifests/leasing_broker_seed_xxxxxx_YYYYMMDD_HHmmss.json"
 *   npm run rollback:seed
 *
 * Options:
 *   SEED_DELETE_ORG=true  # delete the organization even if it was reused by name
 */

const fs = require('fs');
const path = require('path');
const { supabaseAdmin } = require('../config/supabase');

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

function assertJwtLikeKey(name) {
  const v = process.env[name];
  if (!v) return;
  // Supabase keys are JWT-like strings with 3 dot-separated parts.
  const parts = String(v).split('.');
  if (parts.length !== 3) {
    throw new Error(
      `Invalid API key format for ${name}. Expected a full JWT-like key with 3 parts separated by '.' (e.g. "eyJ... . eyJ... . ..."). ` +
        `Do NOT paste only the middle payload part. Please copy the full key from Supabase Dashboard -> Project Settings -> API.`
    );
  }
}

function readJson(p) {
  const raw = fs.readFileSync(p, 'utf8');
  return JSON.parse(raw);
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < (arr || []).length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function deleteByIds(table, ids) {
  const safe = Array.from(new Set((ids || []).filter(Boolean)));
  if (!safe.length) return 0;
  let total = 0;
  for (const part of chunk(safe, 100)) {
    const { error, count } = await supabaseAdmin
      .from(table)
      .delete({ count: 'exact' })
      .in('id', part);
    if (error) throw error;
    total += Number(count || 0) || 0;
  }
  return total;
}

async function main() {
  requireEnv('SUPABASE_URL');
  requireEnv('SUPABASE_ANON_KEY');
  requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  assertJwtLikeKey('SUPABASE_SERVICE_ROLE_KEY');

  const manifestPath = requireEnv('SEED_MANIFEST');
  const abs = path.isAbsolute(manifestPath) ? manifestPath : path.join(process.cwd(), manifestPath);
  if (!fs.existsSync(abs)) throw new Error(`Manifest file not found: ${abs}`);

  const manifest = readJson(abs);
  const userId = manifest?.user?.id;
  const orgId = manifest?.org?.id;
  const shouldDeleteOrg = String(process.env.SEED_DELETE_ORG || '').toLowerCase() === 'true';

  const paymentTermIds = (manifest?.payment_terms || []).map((t) => t?.id).filter(Boolean);
  const contractIds = (manifest?.contracts || []).map((c) => c?.id).filter(Boolean);
  const projectIds = (manifest?.projects || []).map((p) => p?.id).filter(Boolean);
  const customerIds = (manifest?.customers || []).map((c) => c?.id).filter(Boolean);

  console.log(`[rollback] manifest: ${abs}`);
  console.log(`[rollback] tag=${manifest?.tag || 'n/a'} orgId=${orgId || 'n/a'} userId=${userId || 'n/a'}`);

  console.log('[rollback] deleting payment_terms...');
  console.log(`[rollback] payment_terms deleted: ${await deleteByIds('payment_terms', paymentTermIds)}`);

  console.log('[rollback] deleting contracts...');
  console.log(`[rollback] contracts deleted: ${await deleteByIds('contracts', contractIds)}`);

  console.log('[rollback] deleting projects...');
  console.log(`[rollback] projects deleted: ${await deleteByIds('projects', projectIds)}`);

  console.log('[rollback] deleting customers...');
  console.log(`[rollback] customers deleted: ${await deleteByIds('customers', customerIds)}`);

  if (userId) {
    console.log('[rollback] deleting public.users profile...');
    console.log(`[rollback] public.users deleted: ${await deleteByIds('users', [userId])}`);

    console.log('[rollback] deleting auth user...');
    const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (authErr) throw authErr;
    console.log('[rollback] auth user deleted: 1');
  }

  if (orgId && (shouldDeleteOrg || manifest?.org?.created)) {
    console.log('[rollback] deleting organization...');
    console.log(`[rollback] organizations deleted: ${await deleteByIds('organizations', [orgId])}`);
  } else {
    console.log('[rollback] organization not deleted (reused or not requested).');
  }

  console.log('\n[rollback] DONE.');
}

main().catch((err) => {
  console.error('\n[rollback] FAILED:', err?.message || err);
  if (err?.details) console.error('[rollback] details:', err.details);
  process.exit(1);
});

