
export enum RiskLevel {
  HIGH = 'High',
  MEDIUM = 'Medium',
  LOW = 'Low',
}

export enum ContractStatus {
  NORMAL = 'NORMAL',
  ABNORMAL = 'ABNORMAL',
}

export interface Customer {
  id: string;
  customer_name: string; // Customer Name (required)
  identity_number: string; // Registration/Tax ID (required, unique)
  contact_person?: string; // Contact Person Name (optional)
  contact_email: string; // Primary Contact Email (required)
  organization_id?: string;
  created_at?: string;
  overdue_times?: number;
  overdue_ratio?: number;

  // Legacy/computed fields for compatibility
  name?: string; // Alias for contact_person
  company?: string; // Alias for customer_name
  legalName?: string; // Alias for customer_name
  taxId?: string; // Alias for identity_number
  email?: string; // Alias for contact_email
  phone?: string;
  riskScore?: number;
  riskLevel?: RiskLevel;
  totalContracts?: number;
  outstandingAmount?: number;
  avgPaymentDelay?: number;
  lastPaymentDate?: string;
  trend?: 'improving' | 'worsening' | 'stable';
}

// Level 1: 基础统计单元
export interface BaseMetric {
  count: number;
  amount: number;
}

// Level 2: 逾期统计单元
export interface OverdueMetric extends BaseMetric {
  avgOverdueDays: number;
  maxOverdueDays: number;
}

// Level 3: 单方向统计 (收款 或 付款)
export interface DirectionStats {
  total: BaseMetric;
  onTime: BaseMetric;
  overdue: OverdueMetric;
  onTimeRate: number; // 0-1 (e.g. 0.95)
}

// Level 4: 客户完整画像
export interface ClientBehaviorStats {
  clientId: string;
  clientName: string;
  creditScore: number; // 0-100
  lastTransactionDate: string;

  receivables: DirectionStats; // 收款 (Inbound)
  payables: DirectionStats;    // 付款 (Outbound)
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  PARTIAL = 'PARTIAL',
  OVERDUE = 'OVERDUE',
}

export interface PaymentPolicy {
  id: string;
  name: string;
  policy_type: 'FIXED_DATE' | 'DAYS_AFTER_INVOICE' | 'DAYS_AFTER_SIGNING' | 'NET_DAYS' | 'CUSTOM';
  days_value?: number;
  description?: string;
}

export interface PaymentTerm {
  id?: string;
  contract_id?: string;
  sort_order?: number;
  stage_name?: string; // Payment name (e.g., "1st Payment", "Final Payment")
  amount: number;
  invoice_date?: string;
  invoice_url?: string; // Invoice file upload URL
  payment_policy_id?: string; // Foreign key to payment_policies
  payment_policy_name?: string; // Display name for policy
  custom_days_offset?: number;
  due_date?: string; // Payment due date (auto-calculated or manual)
  dueDate?: string; // Legacy support
  paid_date?: string;
  paidDate?: string; // Legacy support
  paid_amount?: number;
  status?: PaymentStatus;
  direction?: 'IN' | 'OUT';

  paymentPolicy?: string; // ✅ 新增 cancancan
}

export interface Contract {
  id: string;
  createdAt?: string;
  customerId: string;
  projectId?: string; // Link to Project

  clientName: string;
  contractNumber: string;

  amount: number;
  signedDate?: string;
  dueDate: string;
  issueDate: string;  //也就是sign date
  status: ContractStatus;
  paidDate?: string;

  items?: string[]; // Description of items
  archived?: boolean;
  type: 'payable' | 'receivable'; // money in vs out

  payments?: PaymentTerm[]; // Full payment terms with all fields
  // Legacy support for old format

  payment_terms?: PaymentTerm[];

  // ✅ 新增
  s3Key?: string | null;
  paymentTermsSummary?: string; // ✅ 对应后端 extracted.description  cancancan
  purchaseOrderNumber: string; // ✅ 新增
  contractTitle: string;   // cancancan
}

export interface RecentUploadItem {
  id: string;
  title: string;
  createdAt: string; // ISO string
  status?: ContractStatus | string;
}


export interface Project {
  id: string;
  name: string; // Keeps as primary display name (Short Name)
  shortName: string;
  companyName: string; // Full Name
  entityType: 'Company' | 'Individual';
  taxId: string;
  logo: string; // url or color
  totalRevenue: number;
  activeContracts: number;
  outstandingAmount: number;
  healthScore: number; // 0-100
  contracts?: Contract[]; // Related contracts (fetched via project_id foreign key)
  organization_id?: string; // Organization ID
}

export interface CashFlowMetric {
  month: string;
  expected: number;
  actual: number;
}

export interface ExpenseMetric {
  name: string;
  value: number;
  color: string;
}

export interface ReminderLog {
  id: string;
  customerId: string;
  date: string;
  type: 'Pre-due' | 'Overdue' | 'Final Notice';
  status: 'Sent' | 'Opened' | 'Failed';
}

export type Theme = 'light' | 'dark';

