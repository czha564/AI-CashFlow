const { supabase } = require('../config/supabase');

function clampInt(n, { min, max, fallback }) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(v)));
}

const getCustomers = async ({ limit = 5000, offset = 0 } = {}) => {
    try {
        const safeLimit = clampInt(limit, { min: 1, max: 10000, fallback: 5000 });
        const safeOffset = clampInt(offset, { min: 0, max: 1000000, fallback: 0 });
        const from = safeOffset;
        const to = safeOffset + safeLimit - 1;

        const { data, error } = await supabase
            .from('customers')
            .select('*')
            .range(from, to);

        if (error) throw error;
        return data;
    } catch (error) {
        console.error('Error fetching customer list:', error);
        throw error;
    }
};

// ✅ 新增：按 orgId 过滤 customers
const getCustomersByOrgId = async (orgId, { limit = 5000, offset = 0 } = {}) => {
    try {
        if (!orgId) throw new Error('Missing orgId');

        const safeLimit = clampInt(limit, { min: 1, max: 10000, fallback: 5000 });
        const safeOffset = clampInt(offset, { min: 0, max: 1000000, fallback: 0 });
        const from = safeOffset;
        const to = safeOffset + safeLimit - 1;

        const { data, error } = await supabase
            .from('customers')
            .select('*')
            .eq('organization_id', orgId) // ⚠️ 如果你表里叫 org_id，就改成 'org_id'
            .range(from, to);

        if (error) throw error;
        return data || [];
    } catch (error) {
        console.error('Error fetching customer list by org:', error);
        throw error;
    }
};

const createCustomer = async (customer) => {
    try {
        // Validate required fields
        if (!customer.customer_name || !customer.identity_number || !customer.contact_email) {
            throw new Error('Missing required fields: customer_name, identity_number, and contact_email are required');
        }

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(customer.contact_email)) {
            throw new Error('Invalid email format for contact_email');
        }

        const { data, error } = await supabase
            .from('customers')
            .insert(customer)
            .select()
            .single();

        if (error) {
            // Handle unique constraint violation (duplicate identity_number)
            if (error.code === '23505') {
                if (error.message && error.message.includes('identity_number')) {
                    throw new Error(`A customer with Registration/Tax ID "${customer.identity_number}" already exists. Please use a different ID.`);
                }
                throw new Error('A customer with this information already exists. Please check the Registration/Tax ID.');
            }
            throw error;
        }
        return data;
    } catch (error) {
        console.error('Error adding customer:', error);
        throw error;
    }
};

const getCustomerBehavior = async (id, orgId) => {
    try {
        const { data, error } = await supabase
            .from('view_customer_behavior_stats')
            .select('*')
            .eq('customer_id', id)
            .eq('organization_id', orgId)
            .maybeSingle();

        if (error) throw error;
        return data;
    } catch (err) {
        const { data, error } = await supabase
            .from('view_customer_behavior_stats')
            .select('*')
            .eq('customer_id', id)
            .eq('organization_id', orgId)
            .maybeSingle();

        if (error) {
            throw new Error(`Database error: ${error.message}`);
        }

        return data;
    }
};

//edit customer info
const updateCustomer = async (id, updates) => {
    try {
        if (!id) throw new Error('Missing customer ID');

        // 1. 基础验证：如果提供了 email，则检查格式
        if (updates.contact_email) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(updates.contact_email)) {
                throw new Error('Invalid email format for contact_email');
            }
        }

        // 2. 执行更新
        const { data, error } = await supabase
            .from('customers')
            .update(updates)
            .eq('id', id)
            .select() // 返回更新后的数据
            .single();

        if (error) {
            // 处理唯一性约束冲突 (例如改成了别人已有的税号)
            if (error.code === '23505') {
                throw new Error(`The Registration/Tax ID "${updates.identity_number}" is already in use by another customer.`);
            }
            throw error;
        }

        return data;
    } catch (error) {
        console.error('Error updating customer:', error);
        throw error;
    }
};

// ✅ 新增：删除客户 (带有关联合同检查)
const deleteCustomer = async (id) => {
    try {
        if (!id) throw new Error('Missing customer ID');

        // 1. 安全检查：查询该客户名下是否有合同
        // 使用 { count: 'exact', head: true } 只获取数量，不拉取数据，性能最高
        const { count, error: checkError } = await supabase
            .from('contracts')
            .select('*', { count: 'exact', head: true })
            .eq('customer_id', id);

        if (checkError) throw checkError;

        if (count > 0) {
            const error = new Error('Cannot delete customer: Active contracts exist.');
            error.code = 'HAS_CONTRACTS'; 
            throw error;
        }

        // 2. 执行删除
        const { data, error } = await supabase
            .from('customers')
            .delete()
            .eq('id', id)
            .select() // 返回被删除的数据作为确认
            .single();

        if (error) {
            // 兜底：处理数据库级的外键约束错误 (Error 23503)
            if (error.code === '23503') {
                const fkError = new Error('Cannot delete customer: Linked data exists (Foreign Key Constraint).');
                fkError.code = 'DB_CONSTRAINT_VIOLATION';
                throw fkError;
            }
            throw error;
        }

        return data;
    } catch (error) {
        console.error('Error deleting customer:', error);
        throw error;
    }
};

module.exports = {
    getCustomers,
    getCustomersByOrgId, 
    createCustomer,
    getCustomerBehavior,
    updateCustomer,
    deleteCustomer
};
