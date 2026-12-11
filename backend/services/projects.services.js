const { supabase } = require('../config/supabase');

function clampInt(n, { min, max, fallback }) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(v)));
}

const getProjects = async (organizationId, { limit = 2000, offset = 0 } = {}) => {
    try {
        const safeLimit = clampInt(limit, { min: 1, max: 5000, fallback: 2000 });
        const safeOffset = clampInt(offset, { min: 0, max: 1000000, fallback: 0 });
        const from = safeOffset;
        const to = safeOffset + safeLimit - 1;

        let query = supabase
            .from('projects')
            .select(`
                *,
                contracts (
                    id,
                    contract_number,
                    title,
                    direction,
                    cashflow_type,
                    total_amount,
                    total_paid,
                    customer_id,
                    signed_date,
                    expiration_date,
                    status,
                    created_at
                )
            `)
            .order('created_at', { ascending: false })
            .range(from, to);

        // Filter by organization if provided
        if (organizationId) {
            query = query.eq('organization_id', organizationId);
        }

        const { data, error } = await query;
        if (error) throw error;

        // Calculate project statistics from contracts
        const projectsWithStats = data.map(project => ({
            ...project,
            total_contracts: project.contracts?.length || 0,
            total_revenue: project.contracts?.reduce((sum, contract) => {
                return sum + (parseFloat(contract.total_amount) || 0);
            }, 0) || 0,
            outstanding_amount: project.contracts?.reduce((sum, contract) => {
                const totalAmount = parseFloat(contract.total_amount) || 0;
                const totalPaid = parseFloat(contract.total_paid) || 0;
                return sum + (totalAmount - totalPaid);
            }, 0) || 0
        }));

        return projectsWithStats;
    } catch (error) {
        console.error('Error fetching projects:', error);
        throw error;
    }
}

const createProject = async (projectData) => {
    try {
        // Validate required fields
        if (!projectData.project_name) {
            throw new Error('Missing required field: project_name is required');
        }

        const { data, error } = await supabase
            .from('projects')
            .insert({
                project_name: projectData.project_name,
                organization_id: projectData.organization_id || null
            })
            .select()
            .single();

        if (error) throw error;
        return data;
    } catch (error) {
        console.error('Error creating project:', error);
        throw error;
    }
}

const deleteProject = async (projectId) => {
    try {
        if (!projectId) throw new Error('Project ID is required');

        // 1. 检查该 Project 是否有关联的 Contract
        // 使用 { count: 'exact', head: true } 只查数量，不拉数据，性能最高
        const { count, error: checkError } = await supabase
            .from('contracts')
            .select('*', { count: 'exact', head: true })
            .eq('project_id', projectId);

        if (checkError) throw checkError;

        if (count > 0) {
            const error = new Error('Cannot delete project: Active contracts exist.');
            error.code = 'HAS_CONTRACTS'; 
            throw error;
        }

        // 2. 执行删除
        const { data, error } = await supabase
            .from('projects')
            .delete()
            .eq('id', projectId)
            .select()
            .single();

        if (error) {
            // 兜底：处理数据库级的外键约束错误 (Error 23503)
            if (error.code === '23503') {
                const fkError = new Error('Cannot delete project: Linked data exists (Foreign Key Constraint).');
                fkError.code = 'DB_CONSTRAINT_VIOLATION';
                throw fkError;
            }
            throw error;
        }

        return data;
    } catch (error) {
        console.error('Error deleting project:', error);
        throw error;
    }
};

module.exports = {
    getProjects,
    createProject,
    deleteProject   
}