function mapContractRow(row) {
  return {
    id: row.id,
    contractNumber: row.contract_number,
    title: row.title,

    direction: row.direction,
    cashflowType: row.cashflow_type,

    totalAmount: row.total_amount,
    totalPaid: row.total_paid,

    customerId: row.customer_id,
    projectId: row.project_id,

    signedDate: row.signed_date,
    expirationDate: row.expiration_date,

    contractUrl: row.contract_url,

    s3Key: row.s3_key,
    paymentTermsSummary: row.payment_terms_summary,
    purchaseOrderNumber: row.purchase_order_number,

    paymentPolicyId: row.payment_policy_id,
    organizationId: row.organization_id,

    status: row.status,
    createdAt: row.created_at,
    updateTime: row.update_time,
  };
}

// ✅ Attach customer_name -> clientName for contract rows (by customer_id)
// This lets the frontend always display the "real" client name via customerId.
async function attachCustomerNameToContracts(contractRows, orgId) {
  const rows = Array.isArray(contractRows) ? contractRows : [];
  if (rows.length === 0) return rows;

  const customerIds = Array.from(
    new Set(rows.map(r => (r?.customer_id ?? r?.customerId)).filter(Boolean))
  );

  // no customer_id -> still ensure clientName exists
  if (customerIds.length === 0) {
    return rows.map(r => ({ ...r, clientName: r.clientName || '' }));
  }

  const { data: customers, error } = await supabase
    .from('customers')
    .select('id, customer_name')
    .eq('organization_id', orgId)
    .in('id', customerIds);

  if (error) {
    console.warn('[attachCustomerNameToContracts] failed to fetch customers:', error);
    return rows.map(r => ({ ...r, clientName: r.clientName || '' }));
  }

  const idToName = new Map((customers || []).map(c => [c.id, c.customer_name]));
  return rows.map(r => ({
    ...r,
    clientName: idToName.get(r.customer_id ?? r.customerId) || r.clientName || '',
  }));


// ✅ Convert DB row (snake_case) to API contract shape (camelCase) + UI-friendly aliases
function toApiContract(row) {
  if (!row) return row;

  const base = mapContractRow(row);

  // payment terms could be attached as `paymentTerms` (from getAllContracts/getContractById)
  const paymentTerms = row.paymentTerms || row.payment_terms || base.paymentTerms;

  return {
    ...base,

    // UI expects these names in several places
    contractTitle: base.title,
    clientName: row.clientName || row.client_name || '',

    // keep paymentTerms if present
    ...(paymentTerms ? { paymentTerms } : {}),

    // backward-compatible (some frontend code may still read snake_case)
    customer_id: row.customer_id ?? null,
  };
}
}

// 1. 引入 supabase
const { supabase } = require('../config/supabase');
const path = require('path');
const { uploadBufferToS3, getSignedPreviewUrl, getSignedDownloadUrl, deleteObjectFromS3 } = require('../services/s3service');

// 模块级 mapper，供 getAllContracts 等使用（文件顶部同名函数在块作用域内不可见）
function mapContractRow(row) {
  return {
    id: row.id,
    contractNumber: row.contract_number,
    title: row.title,
    direction: row.direction,
    cashflowType: row.cashflow_type,
    totalAmount: row.total_amount,
    totalPaid: row.total_paid,
    customerId: row.customer_id,
    projectId: row.project_id,
    signedDate: row.signed_date,
    expirationDate: row.expiration_date,
    contractUrl: row.contract_url,
    s3Key: row.s3_key,
    paymentTermsSummary: row.payment_terms_summary,
    purchaseOrderNumber: row.purchase_order_number,
    paymentPolicyId: row.payment_policy_id,
    organizationId: row.organization_id,
    status: row.status,
    createdAt: row.created_at,
    updateTime: row.update_time,
  };
}
function toApiContract(row) {
  if (!row) return row;
  const base = mapContractRow(row);
  const paymentTerms = row.paymentTerms || row.payment_terms || base.paymentTerms;
  return {
    ...base,
    contractTitle: base.title,
    clientName: row.clientName || row.client_name || '',
    ...(paymentTerms ? { paymentTerms } : {}),
    customer_id: row.customer_id ?? null,
  };
}
async function attachCustomerNameToContracts(contractRows, orgId) {
  const rows = Array.isArray(contractRows) ? contractRows : [];
  if (rows.length === 0) return rows;
  const customerIds = Array.from(
    new Set(rows.map(r => (r?.customer_id ?? r?.customerId)).filter(Boolean))
  );
  if (customerIds.length === 0) {
    return rows.map(r => ({ ...r, clientName: r.clientName || '' }));
  }
  const { data: customers, error } = await supabase
    .from('customers')
    .select('id, customer_name')
    .eq('organization_id', orgId)
    .in('id', customerIds);
  if (error) {
    console.warn('[attachCustomerNameToContracts] failed to fetch customers:', error);
    return rows.map(r => ({ ...r, clientName: r.clientName || '' }));
  }
  const idToName = new Map((customers || []).map(c => [c.id, c.customer_name]));
  return rows.map(r => ({
    ...r,
    clientName: idToName.get(r.customer_id ?? r.customerId) || r.clientName || '',
  }));
}

const VALID_DIRECTIONS = ['RECEIVABLE', 'PAYABLE'];
const VALID_CASHFLOW_TYPES = ['FIXED', 'VARIABLE'];
const VALID_PAYMENT_STATUS = ['PENDING', 'PAID', 'PARTIAL', 'OVERDUE'];

