import React, { useState, useEffect } from 'react';
import { X, FileText, Download, AlertCircle, Edit2, Trash2, Save, Upload, Plus } from 'lucide-react';
import { Contract, ContractStatus, PaymentTerm, PaymentStatus, PaymentPolicy, Theme, Project } from '../types';
import { getAuthHeaders, getAuthToken } from '../lib/auth';
import { getProjects } from '../services/projectService';

interface ContractDetailModalProps {
  contract: Contract;
  onClose: () => void;
  onUpdate: (c: Contract) => void;
  onDelete?: (id: string) => void;
  theme?: Theme;
}

const normalizePaymentStatusForApi = (status?: PaymentStatus) => {
  if (status === PaymentStatus.PAID || status === PaymentStatus.OVERDUE) {
    return status;
  }
  return PaymentStatus.PENDING;
};

export const ContractDetailModal: React.FC<ContractDetailModalProps> = ({ contract, onClose, onUpdate, onDelete, theme = 'light' }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editedContract, setEditedContract] = useState<Contract>(contract);
  const [editingPaymentIndex, setEditingPaymentIndex] = useState<number | null>(null);
  const [editedPayment, setEditedPayment] = useState<PaymentTerm | null>(null);
  const [isAddingPayment, setIsAddingPayment] = useState(false);
  const [newPayment, setNewPayment] = useState<PaymentTerm>({
    stage_name: '',
    amount: 0,
    invoice_date: '',
    invoice_url: '',
    payment_policy_id: '',
    due_date: '',
    paid_date: '',
    paid_amount: 0,
    status: PaymentStatus.PENDING,
  });
  const [showPayments, setShowPayments] = useState<boolean>(true);

  type DeleteFlow =
  | { open: false }
  | {
      open: true;
      target: 'payment' | 'contract';
      step: 1 | 2;
      paymentIndex?: number; // only for payment
    };

  const [deleteFlow, setDeleteFlow] = useState<DeleteFlow>({ open: false });
  const [isDeleting, setIsDeleting] = useState(false);

  const closeDeleteFlow = () => setDeleteFlow({ open: false });

  const openDeletePaymentFlow = (index: number) =>
    setDeleteFlow({ open: true, target: 'payment', step: 1, paymentIndex: index });

  const openDeleteContractFlow = () =>
    setDeleteFlow({ open: true, target: 'contract', step: 1 });

  const [dbPayments, setDbPayments] = useState<PaymentTerm[] | null>(null);
  const [isLoadingPayments, setIsLoadingPayments] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dbContract, setDbContract] = useState<any | null>(null);
  const [newPaymentInvoiceFile, setNewPaymentInvoiceFile] = useState<File | null>(null);

  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);

  // Theme Helpers
  const isDark = theme === 'dark';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const bgSub = isDark ? 'bg-[#1a1a1a]' : 'bg-[#f0f0f0]';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const inputClass = `w-full bg-transparent border-2 ${borderMain} px-3 py-2 text-sm font-bold font-mono uppercase focus:outline-none focus:bg-[rgba(255,255,255,0.05)] focus:border-[#ccff00] transition-colors rounded-none`;

  useEffect(() => {

    const fetchContractDetail = async () => {
      try {
        setIsLoadingPayments(true);
        setLoadError(null);
        setIsLoadingProjects(true); 

      const headers = await getAuthHeaders();

      // ✅ 并行请求：同时获取 合同详情 和 项目列表
      const contractPromise = fetch(`/api/contract/${contract.id}`, { headers });
      const projectsPromise = getProjects();

      const [contractRes, projectsData] = await Promise.all([
              contractPromise,
              projectsPromise
            ]);

        const data = await contractRes.json();
        // ✅ 存合同本体（兼容两种后端返回结构）
        setDbContract(data.contract ?? data);
        const terms = (data.paymentTerms || []).map((t: any) => {
          // 如果只有 payment_policy_name，通过 name 查找对应的 id
          let policyId = t.payment_policy_id;
          let policyName = t.payment_policy_name;

          // 如果没有 id 但有 name，通过 name 查找 id
          if (!policyId && policyName) {
            const foundPolicy = paymentPolicies.find(p => p.name === policyName);
            if (foundPolicy) {
              policyId = foundPolicy.id;
            }
          }

          // 如果没有 name 但有 id，通过 id 查找 name
          if (!policyName && policyId) {
            const foundPolicy = paymentPolicies.find(p => p.id === policyId);
            if (foundPolicy) {
              policyName = foundPolicy.name;
            }
          }
          return {
            ...t,
            payment_policy_id: policyId || undefined,
            payment_policy_name: policyName || '',
          };
        });
        setDbPayments(terms);
        // 处理项目列表数据
        setProjects(projectsData);
  
      } catch (err) {
        console.error('❌ Failed to fetch contract detail:', err);
        setLoadError('Failed to load payment details');
      } finally {
        setIsLoadingPayments(false);
        setIsLoadingProjects(false);
      }
    };

    fetchContractDetail();
  }, [contract.id]);

  const paymentsToShow: PaymentTerm[] = dbPayments ?? contract.payments ?? [];

  const paymentPolicies: PaymentPolicy[] = [
    { id: '1', name: 'Due on Receipt', policy_type: 'NET_DAYS', days_value: 0 },
    { id: '2', name: 'Net 7', policy_type: 'NET_DAYS', days_value: 7 },
    { id: '3', name: 'Net 15', policy_type: 'NET_DAYS', days_value: 15 },
    { id: '4', name: 'Net 30', policy_type: 'NET_DAYS', days_value: 30 },
    { id: '5', name: 'Net 60', policy_type: 'NET_DAYS', days_value: 60 },
    { id: '6', name: 'Next Month 20th', policy_type: 'FIXED_DATE', days_value: 20 },
    { id: '7', name: 'Not Applicable', policy_type: 'CUSTOM', days_value: null },
  ];

  const performDeleteContract = async () => {
    if (!onDelete) return;
    setIsDeleting(true);
    try {
      await onDelete(contract.id);
      closeDeleteFlow();
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  // 点击删除合同按钮时：只打开第一步弹窗
  const handleDelete = async () => {
    if (!onDelete) return;
    openDeleteContractFlow();
  };

  const handleEdit = () => {
    setEditedContract(prev => ({
      ...prev,
      contractNumber: contract.contractNumber,
      status: contract.status,
      clientName: contract.clientName,
    }));
    setIsEditing(true);
  };

  const handleSave = async () => {
    try {
      const ok = await savePaymentDrafts();
      if (!ok) return;

      // ✅ 只发 UI 里允许改的 contract 字段
      // ✅ 重点：不要再发 title（你根本没在这个 modal 里编辑合同 title）
      // ✅ 重点：不要再把 clientName 写进 title
      const payload: any = {
        contractNumber: editedContract.contractNumber,
        totalAmount: editedContract.amount,

        // 你的类型里历史上用了 issueDate/dueDate（其实是 signed/expiration）
        // 我这里兼容两种字段，避免传 null 把库里清空
        signedDate: (editedContract as any).signedDate ?? (editedContract as any).issueDate ?? null,
        expirationDate: (editedContract as any).expirationDate ?? (editedContract as any).dueDate ?? null,

        paymentTermsSummary: (editedContract as any).paymentTermsSummary ?? null,
        purchaseOrderNumber: (editedContract as any).purchaseOrderNumber ?? null,
        projectId: editedContract.projectId || null,
      };

      const res = await fetch(`/api/contract/${contract.id}`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const msg = await res.text();
        console.error('❌ Failed to save contract:', msg);
        alert('Failed to save contract changes');
        return;
      }

      // ✅ 用后端返回的最新合同更新前端（不要用本地 editedContract 硬塞，避免字段继续污染）
      const updatedFromApi = await res.json();
      const api = updatedFromApi.contract ?? updatedFromApi;

      // 把后端返回（snake_case / title 等）映射成前端 Contract 形状
      const normalized: Contract = {
        ...contract,               // 保留原 Contract 里前端需要的字段（clientName、payments等）
        ...editedContract,         // 保留你在 UI 里编辑过的字段
        id: api.id ?? contract.id,

        // 后端字段映射
        contractNumber: api.contract_number ?? editedContract.contractNumber,
        contractTitle: api.title ?? editedContract.contractTitle,
        amount: Number(api.total_amount ?? editedContract.amount ?? 0),
        signedDate: api.signed_date ?? editedContract.signedDate,
        projectId: api.project_id ?? editedContract.projectId,

        // customer / status 你已经不允许编辑：这里强制保持原值（避免被后端形状污染）
        customerId: contract.customerId,
        clientName: contract.clientName,

        // status（后端是 NORMAL/ABNORMAL 字符串；前端是 ContractStatus enum）
        status:
          api.status === 'ABNORMAL'
            ? ContractStatus.ABNORMAL
            : ContractStatus.NORMAL,

        // type（后端 direction -> 前端 payable/receivable）
        type: api.direction === 'RECEIVABLE' ? 'receivable' : 'payable',

        // 可选：如果后端有这些字段就同步一下（没有就保留原来的）
        purchaseOrderNumber: api.purchase_order_number ?? editedContract.purchaseOrderNumber,
        paymentTermsSummary: api.payment_terms_summary ?? (editedContract as any).paymentTermsSummary,
        s3Key: api.s3_key ?? (editedContract as any).s3Key,
      };

      onUpdate(normalized);
      setEditedContract(normalized);
      setIsEditing(false);
    } catch (error) {
      console.error('❌ Failed to update contract:', error);
      alert('Failed to update contract, please try it later.');
    }
  };

  const handleCancel = () => {
    setEditedContract(contract);
    setIsEditing(false);
  };

  const getStatusColor = (status: ContractStatus) => {
    switch (status) {
      case ContractStatus.NORMAL: return `bg-green-400 text-black border-black`;
      case ContractStatus.ABNORMAL: return `bg-red-500 text-white border-black`;
      default: return `bg-gray-200 text-black border-black`;
    }
  };

  const handleAddPayment = () => {
    // 点 “Add Payment” 时，强制展开 Payment Details
    setShowPayments(true);

    // 如果正编辑某一条 payment，先退出编辑状态
    setEditingPaymentIndex(null);
    setEditedPayment(null);

    // 打开新增模式
    setIsAddingPayment(true);

    // 用当前展示的 payment 数量来算序号
    const nextIndex = (paymentsToShow.length || 0) + 1;

    setNewPayment({
      stage_name: `Payment ${nextIndex}`,
      amount: 0,
      invoice_date: '',
      invoice_url: '',
      payment_policy_id: '',
      due_date: '',
      paid_date: '',
      paid_amount: 0,
      status: PaymentStatus.PENDING,
    });
  };


  const hasNewPaymentDraft = () => {
    // 你可以按自己需求调整“什么算draft”
    return (
      (newPayment.stage_name && newPayment.stage_name.trim() !== '') ||
      (newPayment.amount && Number(newPayment.amount) !== 0) ||
      !!newPayment.invoice_date ||
      !!newPayment.payment_policy_id ||
      !!newPayment.due_date ||
      !!newPaymentInvoiceFile
    );
  };

  const handleSaveNewPayment = async (): Promise<boolean> => {
    try {
      const payload = {
        sortOrder: paymentsToShow.length + 1,
        stageName: newPayment.stage_name,
        amount: newPayment.amount,
        invoiceDate: newPayment.invoice_date || null,
        invoiceUrl: newPayment.invoice_url || null,
        paymentPolicyId: newPayment.payment_policy_id || null,
        paymentPolicyName: newPayment.payment_policy_name || null,
        dueDate: newPayment.due_date || null,
        paidDate: newPayment.paid_date || null,
        status: normalizePaymentStatusForApi(newPayment.status),
        paidAmount: newPayment.paid_amount ?? 0,
        projectId: editedContract.projectId || null,
      };

      const res = await fetch(`/api/contract/${contract.id}/payment-terms`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const msg = await res.text();
        console.error('❌ Failed to create payment term:', msg);
        alert('Failed to add payment term');
        return false;
      }

      let createdTerm: PaymentTerm = await res.json();

      if (newPaymentInvoiceFile) {
        const token = await getAuthToken();
        const fd = new FormData();
        fd.append('file', newPaymentInvoiceFile);

        const up = await fetch(
          `/api/contract/${contract.id}/payment-terms/${createdTerm.id}/invoice`,
          { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : undefined, body: fd }
        );

        if (!up.ok) {
          const msg = await up.text();
          console.error('❌ Invoice upload after create failed:', msg);
          alert('Payment created, but invoice upload failed.');
          // 这里：payment 已经创建成功，所以仍然算 true（避免你 Done 卡死）
        } else {
          createdTerm = await up.json();
        }
      }

      setDbPayments(prev => {
        const base = prev ?? paymentsToShow;
        const updatedList = [...base, createdTerm];
        onUpdate({ ...contract, payments: updatedList });
        return updatedList;
      });

      setIsAddingPayment(false);
      setNewPaymentInvoiceFile(null);
      setNewPayment({
        stage_name: '',
        amount: 0,
        invoice_date: null,
        invoice_url: null,
        due_date: null,
        paid_date: null,
        status: PaymentStatus.PENDING,
        paid_amount: 0,
      } as any);

      return true;
    } catch (err) {
      console.error('❌ Failed to create payment term:', err);
      alert('Failed to add payment term');
      return false;
    }
  };

  const savePaymentDrafts = async (): Promise<boolean> => {
    // 1) 正在编辑某条 payment
    if (editingPaymentIndex !== null) {
      const ok = await handleSavePaymentEdit(editingPaymentIndex);
      if (!ok) return false;
    }

    // 2) 正在新增 payment
    if (isAddingPayment) {
      if (!hasNewPaymentDraft()) {
        // 空表单就直接收起，不打 API
        setIsAddingPayment(false);
        setNewPaymentInvoiceFile(null);
        return true;
      }

      const ok = await handleSaveNewPayment();
      if (!ok) return false;
    }

    return true;
  };

  const handleCancelNewPayment = () => {
    setIsAddingPayment(false);
  };


  const handleEditPayment = (index: number) => {
    const current = paymentsToShow[index];
    if (!current) {
      setEditedPayment(null);
      return;
    }

    // Ensure payment has an ID (required for saving to database)
    if (!current.id) {
      alert('Cannot edit: payment data is still loading. Please wait and try again.');
      return;
    }

    // 确保 payment_policy_id 存在，如果只有 name，通过 name 查找 id
    let paymentPolicyId = current.payment_policy_id;
    if (!paymentPolicyId && current.payment_policy_name) {
      const foundPolicy = paymentPolicies.find(p => p.name === current.payment_policy_name);
      if (foundPolicy) {
        paymentPolicyId = foundPolicy.id;
      }
    }

    setEditingPaymentIndex(index);
    setEditedPayment({
      ...current,
      payment_policy_id: paymentPolicyId || undefined,
    });
  };

  const handleSavePaymentEdit = async (index: number): Promise<boolean> => {
    if (!editedPayment) {
      return true;
    }

    if (!editedPayment.id) {
      alert('Cannot update: payment has no ID');
      return false;
    }

    const payload = {
      sortOrder: editedPayment.sort_order,
      stageName: editedPayment.stage_name,
      invoiceDate: editedPayment.invoice_date || null,
      invoiceUrl: editedPayment.invoice_url || null,
      paymentPolicyId: editedPayment.payment_policy_id || null,
      paymentPolicyName: editedPayment.payment_policy_name || null,
      dueDate: editedPayment.due_date || null,
      paidDate: editedPayment.paid_date || null,
      paidAmount: editedPayment.paid_amount ?? 0,
      amount: editedPayment.amount,
    };

    try {
      const res = await fetch(
        `/api/contract/${contract.id}/payment-terms/${editedPayment.id}`,
        { method: 'PUT', headers: await getAuthHeaders(), body: JSON.stringify(payload) }
      );

      if (!res.ok) {
        const msg = await res.text();
        alert(`Failed to save: ${msg}`);
        return false;
      }

      const updated: PaymentTerm = await res.json();

      // Update local state with response from server (includes auto-calculated status)
      setDbPayments(prev => {
        const base = prev ?? paymentsToShow;
        const updatedList = base.map((p, i) => (i === index ? updated : p));
        onUpdate({ ...contract, payments: updatedList });
        return updatedList;
      });

      setEditingPaymentIndex(null);
      setEditedPayment(null);
      return true;
    } catch (err) {
      alert('Failed to save payment changes');
      return false;
    }
  };

  const performDeletePayment = async (index: number) => {
    const base = dbPayments ?? contract.payments ?? [];
    const term = base[index];
    if (!term) return;

    setIsDeleting(true);
    try {
      // ✅ 如果这条还没入库（没有 id），只删前端
      if (!term.id) {
        const updatedPayments = base.filter((_, i) => i !== index);
        setDbPayments(updatedPayments);
        onUpdate({ ...contract, payments: updatedPayments });
        return;
      }

      const res = await fetch(
        `/api/contract/${contract.id}/payment-terms/${term.id}`,
        { method: 'DELETE', headers: await getAuthHeaders() }
      );

      if (!res.ok) {
        const msg = await res.text();
        console.error('❌ Failed to delete payment term:', msg);
        // 这里如果你也不想用 alert，我可以再给你做一个“错误弹窗/Toast”
        alert('Failed to delete payment');
        return;
      }

      const updatedPayments = base.filter((_, i) => i !== index);
      setDbPayments(updatedPayments);
      onUpdate({ ...contract, payments: updatedPayments });
    } finally {
      setIsDeleting(false);
    }
  };

  // 点击 payment 的 Delete 按钮时：只打开第一步弹窗
  const handleDeletePayment = async (index: number) => {
    openDeletePaymentFlow(index);
  };

  const handleInvoiceUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    isNew: boolean,
    index?: number
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // ✅ 新增 payment：还没有 termId，先缓存文件，等保存成功后再上传
    if (isNew) {
      setNewPaymentInvoiceFile(file);

      // 仅用于 UI 显示“已选择文件”（你的按钮文案用 invoice_url 判断）
      setNewPayment(prev => ({ ...prev, invoice_url: file.name }));

      e.target.value = '';
      return;
    }

    // ✅ 编辑 payment：走真实上传（你现在这段已经 OK）
    if (index === undefined || !editedPayment?.id) {
      alert('Please select a payment term to edit before uploading invoice.');
      return;
    }

    try {
      const token = await getAuthToken();

      const fd = new FormData();
      fd.append('file', file);

      const res = await fetch(
        `/api/contract/${contract.id}/payment-terms/${editedPayment.id}/invoice`,
        {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined, // 不设 Content-Type
          body: fd,
        }
      );

      if (!res.ok) {
        const msg = await res.text();
        console.error('❌ Upload invoice failed:', msg);
        alert('Failed to upload invoice');
        return;
      }

      const updatedTerm: PaymentTerm = await res.json();

      setEditedPayment(updatedTerm);

      setDbPayments(prev => {
        const base = prev ?? paymentsToShow;
        const updatedList = base.map((p, i) => (i === index ? updatedTerm : p));
        onUpdate({ ...contract, payments: updatedList });
        return updatedList;
      });

      alert('Invoice uploaded!');
    } catch (err) {
      console.error('❌ Upload invoice error:', err);
      alert('Failed to upload invoice');
    } finally {
      e.target.value = '';
    }
  };

  const handlePreviewInvoice = async (termId: string) => {
    try {
      const res = await fetch(`/api/contract/${contract.id}/payment-terms/${termId}/invoice/preview-url`, {
        headers: await getAuthHeaders(), // 这里是 GET，json headers 没问题
      });
      if (!res.ok) throw new Error(`Preview url failed (${res.status})`);
      const data = await res.json();
      if (!data?.url) throw new Error('No url returned');
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      alert(e?.message || 'Preview failed');
    }
  };


  const calculateDueDate = (invoiceDate: string, policyId: string): string => {
    if (!invoiceDate || !policyId) return '';

    const policy = paymentPolicies.find(p => p.id === policyId);
    if (!policy) return '';

    const base = new Date(invoiceDate);
    if (Number.isNaN(base.getTime())) return '';

    //  1)NET_DAYS：invoice + X days（0 也成立）
    if (policy.policy_type === 'NET_DAYS') {
      if (policy.days_value === undefined || policy.days_value === null) return '';
      base.setDate(base.getDate() + Number(policy.days_value));
      return base.toISOString().split('T')[0];
    }

    // 2) FIXED_DATE：next month on day N (e.g., 20th)
    if (policy.policy_type === 'FIXED_DATE') {
      const day = Number(policy.days_value);
      if (!day || day < 1 || day > 31) return '';

      const y = base.getFullYear();
      const m = base.getMonth(); // 0-based
      const nextMonthFirst = new Date(y, m + 1, 1);
      // clamp to last day of next month (防止 31 号不存在的月份)
      const lastDay = new Date(y, m + 2, 0).getDate();
      const safeDay = Math.min(day, lastDay);

      const due = new Date(y, m + 1, safeDay + 1);
      return due.toISOString().split('T')[0];
    }

    return '';
  };


  const handlePolicyChange = (policyId: string, isNew: boolean) => {
    if (isNew) {
      const dueDate = calculateDueDate(newPayment.invoice_date || '', policyId);
      setNewPayment({
        ...newPayment,
        payment_policy_id: policyId,
        due_date: dueDate || newPayment.due_date,
        payment_policy_name: paymentPolicies.find(p => p.id === policyId)?.name
      });
    }
  };

  const handlePreviewOriginal = async () => {
    try {
      const res = await fetch(`/api/contract/${contract.id}/original/preview-url`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`Preview url failed (${res.status})`);
      const data = await res.json();
      if (!data?.url) throw new Error('No url returned');
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      alert(e?.message || 'Preview failed');
    }
  };

  const handleDownloadOriginal = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/contract/${contract.id}/original/download-url`, {
        headers: await getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`Download url failed (${res.status})`);
      const data = await res.json();
      if (!data?.url) throw new Error('No url returned');

      const a = document.createElement('a');
      a.href = data.url;
      a.rel = 'noopener';

      if (data?.filename) a.download = data.filename;

      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e: any) {
      alert(e?.message || 'Download failed');
    }
  };

  const handleDone = async () => {
    const ok = await savePaymentDrafts();
    if (!ok) return; // payment 没保存成功就别关，让用户修
    onClose();
  };

  const getPaymentStatusColor = (status?: PaymentStatus) => {
    switch (status) {
      case PaymentStatus.PAID: return 'bg-green-400 text-black';
      case PaymentStatus.OVERDUE: return 'bg-red-500 text-white';
      case PaymentStatus.PENDING: return 'bg-blue-400 text-black';
      case PaymentStatus.PARTIAL: return 'bg-yellow-400 text-black';
      default: return 'bg-gray-300 text-black';
    }
  };

  return (
    <div className="fixed left-0 right-0 top-20 bottom-0 bg-black/50 backdrop-blur-sm z-50 flex justify-end">
      <div className={`w-full max-w-2xl h-full shadow-[-10px_0px_0px_0px_rgba(0,0,0,1)] border-l-4 ${borderMain} ${bgPanel} flex flex-col animate-in slide-in-from-right duration-300`}>

        {/* Header */}
        <div className={`p-6 border-b-2 ${borderMain} flex justify-between items-center ${bgSub} sticky top-0 z-10`}>
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h2 className={`text-xl font-black uppercase tracking-tight ${textPrimary}`}>
                {contract.contractNumber}
              </h2>
              <span className={`px-3 py-1 text-xs font-black uppercase border-2 border-black ${getStatusColor(contract.status)}`}>
                {contract.status}
              </span>
            </div>
            <p className={`font-mono text-sm font-bold uppercase ${textSecondary}`}>
              {contract.clientName}
            </p>
          </div>
          <button onClick={onClose} className={`p-2 border-2 border-transparent hover:border-current hover:bg-red-500 hover:text-white transition-all ${textSecondary}`}>
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-8 flex-1 overflow-y-auto space-y-8 scrollbar-thin scrollbar-thumb-current">

          {/* Key Details Cards */}
          <div className="grid grid-cols-2 gap-6">
            <div className={`p-4 ${bgSub} border-2 ${borderMain} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
              <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-2`}>Total Amount</label>
              {isEditing ? (
                <div className="flex items-center gap-2">
                  <span className={`text-2xl font-black ${textPrimary}`}>{editedContract.type === 'receivable' ? '+' : '-'}$</span>
                  <input
                    type="number"
                    value={editedContract.amount}
                    onChange={e => setEditedContract({ ...editedContract, amount: Number(e.target.value) })}
                    className={inputClass}
                  />
                </div>
              ) : (
                <span className={`text-2xl font-black ${textPrimary}`}>
                  {contract.type === 'receivable' ? '+' : '-'}${contract.amount.toLocaleString()}
                </span>
              )}
            </div>
            <div className={`p-4 ${bgSub} border-2 ${borderMain} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
              <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-2`}>Due Date</label>
              {isEditing ? (
                <input
                  type="date"
                  value={editedContract.dueDate}
                  onChange={e => setEditedContract({ ...editedContract, dueDate: e.target.value })}
                  className={inputClass}
                />
              ) : (
                <span className={`text-2xl font-black flex items-center ${contract.status === ContractStatus.ABNORMAL ? 'text-red-500' : textPrimary}`}>
                  {contract.dueDate}
                  {contract.status === ContractStatus.ABNORMAL && <AlertCircle className="w-5 h-5 ml-2" />}
                </span>
              )}
            </div>
          </div>

          <div className={`mt-6 mb-6 p-4 ${bgSub} border-2 ${borderMain} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
              <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-2`}>
                Associated Project
              </label>
              
              {isEditing ? (
                <div className="relative">
                  <select
                    value={editedContract.projectId || ''} 
                    onChange={e => setEditedContract({ ...editedContract, projectId: e.target.value })}
                    disabled={isLoadingProjects}
                    className={`${inputClass} appearance-none cursor-pointer`}
                  >
                    <option value="">-- NO PROJECT --</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {/* 显示 Project Name (你可以选择 p.name 或 p.companyName) */}
                        {p.name} 
                      </option>
                    ))}
                  </select>
                  
                  {/* 自定义下拉箭头 (为了保持风格一致) */}
                  <div className={`absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none ${textPrimary}`}>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                  </div>
                  
                  {isLoadingProjects && <span className="text-[10px] text-gray-500 mt-1 block font-mono">Loading projects...</span>}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {/* 文件夹图标 */}                  <svg className={`w-4 h-4 ${textSecondary}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path></svg>
                  
                  <span className={`text-sm font-mono font-bold ${textPrimary}`}>
                    {projects.find(p => p.id === ((dbContract as any)?.projectId || contract.projectId))?.name || '—'}
                  </span>
                </div>
              )}
            </div>    


          {/* Contract-level info: PO & Payment Terms Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Purchase Order Number */}
            <div className={`p-4 ${bgSub} border-2 ${borderMain} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
              <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-2`}>
                Purchase Order #
              </label>
              {isEditing ? (
                <input
                  type="text"
                  value={editedContract.purchaseOrderNumber || '-'}
                  onChange={e =>
                    setEditedContract({
                      ...editedContract,
                      purchaseOrderNumber: e.target.value,
                    })
                  }
                  className={inputClass}
                  placeholder="Optional – link to PO if any"
                />
              ) : (
                <span className={`text-sm font-mono font-bold ${textPrimary}`}>
                  {(dbContract as any)?.purchaseOrderNumber ?? (dbContract as any)?.purchase_order_number ?? (contract as any).purchaseOrderNumber ?? (contract as any).purchase_order_number ?? '—'}
                </span>
              )}
            </div>

            {/* Payment Terms Summary */}
            <div className={`p-4 ${bgSub} border-2 ${borderMain} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
              <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-2`}>
                Payment Terms Summary
              </label>
              {isEditing ? (
                <textarea
                  rows={3}
                  value={editedContract.paymentTermsSummary || '-'}
                  onChange={e =>
                    setEditedContract({
                      ...editedContract,
                      paymentTermsSummary: e.target.value,
                    })
                  }
                  className={`${inputClass} h-auto`}
                  placeholder="Short note of how this contract is supposed to be paid."
                />
              ) : (
                <p className={`text-xs font-mono font-bold whitespace-pre-line ${textPrimary}`}>
                  {(dbContract as any)?.paymentTermsSummary ?? (dbContract as any)?.payment_terms_summary ?? (contract as any).paymentTermsSummary ?? (contract as any).payment_terms_summary ?? '—'}
                </p>
              )}
            </div>
          </div>

          {/* Direction & Cashflow Type */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Direction */}
            <div className={`p-4 ${bgSub} border-2 ${borderMain} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
              <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-2`}>
                Direction
              </label>
              <span className={`text-sm font-mono font-bold ${textPrimary}`}>
                {
                  (dbContract as any)?.direction ??
                  (contract as any).direction ??
                  ((contract as any).type === 'receivable'
                    ? 'RECEIVABLE'
                    : (contract as any).type === 'payable'
                      ? 'PAYABLE'
                      : '—')
                }
              </span>
            </div>

            {/* Cashflow Type */}
            <div className={`p-4 ${bgSub} border-2 ${borderMain} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
              <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-2`}>
                Cashflow Type
              </label>
              <span className={`text-sm font-mono font-bold ${textPrimary}`}>
                {
                  (dbContract as any)?.cashflow_type ??
                  (dbContract as any)?.cashflowType ??
                  (contract as any).cashflow_type ??
                  (contract as any).cashflowType ??
                  '—'
                }
              </span>
            </div>
          </div>

          {/* Payment Details */}
          <div className={`${bgPanel} border-2 ${borderMain} p-6`}>
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3">
                <h3 className={`text-sm font-black uppercase ${textPrimary} tracking-wide`}>
                  Payment Details
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPayments(prev => !prev)}
                  className={`text-[10px] font-bold uppercase underline decoration-2 underline-offset-4 hover:text-[#ccff00] ${textSecondary}`}
                >
                  {showPayments ? 'HIDE' : 'SHOW'}
                </button>
              </div>

              <button
                onClick={handleAddPayment}
                className={`flex items-center gap-2 px-4 py-2 bg-[#ccff00] text-black border-2 border-black font-black uppercase text-xs hover:bg-white transition-colors shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-[2px] active:shadow-none`}
              >
                <Plus className="w-4 h-4" />
                Add Payment
              </button>
            </div>

            {showPayments && (
              <>
                {isLoadingPayments && (
                  <p className="text-xs font-mono uppercase animate-pulse">Loading payment details...</p>
                )}
                {loadError && (
                  <p className="text-xs font-mono uppercase text-red-500">{loadError}</p>
                )}

                <div className="space-y-4">
                  {paymentsToShow.map((payment, index) => {
                    const isPaymentEditing = editingPaymentIndex === index;
                    const currentPayment = isPaymentEditing && editedPayment ? editedPayment : payment;

                    return (
                      <div key={index} className={`${bgSub} border-2 ${borderMain} p-4`}>
                        <div className="grid grid-cols-2 gap-6">
                          {/* Payment Name */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Payment Name
                            </label>
                            {isPaymentEditing ? (
                              <input
                                type="text"
                                value={currentPayment.stage_name || ''}
                                onChange={(e) => setEditedPayment({ ...currentPayment, stage_name: e.target.value })}
                                className={inputClass}
                                placeholder="E.G. 1ST PAYMENT"
                              />
                            ) : (
                              <span className={`text-sm font-bold font-mono uppercase ${textPrimary}`}>{payment.stage_name || `PAYMENT ${index + 1}`}</span>
                            )}
                          </div>

                          {/* Amount */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Amount
                            </label>
                            {isPaymentEditing ? (
                              <input
                                type="number"
                                value={currentPayment.amount}
                                onChange={(e) => setEditedPayment({ ...currentPayment, amount: Number(e.target.value) })}
                                className={inputClass}
                              />
                            ) : (
                              <span className={`text-sm font-bold font-mono ${textPrimary}`}>
                                {contract.type === 'receivable' ? '+' : '-'}${payment.amount.toLocaleString()}
                              </span>
                            )}
                          </div>

                          {/* Invoice Date */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Invoice Date
                            </label>
                            {isPaymentEditing ? (
                              <input
                                type="date"
                                value={currentPayment.invoice_date || ''}
                                onChange={(e) => {
                                  const invoiceDate = e.target.value;
                                  const dueDate =
                                    currentPayment.payment_policy_id
                                      ? calculateDueDate(invoiceDate, currentPayment.payment_policy_id)
                                      : currentPayment.due_date;

                                  setEditedPayment({
                                    ...currentPayment,
                                    invoice_date: invoiceDate,
                                    due_date: dueDate || currentPayment.due_date,
                                  });
                                }}
                                className={inputClass}
                              />
                            ) : (
                              <span className={`text-sm font-mono font-bold ${textPrimary}`}>{payment.invoice_date || '-'}</span>
                            )}
                          </div>

                          {/* Invoice Upload */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Invoice
                            </label>
                            <div className="flex items-center gap-2">
                              {payment.invoice_url ? (
                                <button
                                  type="button"
                                  onClick={() => handlePreviewInvoice(payment.id as string)}
                                  className={`px-3 py-1.5 text-xs font-black uppercase border-2 ${borderMain} hover:bg-[#ccff00] hover:text-black transition-colors`}
                                >
                                  Preview Invoice
                                </button>
                              ) : (
                                <span className={`text-xs font-mono ${textSecondary}`}>No invoice</span>
                              )}
                              {isPaymentEditing && (
                                <label className={`flex items-center gap-1 px-2 py-1 border-2 ${borderMain} cursor-pointer hover:bg-[#ccff00] hover:text-black text-xs font-bold uppercase transition-colors`}>
                                  <Upload className="w-3 h-3" />
                                  UPLOAD
                                  <input
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png"
                                    onChange={(e) => handleInvoiceUpload(e, false, index)}
                                    className="hidden"
                                  />
                                </label>
                              )}
                            </div>
                          </div>

                          {/* Payment Policy */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Payment Policy
                            </label>
                            {isPaymentEditing ? (
                              <select
                                value={currentPayment.payment_policy_id || ''}
                                onChange={(e) => {
                                  const policyId = e.target.value;
                                  const policy = paymentPolicies.find(p => p.id === policyId);

                                  const dueDate =
                                    currentPayment.invoice_date
                                      ? calculateDueDate(currentPayment.invoice_date, policyId)
                                      : currentPayment.due_date;

                                  setEditedPayment({
                                    ...currentPayment,
                                    payment_policy_id: policyId,
                                    payment_policy_name: policy?.name,
                                    due_date: dueDate || currentPayment.due_date,
                                  });
                                }}

                                className={inputClass}
                              >
                                <option value="">N/A</option>
                                {paymentPolicies.map(policy => (
                                  <option key={policy.id} value={policy.id}>{policy.name}</option>
                                ))}
                              </select>
                            ) : (
                              <span className={`text-sm font-mono font-bold ${textPrimary}`}>{payment.payment_policy_name || 'N/A'}</span>
                            )}
                          </div>

                          {/* Payment Due Date */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Due Date
                            </label>
                            {isPaymentEditing ? (
                              <input
                                type="date"
                                value={currentPayment.due_date || (currentPayment as any).dueDate || ''}
                                onChange={(e) => setEditedPayment({ ...currentPayment, due_date: e.target.value })}
                                className={inputClass}
                              />
                            ) : (
                              <span className={`text-sm font-mono font-bold ${textPrimary}`}>{payment.due_date || (payment as any).dueDate || '-'}</span>
                            )}
                          </div>

                          {/* Paid Amount */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Paid Amount
                            </label>
                            {isPaymentEditing ? (
                              <input
                                type="number"
                                value={currentPayment.paid_amount || 0}
                                onChange={(e) => setEditedPayment({ ...currentPayment, paid_amount: Number(e.target.value) })}
                                className={inputClass}
                              />
                            ) : (
                              <span className={`text-sm font-mono font-bold ${textPrimary}`}>${payment.paid_amount?.toLocaleString() || '0'}</span>
                            )}
                          </div>

                          {/* Paid Date */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Paid Date
                            </label>
                            {isPaymentEditing ? (
                              <input
                                type="date"
                                value={currentPayment.paid_date || (currentPayment as any).paidDate || ''}
                                onChange={(e) => setEditedPayment({ ...currentPayment, paid_date: e.target.value })}
                                className={inputClass}
                              />
                            ) : (
                              <span className={`text-sm font-mono font-bold ${textPrimary}`}>{payment.paid_date || (payment as any).paidDate || '-'}</span>
                            )}
                          </div>

                          {/* Payment Status - Auto-calculated, not editable */}
                          <div>
                            <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>
                              Status
                            </label>
                            <span className={`px-2 py-0.5 text-xs font-black uppercase border-2 border-black ${getPaymentStatusColor(payment.status)}`}>
                              {payment.status || PaymentStatus.PENDING}
                            </span>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className={`flex gap-2 mt-4 pt-4 border-t-2 ${isDark ? 'border-[#333]' : 'border-slate-300'} border-dashed`}>
                          {isPaymentEditing ? (
                            <>
                              <button
                                onClick={() => handleSavePaymentEdit(index)}
                                className="flex items-center gap-1 px-3 py-1 bg-black text-white border-2 border-black rounded-none text-xs font-black uppercase hover:bg-[#ccff00] hover:text-black"
                              >
                                <Save className="w-3 h-3" />
                                Save
                              </button>
                              <button
                                onClick={() => {
                                  setEditingPaymentIndex(null);
                                  setEditedPayment(null);
                                }}
                                className={`px-3 py-1 border-2 ${borderMain} ${textSecondary} hover:${textPrimary} rounded-none text-xs font-black uppercase`}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => handleEditPayment(index)}
                                className={`flex items-center gap-1 px-3 py-1 border-2 ${borderMain} ${textPrimary} hover:bg-[#ccff00] hover:text-black rounded-none text-xs font-black uppercase transition-colors`}
                              >
                                <Edit2 className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeletePayment(index)}
                                className="flex items-center gap-1 px-3 py-1 border-2 border-red-500 text-red-500 hover:bg-red-500 hover:text-white rounded-none text-xs font-black uppercase transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* New Payment Form */}
                  {isAddingPayment && (
                    <div className={`${bgPanel} border-2 border-blue-500 p-4 shadow-[4px_4px_0px_0px_rgba(59,130,246,1)]`}>
                      <h4 className="text-sm font-black uppercase mb-4 text-blue-500">Add New Payment</h4>
                      <div className="grid grid-cols-2 gap-4">
                        {/* Fields */}
                        <div>
                          <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>Name</label>
                          <input
                            type="text"
                            value={newPayment.stage_name || ''}
                            onChange={(e) => setNewPayment({ ...newPayment, stage_name: e.target.value })}
                            className={inputClass}
                            placeholder="NAME"
                          />
                        </div>

                        <div>
                          <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>Amount</label>
                          <input
                            type="number"
                            value={newPayment.amount}
                            onChange={(e) => setNewPayment({ ...newPayment, amount: Number(e.target.value) })}
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>Invoice Date</label>
                          <input
                            type="date"
                            value={newPayment.invoice_date || ''}
                            onChange={(e) => {
                              const invoiceDate = e.target.value;
                              const dueDate = newPayment.payment_policy_id
                                ? calculateDueDate(invoiceDate, newPayment.payment_policy_id)
                                : newPayment.due_date;
                              setNewPayment({ ...newPayment, invoice_date: invoiceDate, due_date: dueDate || newPayment.due_date });
                            }}
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>Invoice File</label>
                          <label className={`flex items-center justify-center gap-2 px-3 py-2 border-2 ${borderMain} cursor-pointer hover:bg-[#ccff00] hover:text-black text-xs font-bold uppercase`}>
                            <Upload className="w-4 h-4" />
                            {newPaymentInvoiceFile ? 'REPLACE' : 'UPLOAD'}
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
                              onChange={(e) => handleInvoiceUpload(e, true)}
                              className="hidden"
                            />
                          </label>
                        </div>

                        <div>
                          <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>Policy</label>
                          <select
                            value={newPayment.payment_policy_id || ''}
                            onChange={(e) => handlePolicyChange(e.target.value, true)}
                            className={inputClass}
                          >
                            <option value="">N/A</option>
                            {paymentPolicies.map(policy => (
                              <option key={policy.id} value={policy.id}>{policy.name}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className={`text-[10px] font-black uppercase ${textSecondary} block mb-1`}>Due Date</label>
                          <input
                            type="date"
                            value={newPayment.due_date || ''}
                            onChange={(e) => setNewPayment({ ...newPayment, due_date: e.target.value })}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="flex gap-4 mt-6">
                        <button
                          onClick={handleSaveNewPayment}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 text-white border-2 border-black font-black uppercase text-xs hover:bg-blue-700 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-[2px] active:shadow-none"
                        >
                          <Save className="w-4 h-4" />
                          Save Payment
                        </button>
                        <button
                          onClick={handleCancelNewPayment}
                          className={`flex-1 px-4 py-3 border-2 ${borderMain} ${textSecondary} font-black uppercase text-xs hover:${textPrimary} hover:bg-slate-100`}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Total Paid */}
                  {paymentsToShow.length > 0 && (
                    <div className={`flex justify-between items-center pt-4 border-t-2 ${borderMain} mt-4`}>
                      <span className={`text-sm font-black uppercase ${textPrimary}`}>Total Paid</span>
                      <span className={`text-xl font-black font-mono ${textPrimary}`}>
                        {contract.type === 'receivable' ? '+' : '-'}${paymentsToShow.reduce((sum, p) => sum + (p.paid_amount || 0), 0).toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Line Items */}
            <h3 className={`text-sm font-black uppercase ${textPrimary} mb-3 tracking-wide`}>Contract</h3>

          {/* Preview / File */}
          <div
            onClick={handlePreviewOriginal}
            className={`${bgPanel} border-2 ${borderMain} p-4 flex items-center justify-between hover:bg-[#ccff00] hover:text-black cursor-pointer transition-colors group`}
          >
            <div className="flex items-center">
              <div className={`w-12 h-12 border-2 ${borderMain} bg-white text-black flex items-center justify-center mr-4 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] group-hover:shadow-none group-hover:translate-x-[2px] group-hover:translate-y-[2px] transition-all`}>
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <div className={`font-black uppercase text-sm ${textPrimary} group-hover:text-black`}>{editedContract.contractTitle}</div>
                <div className={`text-[10px] font-mono font-bold ${textSecondary} group-hover:text-black`}>PREVIEW AVAILABLE • 2.4 MB</div>
              </div>
            </div>

            <button
              onClick={handleDownloadOriginal}
              className="p-1"
              aria-label="Download original contract"
              title="Download"
            >
              <Download className={`w-6 h-6 ${textSecondary} group-hover:text-black`} />
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className={`p-6 border-t-2 ${borderMain} ${bgSub} flex gap-4 sticky bottom-0 z-20`}>
          {isEditing ? (
            <>
              <button
                onClick={handleCancel}
                className={`flex-1 px-6 py-4 border-2 ${borderMain} ${textSecondary} hover:${textPrimary} hover:bg-white font-black uppercase tracking-wider text-sm transition-colors`}
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="flex-1 flex items-center justify-center gap-2 py-4 bg-black text-white border-2 border-black font-black uppercase tracking-wider text-sm hover:bg-[#ccff00] hover:text-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all"
              >
                <Save className="w-4 h-4" />
                Save Changes
              </button>
            </>
          ) : (
            <>
              <button
                onClick={handleEdit}
                className={`flex items-center justify-center gap-2 px-6 py-4 border-2 ${borderMain} ${textPrimary} hover:bg-white font-black uppercase tracking-wider text-sm transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] active:bg-[#ccff00]`}
              >
                <Edit2 className="w-4 h-4" />
                Edit
              </button>
              <button
                onClick={handleDelete}
                className="flex items-center justify-center gap-2 px-6 py-4 border-2 border-red-600 text-red-600 hover:bg-red-600 hover:text-white font-black uppercase tracking-wider text-sm transition-colors shadow-[4px_4px_0px_0px_rgba(220,38,38,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
              <button
                onClick={handleDone}
                className="flex-1 py-4 bg-[#ccff00] text-black border-2 border-black font-black uppercase tracking-wider text-sm hover:bg-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all"
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
      {deleteFlow.open && (
        <div className="fixed inset-0 z-[999] bg-black/60 backdrop-blur-sm flex items-center justify-center">
          <div className={`w-full max-w-lg border-4 ${borderMain} ${bgPanel} shadow-[10px_10px_0px_0px_rgba(0,0,0,1)]`}>
            <div className={`p-5 border-b-2 ${borderMain} ${bgSub}`}>
              <div className="flex items-center justify-between">
                <h3 className={`text-sm font-black uppercase tracking-wider ${textPrimary}`}>
                  Confirm Deletion
                </h3>
                <button
                  onClick={closeDeleteFlow}
                  disabled={isDeleting}
                  className={`p-2 border-2 border-transparent hover:border-current ${textSecondary}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              {/* Step message */}
              <div className={`text-sm font-mono font-bold uppercase leading-relaxed ${textPrimary}`}>
                {deleteFlow.target === 'payment' && deleteFlow.step === 1 && (
                  <>
                    Deleting this payment will also delete its related invoice file.
                    <br />
                    Are you sure you want to continue?
                  </>
                )}

                {deleteFlow.target === 'contract' && deleteFlow.step === 1 && (
                  <>
                    Deleting this contract will also delete all related payments and invoice files.
                    <br />
                    Are you sure you want to continue?
                  </>
                )}

                {deleteFlow.step === 2 && (
                  <>
                    This action cannot be undone.
                    <br />
                    Are you absolutely sure?
                  </>
                )}
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  disabled={isDeleting}
                  onClick={closeDeleteFlow}
                  className={`px-4 py-2 border-2 ${borderMain} ${textPrimary} font-black uppercase text-xs hover:bg-[rgba(255,255,255,0.06)]`}
                >
                  Cancel
                </button>

                <button
                  disabled={isDeleting}
                  onClick={async () => {
                    // step 1 -> step 2
                    if (deleteFlow.step === 1) {
                      setDeleteFlow(prev =>
                        prev.open ? { ...prev, step: 2 } : prev
                      );
                      return;
                    }

                    // step 2 -> do delete
                    if (deleteFlow.target === 'contract') {
                      await performDeleteContract();
                      return;
                    }

                    if (deleteFlow.target === 'payment') {
                      const idx = deleteFlow.paymentIndex;
                      if (typeof idx === 'number') {
                        await performDeletePayment(idx);
                      }
                      closeDeleteFlow();
                    }
                  }}
                  className="px-4 py-2 border-2 border-red-500 text-red-500 font-black uppercase text-xs hover:bg-red-500 hover:text-white"
                >
                  {isDeleting ? 'Deleting...' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
