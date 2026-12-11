-- Supabase RPC: 聚合 Cashflow Insight 输入，减少把明细塞进 LLM 的 token 成本
-- 说明：
-- - 逾期定义：due_date < p_today（即“到期日+1天”开始算逾期）
-- - 账龄桶：0-15 / 16-30 / 31-45 / 46-60 / 61-90 / 90+
-- - outstanding_amount：PARTIAL 按 amount - paid_amount，其它未付按 amount
-- - paid_cash_amount：paid_amount 优先，否则 amount

create or replace function public.get_cashflow_insight_agg_v2(
  p_org_id uuid,
  p_today date,
  p_upcoming_end date,
  p_paid_start date,
  p_paid_end date
)
returns jsonb
language plpgsql
security definer
as $$
declare
  result jsonb;
begin
  with base_open_overdue as (
    select
      pt.id,
      pt.due_date,
      pt.paid_date,
      pt.amount,
      pt.paid_amount,
      pt.status,
      pt.direction,
      pt.stage_name,
      c.contract_number,
      c.title as contract_title,
      cu.customer_name,
      -- Prefer real customer name; fallback to contract title/number so LLM doesn't say "UNKNOWN"
      coalesce(cu.customer_name, nullif(c.title,''), nullif(c.contract_number,''), 'UNMAPPED_COUNTERPARTY') as counterparty_label,
      greatest((p_today - pt.due_date), 0) as overdue_days,
      case
        when upper(coalesce(pt.status::text, '')) = 'PARTIAL'
          then greatest(coalesce(pt.amount,0) - coalesce(pt.paid_amount,0), 0)
        else coalesce(pt.amount,0)
      end as outstanding_amount
    from payment_terms pt
    left join contracts c on c.id = pt.contract_id
    left join customers cu on cu.id = c.customer_id
    where
      pt.organization_id = p_org_id
      and pt.due_date is not null
      and pt.due_date < p_today
      and (pt.status is null or upper(pt.status::text) <> 'PAID')
  ),
  base_upcoming_due as (
    select
      pt.id,
      pt.due_date,
      pt.paid_date,
      pt.amount,
      pt.paid_amount,
      pt.status,
      pt.direction,
      pt.stage_name,
      c.contract_number,
      c.title as contract_title,
      cu.customer_name,
      coalesce(cu.customer_name, nullif(c.title,''), nullif(c.contract_number,''), 'UNMAPPED_COUNTERPARTY') as counterparty_label,
      greatest((pt.due_date - p_today), 0) as days_until_due,
      case
        when upper(coalesce(pt.status::text, '')) = 'PARTIAL'
          then greatest(coalesce(pt.amount,0) - coalesce(pt.paid_amount,0), 0)
        else coalesce(pt.amount,0)
      end as outstanding_amount
    from payment_terms pt
    left join contracts c on c.id = pt.contract_id
    left join customers cu on cu.id = c.customer_id
    where
      pt.organization_id = p_org_id
      and pt.due_date is not null
      and pt.due_date >= p_today
      and pt.due_date <= p_upcoming_end
      and (pt.status is null or upper(pt.status::text) <> 'PAID')
  ),
  base_paid_in_period as (
    select
      pt.id,
      pt.due_date,
      pt.paid_date,
      pt.amount,
      pt.paid_amount,
      pt.status,
      pt.direction,
      pt.stage_name,
      c.contract_number,
      c.title as contract_title,
      cu.customer_name,
      coalesce(cu.customer_name, nullif(c.title,''), nullif(c.contract_number,''), 'UNMAPPED_COUNTERPARTY') as counterparty_label,
      case
        when coalesce(pt.paid_amount,0) > 0 then coalesce(pt.paid_amount,0)
        else coalesce(pt.amount,0)
      end as paid_cash_amount
    from payment_terms pt
    left join contracts c on c.id = pt.contract_id
    left join customers cu on cu.id = c.customer_id
    where
      pt.organization_id = p_org_id
      and pt.paid_date is not null
      and pt.paid_date >= p_paid_start
      and pt.paid_date <= p_paid_end
      -- pt.status is an enum in some schemas; coalesce(pt.status,'') would try to cast '' to enum and fail.
      and upper(coalesce(pt.status::text,'')) in ('PAID','PARTIAL')
  ),
  base_paid_late_in_period as (
    select
      pt.id,
      pt.due_date,
      pt.paid_date,
      pt.amount,
      pt.paid_amount,
      pt.status,
      pt.direction,
      pt.stage_name,
      c.contract_number,
      c.title as contract_title,
      cu.customer_name,
      coalesce(cu.customer_name, nullif(c.title,''), nullif(c.contract_number,''), 'UNMAPPED_COUNTERPARTY') as counterparty_label,
      case
        when coalesce(pt.paid_amount,0) > 0 then coalesce(pt.paid_amount,0)
        else coalesce(pt.amount,0)
      end as paid_cash_amount,
      greatest((pt.paid_date - pt.due_date), 0) as days_late
    from payment_terms pt
    left join contracts c on c.id = pt.contract_id
    left join customers cu on cu.id = c.customer_id
    where
      pt.organization_id = p_org_id
      and pt.paid_date is not null
      and pt.due_date is not null
      and pt.paid_date >= p_paid_start
      and pt.paid_date <= p_paid_end
      and pt.paid_date > pt.due_date
      and upper(coalesce(pt.status::text,'')) in ('PAID','PARTIAL')
  ),
  open_overdue_aging as (
    select
      direction,
      case
        when overdue_days between 0 and 15 then '0-15'
        when overdue_days between 16 and 30 then '16-30'
        when overdue_days between 31 and 45 then '31-45'
        when overdue_days between 46 and 60 then '46-60'
        when overdue_days between 61 and 90 then '61-90'
        else '90+'
      end as bucket,
      count(*) as cnt,
      sum(outstanding_amount) as amt
    from base_open_overdue
    group by 1,2
  ),
  open_overdue_dir as (
    select direction, count(*) as cnt, sum(outstanding_amount) as amt
    from base_open_overdue
    group by 1
  ),
  top_overdue_customers as (
    select
      customer_name,
      direction,
      sum(outstanding_amount) as outstanding_amount
    from base_open_overdue
    group by 1,2
    order by outstanding_amount desc
    limit 8
  ),
  top_overdue_items as (
    select
      id,
      direction,
      status,
      due_date,
      overdue_days,
      outstanding_amount,
      contract_number,
      contract_title,
      customer_name,
      stage_name
    from base_open_overdue
    order by outstanding_amount desc
    limit 8
  ),
  top_overdue_items_by_overdue_days as (
    -- AR-only: oldest overdue invoices (tie-breaker: larger outstanding first)
    select
      id,
      direction,
      status,
      due_date,
      overdue_days,
      outstanding_amount,
      contract_number,
      contract_title,
      customer_name,
      stage_name
    from base_open_overdue
    where upper(coalesce(direction::text,'')) = 'RECEIVABLE'
    order by overdue_days desc, outstanding_amount desc
    limit 8
  ),
  upcoming_dir as (
    select direction, count(*) as cnt, sum(outstanding_amount) as amt
    from base_upcoming_due
    group by 1
  ),
  upcoming_aging as (
    select
      direction,
      case
        when days_until_due between 0 and 15 then '0-15'
        when days_until_due between 16 and 30 then '16-30'
        else '30+'
      end as bucket,
      count(*) as cnt,
      sum(outstanding_amount) as amt
    from base_upcoming_due
    group by 1,2
  ),
  upcoming_top_items_mixed as (
    -- Mixed evidence pool: ensure BOTH directions appear (RECEIVABLE & PAYABLE),
    -- otherwise AP/AR top-3 sections can show "None identified" even when totals are non-zero.
    with ranked as (
      select
        id,
        direction,
        status,
        due_date,
        days_until_due,
        outstanding_amount,
        contract_number,
        contract_title,
        customer_name,
        stage_name,
        row_number() over (
          partition by upper(coalesce(direction::text,'UNKNOWN'))
          order by outstanding_amount desc
        ) as rn
      from base_upcoming_due
    )
    select
      id,
      direction,
      status,
      due_date,
      days_until_due,
      outstanding_amount,
      contract_number,
      contract_title,
      customer_name,
      stage_name
    from ranked
    where rn <= 4
    order by outstanding_amount desc
    limit 8
  ),
  upcoming_top_items_by_due_date as (
    -- Mixed evidence pool: earliest due per direction (tie-breaker: larger outstanding first)
    with ranked as (
      select
        id,
        direction,
        status,
        due_date,
        days_until_due,
        outstanding_amount,
        contract_number,
        contract_title,
        customer_name,
        stage_name,
        row_number() over (
          partition by upper(coalesce(direction::text,'UNKNOWN'))
          order by due_date asc, outstanding_amount desc
        ) as rn
      from base_upcoming_due
      where due_date is not null
    )
    select
      id,
      direction,
      status,
      due_date,
      days_until_due,
      outstanding_amount,
      contract_number,
      contract_title,
      customer_name,
      stage_name
    from ranked
    where rn <= 4
    order by due_date asc, outstanding_amount desc
    limit 8
  ),
  open_overdue_totals as (
    select
      coalesce(sum(outstanding_amount),0) as total_all,
      coalesce(sum(outstanding_amount) filter (where upper(coalesce(direction::text,''))='RECEIVABLE'),0) as total_in,
      coalesce(sum(outstanding_amount) filter (where upper(coalesce(direction::text,''))='PAYABLE'),0) as total_out
    from base_open_overdue
  ),
  open_overdue_top5_concentration as (
    -- 按客户聚合后取 Top5，再除以总额，给出“集中度”证据
    with cust as (
      select
        upper(coalesce(direction::text,'UNKNOWN')) as direction,
        coalesce(counterparty_label,'UNMAPPED_COUNTERPARTY') as customer_name,
        sum(outstanding_amount) as amt
      from base_open_overdue
      group by 1,2
    ),
    top5_all as (
      select coalesce(sum(amt),0) as amt from (select amt from cust order by amt desc limit 5) t
    ),
    top5_in as (
      select coalesce(sum(amt),0) as amt from (select amt from cust where direction='RECEIVABLE' order by amt desc limit 5) t
    ),
    top5_out as (
      select coalesce(sum(amt),0) as amt from (select amt from cust where direction='PAYABLE' order by amt desc limit 5) t
    )
    select
      (select amt from top5_all) as top5_all_amt,
      (select amt from top5_in) as top5_in_amt,
      (select amt from top5_out) as top5_out_amt
  ),
  open_overdue_risk_bucket as (
    -- 风险账龄占比（AR-only）：RECEIVABLE 的 61-90 与 90+ 金额（结构性风险信号）
    select
      coalesce(
        sum(outstanding_amount)
        filter (
          where overdue_days between 61 and 90
            and upper(coalesce(direction::text,'')) = 'RECEIVABLE'
        ),
        0
      ) as amt_61_90,
      coalesce(
        sum(outstanding_amount)
        filter (
          where overdue_days > 90
            and upper(coalesce(direction::text,'')) = 'RECEIVABLE'
        ),
        0
      ) as amt_90_plus
    from base_open_overdue
  ),
  paid_late_dir as (
    select upper(coalesce(direction::text,'UNKNOWN')) as direction,
           count(*) as cnt,
           sum(paid_cash_amount) as amt,
           avg(days_late) as avg_days_late,
           max(days_late) as max_days_late
    from base_paid_late_in_period
    group by 1
  ),
  paid_late_top_items as (
    select
      direction,
      status,
      due_date,
      paid_date,
      days_late,
      paid_cash_amount,
      contract_number,
      contract_title,
      customer_name,
      stage_name
    from base_paid_late_in_period
    order by paid_cash_amount desc
    limit 8
  ),
  -- 稳定的“规则分类”：从 stage_name/contract_title/customer_name 中取关键词
  payable_category as (
    select
      case
        when lower(coalesce(stage_name,'')) ~ '(rent|lease)' or lower(coalesce(contract_title,'')) ~ '(rent|lease)' then 'RENT_LEASE'
        when lower(coalesce(stage_name,'')) ~ '(salary|wage|payroll)' or lower(coalesce(contract_title,'')) ~ '(salary|wage|payroll)' then 'SALARY_WAGES'
        when lower(coalesce(stage_name,'')) ~ '(tax|gst|vat|ird)' or lower(coalesce(contract_title,'')) ~ '(tax|gst|vat|ird)' then 'TAX'
        when lower(coalesce(stage_name,'')) ~ '(utilit|power|electric|water|gas|internet)' or lower(coalesce(contract_title,'')) ~ '(utilit|power|electric|water|gas|internet)' then 'UTILITIES'
        when lower(coalesce(stage_name,'')) ~ '(marketing|ads|adwords|seo|social)' or lower(coalesce(contract_title,'')) ~ '(marketing|ads|adwords|seo|social)' then 'MARKETING'
        when lower(coalesce(stage_name,'')) ~ '(material|supply|inventory)' or lower(coalesce(contract_title,'')) ~ '(material|supply|inventory)' then 'MATERIALS'
        when lower(coalesce(stage_name,'')) ~ '(subcontract|contractor|labour)' or lower(coalesce(contract_title,'')) ~ '(subcontract|contractor|labour)' then 'SUBCONTRACTORS'
        when lower(coalesce(stage_name,'')) ~ '(insurance)' or lower(coalesce(contract_title,'')) ~ '(insurance)' then 'INSURANCE'
        when lower(coalesce(stage_name,'')) ~ '(loan|interest)' or lower(coalesce(contract_title,'')) ~ '(loan|interest)' then 'LOAN_INTEREST'
        when lower(coalesce(stage_name,'')) ~ '(software|subscription|license|licence|saas)' or lower(coalesce(contract_title,'')) ~ '(software|subscription|license|licence|saas)' then 'SOFTWARE_SUBS'
        when lower(coalesce(stage_name,'')) ~ '(travel|flight|hotel|uber|taxi)' or lower(coalesce(contract_title,'')) ~ '(travel|flight|hotel|uber|taxi)' then 'TRAVEL'
        when lower(coalesce(stage_name,'')) ~ '(legal|accounting|consult)' or lower(coalesce(contract_title,'')) ~ '(legal|accounting|consult)' then 'PRO_SERVICES'
        else 'OTHER'
      end as category,
      paid_cash_amount,
      counterparty_label,
      customer_name,
      contract_title
    from base_paid_in_period
    where upper(coalesce(direction::text,'')) = 'PAYABLE'
  ),
  payable_category_sum as (
    select category, sum(paid_cash_amount) as cash_amount
    from payable_category
    group by 1
    order by cash_amount desc
    limit 10
  ),
  payable_vendor_sum as (
    select coalesce(counterparty_label,'UNMAPPED_COUNTERPARTY') as counterparty, sum(paid_cash_amount) as cash_amount
    from payable_category
    group by 1
    order by cash_amount desc
    limit 10
  )
  ,
  -- upcoming PAYABLE：未来30天应付的类别/对手方结构（支出控制的“未来压力”）
  payable_upcoming_category as (
    select
      case
        when lower(coalesce(stage_name,'')) ~ '(rent|lease)' or lower(coalesce(contract_title,'')) ~ '(rent|lease)' then 'RENT_LEASE'
        when lower(coalesce(stage_name,'')) ~ '(salary|wage|payroll)' or lower(coalesce(contract_title,'')) ~ '(salary|wage|payroll)' then 'SALARY_WAGES'
        when lower(coalesce(stage_name,'')) ~ '(tax|gst|vat|ird)' or lower(coalesce(contract_title,'')) ~ '(tax|gst|vat|ird)' then 'TAX'
        when lower(coalesce(stage_name,'')) ~ '(utilit|power|electric|water|gas|internet)' or lower(coalesce(contract_title,'')) ~ '(utilit|power|electric|water|gas|internet)' then 'UTILITIES'
        when lower(coalesce(stage_name,'')) ~ '(marketing|ads|adwords|seo|social)' or lower(coalesce(contract_title,'')) ~ '(marketing|ads|adwords|seo|social)' then 'MARKETING'
        when lower(coalesce(stage_name,'')) ~ '(material|supply|inventory)' or lower(coalesce(contract_title,'')) ~ '(material|supply|inventory)' then 'MATERIALS'
        when lower(coalesce(stage_name,'')) ~ '(subcontract|contractor|labour)' or lower(coalesce(contract_title,'')) ~ '(subcontract|contractor|labour)' then 'SUBCONTRACTORS'
        when lower(coalesce(stage_name,'')) ~ '(insurance)' or lower(coalesce(contract_title,'')) ~ '(insurance)' then 'INSURANCE'
        when lower(coalesce(stage_name,'')) ~ '(loan|interest)' or lower(coalesce(contract_title,'')) ~ '(loan|interest)' then 'LOAN_INTEREST'
        when lower(coalesce(stage_name,'')) ~ '(software|subscription|license|licence|saas)' or lower(coalesce(contract_title,'')) ~ '(software|subscription|license|licence|saas)' then 'SOFTWARE_SUBS'
        when lower(coalesce(stage_name,'')) ~ '(travel|flight|hotel|uber|taxi)' or lower(coalesce(contract_title,'')) ~ '(travel|flight|hotel|uber|taxi)' then 'TRAVEL'
        when lower(coalesce(stage_name,'')) ~ '(legal|accounting|consult)' or lower(coalesce(contract_title,'')) ~ '(legal|accounting|consult)' then 'PRO_SERVICES'
        else 'OTHER'
      end as category,
      outstanding_amount,
      counterparty_label,
      customer_name,
      contract_title,
      days_until_due
    from base_upcoming_due
    where upper(coalesce(direction::text,'')) = 'PAYABLE'
  ),
  payable_upcoming_category_sum as (
    select category, sum(outstanding_amount) as outstanding_amount
    from payable_upcoming_category
    group by 1
    order by outstanding_amount desc
    limit 10
  ),
  payable_upcoming_vendor_sum as (
    select coalesce(counterparty_label,'UNMAPPED_COUNTERPARTY') as counterparty, sum(outstanding_amount) as outstanding_amount
    from payable_upcoming_category
    group by 1
    order by outstanding_amount desc
    limit 10
  ),
  -- 条款执行：actual terms vs policy/custom terms（用于“原因”证据链）
  base_terms as (
    select
      upper(coalesce(pt.direction::text,'UNKNOWN')) as direction,
      greatest((pt.due_date - pt.invoice_date), 0) as term_days_actual,
      coalesce(pt.custom_days_offset, pp.days_value) as term_days_contract,
      greatest((pt.due_date - pt.invoice_date), 0) - coalesce(pt.custom_days_offset, pp.days_value, 0) as term_variance_days
    from payment_terms pt
    left join payment_policies pp on pp.name = pt.payment_policy_name
    where
      pt.organization_id = p_org_id
      and pt.invoice_date is not null
      and pt.due_date is not null
      and pt.due_date >= p_paid_start
      and pt.due_date <= p_paid_end
  ),
  term_stats as (
    select
      direction,
      count(*) as cnt,
      percentile_cont(0.5) within group (order by term_days_actual) as term_days_actual_p50,
      percentile_cont(0.9) within group (order by term_days_actual) as term_days_actual_p90,
      percentile_cont(0.5) within group (order by term_variance_days) as term_variance_p50,
      percentile_cont(0.9) within group (order by term_variance_days) as term_variance_p90
    from base_terms
    group by 1
  )
  select jsonb_build_object(
    'open_overdue', jsonb_build_object(
      'count', (select count(*) from base_open_overdue),
      'total_outstanding_amount', (select coalesce(sum(outstanding_amount),0) from base_open_overdue),
      'by_direction', (select coalesce(jsonb_object_agg(direction, amt), '{}'::jsonb) from open_overdue_dir),
      'aging_buckets', (select coalesce(jsonb_agg(jsonb_build_object('direction',direction,'bucket',bucket,'count',cnt,'amount',amt)), '[]'::jsonb) from open_overdue_aging),
      'top_customers', (select coalesce(jsonb_agg(jsonb_build_object('customer_name',customer_name,'direction',direction,'outstanding_amount',outstanding_amount)), '[]'::jsonb) from top_overdue_customers),
      'top_items', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'direction',direction,'status',status,'due_date',due_date,'overdue_days',overdue_days,'outstanding_amount',outstanding_amount,'contract_number',contract_number,'contract_title',contract_title,'customer_name',customer_name,'stage_name',stage_name)), '[]'::jsonb) from top_overdue_items),
      'top_items_by_overdue_days', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'direction',direction,'status',status,'due_date',due_date,'overdue_days',overdue_days,'outstanding_amount',outstanding_amount,'contract_number',contract_number,'contract_title',contract_title,'customer_name',customer_name,'stage_name',stage_name)), '[]'::jsonb) from top_overdue_items_by_overdue_days),
      'top5_concentration', jsonb_build_object(
        'all', case when (select total_all from open_overdue_totals) = 0 then 0 else (select top5_all_amt from open_overdue_top5_concentration) / (select total_all from open_overdue_totals) end,
        'receivable', case when (select total_in from open_overdue_totals) = 0 then 0 else (select top5_in_amt from open_overdue_top5_concentration) / (select total_in from open_overdue_totals) end,
        'payable', case when (select total_out from open_overdue_totals) = 0 then 0 else (select top5_out_amt from open_overdue_top5_concentration) / (select total_out from open_overdue_totals) end
      ),
      'risk_bucket_share_61_90_plus', case
        when (select total_in from open_overdue_totals) = 0 then 0
        else ((select amt_61_90 from open_overdue_risk_bucket) + (select amt_90_plus from open_overdue_risk_bucket)) / (select total_in from open_overdue_totals)
      end
    ),
    'upcoming_due', jsonb_build_object(
      'count', (select count(*) from base_upcoming_due),
      'total_outstanding_amount', (select coalesce(sum(outstanding_amount),0) from base_upcoming_due),
      'by_direction', (select coalesce(jsonb_object_agg(direction, amt), '{}'::jsonb) from upcoming_dir),
      'aging_buckets', (select coalesce(jsonb_agg(jsonb_build_object('direction',direction,'bucket',bucket,'count',cnt,'amount',amt)), '[]'::jsonb) from upcoming_aging),
      'top_items', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', id,
          'direction', direction,
          'status', status,
          'due_date', due_date,
          'days_until_due', days_until_due,
          'outstanding_amount', outstanding_amount,
          'contract_number', contract_number,
          'contract_title', contract_title,
          'customer_name', customer_name,
          'stage_name', stage_name
        )), '[]'::jsonb)
        from (
          select * from upcoming_top_items_mixed
        ) t
      )
      ,
      'top_items_by_due_date', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'direction',direction,'status',status,'due_date',due_date,'days_until_due',days_until_due,'outstanding_amount',outstanding_amount,'contract_number',contract_number,'contract_title',contract_title,'customer_name',customer_name,'stage_name',stage_name)), '[]'::jsonb) from upcoming_top_items_by_due_date),
      'payables_category_sums', (select coalesce(jsonb_agg(jsonb_build_object('category',category,'outstanding_amount',outstanding_amount)), '[]'::jsonb) from payable_upcoming_category_sum),
      'payables_top_counterparties', (select coalesce(jsonb_agg(jsonb_build_object('counterparty',counterparty,'outstanding_amount',outstanding_amount)), '[]'::jsonb) from payable_upcoming_vendor_sum)
    ),
    'paid_late_in_period', jsonb_build_object(
      'definition', 'paid_date > due_date (cash amount) within [p_paid_start, p_paid_end]',
      'by_direction', (select coalesce(jsonb_agg(jsonb_build_object('direction',direction,'count',cnt,'total_cash_amount',amt,'avg_days_late',avg_days_late,'max_days_late',max_days_late)), '[]'::jsonb) from paid_late_dir),
      'top_items', (select coalesce(jsonb_agg(jsonb_build_object('direction',direction,'status',status,'due_date',due_date,'paid_date',paid_date,'days_late',days_late,'paid_cash_amount',paid_cash_amount,'contract_number',contract_number,'contract_title',contract_title,'customer_name',customer_name,'stage_name',stage_name)), '[]'::jsonb) from paid_late_top_items)
    ),
    'payables_paid_in_period', jsonb_build_object(
      'category_sums', (select coalesce(jsonb_agg(jsonb_build_object('category',category,'cash_amount',cash_amount)), '[]'::jsonb) from payable_category_sum),
      'top_counterparties', (select coalesce(jsonb_agg(jsonb_build_object('counterparty',counterparty,'cash_amount',cash_amount)), '[]'::jsonb) from payable_vendor_sum)
    ),
    'terms', jsonb_build_object(
      'definition', 'term_days_actual = due_date - invoice_date; term_days_contract = coalesce(custom_days_offset, payment_policies.days_value)',
      'by_direction', (select coalesce(jsonb_agg(jsonb_build_object('direction',direction,'count',cnt,'term_days_actual_p50',term_days_actual_p50,'term_days_actual_p90',term_days_actual_p90,'term_variance_p50',term_variance_p50,'term_variance_p90',term_variance_p90)), '[]'::jsonb) from term_stats)
    )
  ) into result;

  return result;
end;
$$;