// Helper function to automatically determine payment status based on due_date, paid_amount, and paid_date
const determinePaymentStatus = (dueDate, paidAmount, amount, paidDate, currentStatus) => {
  const today = new Date().toISOString().split('T')[0];
  const paid = parseFloat(paidAmount) || 0;
  const total = parseFloat(amount) || 0;
  const isFullyPaid = paid >= total && total > 0;
  const isOverdue = dueDate && dueDate < today;

  // If fully paid, check if it was paid before due date
  if (isFullyPaid) {
    // If paid_date exists, check if it was paid on time
    if (paidDate && dueDate) {
      // Paid on or before due date → PAID
      if (paidDate <= dueDate) {
        return 'PAID';
      }
      // Paid after due date → OVERDUE (paid late)
      return 'OVERDUE';
    }

    // If no paid_date but fully paid → PAID (payment was received in full)
    return 'PAID';
  }

  // Check if overdue (takes priority over partial)
  if (isOverdue) {
    return 'OVERDUE';
  }

  // If partially paid and not overdue, status is PARTIAL
  if (paid > 0 && paid < total) {
    return 'PARTIAL';
  }

  // Default to PENDING
  return 'PENDING';
};

// Helper function to update contract status based on payment terms
const updateContractStatus = async (contractId, orgId) => {
  try {
    // Get all payment terms for this contract
    const { data: paymentTerms, error } = await supabase
      .from('payment_terms')
      .select('status')
      .eq('contract_id', contractId)
      .eq('organization_id', orgId);

    if (error) {
      console.error('Error fetching payment terms for contract status:', error);
      return;
    }

    // Check if any payment is overdue
    const hasOverdue = paymentTerms?.some(pt => pt.status === 'OVERDUE');

    // Update contract status - contracts only have NORMAL or ABNORMAL status
    const contractStatus = hasOverdue ? 'ABNORMAL' : 'NORMAL';

    await supabase
      .from('contracts')
      .update({ status: contractStatus })
      .eq('id', contractId)
      .eq('organization_id', orgId);

  } catch (err) {
    console.error('Error updating contract status:', err);
  }
};

// Helper function to recalculate and update payment term statuses
// This ensures overdue payments are correctly marked even if they weren't updated
const recalculatePaymentTermStatuses = async (paymentTerms, orgId) => {
  if (!paymentTerms || paymentTerms.length === 0) {
    return paymentTerms;
  }

  const updates = [];

  for (const term of paymentTerms) {
    const currentStatus = term.status;
    const calculatedStatus = determinePaymentStatus(
      term.due_date,
      term.paid_amount || 0,
      term.amount || 0,
      term.paid_date,
      currentStatus
    );

    // If status changed (especially PENDING -> OVERDUE), update it
    if (calculatedStatus !== currentStatus) {
      updates.push({
        id: term.id,
        oldStatus: currentStatus,
        newStatus: calculatedStatus
      });

      // Update the term object for immediate return
      term.status = calculatedStatus;

      // Update in database asynchronously (don't block the response)
      supabase
        .from('payment_terms')
        .update({ status: calculatedStatus })
        .eq('id', term.id)
        .eq('organization_id', orgId)
        .then(({ error }) => {
          if (error) {
            console.error(`Failed to update payment term ${term.id} status:`, error);
          } else {
            console.log(`Updated payment term ${term.id} status: ${currentStatus} -> ${calculatedStatus}`);
          }
        });
    }
  }

  if (updates.length > 0) {
    console.log(`Recalculated ${updates.length} payment term status(es)`);

    // Update contract status for all affected contracts
    const affectedContractIds = [...new Set(
      updates.map(u => paymentTerms.find(t => t.id === u.id)?.contract_id).filter(Boolean)
    )];
    for (const contractId of affectedContractIds) {
      await updateContractStatus(contractId, orgId);
    }
  }

  return paymentTerms;
};

// 2. 控制器函数：GET /api/contract
// Fetches contracts from DB and calculates real-time status (but doesn't write to DB)
const getAllContracts = async (req, res) => {
  try {
    const { orgId } = req.auth;

    // 1. Fetch contracts from database
    const { data: contracts, error } = await supabase
      .from('contracts')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[GET /api/contract] Supabase error:', error);
      console.error('[GET /api/contract] Supabase error.message:', error?.message);
      return res.status(500).json({
        message: 'Failed to fetch contracts',
        error: error?.message || String(error),
        detail: error?.details || error?.hint || undefined
      });
    }

    if (!contracts || contracts.length === 0) {
      return res.json([]);
    }

    // 2. Fetch all payment terms for these contracts
    const contractIds = contracts.map(c => c.id);
    const { data: allPaymentTerms, error: termsError } = await supabase
      .from('payment_terms')
      .select('*')
      .eq('organization_id', orgId)
      .in('contract_id', contractIds);

    if (termsError) {
      console.error('Supabase error fetching payment terms:', termsError);
      // Return contracts as-is if we can't fetch payment terms
      const enriched = await attachCustomerNameToContracts(contracts, orgId);
      return res.json(enriched);
    }

    // 3. Group payment terms by contract_id
    const paymentTermsByContract = {};
    (allPaymentTerms || []).forEach(term => {
      if (!paymentTermsByContract[term.contract_id]) {
        paymentTermsByContract[term.contract_id] = [];
      }
      paymentTermsByContract[term.contract_id].push(term);
    });

    // 4. Calculate real-time status WITHOUT writing to database
    const contractsWithStatus = contracts.map(contract => {
      const contractPaymentTerms = paymentTermsByContract[contract.id] || [];

      // Calculate real-time status for each payment term
      const termsWithStatus = contractPaymentTerms.map(term => {
        const calculatedStatus = determinePaymentStatus(
          term.due_date,
          term.paid_amount || 0,
          term.amount || 0,
          term.paid_date,
          term.status
        );
        return { ...term, status: calculatedStatus }; // Return with calculated status
      });

      // Calculate contract status based on payment terms
      const hasOverdue = termsWithStatus.some(pt => pt.status === 'OVERDUE');
      const calculatedContractStatus = hasOverdue ? 'ABNORMAL' : 'NORMAL';

      // Return contract with real-time calculated status AND payment terms
      return {
        ...contract,
        status: calculatedContractStatus,
        paymentTerms: termsWithStatus // ✅ Include payment terms in response
      };
    });

    // 5. Attach real client name via customer_id, then return
    const enriched = await attachCustomerNameToContracts(contractsWithStatus, orgId);
    return res.json(enriched.map(toApiContract));
  } catch (err) {
    console.error('[GET /api/contract] error:', err);
    console.error('[GET /api/contract] stack:', err?.stack);
    return res.status(500).json({
      message: 'Failed to fetch contracts',
      error: err?.message || String(err)
    });
  }
};


