# Seed / Rollback（租赁中介场景，现实版）

## 这套 seed 覆盖你们系统的核心模块

- **Contracts / Payment Terms**：应收/应付列表、逾期/部分支付、日历、AI Insight
- **Cashflow Dashboard**：Week/Month/Quarter/Year 汇总与趋势

## 业务闭环（你定义的 4 类合同）

- **A1 租客 → 中介：Rent（AR）**
- **A2 房东 → 中介：Management Fee（AR）**（8%–12%）
- **B1 中介 → 房东：Remittance（AP）**（租金 - 管理费）
- **B2 中介 → 供应商：Service Fees（AP）**

并且：过去 6 个月 + 未来 2 个月；AR 问题合同约 20%，AP 问题合同约 5%；AR 的账龄桶覆盖更丰富。

## 运行 Seed（推荐 PowerShell）

```bash
cd backend
$env:SUPABASE_URL="https://xxxx.supabase.co"
$env:SUPABASE_ANON_KEY="..."
$env:SUPABASE_SERVICE_ROLE_KEY="..."

# email 支持 {tag}，避免重复（强烈推荐）
$env:SEED_USER_EMAIL="broker.demo+{tag}@example.com"
$env:SEED_USER_PASSWORD="A123456"

npm run seed:leasing-broker
```

输出会包含：

- 登录信息（email/password）
- Manifest 路径：用于回滚

## 回滚 Rollback（按 manifest 精确删除）

```bash
cd backend
$env:SUPABASE_URL="https://xxxx.supabase.co"
$env:SUPABASE_ANON_KEY="..."
$env:SUPABASE_SERVICE_ROLE_KEY="..."
$env:SEED_MANIFEST="scripts/manifests/leasing_broker_seed_xxxxxx_YYYYMMDD_HHmmss.json"

npm run rollback:seed
```

可选：

- `$env:SEED_DELETE_ORG="true"`：即使组织是复用的也强制删除组织（谨慎）

## 可调参数（可选）

```bash
# 规模
$env:SEED_PROJECT_COUNT="6"
$env:SEED_UNITS_PER_PROJECT="10"
$env:SEED_VENDOR_CONTRACTS_PER_PROJECT="5"
$env:SEED_LANDLORD_COUNT="4"
$env:SEED_TENANT_COUNT="18"
$env:SEED_VENDOR_COUNT="8"

# 时间范围
$env:SEED_PAST_MONTHS="6"
$env:SEED_FUTURE_MONTHS="2"
```

## Net Flow 规则

- 默认：**Month/Quarter/Year 不为负**（通过缩放“供应商/运营类”应付实现）
- 本周：注入两笔 **Emergency Repair 合计 8,000**，允许 **Week** 净流为负，但月度保持不为负。

## Project 命名规范（物业类型 + 区域 + 街道）

Seed 会生成 6 个区域，并把项目名固定成：

- `Apartment | CBD | 12 Queen St`

并且 **CBD 的 Apartment** 租金基准会明显高于其他区域/类型（整体租金仍在 1,500–3,000）。

