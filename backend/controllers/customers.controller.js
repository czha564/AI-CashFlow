const { getCustomersByOrgId, createCustomer, getCustomerBehavior, updateCustomer, deleteCustomer } = require('../services/customers.services');

function parsePaging(query) {
  const limit = query?.limit != null ? Number(query.limit) : undefined;
  const offset = query?.offset != null ? Number(query.offset) : undefined;
  return {
    limit: Number.isFinite(limit) ? limit : undefined,
    offset: Number.isFinite(offset) ? offset : undefined
  };
}

const getCustomersController = async (req, res) => {
  try {
    // Use organization_id from authenticated user
    const orgId = req.auth?.orgId;
    if (!orgId) {
      return res.status(403).json({ error: 'No organization associated with user' });
    }
    const paging = parsePaging(req.query);
    const customers = await getCustomersByOrgId(orgId, paging);
    res.status(200).json(customers);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

const createCustomerController = async (req, res) => {
  try {
    // Use organization_id from authenticated user
    const orgId = req.auth?.orgId;
    if (!orgId) {
      return res.status(403).json({ error: 'No organization associated with user' });
    }
    const customer = await createCustomer({
      ...req.body,
      organization_id: orgId  // Always use the authenticated user's org
    });
    res.status(201).json(customer);
  } catch (error) {
    const msg = error?.message || 'Server error';

    // Basic classification for better client UX (avoid reporting duplicates as 500)
    if (msg.includes('already exists') || msg.includes('Registration/Tax ID')) {
      return res.status(409).json({ error: msg });
    }
    if (msg.toLowerCase().includes('missing required fields') || msg.toLowerCase().includes('invalid email')) {
      return res.status(400).json({ error: msg });
    }

    res.status(500).json({ error: msg });
  }
}


const getCustomerBehaviorController = async (req, res) => {
  const { id } = req.params;
  const { orgId } = req.auth;

  try {
    const data = await getCustomerBehavior(id, orgId);
    if (!data) {
      return res.json(createEmptyStats(id));
    }

    // 计算信用分 (Trust Score)
    // 逻辑：满分100。每发生一笔 Overdue 扣 5 分，每平均逾期 1 天扣 1 分。
    let trustScore = 100;
    const inTotal = Number(data.in_total_count || 0);
    const inOverdueCount = Number(data.in_overdue_count || 0);
    const inAvgDays = Number(data.in_avg_overdue_days || 0);

    // 只有当有收款行为时才进行评分，否则默认为 100 (或 N/A)
    if (inTotal > 0) {
      trustScore -= (inOverdueCount * 5); // 频次惩罚
      trustScore -= Math.floor(inAvgDays); // 程度惩罚
    }

    // 限制分数区间 [0, 100]
    trustScore = Math.max(0, Math.min(100, trustScore));

    // 4. 格式化数据返回给前端
    const responseData = {
      clientId: data.customer_id,
      clientName: data.customer_name,
      creditScore: trustScore,
      lastTransactionDate: data.last_transaction_date ? data.last_transaction_date.split('T')[0] : 'N/A',

      // INCOMING (资金入账)
      receivables: {
        total: {
          count: Number(data.in_total_count),
          amount: Number(data.in_total_amount)
        },
        onTime: {
          count: Number(data.in_ontime_count),
          amount: Number(data.in_ontime_amount)
        },
        overdue: {
          count: Number(data.in_overdue_count),
          amount: Number(data.in_overdue_amount),
          avgOverdueDays: Math.round(Number(data.in_avg_overdue_days)),
          maxOverdueDays: Number(data.in_max_overdue_days)
        },
        // 准时率：OnTime / Total
        onTimeRate: inTotal > 0 ? (Number(data.in_ontime_count) / inTotal) : 1.0
      },

      // OUTGOING (资金出账)
      payables: {
        total: {
          count: Number(data.out_total_count),
          amount: Number(data.out_total_amount)
        },
        onTime: {
          count: Number(data.out_ontime_count),
          amount: Number(data.out_ontime_amount)
        },
        overdue: {
          count: Number(data.out_overdue_count),
          amount: Number(data.out_overdue_amount),
          avgOverdueDays: Math.round(Number(data.out_avg_overdue_days)),
          maxOverdueDays: Number(data.out_max_overdue_days)
        },
        onTimeRate: Number(data.out_total_count) > 0
          ? (Number(data.out_ontime_count) / Number(data.out_total_count))
          : 1.0
      }
    };

    return res.json(responseData);

  } catch (err) {
    console.error('Unexpected error:', err);
    return res.status(500).json({ message: 'Server Error' });
  }
};


const createEmptyStats = (id) => ({
  clientId: id,
  clientName: '',
  creditScore: 100, // 默认满分
  lastTransactionDate: 'N/A',
  receivables: {
    total: { count: 0, amount: 0 },
    onTime: { count: 0, amount: 0 },
    overdue: { count: 0, amount: 0, avgOverdueDays: 0, maxOverdueDays: 0 },
    onTimeRate: 1
  },
  payables: {
    total: { count: 0, amount: 0 },
    onTime: { count: 0, amount: 0 },
    overdue: { count: 0, amount: 0, avgOverdueDays: 0, maxOverdueDays: 0 },
    onTimeRate: 1
  }
});

// ---------- Customer Name Matching (for AI extraction) ----------

function normName(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/[.,]/g, '')
    .replace(/\b(ltd|limited|co|company|pty)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// 移除公司后缀，提取核心公司名（用于模糊匹配）
function removeCompanySuffix(name) {
  if (!name) return '';
  const normalized = normName(name);
  
  // 常见的公司后缀（按长度从长到短排序，避免部分匹配问题）
  const suffixes = [
    'limited liability company',
    'public limited company',
    'private limited company',
    'limited liability partnership',
    'professional limited liability',
    'limited liability',
    'corporation',
    'incorporated',
    'company limited',
    'limited',
    'ltd',
    'llc',
    'inc',
    'corp',
    'co',
    'pty',
    'gmbh',
    'sa',
    'ag',
    'company',
    'companies',
  ];
  
  let cleaned = normalized;
  for (const suffix of suffixes) {
    const regex = new RegExp(`\\s*\\b${suffix}\\b\\.?\\s*$`, 'i');
    cleaned = cleaned.replace(regex, '').trim();
  }
  
  return cleaned;
}

// 模糊匹配：支持 "Delphi Analytics Ltd." 匹配 "Delphi Analytics"
function isFuzzyMatchCustomer(extractedName, registeredName) {
  if (!extractedName || !registeredName) return false;
  
  // 1. 先尝试精确匹配（使用现有的 normName）
  const normExtracted = normName(extractedName);
  const normRegistered = normName(registeredName);
  
  if (normExtracted === normRegistered) {
    return true;
  }
  
  // 2. 移除后缀后比较核心名称
  const extractedCore = removeCompanySuffix(extractedName);
  const registeredCore = removeCompanySuffix(registeredName);
  
  if (extractedCore && registeredCore) {
    // 核心名称完全匹配
    if (extractedCore === registeredCore) {
      return true;
    }
    
    // 一个包含另一个（双向检查）
    if (extractedCore.includes(registeredCore) || registeredCore.includes(extractedCore)) {
      return true;
    }
  }
  
  // 3. 如果核心名称太短（少于3个字符），回退到原始名称的部分匹配
  if (normExtracted.length >= 3 && normRegistered.length >= 3) {
    if (normExtracted.includes(normRegistered) || normRegistered.includes(normExtracted)) {
      return true;
    }
  }
  
  return false;
}

const matchCustomerController = async (req, res) => {
  try {
    const extractedName = req.body?.extractedName;

    if (!extractedName || !String(extractedName).trim()) {
      return res.status(400).json({
        matched: false,
        suggested_name: null,
        reason: 'missing extractedName',
      });
    }

    const { orgId } = req.auth;
    const customers = await getCustomersByOrgId(orgId);

    // 使用模糊匹配查找客户
    const hit = customers.find(c => isFuzzyMatchCustomer(extractedName, c.customer_name));

    if (hit) {
      console.log(`[matchCustomerController] ✅ Fuzzy match: "${extractedName}" matches "${hit.customer_name}"`);
      return res.json({
        matched: true,
        customer: { id: hit.id, customer_name: hit.customer_name },
        confidence: 1.0,
      });
    }

    console.log(`[matchCustomerController] ⚠️ No match found for: "${extractedName}"`);
    return res.json({
      matched: false,
      suggested_name: extractedName.trim(),
    });

  } catch (error) {
    console.error('[matchCustomerController]', error);
    return res.status(500).json({
      matched: false,
      error: 'Server error',
    });
  }
};

const updateCustomerController = async (req, res) => {
  const { id } = req.params;
  const updates = req.body;

  try {
    // 可以在这里加一层校验，防止用户修改非法字段
    delete updates.id; 
    delete updates.organization_id; 
    delete updates.created_at;

    const updatedCustomer = await updateCustomer(id, updates);
    
    if (!updatedCustomer) {
        return res.status(404).json({ error: 'Customer not found' });
    }
    res.status(200).json(updatedCustomer);
  } catch (error) {
    const msg = error?.message || 'Server error';

    // 处理唯一性冲突 (例如改名后跟现有税号冲突)
    if (msg.includes('already in use') || msg.includes('unique constraint')) {
      return res.status(409).json({ error: msg });
    }
    // 处理格式错误
    if (msg.includes('Invalid email')) {
      return res.status(400).json({ error: msg });
    }

    console.error('Update Customer Error:', error);
    res.status(500).json({ error: msg });
  }
};

const deleteCustomerController = async (req, res) => {
  const { id } = req.params;

  try {
    const deletedCustomer = await deleteCustomer(id);
    res.status(200).json({ 
      success: true, 
      message: 'Customer deleted successfully',
      data: deletedCustomer 
    });
  } catch (error) {

    if (error.code === 'HAS_CONTRACTS') {
      return res.status(409).json({ 
        error: error.message,
        code: 'HAS_CONTRACTS' 
      });
    }

    if (error.code === 'DB_CONSTRAINT_VIOLATION') {
      return res.status(409).json({ 
        error: 'Cannot delete: Customer is linked to other records.',
        code: 'DB_CONSTRAINT_VIOLATION'
      });
    }

    console.error('Delete Customer Error:', error);
    res.status(500).json({ error: error.message || 'Server error' });
  }
};

module.exports = {
  getCustomersController,
  createCustomerController,
  getCustomerBehaviorController,
  matchCustomerController,
  updateCustomerController,
  deleteCustomerController

};