// ✅ GET /api/contract/recent  → 固定返回最近 5 条
const getRecentContracts = async (req, res) => {
  try {
    const { orgId } = req.auth;

    const { data: rows, error } = await supabase
      .from('contracts')
      .select('id, title, created_at, status')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(5);

    if (error) {
      console.error('Supabase error fetching recent contracts:', error);
      return res.status(500).json({ message: 'Failed to fetch recent contracts' });
    }

    const items = (rows || []).map(r => ({
      id: r.id,
      title: r.title,
      createdAt: r.created_at,
      status: r.status,
    }));

    return res.json(items);
  } catch (err) {
    console.error('Unexpected error fetching recent contracts:', err);
    return res.status(500).json({ message: 'Failed to fetch recent contracts' });
  }
};



// ✅ GET /api/contract/:id  → 单个合同 + 付款条款
const getContractById = async (req, res) => {
  const { id } = req.params;

  try {
    const { orgId } = req.auth;

    // 1. 查单个合同
    const { data: contract, error: contractError } = await supabase
      .from('contracts')
      .select('*')
      .eq('id', id)
      .eq('organization_id', orgId)
      .single();

    if (contractError || !contract) {
      console.error('Supabase error fetching contract:', contractError);
      return res.status(404).json({ message: 'Contract not found' });
    }

    // 2. Fetch payment terms for this contract
    const { data: paymentTerms, error: termsError } = await supabase
      .from('payment_terms')
      .select('*')
      .eq('contract_id', id)
      .eq('organization_id', orgId)
      .order('sort_order', { ascending: true });

    if (termsError) {
      console.error('Supabase error fetching payment terms:', termsError);
      // Continue without payment terms
    }

    // 3. Calculate real-time status for payment terms WITHOUT writing to DB
    const termsWithStatus = (paymentTerms || []).map(term => {
      const calculatedStatus = determinePaymentStatus(
        term.due_date,
        term.paid_amount || 0,
        term.amount || 0,
        term.paid_date,
        term.status
      );
      return { ...term, status: calculatedStatus };
    });

    // 4. Calculate real-time contract status WITHOUT writing to DB
    const hasOverdue = termsWithStatus.some(pt => pt.status === 'OVERDUE');
    const calculatedContractStatus = hasOverdue ? 'ABNORMAL' : 'NORMAL';

    // 5. Return contract with calculated status and payment terms
    contract.paymentTerms = termsWithStatus;
    contract.status = calculatedContractStatus;

    // 6. Attach real client name via customer_id
    const [enriched] = await attachCustomerNameToContracts([contract], orgId);
    return res.json(toApiContract(enriched));
  } catch (err) {
    console.error('Unexpected error fetching contract by id:', err);
    return res.status(500).json({ message: 'Failed to fetch contract' });
  }
};

// POST /api/contract → 新建合同（最简：只插 contracts 表）
const createContract = async (req, res) => {
  try {
    const {
      contractNumber,
      title,
      direction,
      cashflowType,
      totalAmount,
      customerId,
      projectId,
      signedDate,
      expirationDate,
      contractUrl,
      // 新增：
      s3Key,
      paymentTermsSummary,
      purchaseOrderNumber,
      paymentPolicyId,
      organizationId,
    } = req.body;


    const { orgId } = req.auth;

    // 1. 简单校验（防止一些明显错误）
    if (!contractNumber || !title) {
      return res.status(400).json({ message: 'contractNumber and title are required' });
    }

    if (!direction || !VALID_DIRECTIONS.includes(direction)) {
      return res.status(400).json({ message: 'direction must be RECEIVABLE or PAYABLE' });
    }

    if (!cashflowType || !VALID_CASHFLOW_TYPES.includes(cashflowType)) {
      return res.status(400).json({ message: 'cashflowType must be FIXED or VARIABLE' });
    }

    // totalAmount 可以为 0，但不能是 undefined
    if (totalAmount == null) {
      return res.status(400).json({ message: 'totalAmount is required' });
    }

    // 2) 幂等去重：如果同一 org 下已存在同 contract_number（优先再匹配 s3_key），直接返回已有记录
    try {
      let q = supabase
        .from('contracts')
        .select('*')
        .eq('organization_id', orgId)
        .eq('contract_number', contractNumber)
        .limit(1);

      if (s3Key) {
        q = q.eq('s3_key', s3Key);
      }

      const { data: existing, error: existingErr } = await q.maybeSingle();
      if (!existingErr && existing) {
        const [enrichedExisting] = await attachCustomerNameToContracts([existing], orgId);
        return res.status(200).json({ ...toApiContract(enrichedExisting), alreadyExists: true });
      }
    } catch (e) {
      // ignore dedupe failures and continue to create
    }

    // 3. 插入数据库（只插 contracts 一张表）
    const { data, error } = await supabase
      .from('contracts')
      .insert([
        {
          contract_number: contractNumber,
          title,
          direction,                             // 枚举：contract_direction
          cashflow_type: cashflowType,           // 枚举：contract_cashflow_type
          total_amount: totalAmount,
          total_paid: 0,                         // 新建合同时先写 0

          customer_id: customerId || null,
          project_id: projectId || null,

          signed_date: signedDate || null,
          expiration_date: expirationDate || null,
          contract_url: contractUrl || null,

          s3_key: s3Key || null,                         // ✅ 新增
          payment_terms_summary: paymentTermsSummary || null, // ✅ 新增
          purchase_order_number: purchaseOrderNumber || null, // ✅ 新增

          payment_policy_id: paymentPolicyId || null,
          organization_id: orgId, // 以后可以从 token 里解析

          status: 'NORMAL',                      // 你现在只有 NORMAL / ABNORMAL
          update_time: null,
        },
      ])
      .select('*')
      .single();

    if (error) {
      console.error('Supabase error creating contract:', error);
      return res.status(500).json({ message: 'Failed to create contract' });
    }

    // 返回新建成功的合同（带 clientName）
    const [enrichedCreated] = await attachCustomerNameToContracts([data], orgId);
    return res.status(201).json({ ...toApiContract(enrichedCreated), alreadyExists: false });
  } catch (err) {
    console.error('Unexpected error creating contract:', err);
    return res.status(500).json({ message: 'Failed to create contract' });
  }
};

