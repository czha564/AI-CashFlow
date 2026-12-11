/**
 * Seed a NZ leasing broker / property manager scenario into Supabase (realistic version).
 *
 * Design goals (aligned with project features):
 * - Contracts types:
 *   A1) Tenant -> Broker: Rent (AR)
 *   A2) Landlord -> Broker: Management Fee (AR)
 *   B1) Broker -> Landlord: Remittance (AP)
 *   B2) Broker -> Vendors: Service Fees (AP)
 * - Problem contracts (contract-level): AR ~20%, AP ~5%
 * - Past 6 months + future 2 months payment terms
 * - Overdue aging buckets coverage (0-15/16-30/31-45/46-60/61-90/90+), AR heavier
 * - Net flow:
 *   - Month/Quarter/Year should NOT be negative (default)
 *   - This week: inject two big repairs totaling 8,000 to make Week net flow negative, while keeping Month non-negative
 *
 * Notes:
 * - No visible "seed" markers are written into customer/project/contract names.
 * - Rollback is done via manifest (IDs), not via names.
 *
 * Usage (PowerShell):
 *   cd backend
 *   $env:SUPABASE_URL="..."
 *   $env:SUPABASE_ANON_KEY="..."
 *   $env:SUPABASE_SERVICE_ROLE_KEY="..."
 *   $env:SEED_USER_EMAIL="broker.demo+{tag}@example.com"
 *   $env:SEED_USER_PASSWORD="A123456"
 *   npm run seed:leasing-broker
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const dayjs = require('dayjs');
const isoWeek = require('dayjs/plugin/isoWeek');
dayjs.extend(isoWeek);

const { supabaseAdmin } = require('../config/supabase');

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

function money(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function toInt(v, fallback) {
  const n = Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function hash01(seed) {
  const h = crypto.createHash('sha256').update(String(seed)).digest();
  return h[0] / 256;
}

function makeTag() {
  const provided = String(process.env.SEED_TAG || '').trim();
  if (provided) return provided;
  return crypto.randomBytes(3).toString('hex');
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function writeManifest(manifest) {
  const outDir = path.join(__dirname, 'manifests');
  ensureDir(outDir);
  const file = path.join(outDir, `leasing_broker_seed_${manifest.tag}_${dayjs().format('YYYYMMDD_HHmmss')}.json`);
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2), 'utf8');
  return file;
}

async function ensureOrg({ name, baseCashBalance, minSafeBalance, reuseByName }) {
  if (reuseByName) {
    const { data: existing, error: qErr } = await supabaseAdmin
      .from('organizations')
      .select('id, organization_name')
      .eq('organization_name', name)
      .limit(1)
      .maybeSingle();
    if (!qErr && existing?.id) return { ...existing, created: false };
  }

  const { data, error } = await supabaseAdmin
    .from('organizations')
    .insert({
      organization_name: name,
      base_cash_balance: baseCashBalance,
      min_safe_balance: minSafeBalance
    })
    .select('id, organization_name')
    .single();
  if (error) throw error;
  return { ...data, created: true };
}

async function createAuthUser({ email, password }) {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true
  });
  if (error) throw error;
  if (!data?.user?.id) throw new Error('Auth user creation returned empty user');
  return data.user;
}

async function upsertPublicUser({ id, email, username, role, organizationId }) {
  const { data, error } = await supabaseAdmin
    .from('users')
    .upsert(
      {
        id,
        email,
        username,
        role,
        organization_id: organizationId
      },
      { onConflict: 'id' }
    )
    .select('id, email, username, role, organization_id')
    .single();
  if (error) throw error;
  return data;
}

async function ensurePaymentPolicies() {
  const { data: existing, error } = await supabaseAdmin
    .from('payment_policies')
    .select('id, name, policy_type, days_value')
    .limit(50);
  if (!error && Array.isArray(existing) && existing.length > 0) return existing;

  const seed = [
    { name: 'Due on Receipt', policy_type: 'NET_DAYS', days_value: 0 },
    { name: 'Net 7', policy_type: 'NET_DAYS', days_value: 7 },
    { name: 'Net 15', policy_type: 'NET_DAYS', days_value: 15 },
    { name: 'Net 30', policy_type: 'NET_DAYS', days_value: 30 },
    { name: 'Net 60', policy_type: 'NET_DAYS', days_value: 60 }
  ];
  const ins = await supabaseAdmin.from('payment_policies').insert(seed).select('id, name, policy_type, days_value');
  if (!ins.error && Array.isArray(ins.data) && ins.data.length > 0) return ins.data;
  return [];
}

function pickPolicyName(policies, wanted) {
  const byName = new Map((policies || []).map((p) => [String(p.name), p]));
  if (byName.has(wanted)) return wanted;
  return (policies || [])[0]?.name || null;
}

function pickFrom(arr, seed) {
  const a = arr || [];
  if (!a.length) return null;
  const idx = Math.floor(hash01(seed) * a.length);
  return a[clamp(idx, 0, a.length - 1)];
}

async function upsertCustomers({ orgId, tag, cfg }) {
  const landlordCount = clamp(toInt(cfg.landlordCount, 4), 1, 30);
  const tenantCount = clamp(toInt(cfg.tenantCount, 18), 1, 200);

  const vendorCatalog = [
    { key: 'PLUMB', name: 'Auckland Plumbing Co', contact: 'Pia Plumber' },
    { key: 'ELEC', name: 'Spark Electrical Services', contact: 'Ethan Electrician' },
    { key: 'CLEAN', name: 'Sparkle Cleaning Services', contact: 'Clara Cleaner' },
    { key: 'INS', name: 'Property Insurance NZ', contact: 'Irene Underwriter' },
    { key: 'RATES', name: 'Auckland Council Rates', contact: 'Rita Rates' },
    { key: 'UTIL', name: 'Auckland Utilities Co', contact: 'Uma Utilities' },
    { key: 'SAAS', name: 'RentCollect SaaS', contact: 'Sam Support' },
    { key: 'GARDEN', name: 'GreenThumb Gardening', contact: 'Gary Gardener' }
  ];
  const vendorCount = clamp(toInt(cfg.vendorCount, vendorCatalog.length), 3, vendorCatalog.length);

  const rows = [];

  for (let i = 1; i <= landlordCount; i++) {
    const idx = String(i).padStart(2, '0');
    rows.push({
      customer_name: `Landlord ${idx} - Auckland CBD`,
      identity_number: `NZ-LANDLORD-${tag}-${idx}`,
      contact_person: `Owner ${idx}`,
      contact_email: `landlord${idx}@example.com`,
      organization_id: orgId
    });
  }

  for (let i = 1; i <= tenantCount; i++) {
    const idx = String(i).padStart(2, '0');
    rows.push({
      customer_name: `Tenant ${idx} - Auckland CBD`,
      identity_number: `NZ-TENANT-${tag}-${idx}`,
      contact_person: `Tenant ${idx}`,
      contact_email: `tenant${idx}@example.com`,
      organization_id: orgId
    });
  }

  for (let i = 0; i < vendorCount; i++) {
    const v = vendorCatalog[i];
    const idx = String(i + 1).padStart(2, '0');
    rows.push({
      customer_name: v.name,
      identity_number: `NZ-VENDOR-${v.key}-${tag}-${idx}`,
      contact_person: v.contact,
      contact_email: `${v.key.toLowerCase()}${idx}@example.com`,
      organization_id: orgId
    });
  }

  const { data, error } = await supabaseAdmin
    .from('customers')
    .upsert(rows, { onConflict: 'identity_number' })
    .select('id, customer_name, identity_number');
  if (error) throw error;

  const landlords = (data || []).filter((c) => String(c.identity_number).startsWith(`NZ-LANDLORD-${tag}-`));
  const tenants = (data || []).filter((c) => String(c.identity_number).startsWith(`NZ-TENANT-${tag}-`));
  const vendors = (data || []).filter((c) => String(c.identity_number).startsWith('NZ-VENDOR-'));
  landlords.sort((a, b) => String(a.identity_number).localeCompare(String(b.identity_number)));
  tenants.sort((a, b) => String(a.identity_number).localeCompare(String(b.identity_number)));
  vendors.sort((a, b) => String(a.identity_number).localeCompare(String(b.identity_number)));

  return { all: data || [], landlords, tenants, vendors };
}

async function createProjects({ orgId, cfg }) {
  const projectCount = clamp(toInt(cfg.projectCount, 6), 1, 30);

  // Property types as requested (Scheme A)
  const regions = [
    {
      region: 'CBD',
      streets: ['12 Queen St', '88 Albert St', '26 Wellesley St', '2 Shortland St', '19 Hobson St']
    },
    {
      region: 'Grafton',
      streets: ['5 Symonds St', '22 Park Rd', '14 Mountain Rd']
    },
    {
      region: 'Ponsonby',
      streets: ['101 Ponsonby Rd', '18 College Hill', '7 Richmond Rd']
    },
    {
      region: 'Newmarket',
      streets: ['277 Broadway', '45 Khyber Pass Rd', '12 Remuera Rd']
    },
    {
      region: 'Parnell',
      streets: ['60 Parnell Rd', '9 St Georges Bay Rd', '21 The Strand']
    },
    {
      region: 'Mt Eden',
      streets: ['120 Mt Eden Rd', '410 Dominion Rd', '33 Valley Rd']
    }
  ];

  const pickPropertyType = (seed, region) => {
    const r = hash01(seed);
    // CBD: apartments dominate
    const weights =
      region === 'CBD'
        ? [
          { type: 'Apartment', w: 0.80 },
          { type: 'Townhouse', w: 0.15 },
          { type: 'House', w: 0.05 }
        ]
        : [
          { type: 'Apartment', w: 0.45 },
          { type: 'Townhouse', w: 0.30 },
          { type: 'House', w: 0.25 }
        ];
    let acc = 0;
    for (const t of weights) {
      acc += t.w;
      if (r <= acc) return t.type;
    }
    return weights[0].type;
  };

  const pickRentBase = ({ propertyType, region, seed }) => {
    // Requirement: Rent in 1,500–3,000; CBD Apartment noticeably higher than others.
    const r = hash01(seed);
    let min = 1500;
    let max = 3000;

    if (propertyType === 'Apartment' && region === 'CBD') {
      min = 2500;
      max = 3000;
    } else if (propertyType === 'Apartment') {
      min = 1700;
      max = 2450;
    } else if (propertyType === 'Townhouse') {
      min = 1850;
      max = 2650;
    } else if (propertyType === 'House') {
      min = 2150;
      max = 3000;
    }

    // small region adjustment
    const regionAdj =
      region === 'Parnell' ? 1.04 :
        region === 'Newmarket' ? 1.03 :
          region === 'Ponsonby' ? 1.02 :
            region === 'Mt Eden' ? 1.01 :
              region === 'Grafton' ? 0.98 :
                1.0; // CBD baseline handled above

    const raw = min + r * (max - min);
    return money(clamp(raw * regionAdj, 1500, 3000));
  };

  const rows = [];
  const metas = [];
  for (let i = 1; i <= projectCount; i++) {
    const idx = String(i).padStart(2, '0');
    const region = regions[(i - 1) % regions.length];
    const street = region.streets[Math.floor(hash01(`street:${i}:${region.region}`) * region.streets.length)];
    const propertyType = pickPropertyType(`ptype:${i}:${region.region}:${street}`, region.region);
    const rentBase = pickRentBase({ propertyType, region: region.region, seed: `rentbase:${i}:${region.region}:${street}` });
    rows.push({
      project_name: `${propertyType} | ${region.region} | ${street}`,
      organization_id: orgId
    });
    metas.push({ idx, region: region.region, street, propertyType, rentBase });
  }

  const { data, error } = await supabaseAdmin.from('projects').insert(rows).select('id, project_name');
  if (error) throw error;

  const projects = (data || []).map((p, i) => ({ ...p, meta: metas[i] }));
  return projects;
}

async function createContracts({ orgId, cfg, projects, customers }) {
  const unitsPerProject = clamp(toInt(cfg.unitsPerProject, 10), 1, 80);
  const vendorContractsPerProject = clamp(toInt(cfg.vendorContractsPerProject, 5), 1, 10);
  const pastMonths = clamp(toInt(cfg.pastMonths, 6), 2, 12);
  const futureMonths = clamp(toInt(cfg.futureMonths, 2), 1, 6);
  const termMonthsCount = pastMonths + futureMonths + 1;

  const policies = {
    rent: 'Net 7',
    fee: 'Net 15',
    remit: 'Net 7',
    vendor: 'Net 30'
  };

  const contractPayloads = [];
  const metaList = [];
  const yyyymm = dayjs().format('YYYYMM');
  let seq = 0;

  const landlords = customers.landlords || [];
  const tenants = customers.tenants || [];
  const vendors = customers.vendors || [];

  for (const p of projects || []) {
    const projIdx = p.meta?.idx || '00';
    const rentBase = Number(p.meta?.rentBase || 2000);

    for (let u = 1; u <= unitsPerProject; u++) {
      const unit = `Unit ${projIdx}${String(u).padStart(2, '0')}`;
      const tenant = pickFrom(tenants, `tenant:${p.id}:${u}`) || tenants[0];
      const landlord = pickFrom(landlords, `landlord:${p.id}:${u}`) || landlords[0];

      const feePct = 0.08 + hash01(`fee:${p.id}:${u}`) * 0.04; // 8%-12%
      const unitAdj = (hash01(`unitadj:${p.id}:${u}`) - 0.5) * 0.16; // +/-8%
      const rent = money(clamp(rentBase * (1 + unitAdj), 1500, 3000));
      const mgmtFee = money(rent * feePct);
      const remit = money(rent - mgmtFee);

      // A1 Rent (AR)
      seq += 1;
      const rentNo = `LZ-${yyyymm}-P${projIdx}-AR-${String(seq).padStart(4, '0')}`;
      contractPayloads.push({
        contract_number: rentNo,
        title: `Residential Lease – ${unit}`,
        direction: 'RECEIVABLE',
        cashflow_type: 'FIXED',
        total_amount: money(rent * termMonthsCount),
        total_paid: 0,
        customer_id: tenant?.id || null,
        project_id: p.id,
        signed_date: dayjs().subtract(160, 'day').format('YYYY-MM-DD'),
        expiration_date: dayjs().add(330, 'day').format('YYYY-MM-DD'),
        contract_url: null,
        s3_key: null,
        payment_terms_summary: 'Monthly rent payable by tenant.',
        purchase_order_number: null,
        payment_policy_id: null,
        organization_id: orgId,
        status: 'NORMAL',
        update_time: null
      });
      metaList.push({ contract_number: rentNo, kind: 'AR_RENT', amountBase: rent, unit, projIdx, policy: policies.rent });

      // A2 Management Fee (AR)
      seq += 1;
      const feeNo = `LZ-${yyyymm}-P${projIdx}-ARF-${String(seq).padStart(4, '0')}`;
      contractPayloads.push({
        contract_number: feeNo,
        title: `Property Management Fee – ${unit}`,
        direction: 'RECEIVABLE',
        cashflow_type: 'FIXED',
        total_amount: money(mgmtFee * termMonthsCount),
        total_paid: 0,
        customer_id: landlord?.id || null,
        project_id: p.id,
        signed_date: dayjs().subtract(160, 'day').format('YYYY-MM-DD'),
        expiration_date: dayjs().add(330, 'day').format('YYYY-MM-DD'),
        contract_url: null,
        s3_key: null,
        payment_terms_summary: 'Monthly management fee payable by landlord (8%–12% of rent).',
        purchase_order_number: null,
        payment_policy_id: null,
        organization_id: orgId,
        status: 'NORMAL',
        update_time: null
      });
      metaList.push({ contract_number: feeNo, kind: 'AR_FEE', amountBase: mgmtFee, unit, projIdx, policy: policies.fee });

      // B1 Remittance (AP)
      seq += 1;
      const remitNo = `LZ-${yyyymm}-P${projIdx}-AP-${String(seq).padStart(4, '0')}`;
      contractPayloads.push({
        contract_number: remitNo,
        title: `Landlord Remittance – ${unit}`,
        direction: 'PAYABLE',
        cashflow_type: 'FIXED',
        total_amount: money(remit * termMonthsCount),
        total_paid: 0,
        customer_id: landlord?.id || null,
        project_id: p.id,
        signed_date: dayjs().subtract(160, 'day').format('YYYY-MM-DD'),
        expiration_date: dayjs().add(330, 'day').format('YYYY-MM-DD'),
        contract_url: null,
        s3_key: null,
        payment_terms_summary: 'Monthly remittance to landlord after rent collected.',
        purchase_order_number: null,
        payment_policy_id: null,
        organization_id: orgId,
        status: 'NORMAL',
        update_time: null
      });
      metaList.push({ contract_number: remitNo, kind: 'AP_REMIT', amountBase: remit, unit, projIdx, policy: policies.remit });
    }

    // B2 Vendor/Overheads contracts per project
    const vendorKinds = [
      { kind: 'AP_VENDOR_VAR', title: 'Repairs & Maintenance', cashflow_type: 'VARIABLE', base: 550 },
      { kind: 'AP_VENDOR_FIXED', title: 'Utilities & Internet', cashflow_type: 'FIXED', base: 380 },
      { kind: 'AP_VENDOR_FIXED', title: 'Insurance Premium', cashflow_type: 'FIXED', base: 520 },
      { kind: 'AP_VENDOR_FIXED', title: 'Council Rates', cashflow_type: 'FIXED', base: 780 },
      { kind: 'AP_VENDOR_VAR', title: 'Cleaning Services', cashflow_type: 'VARIABLE', base: 240 },
      { kind: 'AP_VENDOR_FIXED', title: 'Software Subscription', cashflow_type: 'FIXED', base: 150 }
    ];

    for (let i = 0; i < Math.min(vendorContractsPerProject, vendorKinds.length); i++) {
      const vk = vendorKinds[i];
      const vendor = pickFrom(vendors, `vendor:${p.id}:${vk.title}`) || vendors[0] || null;
      const amt = money(vk.base * (0.8 + hash01(`vendoramt:${p.id}:${vk.title}`) * 0.9));

      seq += 1;
      const num = `LZ-${yyyymm}-P${projIdx}-VP-${String(seq).padStart(4, '0')}`;
      contractPayloads.push({
        contract_number: num,
        title: `${vk.title} – Portfolio ${projIdx}`,
        direction: 'PAYABLE',
        cashflow_type: vk.cashflow_type,
        total_amount: money(amt * termMonthsCount),
        total_paid: 0,
        customer_id: vendor?.id || null,
        project_id: p.id,
        signed_date: dayjs().subtract(120, 'day').format('YYYY-MM-DD'),
        expiration_date: dayjs().add(330, 'day').format('YYYY-MM-DD'),
        contract_url: null,
        s3_key: null,
        payment_terms_summary: `${vk.title} payable.`,
        purchase_order_number: null,
        payment_policy_id: null,
        organization_id: orgId,
        status: 'NORMAL',
        update_time: null
      });
      metaList.push({ contract_number: num, kind: vk.kind, amountBase: amt, unit: null, projIdx, policy: policies.vendor });
    }
  }

  const { data, error } = await supabaseAdmin
    .from('contracts')
    .insert(contractPayloads)
    .select('id, contract_number, title, direction, project_id, customer_id');
  if (error) throw error;

  const byNumber = new Map((data || []).map((c) => [c.contract_number, c]));
  const contracts = metaList
    .map((m) => {
      const row = byNumber.get(m.contract_number);
      if (!row) return null;
      return { ...row, meta: m };
    })
    .filter(Boolean);

  return contracts;
}

function buildMonthStarts({ pastMonths, futureMonths }) {
  const now = dayjs();
  const arr = [];
  for (let i = pastMonths; i >= 1; i--) arr.push(now.subtract(i, 'month').startOf('month'));
  arr.push(now.startOf('month')); // current month
  for (let i = 1; i <= futureMonths; i++) arr.push(now.add(i, 'month').startOf('month'));
  return arr;
}

function pickAgingBucketDay(tag, contractNumber) {
  // Target bucket distribution (AR heavier; longer buckets less frequent)
  // Days overdue targets: pick representative within each bucket
  const buckets = [
    { name: '0-15', day: 7, w: 0.38 },
    { name: '16-30', day: 22, w: 0.25 },
    { name: '31-45', day: 38, w: 0.16 },
    { name: '46-60', day: 52, w: 0.10 },
    { name: '61-90', day: 75, w: 0.07 },
    { name: '90+', day: 110, w: 0.04 }
  ];
  const r = hash01(`${tag}:${contractNumber}:bucket`);
  let acc = 0;
  for (const b of buckets) {
    acc += b.w;
    if (r <= acc) return b;
  }
  return buckets[0];
}

async function createPaymentTerms({ orgId, tag, contracts, policies, cfg }) {
  const policyNet7 = pickPolicyName(policies, 'Net 7');
  const policyNet15 = pickPolicyName(policies, 'Net 15');
  const policyNet30 = pickPolicyName(policies, 'Net 30');

  const pastMonths = clamp(toInt(cfg.pastMonths, 6), 2, 12);
  const futureMonths = clamp(toInt(cfg.futureMonths, 2), 1, 6);
  const monthStarts = buildMonthStarts({ pastMonths, futureMonths });

  // Contract-level problem ratios
  const arProblemRate = Number(process.env.SEED_AR_PROBLEM_RATE || 0.20);
  const apProblemRate = Number(process.env.SEED_AP_PROBLEM_RATE || 0.05);

  const rows = [];
  const today = dayjs();

  // --- Time realism helpers (avoid all invoices due on the same day) ---
  const policyDays = (name) => {
    const s = String(name || '').toLowerCase();
    if (s.includes('net 7')) return 7;
    if (s.includes('net 15')) return 15;
    if (s.includes('net 30')) return 30;
    return 0;
  };

  const pickFromWeighted = (seed, choices) => {
    const r = hash01(seed);
    let acc = 0;
    for (const c of choices) {
      acc += c.w;
      if (r <= acc) return c.v;
    }
    return choices[0]?.v;
  };

  const clampDay = (d) => {
    const n = Number(d || 1);
    // Keep within 1..28 to avoid month-length issues (Feb, etc.)
    return clamp(Math.round(n), 1, 28);
  };

  const pickDueDayByKind = ({ kind, contractNumber, monthIndex }) => {
    const seed = `${tag}:${contractNumber}:${monthIndex}:dueDay:${kind}`;
    // Weight distributions loosely based on NZ property mgmt patterns:
    // - Rent: early month with some spread
    // - Mgmt fee: mid-month
    // - Remittance: mid/late month
    // - Vendor: spread across the month
    if (kind === 'AR_RENT') {
      return clampDay(
        pickFromWeighted(seed, [
          // Avoid day=1 because paid_date is often set to due_date - 1 day,
          // which would push cash receipts into the previous month and can make the current-month "Actual net" negative.
          { v: 3, w: 0.18 },
          { v: 5, w: 0.34 },
          { v: 10, w: 0.32 },
          { v: 12, w: 0.16 }
        ])
      );
    }
    if (kind === 'AR_FEE') {
      return clampDay(
        pickFromWeighted(seed, [
          { v: 7, w: 0.20 },
          { v: 10, w: 0.25 },
          { v: 15, w: 0.35 },
          { v: 18, w: 0.20 }
        ])
      );
    }
    if (kind === 'AP_REMIT') {
      return clampDay(
        pickFromWeighted(seed, [
          { v: 18, w: 0.30 },
          { v: 20, w: 0.35 },
          { v: 25, w: 0.35 }
        ])
      );
    }
    // Vendor / other payables
    return clampDay(
      pickFromWeighted(seed, [
        { v: 5, w: 0.10 },
        { v: 10, w: 0.14 },
        { v: 14, w: 0.16 },
        { v: 18, w: 0.20 },
        { v: 21, w: 0.16 },
        { v: 25, w: 0.14 },
        { v: 28, w: 0.10 }
      ])
    );
  };

  const pickInvoiceDate = ({ monthStart, dueDate, policyName, contractNumber, monthIndex }) => {
    const days = policyDays(policyName);
    let inv = dueDate.subtract(days, 'day');
    // Keep invoice_date within the same month (term stats still work; variance is acceptable).
    const minInv = monthStart.date(1);
    const maxInv = monthStart.date(25);
    if (inv.isBefore(minInv, 'day')) inv = minInv;
    // Add tiny jitter (0-2 days) so not everything invoices on day 1.
    const jitter = Math.floor(hash01(`${tag}:${contractNumber}:${monthIndex}:invJitter`) * 3); // 0..2
    inv = inv.add(jitter, 'day');
    if (inv.isAfter(maxInv, 'day')) inv = maxInv;
    if (inv.isAfter(dueDate, 'day')) inv = dueDate.subtract(1, 'day');
    return inv;
  };

  // Guarantee exactly one weekly shock per seed run (not probabilistic).
  let shockInjected = false;
  const shockContractId = (() => {
    const cands = (contracts || []).filter((c) => {
      const kind = String(c?.meta?.kind || '');
      const dir = String(c?.direction || '').toUpperCase();
      if (dir !== 'PAYABLE') return false;
      if (kind === 'AP_REMIT') return false; // keep remittance clean
      const t = String(c?.title || '').toLowerCase();
      return t.includes('repairs') || t.includes('maintenance') || kind === 'AP_VENDOR_VAR';
    });
    return cands[0]?.id || null;
  })();

  const termRow = (x) => ({
    contract_id: x.contractId,
    sort_order: x.sortOrder,
    stage_name: x.stageName || null,
    amount: money(x.amount),
    invoice_date: x.invoiceDate || null,
    invoice_url: null,
    payment_policy_name: x.policyName || null,
    custom_days_offset: null,
    due_date: x.dueDate || null,
    paid_date: x.paidDate || null,
    direction: x.direction,
    status: x.status,
    paid_amount: money(x.paidAmount || 0),
    organization_id: orgId
  });

  // Decide problem contracts (contract-level)
  const isProblemContract = (c) => {
    const kind = String(c?.meta?.kind || '');
    const dir = String(c?.direction || '').toUpperCase();
    const r = hash01(`${tag}:${c.contract_number}:problem`);
    if (dir === 'RECEIVABLE') {
      // Focus AR problems mostly on rent; fee a bit less problematic
      const base = kind === 'AR_RENT' ? arProblemRate : arProblemRate * 0.6;
      return r < base;
    }
    // AP problems: mostly on vendors; remittance rarely problematic
    const base = kind === 'AP_REMIT' ? apProblemRate * 0.2 : apProblemRate;
    return r < base;
  };

  // Build one overdue month index within pastMonths window for problem contracts
  const pickProblemMonthIndex = (c) => Math.floor(hash01(`${tag}:${c.contract_number}:pm`) * pastMonths); // 0..pastMonths-1

  for (const c of contracts || []) {
    const contractId = c.id;
    const kind = String(c?.meta?.kind || '');
    const dir = String(c.direction || '').toUpperCase();
    const amountBase = Number(c?.meta?.amountBase || 0) || (dir === 'RECEIVABLE' ? 2000 : 600);
    const isAR = dir === 'RECEIVABLE';

    const problem = isProblemContract(c);
    const problemMi = problem ? pickProblemMonthIndex(c) : -1;

    // If problem, choose an aging bucket and force due_date = today - bucketDays to place it.
    const bucket = problem && isAR ? pickAgingBucketDay(tag, c.contract_number) : null;

    let sortOrder = 0;
    for (let mi = 0; mi < monthStarts.length; mi++) {
      const m = monthStarts[mi];
      sortOrder += 1;

      const inPastWindow = mi < pastMonths;
      const isCurrentMonth = mi === pastMonths; // after past months
      const isFutureMonth = mi > pastMonths;

      // Use month due date by default; spread due days per contract/month for realism.
      const dueDay = pickDueDayByKind({ kind, contractNumber: c.contract_number, monthIndex: mi });
      let dueDate = m.date(dueDay);
      let amount = money(amountBase * (1 + (hash01(`${tag}:${c.contract_number}:${mi}:amt`) - 0.5) * 0.06)); // +/-3%
      let status = 'PENDING';
      let paidAmount = 0;
      let paidDate = null;
      let policyName =
        kind === 'AR_RENT' || kind === 'AP_REMIT' ? policyNet7 :
          kind === 'AR_FEE' ? policyNet15 :
            policyNet30;

      let invoiceDate = pickInvoiceDate({
        monthStart: m,
        dueDate,
        policyName,
        contractNumber: c.contract_number,
        monthIndex: mi
      });

      // Special weekly shock: two big repairs totaling 8000 (week net negative, month non-negative)
      // We attach them to one vendor maintenance contract.
      if (!shockInjected && shockContractId && contractId === shockContractId && isCurrentMonth && mi === pastMonths) {
        // Inject 2 terms inside current ISO week (Mon-Sun), amounts 3500 + 4500.
        const weekStart = today.startOf('isoWeek'); // Monday
        const d1 = weekStart.add(1, 'day'); // Tue
        const d2 = weekStart.add(3, 'day'); // Thu
        // Only add once per selected contract
        rows.push(termRow({
          contractId,
          sortOrder: sortOrder + 1000,
          stageName: 'Emergency Repair – Electrical (Job 1)',
          amount: 3500,
          invoiceDate: d1.subtract(2, 'day').format('YYYY-MM-DD'),
          dueDate: d1.format('YYYY-MM-DD'),
          status: 'PENDING',
          direction: 'PAYABLE',
          paidAmount: 0,
          paidDate: null,
          policyName: policyNet7
        }));
        rows.push(termRow({
          contractId,
          sortOrder: sortOrder + 1001,
          stageName: 'Emergency Repair – Electrical (Job 2)',
          amount: 4500,
          invoiceDate: d2.subtract(2, 'day').format('YYYY-MM-DD'),
          dueDate: d2.format('YYYY-MM-DD'),
          status: 'PENDING',
          direction: 'PAYABLE',
          paidAmount: 0,
          paidDate: null,
          policyName: policyNet7
        }));
        shockInjected = true;
      }

      // Past months: mostly PAID; some paid late; problem contracts have 1 overdue month (and maybe one partial)
      if (inPastWindow) {
        // Force overdue month for problem contracts:
        if (problem && mi === problemMi) {
          if (isAR && bucket) {
            dueDate = today.subtract(bucket.day, 'day');
            // Keep invoice_date consistent with policy days (and keep within reasonable range)
            invoiceDate = dueDate.subtract(policyDays(policyName) || 30, 'day');
          }
          status = 'OVERDUE';
          paidAmount = 0;
          paidDate = null;
        } else if (problem && hash01(`${tag}:${c.contract_number}:${mi}:partial`) < (isAR ? 0.08 : 0.04)) {
          status = 'PARTIAL';
          paidAmount = money(amount * (0.35 + hash01(`${tag}:${c.contract_number}:${mi}:pamt`) * 0.35));
          paidDate = invoiceDate.add(18, 'day').format('YYYY-MM-DD');
        } else {
          status = 'PAID';
          paidAmount = amount;
          // Late payers: some months paid after due date (paid_date > due_date)
          const lateChance = isAR ? 0.12 : 0.08;
          const isLate = hash01(`${tag}:${c.contract_number}:${mi}:late`) < lateChance;
          paidDate = isLate ? dueDate.add(3, 'day').format('YYYY-MM-DD') : dueDate.subtract(1, 'day').format('YYYY-MM-DD');
        }
      }

      // Current month: keep it realistic.
      if (isCurrentMonth) {
        // By default: still PENDING for upcoming (future due), but if due_day already passed, mark paid for most.
        const dueHasPassed = dueDate.isBefore(today, 'day');
        if (dueHasPassed) {
          if (problem && mi === problemMi) {
            status = 'OVERDUE';
            paidAmount = 0;
            paidDate = null;
          } else {
            status = 'PAID';
            paidAmount = amount;
            paidDate = dueDate.subtract(1, 'day').format('YYYY-MM-DD');
          }
        } else {
          status = 'PENDING';
          paidAmount = 0;
          paidDate = null;
        }
      }

      // Future months: pending
      if (isFutureMonth) {
        status = 'PENDING';
        paidAmount = 0;
        paidDate = null;
      }

      const stageName =
        kind === 'AR_RENT' ? `Rent – ${m.format('MMM YYYY')}` :
          kind === 'AR_FEE' ? `Management Fee – ${m.format('MMM YYYY')}` :
            kind === 'AP_REMIT' ? `Remittance – ${m.format('MMM YYYY')}` :
              `${c.title} – ${m.format('MMM YYYY')}`;

      rows.push(termRow({
        contractId,
        sortOrder,
        stageName,
        amount,
        invoiceDate: invoiceDate.format('YYYY-MM-DD'),
        dueDate: dueDate.format('YYYY-MM-DD'),
        status,
        direction: dir,
        paidAmount,
        paidDate,
        policyName
      }));
    }
  }

  // ---- Ensure Month net flow is non-negative (but allow current week negative due to shocks) ----
  // We enforce per-month: inflow >= outflow by scaling VENDOR payables only (excluding remittance and emergency repairs).
  const ensureMonthNonNegative = String(process.env.SEED_ENSURE_MONTH_NET_NONNEGATIVE || 'true').toLowerCase() !== 'false';
  if (ensureMonthNonNegative) {
    const contractMetaById = new Map((contracts || []).map((c) => [c.id, c.meta || {}]));
    const monthKey = (d) => (d ? String(d).slice(0, 7) : 'NO_DATE');

    const acc = new Map(); // key -> { in, outRemit, outVendor }
    for (const r of rows) {
      const k = monthKey(r.due_date);
      const v = acc.get(k) || { in: 0, outRemit: 0, outVendor: 0 };
      const amt = Number(r.amount || 0) || 0;
      const dir = String(r.direction || '').toUpperCase();
      if (dir === 'RECEIVABLE') v.in += amt;
      else {
        const meta = contractMetaById.get(r.contract_id) || {};
        if (meta.kind === 'AP_REMIT') v.outRemit += amt;
        else v.outVendor += amt;
      }
      acc.set(k, v);
    }

    let m = 1;
    for (const [k, v] of acc.entries()) {
      if (!v.outVendor || v.outVendor <= 0) continue;
      const margin = v.in - v.outRemit;
      if (margin <= 0) {
        m = 0;
        break;
      }
      m = Math.min(m, margin / v.outVendor);
    }
    // keep a small buffer
    m = Math.max(0, Math.min(1, m * 0.99));

    if (m < 0.999) {
      for (const r of rows) {
        const dir = String(r.direction || '').toUpperCase();
        if (dir !== 'PAYABLE') continue;
        const meta = contractMetaById.get(r.contract_id) || {};
        if (meta.kind === 'AP_REMIT') continue;
        // keep the weekly shock amounts intact
        const stage = String(r.stage_name || '');
        if (stage.startsWith('Emergency Repair')) continue;
        r.amount = money(Number(r.amount || 0) * m);
        r.paid_amount = money(Number(r.paid_amount || 0) * m);
      }
      console.log(`[seed] month net-flow safeguard applied: scaled vendor payables by x${m.toFixed(3)} to keep month net >= 0`);
    }
  }

  const { data, error } = await supabaseAdmin.from('payment_terms').insert(rows).select('id');
  if (error) throw error;
  return data || [];
}

async function main() {
  requireEnv('SUPABASE_URL');
  requireEnv('SUPABASE_ANON_KEY');
  requireEnv('SUPABASE_SERVICE_ROLE_KEY');

  const tag = makeTag();
  const rawEmail = requireEnv('SEED_USER_EMAIL');
  const email = rawEmail.includes('{tag}') ? rawEmail.replaceAll('{tag}', tag) : rawEmail;
  const password = requireEnv('SEED_USER_PASSWORD');

  const cfg = {
    projectCount: process.env.SEED_PROJECT_COUNT,
    unitsPerProject: process.env.SEED_UNITS_PER_PROJECT,
    vendorContractsPerProject: process.env.SEED_VENDOR_CONTRACTS_PER_PROJECT,
    landlordCount: process.env.SEED_LANDLORD_COUNT,
    tenantCount: process.env.SEED_TENANT_COUNT,
    vendorCount: process.env.SEED_VENDOR_COUNT,
    pastMonths: process.env.SEED_PAST_MONTHS,
    futureMonths: process.env.SEED_FUTURE_MONTHS
  };

  const orgName = process.env.SEED_ORG_NAME || 'Leasing Broker Demo (Auckland)';
  const reuseOrgByName = String(process.env.SEED_REUSE_ORG || 'true').toLowerCase() === 'true';
  const baseCashBalance = money(process.env.SEED_BASE_CASH || 65000);
  const minSafeBalance = money(process.env.SEED_MIN_SAFE || 15000);

  console.log('[seed] creating/reusing org...');
  const org = await ensureOrg({ name: orgName, baseCashBalance, minSafeBalance, reuseByName: reuseOrgByName });
  console.log(`[seed] org ready: ${org.organization_name} (${org.id})`);

  console.log('[seed] creating auth user...');
  const user = await createAuthUser({ email, password });
  console.log(`[seed] auth user created: ${user.email} (${user.id})`);

  console.log('[seed] upserting public.users profile...');
  const profile = await upsertPublicUser({
    id: user.id,
    email,
    username: process.env.SEED_USERNAME || 'leasing.broker',
    role: process.env.SEED_ROLE || 'broker',
    organizationId: org.id
  });
  console.log(`[seed] profile ready: ${profile.email} org=${profile.organization_id}`);

  console.log('[seed] ensuring payment policies...');
  const policies = await ensurePaymentPolicies();
  console.log(`[seed] payment_policies: ${policies.length} rows available`);

  console.log('[seed] upserting customers...');
  const customers = await upsertCustomers({ orgId: org.id, tag, cfg });
  console.log(`[seed] customers ready: total=${customers.all.length} landlords=${customers.landlords.length} tenants=${customers.tenants.length} vendors=${customers.vendors.length}`);

  console.log('[seed] creating projects...');
  const projects = await createProjects({ orgId: org.id, cfg });
  console.log(`[seed] projects created: ${projects.length}`);

  console.log('[seed] creating contracts...');
  const contracts = await createContracts({ orgId: org.id, cfg, projects, customers });
  console.log(`[seed] contracts created: ${contracts.length}`);

  console.log('[seed] creating payment terms...');
  const terms = await createPaymentTerms({ orgId: org.id, tag, contracts, policies, cfg });
  console.log(`[seed] payment_terms inserted: ${terms.length}`);

  const manifest = {
    tag,
    createdAt: new Date().toISOString(),
    user: { id: user.id, email },
    org: { id: org.id, organization_name: org.organization_name, created: Boolean(org.created) },
    profile: { id: profile.id, organization_id: profile.organization_id },
    customers: customers.all.map((c) => ({ id: c.id, identity_number: c.identity_number, customer_name: c.customer_name })),
    projects: projects.map((p) => ({ id: p.id, project_name: p.project_name })),
    contracts: contracts.map((c) => ({ id: c.id, contract_number: c.contract_number, title: c.title, direction: c.direction })),
    payment_terms: (terms || []).map((t) => ({ id: t.id }))
  };

  const manifestPath = writeManifest(manifest);

  console.log('\n[seed] DONE.');
  console.log(`Login with: ${email} / ${password}`);
  console.log(`Org: ${org.organization_name} (${org.id})`);
  console.log(`Manifest: ${manifestPath}`);
}

main().catch((err) => {
  console.error('\n[seed] FAILED:', err?.message || err);
  if (err?.details) console.error('[seed] details:', err.details);
  process.exit(1);
});

