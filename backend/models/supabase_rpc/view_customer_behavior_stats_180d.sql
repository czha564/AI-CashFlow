-- View: Customer behavior stats over the most recent 180 days (by due_date window)
-- Purpose: make "recent" behavior analysis actionable without being diluted by all-time history.
-- Window definition:
-- - Include payment_terms with due_date in [current_date - 180 days, current_date]
-- Overdue definition (consistent with your rule: overdue starts at due_date + 1 day):
-- - paid late: paid_date > due_date
-- - open overdue: not fully paid and current_date > due_date
--
-- NOTE: This view is designed to match the fields consumed by backend/controllers/customers.controller.js

create or replace view public.view_customer_behavior_stats_180d as
with base as (
  select
    pt.organization_id,
    cu.id as customer_id,
    cu.customer_name,
    pt.direction,
    pt.due_date,
    pt.paid_date,
    pt.status,
    coalesce(pt.amount, 0) as amount,
    coalesce(pt.paid_amount, 0) as paid_amount,
    -- cash amount for paid transactions (paid_amount first, else amount)
    case
      when coalesce(pt.paid_amount, 0) > 0 then coalesce(pt.paid_amount, 0)
      else coalesce(pt.amount, 0)
    end as paid_cash_amount,
    -- outstanding amount for open items (PARTIAL uses remaining balance)
    case
      when upper(coalesce(pt.status::text, '')) = 'PARTIAL'
        then greatest(coalesce(pt.amount, 0) - coalesce(pt.paid_amount, 0), 0)
      else coalesce(pt.amount, 0)
    end as outstanding_amount,
    -- flags
    (pt.paid_date is not null and pt.due_date is not null and pt.paid_date <= pt.due_date) as is_paid_ontime,
    (
      (pt.paid_date is not null and pt.due_date is not null and pt.paid_date > pt.due_date)
      or
      (
        pt.paid_date is null
        and pt.due_date is not null
        and pt.due_date < current_date
        and (pt.status is null or upper(pt.status::text) <> 'PAID')
      )
    ) as is_overdue,
    -- overdue days (paid late uses paid_date; open overdue uses current_date)
    case
      when pt.paid_date is not null and pt.due_date is not null and pt.paid_date > pt.due_date
        then (pt.paid_date - pt.due_date)
      when pt.paid_date is null and pt.due_date is not null and pt.due_date < current_date and (pt.status is null or upper(pt.status::text) <> 'PAID')
        then (current_date - pt.due_date)
      else 0
    end as overdue_days
  from payment_terms pt
  join contracts c on c.id = pt.contract_id
  join customers cu on cu.id = c.customer_id
  where
    pt.due_date is not null
    and pt.due_date >= (current_date - interval '180 days')
    and pt.due_date <= current_date
)
select
  organization_id,
  customer_id,
  customer_name,
  -- last transaction date within window (prefer paid_date if exists)
  max(coalesce(paid_date, due_date)) as last_transaction_date,

  -- RECEIVABLES (incoming)
  count(*) filter (where upper(coalesce(direction::text, '')) = 'RECEIVABLE') as in_total_count,
  sum(amount) filter (where upper(coalesce(direction::text, '')) = 'RECEIVABLE') as in_total_amount,
  count(*) filter (where upper(coalesce(direction::text, '')) = 'RECEIVABLE' and is_paid_ontime) as in_ontime_count,
  sum(paid_cash_amount) filter (where upper(coalesce(direction::text, '')) = 'RECEIVABLE' and is_paid_ontime) as in_ontime_amount,
  count(*) filter (where upper(coalesce(direction::text, '')) = 'RECEIVABLE' and is_overdue) as in_overdue_count,
  sum(
    case
      when upper(coalesce(direction::text, '')) = 'RECEIVABLE' and paid_date is not null and paid_date > due_date then paid_cash_amount
      when upper(coalesce(direction::text, '')) = 'RECEIVABLE' and paid_date is null and is_overdue then outstanding_amount
      else 0
    end
  ) as in_overdue_amount,
  avg(overdue_days) filter (where upper(coalesce(direction::text, '')) = 'RECEIVABLE' and is_overdue) as in_avg_overdue_days,
  max(overdue_days) filter (where upper(coalesce(direction::text, '')) = 'RECEIVABLE' and is_overdue) as in_max_overdue_days,

  -- PAYABLES (outgoing)
  count(*) filter (where upper(coalesce(direction::text, '')) = 'PAYABLE') as out_total_count,
  sum(amount) filter (where upper(coalesce(direction::text, '')) = 'PAYABLE') as out_total_amount,
  count(*) filter (where upper(coalesce(direction::text, '')) = 'PAYABLE' and is_paid_ontime) as out_ontime_count,
  sum(paid_cash_amount) filter (where upper(coalesce(direction::text, '')) = 'PAYABLE' and is_paid_ontime) as out_ontime_amount,
  count(*) filter (where upper(coalesce(direction::text, '')) = 'PAYABLE' and is_overdue) as out_overdue_count,
  sum(
    case
      when upper(coalesce(direction::text, '')) = 'PAYABLE' and paid_date is not null and paid_date > due_date then paid_cash_amount
      when upper(coalesce(direction::text, '')) = 'PAYABLE' and paid_date is null and is_overdue then outstanding_amount
      else 0
    end
  ) as out_overdue_amount,
  avg(overdue_days) filter (where upper(coalesce(direction::text, '')) = 'PAYABLE' and is_overdue) as out_avg_overdue_days,
  max(overdue_days) filter (where upper(coalesce(direction::text, '')) = 'PAYABLE' and is_overdue) as out_max_overdue_days
from base
group by organization_id, customer_id, customer_name;