// ✅ PUT /api/contract/:id → 更新合同（只改传进来的字段，部分更新）
const updateContract = async (req, res) => {
  const { id } = req.params;

  try {
    const {
      contractNumber,
      title,
      direction,
      cashflowType,
      totalAmount,
      customerId,
      projectId,
      signedDate,
      expirationDate,
      contractUrl,
      s3Key,
      paymentTermsSummary,
      purchaseOrderNumber,
      paymentPolicyId,
      organizationId,
      status,
    } = req.body;

    const { orgId } = req.auth;

    // 如果 direction 有传，就校验
    if (direction !== undefined && !VALID_DIRECTIONS.includes(direction)) {
      return res.status(400).json({ message: 'direction must be RECEIVABLE or PAYABLE' });
    }

    // 如果 cashflowType 有传，就校验
    if (cashflowType !== undefined && !VALID_CASHFLOW_TYPES.includes(cashflowType)) {
      return res.status(400).json({ message: 'cashflowType must be FIXED or VARIABLE' });
    }

    // 构造要更新的字段（只把前端传来的、非 undefined 的字段写进去）
    const updatePayload = {};

    if (contractNumber !== undefined) updatePayload.contract_number = contractNumber;
    if (title !== undefined) updatePayload.title = title;
    if (direction !== undefined) updatePayload.direction = direction;
    if (cashflowType !== undefined) updatePayload.cashflow_type = cashflowType;
    if (totalAmount !== undefined) updatePayload.total_amount = totalAmount;
    if (customerId !== undefined) updatePayload.customer_id = customerId || null;
    if (projectId !== undefined) updatePayload.project_id = projectId || null;
    if (signedDate !== undefined) updatePayload.signed_date = signedDate || null;
    if (expirationDate !== undefined) updatePayload.expiration_date = expirationDate || null;
    if (contractUrl !== undefined) updatePayload.contract_url = contractUrl || null;
    if (s3Key !== undefined) updatePayload.s3_key = s3Key || null;                             // ✅ 新增
    if (paymentTermsSummary !== undefined) updatePayload.payment_terms_summary = paymentTermsSummary || null; // ✅ 新增
    if (purchaseOrderNumber !== undefined) updatePayload.purchase_order_number = purchaseOrderNumber || null; // ✅ 新增
    if (paymentPolicyId !== undefined) updatePayload.payment_policy_id = paymentPolicyId || null;
    if (status !== undefined) updatePayload.status = status;

    // 更新更新时间
    updatePayload.update_time = new Date().toISOString();

    // 如果什么都没传，其实没东西更新
    if (Object.keys(updatePayload).length === 1 && updatePayload.update_time) {
      return res.status(400).json({ message: 'No fields provided to update' });
    }

    const { data, error } = await supabase
      .from('contracts')
      .update(updatePayload)
      .eq('id', id)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) {
      console.error('Supabase error updating contract:', error);
      // Supabase 如果找不到记录，有时会返回特定 error；这里简单一点，统一 404/500 处理也可以
      if (error.code === 'PGRST116') {
        // 没匹配到记录（PostgREST no rows）
        return res.status(404).json({ message: 'Contract not found' });
      }
      return res.status(500).json({ message: 'Failed to update contract' });
    }

    if (!data) {
      return res.status(404).json({ message: 'Contract not found' });
    }

    // 返回更新后的合同数据（带 clientName）
    const [enrichedUpdated] = await attachCustomerNameToContracts([data], orgId);
    return res.json(toApiContract(enrichedUpdated));
  } catch (err) {
    console.error('Unexpected error updating contract:', err);
    return res.status(500).json({ message: 'Failed to update contract' });
  }
};

