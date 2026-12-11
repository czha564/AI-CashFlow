const { supabase } = require('../config/supabase');

// Get notification data including pending/overdue payments and financial summary
const getNotificationData = async (organizationId) => {
    try {
        // Calculate start of current month (only show current month and future)
        const today = new Date();
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const startOfMonthStr = startOfMonth.toISOString().split('T')[0];

        // Get pending payments (only current month and future)
        const { data: pendingPayments, error: pendingError } = await supabase
            .from('payment_terms')
            .select(`
                *,
                contracts!inner(
                    contract_number,
                    title,
                    customer_id,
                    direction
                )
            `)
            .eq('organization_id', organizationId)
            .neq('status', 'PAID')
            .gte('due_date', startOfMonthStr) // Only show from current month onwards
            .order('due_date', { ascending: true });

        if (pendingError) {
            console.error('Pending payments error:', pendingError);
            throw pendingError;
        }

        // Fetch customer names separately
        const customerIds = [...new Set(pendingPayments?.map(p => p.contracts?.customer_id).filter(Boolean))];
        const { data: customers } = await supabase
            .from('customers')
            .select('id, customer_name')
            .in('id', customerIds);

        // Map customer names to payments
        const customerMap = {};
        customers?.forEach(c => {
            customerMap[c.id] = c.customer_name;
        });

        const enrichedPendingPayments = pendingPayments?.map(payment => ({
            ...payment,
            // Keep payment term's direction - it's more accurate than contract direction
            contracts: {
                ...payment.contracts,
                customer_name: customerMap[payment.contracts?.customer_id] || 'Unknown'
            }
        }));

        // Get overdue payments (only current month and future)
        const todayStr = today.toISOString().split('T')[0];
        const { data: overduePayments, error: overdueError } = await supabase
            .from('payment_terms')
            .select(`
                *,
                contracts!inner(
                    contract_number,
                    title,
                    customer_id,
                    direction
                )
            `)
            .eq('organization_id', organizationId)
            .neq('status', 'PAID')
            .lt('due_date', todayStr)
            .gte('due_date', startOfMonthStr) // Only show overdue from current month onwards
            .order('due_date', { ascending: true });

        if (overdueError) {
            console.error('Overdue payments error:', overdueError);
            throw overdueError;
        }

        const enrichedOverduePayments = overduePayments?.map(payment => ({
            ...payment,
            // Keep payment term's direction - it's more accurate than contract direction
            contracts: {
                ...payment.contracts,
                customer_name: customerMap[payment.contracts?.customer_id] || 'Unknown'
            }
        }));

        // Get organization cash balance
        const { data: orgData, error: orgError } = await supabase
            .from('organizations')
            .select('base_cash_balance, min_safe_balance')
            .eq('id', organizationId)
            .maybeSingle();

        if (orgError) {
            console.error('Organization data error:', orgError);
            throw orgError;
        }

        // Calculate summary statistics
        const totalPending = enrichedPendingPayments?.reduce((sum, payment) =>
            sum + (parseFloat(payment.amount) || 0), 0) || 0;

        const totalOverdue = enrichedOverduePayments?.reduce((sum, payment) =>
            sum + (parseFloat(payment.amount) || 0), 0) || 0;

        return {
            pendingPayments: enrichedPendingPayments,
            overduePayments: enrichedOverduePayments,
            cashBalance: orgData?.base_cash_balance || 0,
            minSafeBalance: orgData?.min_safe_balance || 0,
            totalPending,
            totalOverdue,
            pendingCount: enrichedPendingPayments?.length || 0,
            overdueCount: enrichedOverduePayments?.length || 0
        };
    } catch (error) {
        console.error('getNotificationData error:', error);
        throw new Error(error.message || 'Failed to fetch notification data');
    }
};

// Get all payment terms grouped by due_date for calendar display
const getCalendarData = async (organizationId, startDate, endDate) => {
    try {
        let query = supabase
            .from('payment_terms')
            .select(`
                id,
                due_date,
                amount,
                status,
                direction,
                stage_name,
                contracts!inner(
                    contract_number,
                    title,
                    customer_id,
                    direction
                )
            `)
            .eq('organization_id', organizationId)
            .neq('status', 'PAID')
            .not('due_date', 'is', null)
            .order('due_date', { ascending: true });

        // Add date range filters if provided
        if (startDate) {
            query = query.gte('due_date', startDate);
        }
        if (endDate) {
            query = query.lte('due_date', endDate);
        }

        const { data, error } = await query;

        if (error) {
            console.error('Calendar data error:', error);
            throw error;
        }

        // Fetch customer names
        const customerIds = [...new Set(data?.map(p => p.contracts?.customer_id).filter(Boolean))];
        const { data: customers } = await supabase
            .from('customers')
            .select('id, customer_name')
            .in('id', customerIds);

        const customerMap = {};
        customers?.forEach(c => {
            customerMap[c.id] = c.customer_name;
        });

        // Enrich data with customer names
        const enrichedData = data?.map(payment => ({
            ...payment,
            // Keep payment term's direction - it's more accurate than contract direction
            contracts: {
                ...payment.contracts,
                customer_name: customerMap[payment.contracts?.customer_id] || 'Unknown'
            }
        }));

        // Group payments by date
        const groupedByDate = {};
        enrichedData?.forEach(payment => {
            const date = payment.due_date;
            if (!groupedByDate[date]) {
                groupedByDate[date] = [];
            }
            groupedByDate[date].push(payment);
        });

        return groupedByDate;
    } catch (error) {
        console.error('getCalendarData error:', error);
        throw new Error(error.message || 'Failed to fetch calendar data');
    }
};

// Get payment details for a specific date
const getPaymentsByDate = async (organizationId, date) => {
    try {
        const { data, error } = await supabase
            .from('payment_terms')
            .select(`
                *,
                contracts!inner(
                    id,
                    contract_number,
                    title,
                    direction,
                    cashflow_type,
                    total_amount,
                    customer_id,
                    project_id
                ),
                payment_policies(
                    name,
                    policy_type,
                    days_value
                )
            `)
            .eq('organization_id', organizationId)
            .eq('due_date', date)
            .order('amount', { ascending: false });

        if (error) {
            console.error('Payments by date error:', error);
            throw error;
        }

        // Fetch related data
        const customerIds = [...new Set(data?.map(p => p.contracts?.customer_id).filter(Boolean))];
        const projectIds = [...new Set(data?.map(p => p.contracts?.project_id).filter(Boolean))];

        const [customersResult, projectsResult] = await Promise.all([
            supabase.from('customers').select('id, customer_name, contact_person, contact_email').in('id', customerIds),
            supabase.from('projects').select('id, project_name').in('id', projectIds)
        ]);

        const customerMap = {};
        customersResult.data?.forEach(c => {
            customerMap[c.id] = c;
        });

        const projectMap = {};
        projectsResult.data?.forEach(p => {
            projectMap[p.id] = p;
        });

        // Enrich data
        const enrichedData = data?.map(payment => ({
            ...payment,
            // Keep payment term's direction - it's more accurate than contract direction
            contracts: {
                ...payment.contracts,
                customers: customerMap[payment.contracts?.customer_id] || null,
                projects: projectMap[payment.contracts?.project_id] || null
            }
        }));

        return enrichedData || [];
    } catch (error) {
        console.error('getPaymentsByDate error:', error);
        throw new Error(error.message || 'Failed to fetch payments by date');
    }
};

module.exports = {
    getNotificationData,
    getCalendarData,
    getPaymentsByDate
};