// ✅ DELETE /api/contract/:id  删除合同（DB + S3 原合同 + S3 invoices + 相关 payment_terms）
const deleteContract = async (req, res) => {
  const { id: contractId } = req.params;

  try {
    const { orgId } = req.auth;

    // 1) 先查合同（确认归属 + 拿原合同 s3_key）
    const { data: contract, error: contractErr } = await supabase
      .from('contracts')
      .select('id, s3_key')
      .eq('id', contractId)
      .eq('organization_id', orgId)
      .single();

    if (contractErr || !contract) {
      return res.status(404).json({ message: 'Contract not found' });
    }

    // 2) 查出该合同所有 payment_terms 的 invoice_url（里面存 s3_key）
    const { data: terms, error: termsErr } = await supabase
      .from('payment_terms')
      .select('id, invoice_url')
      .eq('contract_id', contractId)
      .eq('organization_id', orgId);

    if (termsErr) {
      return res.status(500).json({ message: 'Failed to load related payment terms' });
    }

    // 3) 先删 S3：所有 invoices（尽力删，失败不阻塞）
    for (const t of terms || []) {
      if (!t?.invoice_url) continue;
      try {
        await deleteObjectFromS3(t.invoice_url);
      } catch (e) {
        console.warn('[deleteContract] failed to delete invoice from S3:', e?.message || e);
      }
    }

    // 4) 再删 S3：原合同文件（尽力删，失败不阻塞）
    if (contract.s3_key) {
      try {
        await deleteObjectFromS3(contract.s3_key);
      } catch (e) {
        console.warn('[deleteContract] failed to delete original contract from S3:', e?.message || e);
      }
    }

    // 5) 删 DB：先删 payment_terms，再删 contracts（避免外键约束问题）
    const { error: delTermsErr } = await supabase
      .from('payment_terms')
      .delete()
      .eq('contract_id', contractId)
      .eq('organization_id', orgId);

    if (delTermsErr) {
      return res.status(500).json({ message: 'Failed to delete related payment terms' });
    }

    const { error: delContractErr } = await supabase
      .from('contracts')
      .delete()
      .eq('id', contractId)
      .eq('organization_id', orgId);

    if (delContractErr) {
      return res.status(500).json({ message: 'Failed to delete contract' });
    }

    return res.json({ success: true });
  } catch (err) {
    console.error('[deleteContract] error:', err);
    return res.status(500).json({ message: 'Failed to delete contract' });
  }
};

// ✅ POST /api/contract/:id/payment-terms → 为某合同新增一条付款条款
const createPaymentTerm = async (req, res) => {
  const { id: contractId } = req.params;

  try {
    const { orgId } = req.auth;

    // 1. 先确认合同存在，并拿到 direction / organization_id 用来默认填充
    const { data: contract, error: contractError } = await supabase
      .from('contracts')
      .select('id, direction, organization_id')
      .eq('id', contractId)
      .eq('organization_id', orgId)
      .single();

    if (contractError || !contract) {
      console.error('Supabase error fetching contract for payment term:', contractError);
      return res.status(404).json({ message: 'Contract not found' });
    }

    // 2. 从 body 取字段（驼峰命名，和你 contracts 的 API 风格一致）
    const {
      sortOrder,
      stageName,
      amount,
      invoiceDate,
      invoiceUrl,
      paymentPolicyId,
      paymentPolicyName,
      customDaysOffset,
      dueDate,
      paidDate,
      direction,
      status,
      paidAmount,
      organizationId,
    } = req.body;

    // ---- 基本校验 ----

    // amount 必填
    if (amount == null) {
      return res.status(400).json({ message: 'amount is required' });
    }

    // direction 如果传了就校验；没传就默认用合同的 direction
    if (direction !== undefined && !VALID_DIRECTIONS.includes(direction)) {
      return res.status(400).json({ message: 'direction must be RECEIVABLE or PAYABLE' });
    }

    // status 如果传了就校验
    if (status !== undefined && !VALID_PAYMENT_STATUS.includes(status)) {
      return res.status(400).json({ message: 'status must be PENDING, PAID, PARTIAL, or OVERDUE' });
    }

    // 3. 计算 sort_order：如果前端没传，就自动=当前最大+1
    let finalSortOrder = sortOrder || null;

    if (finalSortOrder === null) {
      const { data: lastTerm, error: sortError } = await supabase
        .from('payment_terms')
        .select('sort_order')
        .eq('contract_id', contractId)
        .eq('organization_id', orgId)
        .order('sort_order', { ascending: false })
        .limit(1);

      if (!sortError && lastTerm && lastTerm.length > 0 && lastTerm[0].sort_order != null) {
        finalSortOrder = lastTerm[0].sort_order + 1;
      } else {
        finalSortOrder = 1; // 第一条
      }
    }

    // 4. 计算 due_date
    let finalDueDate = dueDate || null;

    // 如果前端没显式传 dueDate，但传了 invoiceDate + customDaysOffset，就自动算一个
    if (!finalDueDate && invoiceDate && customDaysOffset != null) {
      const base = new Date(invoiceDate); // invoiceDate 形式：'2023-11-01'
      if (!isNaN(base.getTime())) {
        base.setDate(base.getDate() + Number(customDaysOffset));
        // 转成 'YYYY-MM-DD'
        finalDueDate = base.toISOString().slice(0, 10);
      }
    }

    // 5. Auto-determine status if not provided
    const finalPaidAmount = paidAmount != null ? paidAmount : 0;
    const finalStatus = status || determinePaymentStatus(finalDueDate, finalPaidAmount, amount, paidDate || null, null);

    // --- Resolve payment policy name (DB uses payment_policy_name) ---
    let finalPaymentPolicyName = paymentPolicyName || null;

    // Backward-compatible: if frontend sends paymentPolicyId but not name, look up its name
    if (!finalPaymentPolicyName && paymentPolicyId) {
      const { data: policyRow, error: policyErr } = await supabase
        .from('payment_policies')
        .select('name')
        .eq('id', paymentPolicyId)
        .single();

      if (!policyErr && policyRow?.name) {
        finalPaymentPolicyName = policyRow.name;
      } else {
        // Don't fail the whole request; just ignore invalid policyId
        console.warn('paymentPolicyId provided but failed to resolve name:', policyErr);
      }
    }

    // 6. 组织要插入的 payload（注意字段名 ↔ 数据库列名的映射）
    const payload = {
      contract_id: contractId,
      sort_order: finalSortOrder,
      stage_name: stageName || null,
      amount,

      invoice_date: invoiceDate || null,
      invoice_url: invoiceUrl || null,
      payment_policy_name: finalPaymentPolicyName, // ✅ aligns with DB column
      // 注意：如果数据库表有 payment_policy_id 字段，可以取消下面的注释
      // payment_policy_id: paymentPolicyId || null,

      custom_days_offset: customDaysOffset || null,

      due_date: finalDueDate,
      paid_date: paidDate || null,

      direction: direction || contract.direction,
      status: finalStatus,
      paid_amount: finalPaidAmount,

      organization_id: orgId,
    };

    const { data, error } = await supabase
      .from('payment_terms')
      .insert([payload])
      .select('*')
      .single();

    if (error) {
      console.error('Supabase error creating payment term:', error);
      console.error('Error details:', JSON.stringify(error, null, 2));
      console.error('Payload attempted:', JSON.stringify(payload, null, 2));
      return res.status(500).json({ message: 'Failed to create payment term', error: error.message || error });
    }

    // Update contract status based on payment terms
    await updateContractStatus(contractId, orgId);

    return res.status(201).json(data);
  } catch (err) {
    console.error('Unexpected error creating payment term:', err);
    return res.status(500).json({ message: 'Failed to create payment term' });
  }
};

// ✅ PUT /api/contract/:id/payment-terms/:termId → 编辑某条付款条款
const updatePaymentTerm = async (req, res) => {
  const { id: contractId, termId } = req.params;

  try {
    const { orgId } = req.auth;

    // 1. 先查出这条 payment term，确保它属于当前 contract
    const { data: term, error: termError } = await supabase
      .from('payment_terms')
      .select('*')
      .eq('id', termId)
      .eq('contract_id', contractId)
      .eq('organization_id', orgId)
      .single();

    if (termError || !term) {
      console.error('Supabase error fetching payment term:', termError);
      return res.status(404).json({ message: 'Payment term not found for this contract' });
    }

    // 2. 取 body 里的字段（部分更新）
    const {
      sortOrder,
      stageName,
      amount,
      invoiceDate,
      invoiceUrl,
      paymentPolicyId,
      paymentPolicyName,
      customDaysOffset,
      dueDate,
      paidDate,
      direction,
      status,
      paidAmount,
      organizationId,
    } = req.body;

    // ---- 校验 ----

    if (direction !== undefined && !VALID_DIRECTIONS.includes(direction)) {
      return res.status(400).json({ message: 'direction must be RECEIVABLE or PAYABLE' });
    }

    if (status !== undefined && !VALID_PAYMENT_STATUS.includes(status)) {
      return res.status(400).json({ message: 'status must be PENDING, PAID, PARTIAL, or OVERDUE' });
    }

    // amount 显式传 null 会违反 not null 约束，直接拦掉
    if (amount === null) {
      return res.status(400).json({ message: 'amount cannot be null' });
    }

    // 3. 构造 updatePayload（只更新有传的字段）
    const updatePayload = {};

    if (sortOrder !== undefined) updatePayload.sort_order = sortOrder;
    if (stageName !== undefined) updatePayload.stage_name = stageName;
    if (amount !== undefined) updatePayload.amount = amount;

    if (invoiceDate !== undefined) updatePayload.invoice_date = invoiceDate || null;
    if (invoiceUrl !== undefined) updatePayload.invoice_url = invoiceUrl || null;
    // ✅ Align with DB: payment_policy_name
    if (paymentPolicyName !== undefined) {
      updatePayload.payment_policy_name = paymentPolicyName || null;
    } else if (paymentPolicyId !== undefined) {
      // Backward-compatible: resolve name from id
      let resolvedName = null;

      if (paymentPolicyId) {
        const { data: policyRow, error: policyErr } = await supabase
          .from('payment_policies')
          .select('name')
          .eq('id', paymentPolicyId)
          .single();

        if (!policyErr && policyRow?.name) {
          resolvedName = policyRow.name;
        } else {
          console.warn('paymentPolicyId provided but failed to resolve name:', policyErr);
        }
      }

      updatePayload.payment_policy_name = resolvedName; // null if not resolved
    }

    if (customDaysOffset !== undefined) updatePayload.custom_days_offset = customDaysOffset;

    if (paidDate !== undefined) updatePayload.paid_date = paidDate || null;
    if (direction !== undefined) updatePayload.direction = direction;
    if (paidAmount !== undefined) updatePayload.paid_amount = paidAmount;
    if (organizationId !== undefined) updatePayload.organization_id = orgId;

    // Auto-determine status if not explicitly provided or if amount/date changed
    const finalDueDate = updatePayload.due_date !== undefined ? updatePayload.due_date : term.due_date;
    const finalPaidAmount = updatePayload.paid_amount !== undefined ? updatePayload.paid_amount : term.paid_amount;
    const finalAmount = updatePayload.amount !== undefined ? updatePayload.amount : term.amount;

    if (status !== undefined) {
      updatePayload.status = status;
    } else if (paidAmount !== undefined || amount !== undefined || dueDate !== undefined || paidDate !== undefined) {
      // Auto-determine status if payment amount, total amount, due date, or paid date changed
      const finalPaidDate = paidDate !== undefined ? (paidDate || null) : term.paid_date;
      updatePayload.status = determinePaymentStatus(finalDueDate, finalPaidAmount, finalAmount, finalPaidDate, term.status);
    }

    // 4. 处理 due_date 逻辑
    //   规则：
    //   - 如果前端传了 dueDate：直接用（即使是 null）
    //   - 否则，如果 invoiceDate/customDaysOffset 有变化，就用“最新的发票日 + 偏移天数”重新计算
    let finalDueDateAlreadyDecided = false;

    if (dueDate !== undefined) {
      updatePayload.due_date = dueDate || null;
      finalDueDateAlreadyDecided = true;
    }

    if (!finalDueDateAlreadyDecided && (invoiceDate !== undefined || customDaysOffset !== undefined)) {
      // 使用最新的 invoiceDate / customDaysOffset（没传的就沿用旧值）
      const invoiceToUse =
        invoiceDate !== undefined ? invoiceDate : term.invoice_date;
      const offsetToUse =
        customDaysOffset !== undefined ? customDaysOffset : term.custom_days_offset;

      if (invoiceToUse && offsetToUse != null) {
        const base = new Date(invoiceToUse);
        if (!isNaN(base.getTime())) {
          base.setDate(base.getDate() + Number(offsetToUse));
          const computedDueDate = base.toISOString().slice(0, 10);
          updatePayload.due_date = computedDueDate;
        }
      }
      // 如果算不出来（缺字段），那就不动原来的 due_date
    }

    if (Object.keys(updatePayload).length === 0) {
      return res.status(400).json({ message: 'No fields provided to update' });
    }

    // 5. 更新数据库
    const { data, error } = await supabase
      .from('payment_terms')
      .update(updatePayload)
      .eq('id', termId)
      .eq('contract_id', contractId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (error) {
      console.error('Supabase error updating payment term:', error);
      return res.status(500).json({ message: 'Failed to update payment term' });
    }

    if (!data) {
      return res.status(404).json({ message: 'Payment term not found' });
    }

    // Update contract status based on payment terms
    await updateContractStatus(contractId, orgId);

    return res.json(data);
  } catch (err) {
    console.error('Unexpected error updating payment term:', err);
    return res.status(500).json({ message: 'Failed to update payment term' });
  }
};

// ✅ DELETE /api/contract/:id/payment-terms/:termId
const deletePaymentTerm = async (req, res) => {
  const { id: contractId, termId } = req.params;

  try {
    const { orgId } = req.auth;

    // 1) 找到 term，确认归属，并拿 invoice_url（里面存的是 s3_key）
    const { data: term, error: termError } = await supabase
      .from('payment_terms')
      .select('id, invoice_url')
      .eq('id', termId)
      .eq('contract_id', contractId)
      .eq('organization_id', orgId)
      .single();

    if (termError || !term) {
      return res.status(404).json({ message: 'Payment term not found for this contract' });
    }

    // 2) 先删 S3 invoice（如果有）
    if (term.invoice_url) {
      try {
        await deleteObjectFromS3(term.invoice_url);
      } catch (e) {
        // 这里我建议：不要因为 S3 删除失败就阻塞 DB 删除（否则用户永远删不掉）
        console.warn('[deletePaymentTerm] failed to delete invoice from S3:', e?.message || e);
      }
    }

    // 3) 删 DB 行
    const { error: delErr } = await supabase
      .from('payment_terms')
      .delete()
      .eq('id', termId)
      .eq('contract_id', contractId)
      .eq('organization_id', orgId);

    if (delErr) {
      return res.status(500).json({ message: 'Failed to delete payment term' });
    }

    // 4) 更新合同状态（因为 payment 少了，是否 abnormal 可能变化）
    await updateContractStatus(contractId, orgId);

    return res.json({ success: true });
  } catch (err) {
    console.error('[deletePaymentTerm] error:', err);
    return res.status(500).json({ message: 'Failed to delete payment term' });
  }
};

// ✅ Daily Status Recalculation - Call this from a cron job/scheduled task
const recalculateAllStatuses = async (req, res) => {
  try {
    const { orgId } = req.auth;
    console.log(`[Daily Job] Starting status recalculation for org: ${orgId}`);

    // 1. Fetch all contracts for this organization
    const { data: contracts, error: contractsError } = await supabase
      .from('contracts')
      .select('*')
      .eq('organization_id', orgId);

    if (contractsError) {
      console.error('Error fetching contracts for recalculation:', contractsError);
      return res.status(500).json({ message: 'Failed to fetch contracts' });
    }

    if (!contracts || contracts.length === 0) {
      console.log('[Daily Job] No contracts found');
      return res.json({ message: 'No contracts to recalculate', updated: 0 });
    }

    // 2. Fetch all payment terms for these contracts
    const contractIds = contracts.map(c => c.id);
    const { data: allPaymentTerms, error: termsError } = await supabase
      .from('payment_terms')
      .select('*')
      .eq('organization_id', orgId)
      .in('contract_id', contractIds);

    if (termsError) {
      console.error('Error fetching payment terms for recalculation:', termsError);
      return res.status(500).json({ message: 'Failed to fetch payment terms' });
    }

    // 3. Group payment terms by contract_id
    const paymentTermsByContract = {};
    (allPaymentTerms || []).forEach(term => {
      if (!paymentTermsByContract[term.contract_id]) {
        paymentTermsByContract[term.contract_id] = [];
      }
      paymentTermsByContract[term.contract_id].push(term);
    });

    let paymentTermsUpdated = 0;
    let contractsUpdated = 0;

    // 4. Recalculate payment term statuses and update contract statuses
    for (const contract of contracts) {
      const contractPaymentTerms = paymentTermsByContract[contract.id] || [];

      // Recalculate payment term statuses
      const recalculatedTerms = await recalculatePaymentTermStatuses(contractPaymentTerms, orgId);
      paymentTermsUpdated += recalculatedTerms.filter((t, i) => t.status !== contractPaymentTerms[i]?.status).length;

      // Update contract status based on payment terms
      const hasOverdue = recalculatedTerms.some(pt => pt.status === 'OVERDUE');
      const newContractStatus = hasOverdue ? 'ABNORMAL' : 'NORMAL';

      // Update contract status in database if it changed
      if (newContractStatus !== contract.status) {
        await supabase
          .from('contracts')
          .update({ status: newContractStatus })
          .eq('id', contract.id)
          .eq('organization_id', orgId);

        contractsUpdated++;
        console.log(`[Daily Job] Updated contract ${contract.id} status: ${contract.status} -> ${newContractStatus}`);
      }
    }

    console.log(`[Daily Job] Completed: ${paymentTermsUpdated} payment terms updated, ${contractsUpdated} contracts updated`);
    return res.json({
      message: 'Status recalculation completed',
      paymentTermsUpdated,
      contractsUpdated,
      totalContracts: contracts.length
    });
  } catch (err) {
    console.error('[Daily Job] Error recalculating statuses:', err);
    return res.status(500).json({ message: 'Failed to recalculate statuses' });
  }
};

// GET /api/contract/:id/original/preview-url
const getOriginalContractPreviewUrl = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("contracts")
      .select("id, s3_key")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    if (!data || !data.s3_key) {
      return res.status(400).json({ message: "No s3_key found" });
    }

    // ===== 【新增】基础信息打印 =====
    console.log("[PreviewURL] s3_key:", data.s3_key);
    console.log("[PreviewURL] AWS_REGION:", process.env.AWS_REGION);
    console.log("[PreviewURL] AWS_ACCESS_KEY_ID exists?", !!process.env.AWS_ACCESS_KEY_ID);
    console.log("[PreviewURL] AWS_SECRET_ACCESS_KEY exists?", !!process.env.AWS_SECRET_ACCESS_KEY);
    console.log("[PreviewURL] AWS_SESSION_TOKEN exists?", !!process.env.AWS_SESSION_TOKEN);

    // ===== 生成 presigned url =====
    const url = await getSignedPreviewUrl(data.s3_key);

    // ===== 【新增】打印最终 URL（关键）=====
    console.log("[PreviewURL] presigned url:", url);

    return res.json({ url });
  } catch (err) {
    console.error("[getOriginalContractPreviewUrl] error:", err);
    return res.status(500).json({ message: "Failed to generate preview url" });
  }
};

// GET /api/contract/:id/original/download-url
const getOriginalContractDownloadUrl = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from('contracts')
      .select('id, s3_key, title, contract_number')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ message: 'Contract not found' });
    if (!data.s3_key) return res.status(400).json({ message: 'No s3_key on this contract' });

    // ✅ IMPORTANT: do NOT force ".pdf" — original file could be jpg/png/pdf
    const extRaw = path.extname(data.s3_key || '').toLowerCase();
    const ext = extRaw && extRaw.length <= 6 ? extRaw : '';

    const baseName = (data.contract_number || data.title || 'Original_Contract')
      .toString()
      .replace(/[\\/:*?"<>|]/g, '-') // windows-safe filename
      .trim();

    const filename = `${baseName}${ext || ''}`;
    const url = await getSignedDownloadUrl(data.s3_key, filename || 'Original_Contract', 300);

    return res.json({ url, filename });
  } catch (err) {
    console.error('[getOriginalContractDownloadUrl] error:', err);
    return res.status(500).json({ message: 'Failed to generate download url' });
  }
};

// ✅ POST /api/contract/:id/payment-terms/:termId/invoice  上传发票并写入 invoice_url（存 s3_key）
const uploadPaymentInvoice = async (req, res) => {
  const { id: contractId, termId } = req.params;

  try {
    const { orgId } = req.auth;

    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    // 1) 校验 payment term 属于当前合同 & org
    const { data: term, error: termError } = await supabase
      .from('payment_terms')
      .select('id, contract_id, organization_id, invoice_url')
      .eq('id', termId)
      .eq('contract_id', contractId)
      .eq('organization_id', orgId)
      .single();

    if (termError || !term) {
      return res.status(404).json({ message: 'Payment term not found for this contract' });
    }

    // 2) 上传到 S3（memoryStorage -> buffer）
    const uploaded = await uploadBufferToS3({
      buffer: req.file.buffer,
      mimetype: req.file.mimetype,
      originalname: req.file.originalname,
      keyPrefix: `invoices/${orgId}/${contractId}/${termId}`,
    });

    // 3) 写数据库：invoice_url 存 s3_key（稳定定位）
    const { data: updated, error: updateErr } = await supabase
      .from('payment_terms')
      .update({ invoice_url: uploaded.s3_key })
      .eq('id', termId)
      .eq('contract_id', contractId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (updateErr) {
      console.error('Supabase error updating invoice_url:', updateErr);
      return res.status(500).json({ message: 'Failed to save invoice url' });
    }

    return res.json(updated);
  } catch (err) {
    console.error('[uploadPaymentInvoice] error:', err);
    return res.status(500).json({ message: 'Failed to upload invoice' });
  }
};

// ✅ GET /api/contract/:id/payment-terms/:termId/invoice/preview-url  获取预览链接（inline）
const getPaymentInvoicePreviewUrl = async (req, res) => {
  const { id: contractId, termId } = req.params;

  try {
    const { orgId } = req.auth;

    const { data: term, error } = await supabase
      .from('payment_terms')
      .select('id, invoice_url')
      .eq('id', termId)
      .eq('contract_id', contractId)
      .eq('organization_id', orgId)
      .single();

    if (error || !term) {
      return res.status(404).json({ message: 'Payment term not found' });
    }

    if (!term.invoice_url) {
      return res.status(400).json({ message: 'No invoice on this payment term' });
    }

    // invoice_url 存的是 s3_key
    const url = await getSignedPreviewUrl(term.invoice_url, 300);
    return res.json({ url });
  } catch (err) {
    console.error('[getPaymentInvoicePreviewUrl] error:', err);
    return res.status(500).json({ message: 'Failed to generate invoice preview url' });
  }
};

// 3. 导出函数，给 routes 用
module.exports = {
  getAllContracts,
  getContractById,
  createContract,
  updateContract,
  getRecentContracts,
  createPaymentTerm,
  updatePaymentTerm,
  recalculateAllStatuses, // For cron job
  getOriginalContractPreviewUrl,
  getOriginalContractDownloadUrl,
  uploadPaymentInvoice,
  getPaymentInvoicePreviewUrl,
  deletePaymentTerm,
  deleteContract,
};
