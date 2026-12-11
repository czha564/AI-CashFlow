import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  CheckCircle,
  History,
  QrCode,
  Smartphone,
  Plus,
  ChevronLeft,
  Sparkles,
  X,
  Building,
  User,
  Mail,
  Hash,
  Loader2,
  UserPlus
} from 'lucide-react';

import './ContractUploadPage.css';

import { Contract, ContractStatus, Project, Theme, RecentUploadItem } from '../types';

// QR code
import { QRCodeCanvas } from "qrcode.react";
import {
  createMobileUploadSession,
  refreshMobileUploadToken,
  getMobileUploadSessionStatus,
} from "../services/mobileUploadService";

import { getAuthHeaders } from '../lib/auth';
import { createCustomer } from '../services/customerService';


interface ContractUploadPageProps {
  onSave: (contract: Contract) => void;
  onCancel: () => void;
  projects: Project[];
  theme: Theme;
}

type RequiredField = 'type' | 'category' | 'contractNumber' | 'contractTitle' | 'amount';

export const ContractUploadPage: React.FC<ContractUploadPageProps> = ({
  onSave,
  onCancel,
  projects,
  theme
}) => {
  const [step, setStep] = useState<'upload' | 'processing' | 'review'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [extractedData, setExtractedData] = useState<Partial<Contract> | null>(null);
  // const [confidence, setConfidence] = useState<Record<string, number>>({});
  const [category, setCategory] = useState<'fixed' | 'variable' | undefined>(undefined);
  const [uploadedS3Key, setUploadedS3Key] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const saveOnceRef = useRef(false);

  const [customerMatchModalMsg, setCustomerMatchModalMsg] = useState<string | null>(null);
  const [partyMismatchWarning, setPartyMismatchWarning] = useState<string | null>(null);

  // Inline customer creation panel states
  const [showCustomerPanel, setShowCustomerPanel] = useState(false);
  const [extractedCustomerName, setExtractedCustomerName] = useState<string>('');
  const [customerFormData, setCustomerFormData] = useState({
    customerName: '',
    identityNumber: '',
    contactPerson: '',
    contactEmail: ''
  });
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);

  // Validation error states
  const [requiredErrors, setRequiredErrors] = useState<Record<RequiredField, boolean>>({
    type: false,
    category: false,
    contractNumber: false,
    contractTitle: false,
    amount: false,
  });
  const [requiredFlash, setRequiredFlash] = useState<Record<RequiredField, boolean>>({
    type: false,
    category: false,
    contractNumber: false,
    contractTitle: false,
    amount: false,
  });

  // Mobile upload states
  const [mobileSessionId, setMobileSessionId] = useState<string | null>(null);
  const [mobileToken, setMobileToken] = useState<string | null>(null);
  const [mobileStatus, setMobileStatus] = useState<string>("WAITING");
  const [mobileHandledDone, setMobileHandledDone] = useState(false);

  const POLICY_OPTIONS = [
    { id: '1', name: 'Due on Receipt' },
    { id: '2', name: 'Net 7' },
    { id: '3', name: 'Net 15' },
    { id: '4', name: 'Net 30' },
    { id: '5', name: 'Net 60' },
    { id: '6', name: 'Next Month 20th' },
    { id: '7', name: 'Not Applicable' },
  ];

  //
  const [recentUploads, setRecentUploads] = useState<RecentUploadItem[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentError, setRecentError] = useState<string | null>(null);

  // QR value：本地联调热点时设 VITE_LAN_HOST=电脑IP:3000，手机才能扫到；未设则用 origin（线上/部署不受影响）
  const LAN_HOST = import.meta.env.VITE_LAN_HOST; // 例如 192.168.6.173:3000，仅 .env.local，不提交
  const ORIGIN = LAN_HOST ? `http://${LAN_HOST.replace(/^https?:\/\//, "")}` : window.location.origin;
  const qrValue =
    mobileSessionId && mobileToken
      ? `${ORIGIN}/m/upload?sid=${encodeURIComponent(mobileSessionId)}&t=${encodeURIComponent(mobileToken)}`
      : "";

  // Cleanup object URL
  useEffect(() => {
    return () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    };
  }, [fileUrl]);

  // --- MOBILE UPLOAD LOGIC ---
  const activeMobileSessionIdRef = useRef<string | null>(null);
  const mobileStatusRef = useRef<string>("WAITING");

  // ① create session + refresh token
  useEffect(() => {
    let refreshTimer: number | undefined;
    const TERMINAL = ["DONE", "FAILED", "EXPIRED"];

    const startSession = async () => {
      try {
        const s = await createMobileUploadSession();
        console.log("create session resp:", s);

        activeMobileSessionIdRef.current = s.sessionId;
        mobileStatusRef.current = "WAITING";
        setMobileSessionId(s.sessionId);
        setMobileToken(s.token);
        setMobileStatus("WAITING");
        setMobileHandledDone(false);

        refreshTimer = window.setInterval(async () => {
          try {
            if (activeMobileSessionIdRef.current !== s.sessionId) return;
            if (TERMINAL.includes(mobileStatusRef.current)) {
              if (refreshTimer) window.clearInterval(refreshTimer);
              refreshTimer = undefined;
              return;
            }
            const r = await refreshMobileUploadToken(s.sessionId);
            setMobileToken(r.token);
          } catch (e: any) {
            if (e?.status === 404) {
              console.warn("refresh token 404 => recreate mobile upload session");
              if (refreshTimer) window.clearInterval(refreshTimer);
              refreshTimer = undefined;
              await startSession();
              return;
            }
            if (e?.status === 400) {
              if (refreshTimer) window.clearInterval(refreshTimer);
              refreshTimer = undefined;
              return;
            }
            console.error("refresh token failed:", e);
          }
        }, 25000);
      } catch (e) {
        console.error("create session failed:", e);
        setMobileStatus("FAILED");
      }
    };

    startSession();

    return () => {
      activeMobileSessionIdRef.current = null;
      if (refreshTimer) window.clearInterval(refreshTimer);
    };
  }, []);

  useEffect(() => {
    const loadRecent = async () => {
      try {
        setRecentLoading(true);
        setRecentError(null);

        const API_BASE = import.meta.env.VITE_API_URL || "";
        const resp = await fetch(`${API_BASE}/api/contract/recent?limit=5`, {
          headers: await getAuthHeaders(),
        });

        if (!resp.ok) {
          const errText = await resp.text();
          throw new Error(`Fetch recent uploads failed: ${resp.status} ${errText}`);
        }

        const data = await resp.json();
        setRecentUploads(Array.isArray(data) ? data : []);
      } catch (e: any) {
        console.error(e);
        setRecentError(e?.message || "Failed to load recent uploads");
        setRecentUploads([]);
      } finally {
        setRecentLoading(false);
      }
    };

    loadRecent();
  }, []);


  // ② poll session status
  useEffect(() => {
    if (!mobileSessionId) return;

    let pollTimer: number | undefined;

    pollTimer = window.setInterval(async () => {
      try {
        const st = await getMobileUploadSessionStatus(mobileSessionId);
        const normalizedStatus =
          st.status === "UPLOADED" ? "RECEIVING" :
          st.status === "PROCESSING" ? "EXTRACTING" :
          st.status;
        mobileStatusRef.current = normalizedStatus;
        setMobileStatus(normalizedStatus);

        if (st.status === "DONE" && st.extracted && !mobileHandledDone) {
          setMobileHandledDone(true);

          setFileUrl(st.fileUrl);
          setUploadedS3Key(st.s3Key || null);

          const extracted = st.extracted;

          const rawAmount = extracted?.contract?.total_amount;
          const mapped: Partial<Contract> = {
            clientName: extracted?.customer_name || extracted?.organization_name || "",

            contractNumber: extracted?.contract?.contract_number || "",
            contractTitle:
              extracted?.contract?.title ||
              "UNTITLED CONTRACT",
            amount:
              rawAmount === "" || rawAmount == null || Number.isNaN(Number(rawAmount))
                ? undefined
                : Number(rawAmount),
            issueDate: extracted?.contract?.signed_date || new Date().toISOString().slice(0, 10),
            dueDate: extracted?.payment_terms?.[0]?.due_date || "",
            status: ContractStatus.NORMAL,
            paymentTermsSummary: extracted?.description || "",
            payments: (extracted?.payment_terms || []).map((p: any) => ({
              stage_name: p.stage_name || "",
              amount: Number(p.amount || 0),
              dueDate: p.due_date || "",
              paidDate: undefined,
              payment_policy_id: p.payment_policy_id || null,
              payment_policy_name: p.payment_policy_name || null,
            })),
          };

          // 优先检查：合同双方是否都不匹配登录账户（与PC端逻辑一致）
          const partyMismatch = st.party_mismatch_warning || null;
          if (partyMismatch) {
            // 如果合同双方都不匹配登录账户，直接显示账户不匹配警告，不进行客户匹配，也不进入 review
            setPartyMismatchWarning(partyMismatch);
            // 不进入 review，保持在 upload 页面，等待用户点击 OK 后跳转到合同列表
            return;
          } else {
            // 只有在没有账户不匹配警告时，才进行客户匹配
            const extractedClientName =
              extracted?.customer_name || extracted?.organization_name || "";

            if (extractedClientName) {
              try {
                const r = await matchCustomer(extractedClientName);
                if (r.matched && r.customer) {
                  mapped.clientName = r.customer.customer_name;
                  mapped.customerId = r.customer.id as any;
                } else {
                  setCustomerMatchModalMsg(
                    `Customer not found: "${extractedClientName}". Please create a new customer.`
                  );
                }
              } catch (e: any) {
                console.warn("match customer error:", e?.message || e);
                // 不阻断保存流程也行：你也可以选择 alert
              }
            }
          }

          setExtractedData(mapped);
          // setConfidence({
          //   clientName: 0.9,
          //   contractNumber: 0.9,
          //   amount: 0.9,
          //   dueDate: 0.9,
          // });
          setStep("review");
        }
      } catch (e: any) {
        if (e?.status === 404) {
          mobileStatusRef.current = "EXPIRED";
          setMobileStatus("EXPIRED");
          return;
        }
        console.error("poll status failed:", e);
      }
    }, 10000);

    return () => {
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [mobileSessionId, mobileHandledDone]);

  async function matchCustomer(extractedName: string) {
    const API_BASE = import.meta.env.VITE_API_URL || "";

    const resp = await fetch(`${API_BASE}/api/customers/match`, {
      method: "POST",
      headers: await getAuthHeaders(),
      body: JSON.stringify({ extractedName }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Customer match failed: ${resp.status} ${errText}`);
    }

    return resp.json() as Promise<{
      matched: boolean;
      customer?: { id: string; customer_name: string };
      confidence?: number;
      suggested_name?: string;
      reason?: string;
    }>;
  }

  // 日期格式转换函数：将各种日期格式转换为 yyyy-MM-dd
  function normalizeDate(dateStr: string | null | undefined): string | null {
    if (!dateStr || typeof dateStr !== 'string') return null;
    
    // 如果已经是 yyyy-MM-dd 格式，直接返回
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return dateStr;
    }

    try {
      // 尝试用 Date 对象解析（可以处理 "30th June 2025" 这样的格式）
      const date = new Date(dateStr);
      if (!isNaN(date.getTime())) {
        return date.toISOString().slice(0, 10);
      }
    } catch (e) {
      // 解析失败，返回 null
    }

    return null;
  }


  const processFile = async (uploadedFile: File) => {
    setFile(uploadedFile);
    const url = URL.createObjectURL(uploadedFile);
    setFileUrl(url);

    setStep('processing');
    setUploadedS3Key(null);

    try {
      const formData = new FormData();
      formData.append('files', uploadedFile);

      const API_BASE = import.meta.env.VITE_API_URL || '';

      const authHeaders = await getAuthHeaders();
      const { 'Content-Type': _, ...headersWithoutContentType } = authHeaders as Record<string, string>;

      const resp = await fetch(`${API_BASE}/api/extract`, {
        method: 'POST',
        headers: headersWithoutContentType,
        body: formData,
      });

      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`Extract failed: ${resp.status} ${errText}`);
      }

      const json = await resp.json();
      const extracted = json?.data?.extracted;
      const partyMismatch = json?.data?.party_mismatch_warning || null;
      
      const s3Key = json?.data?.uploaded_files?.[0]?.s3_key || null;
      setUploadedS3Key(s3Key);
      console.log('[ContractUploadPage] s3Key from extract:', s3Key);

      const rawAmount = extracted?.contract?.total_amount;
      const mapped: Partial<Contract> = {
        clientName: extracted?.customer_name || extracted?.organization_name || '',

        contractNumber: extracted?.contract?.contract_number || '',
        contractTitle:
          extracted?.contract?.title ||
          'UNTITLED CONTRACT',
        amount:
          rawAmount === '' || rawAmount == null || Number.isNaN(Number(rawAmount))
            ? undefined
            : Number(rawAmount),
        issueDate: extracted?.contract?.signed_date || new Date().toISOString().slice(0, 10),
        dueDate: extracted?.payment_terms?.[0]?.due_date || '',
        status: ContractStatus.NORMAL,
        paymentTermsSummary: extracted?.description || '',
        payments: (extracted?.payment_terms || []).map((p: any) => ({
          stage_name: p.stage_name || '',
          amount: Number(p.amount || 0),
          dueDate: p.due_date || '',
          paidDate: undefined,
          payment_policy_id: p.payment_policy_id || null,
          payment_policy_name: p.payment_policy_name || null,
        })),
      };

      // 优先检查：合同双方是否都不匹配登录账户
      if (partyMismatch) {
        // 如果合同双方都不匹配登录账户，直接显示账户不匹配警告，不进行客户匹配
        setPartyMismatchWarning(partyMismatch);
      } else {
        // 只有在没有账户不匹配警告时，才进行客户匹配
        const extractedClientName =
          extracted?.customer_name || extracted?.organization_name || "";

        if (extractedClientName) {
          try {
            const r = await matchCustomer(extractedClientName);
            if (r.matched && r.customer) {
              mapped.clientName = r.customer.customer_name;
              mapped.customerId = r.customer.id as any;
            } else {
              setCustomerMatchModalMsg(
                `Customer not found: "${extractedClientName}". Please create a new customer.`
              );
            }
          } catch (e: any) {
            console.warn("match customer error:", e?.message || e);
            // 不阻断保存流程也行：你也可以选择 alert
          }
        }
      }


      setExtractedData(mapped);

      // setConfidence({
      //   clientName: 0.9,
      //   contractNumber: 0.9,
      //   amount: 0.9,
      //   dueDate: 0.9,
      // });

      setStep('review');
    } catch (e: any) {
      console.error(e);
      alert(e?.message || 'Upload/extract failed');
      setStep('upload');
    }
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleAIReviewSave = async () => {
    if (!extractedData) return;
    if (isSaving || saveOnceRef.current) return;

    const errs = computeRequiredErrors(extractedData);
    const hasAny = Object.values(errs).some(Boolean);
    if (hasAny) {
      setRequiredErrors(errs);
      triggerRequiredFlash(errs);
      return;
    }

    // Clear errors if validation passes
    setRequiredErrors({
      type: false,
      category: false,
      contractNumber: false,
      contractTitle: false,
      amount: false,
    });

    const API_BASE = import.meta.env.VITE_API_URL || '';

    const contractPayload = {
      contractNumber: extractedData.contractNumber || '',
      title: extractedData.contractTitle || extractedData.contractNumber || 'UNTITLED CONTRACT',

      direction: extractedData.type === 'receivable' ? 'RECEIVABLE' : 'PAYABLE',
      cashflowType: category === 'fixed' ? 'FIXED' : 'VARIABLE',

      totalAmount: Number(extractedData.amount || 0),

      customerId: extractedData.customerId || null,
      projectId: extractedData.projectId || null,

      signedDate: normalizeDate(extractedData.issueDate),
      expirationDate: null,

      purchaseOrderNumber: extractedData.purchaseOrderNumber || null,
      paymentTermsSummary: extractedData.paymentTermsSummary || null,

      s3Key: uploadedS3Key,
    };

    try {
      setIsSaving(true);
      saveOnceRef.current = true;

      // 1) create contract
      const contractResp = await fetch(`${API_BASE}/api/contract`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(contractPayload),
      });

      if (!contractResp.ok) {
        const errText = await contractResp.text();
        throw new Error(`Create contract failed: ${contractResp.status} ${errText}`);
      }

      const createdContract = await contractResp.json();
      const resolvedCustomerId = createdContract.customer_id ?? extractedData.customerId ?? '';
      const resolvedClientName = createdContract.clientName ?? extractedData.clientName ?? '';
      const resolvedTitle = createdContract.title ?? extractedData.contractTitle ?? extractedData.contractNumber ?? 'UNTITLED CONTRACT';

      const contractId = createdContract.id;
      const alreadyExists = Boolean(createdContract?.alreadyExists);

      // 2) create payment terms
      const payments = extractedData.payments || [];

      if (!alreadyExists) {
        for (let i = 0; i < payments.length; i++) {
          const p: any = payments[i];

          const termPayload = {
            sortOrder: i + 1,
            stageName: p.stage_name || '',
            amount: Number(p.amount || 0),
            dueDate: normalizeDate(p.dueDate),
            direction: extractedData.type === 'receivable' ? 'RECEIVABLE' : 'PAYABLE',
            paymentPolicyId: p.payment_policy_id || null,
            paymentPolicyName: p.payment_policy_name || null,
          };

          const termResp = await fetch(`${API_BASE}/api/contract/${contractId}/payment-terms`, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify(termPayload),
          });

          if (!termResp.ok) {
            const errText = await termResp.text();
            throw new Error(`Create payment term failed: ${termResp.status} ${errText}`);
          }
        }
      }

      // 3) update UI list
      onSave({
        id: contractId,
        createdAt: new Date().toISOString(),
        customerId: resolvedCustomerId,
        projectId: extractedData.projectId || '',
        contractNumber: extractedData.contractNumber || '',
        contractTitle: resolvedTitle,
        purchaseOrderNumber: extractedData.purchaseOrderNumber || '',
        clientName: resolvedClientName,
        type: extractedData.type as any,
        amount: Number(extractedData.amount || 0),
        dueDate: extractedData.dueDate || '',
        status: ContractStatus.NORMAL,
        archived: false,
        issueDate: extractedData.issueDate || '',
        paidDate: undefined,
        items: [],
        paymentTermsSummary: extractedData.paymentTermsSummary || '',
        payments: payments.map((p: any) => ({
          ...p,
          payment_policy_id: p.payment_policy_id || null,
          payment_policy_name: p.payment_policy_name || null,
          due_date: p.dueDate || null,
          dueDate: p.dueDate || null,
        })) as any,
      } as any);

    } catch (e: any) {
      console.error(e);
      alert(e?.message || 'Save failed');
      saveOnceRef.current = false;
    } finally {
      setIsSaving(false);
    }
  };

  const isDark = theme === 'dark';

  const STATUS_FLOW = [
    {
      key: "RECEIVING",
      title: "Receiving image...",
      done: "Image received successfully.",
    },
    {
      key: "STORING",
      title: "Storing image securely...",
      done: "Image storage completed.",
    },
    {
      key: "SUBMITTING",
      title: "Submitting to the AI model...",
      done: "AI analysis in progress.",
    },
    {
      key: "EXTRACTING",
      title: "Extracting key contract information...",
      done: "Almost done.",
    },
    {
      key: "DONE",
      title: "Complete!",
      done: "Please check the identification results.",
    },
  ] as const;

  function getFlowIndex(status: string) {
    const idx = STATUS_FLOW.findIndex(s => s.key === status);
    return idx === -1 ? -1 : idx;
  }

  const flowIndex = getFlowIndex(mobileStatus);
  const progress =
    flowIndex <= 0 ? 0 : Math.round((flowIndex / (STATUS_FLOW.length - 1)) * 100);

  // Helper function to format time ago
  function timeAgo(iso: string) {
    const t = new Date(iso).getTime();
    const now = Date.now();
    const diff = Math.max(0, now - t);

    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min${mins > 1 ? "s" : ""} ago`;

    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} hour${hrs > 1 ? "s" : ""} ago`;

    const days = Math.floor(hrs / 24);
    return `${days} day${days > 1 ? "s" : ""} ago`;
  }

  // Handle opening the inline customer creation panel
  const handleOpenCustomerPanel = (extractedName: string) => {
    setExtractedCustomerName(extractedName);
    setCustomerFormData({
      customerName: extractedName,
      identityNumber: '',
      contactPerson: '',
      contactEmail: ''
    });
    setCustomerMatchModalMsg(null);
    setShowCustomerPanel(true);
  };

  // Handle inline customer creation
  const handleCreateCustomerInline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingCustomer) return;

    try {
      setIsCreatingCustomer(true);
      
      const newCustomer = await createCustomer({
        customer_name: customerFormData.customerName,
        identity_number: customerFormData.identityNumber,
        contact_email: customerFormData.contactEmail,
        contact_person: customerFormData.contactPerson || undefined,
      });

      // Update extracted data with the new customer
      if (extractedData) {
        setExtractedData({
          ...extractedData,
          clientName: newCustomer.customer_name,
          customerId: newCustomer.id,
        });
      }

      // Close the panel
      setShowCustomerPanel(false);
      setCustomerFormData({
        customerName: '',
        identityNumber: '',
        contactPerson: '',
        contactEmail: ''
      });

    } catch (err: any) {
      console.error('Error creating customer:', err);
      const errorMessage = err?.message || 'Failed to create customer';
      alert(errorMessage);
      
      // If it's a duplicate identity_number error, highlight the field
      if (errorMessage.includes('identity_number') || errorMessage.includes('Registration/Tax ID') || errorMessage.includes('already exists')) {
        const identityInput = document.getElementById('inline-identity-number-input') as HTMLInputElement;
        if (identityInput) {
          identityInput.focus();
          identityInput.select();
        }
      }
    } finally {
      setIsCreatingCustomer(false);
    }
  };

  // Close customer panel
  const handleCloseCustomerPanel = () => {
    setShowCustomerPanel(false);
    setCustomerFormData({
      customerName: '',
      identityNumber: '',
      contactPerson: '',
      contactEmail: ''
    });
  };

  // 重置所有状态到初始上传页面
  const handleDiscard = () => {
    // 清理所有状态
    setStep('upload');
    setExtractedData(null);
    setFile(null);
    setFileUrl(null);
    setCategory(undefined);
    setUploadedS3Key(null);
    setIsSaving(false);
    saveOnceRef.current = false;
    setCustomerMatchModalMsg(null);
    setPartyMismatchWarning(null);
    // 清除验证错误状态
    setRequiredErrors({
      type: false,
      category: false,
      contractNumber: false,
      contractTitle: false,
      amount: false,
    });
    setRequiredFlash({
      type: false,
      category: false,
      contractNumber: false,
      contractTitle: false,
      amount: false,
    });
    // 重置客户创建面板状态
    setShowCustomerPanel(false);
    setExtractedCustomerName('');
    setCustomerFormData({
      customerName: '',
      identityNumber: '',
      contactPerson: '',
      contactEmail: ''
    });
    setIsCreatingCustomer(false);
    // 重置手机上传状态
    setMobileHandledDone(false);
    setMobileStatus("WAITING");
    // 清理文件URL
    if (fileUrl) {
      URL.revokeObjectURL(fileUrl);
    }
  };

  function computeRequiredErrors(d: Partial<Contract> | null): Record<RequiredField, boolean> {
    const contractNumber = String(d?.contractNumber || '').trim();
    const contractTitle = String(d?.contractTitle || '').trim();

    // Title 提取缺失时会落成 'UNTITLED CONTRACT'，这里把它当作“未填”处理，强制用户确认/修改。
    const titleInvalid = !contractTitle || contractTitle === 'UNTITLED CONTRACT';

    const amountVal = (d as any)?.amount;
    const amountInvalid = amountVal == null || Number.isNaN(Number(amountVal));

    return {
      type: !d?.type,
      category: !category,
      contractNumber: !contractNumber,
      contractTitle: titleInvalid,
      amount: amountInvalid,
    };
  }

  function triggerRequiredFlash(errs: Record<RequiredField, boolean>) {
    setRequiredFlash((prev) => {
      const next = { ...prev };
      (Object.keys(errs) as RequiredField[]).forEach((k) => {
        if (errs[k]) next[k] = true;
      });
      return next;
    });

    // clear flash quickly so next Save can re-trigger animation
    window.setTimeout(() => {
      setRequiredFlash((prev) => {
        const next = { ...prev };
        (Object.keys(errs) as RequiredField[]).forEach((k) => {
          if (errs[k]) next[k] = false;
        });
        return next;
      });
    }, 1050);
  }

  // --- REVIEW VIEW ---
  if (step === 'review' && extractedData) {
    return (
      <div className="cup" data-theme={theme}>
        <div className="cupReviewHeader">
          <div className="cupReviewHeaderLeft">
            <button onClick={handleDiscard} className="cupBackBtn">
              <ChevronLeft size={24} />
            </button>

            <div className="cupReviewTitle">
              <h1>Review Extraction</h1>
              <p>// Verify AI data vs Original Document</p>
            </div>
          </div>

          <div className="cupReviewActions">
            <button
              onClick={handleDiscard}
              className="cupBtn cupBtnDiscard"
            >
              Discard
            </button>

            <button
              onClick={handleAIReviewSave}
              disabled={isSaving || showCustomerPanel}
              className="cupBtn cupBtnPrimary"
              title={showCustomerPanel ? 'Please complete customer creation first' : ''}
            >
              {isSaving ? 'Saving...' : 'Confirm & Save'}
            </button>
          </div>
        </div>

        <div className={showCustomerPanel ? "cupReviewGridWithPanel" : "cupReviewGrid"}>
          {/* Left: Preview */}
          <div className="cupPreviewCard">
            <div className="cupPreviewBar">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <FileText size={14} />
                {file?.name}
              </span>
              <span className="cupPreviewBadge">Preview Mode</span>
            </div>

            <div className="cupPreviewBody">
              {file && file.type === 'application/pdf' ? (
                <iframe
                  src={fileUrl || ''}
                  className="cupPreviewFrame"
                  title="PDF Preview"
                />
              ) : fileUrl ? (
                <img
                  src={fileUrl}
                  className="cupPreviewFrame"
                  style={{ objectFit: 'contain' }}
                  alt="Document Preview"
                />
              ) : (
                <div style={{ color: '#666', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  <FileText size={64} style={{ opacity: 0.5 }} />
                  <p style={{ fontFamily: 'ui-monospace', textTransform: 'uppercase', margin: 0 }}>
                    No Preview Available
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right: Form */}
          <div className="cupFormCard">
            <div className="cupFormHeader">
              <div className="cupFormHeaderTitle">
                <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                Extracted Data
              </div>
              {/* <span className="cupConfidenceBadge">Confidence: High</span> */}
            </div>

            <div className="cupFormBody">
              {/* Contract Title */}
              <div>
                <label className={`cupLabel ${requiredErrors.contractTitle ? 'cupLabelError' : ''}`}>
                  Contract Title
                </label>
                <input
                  type="text"
                  value={extractedData.contractTitle as any}
                  onChange={e => {
                    const v = e.target.value;
                    setExtractedData({ ...extractedData, contractTitle: v });
                    const ok = String(v || '').trim() && String(v || '').trim() !== 'UNTITLED CONTRACT';
                    if (ok && requiredErrors.contractTitle) {
                      setRequiredErrors(prev => ({ ...prev, contractTitle: false }));
                    }
                  }}
                  className={`cupInput ${requiredErrors.contractTitle ? 'cupInputError' : ''} ${requiredFlash.contractTitle ? 'cupFlash' : ''}`}
                />
              </div>

              {/* Client + Contract No */}
              <div className="cupGrid2">
                <div>
                  <label className="cupLabel">Client Name</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={extractedData.clientName as any}
                      // onChange={e => setExtractedData({ ...extractedData, clientName: e.target.value })}
                      // className="cupInput"
                      readOnly
                      className="cupInput cupInputReadOnly"
                    />

                  </div>
                </div>

                <div>
                  <label className={`cupLabel ${requiredErrors.contractNumber ? 'cupLabelError' : ''}`}>
                    Contract No.<span className="cupRequiredStar">*</span>
                  </label>
                  <input
                    type="text"
                    value={extractedData.contractNumber as any}
                    onChange={e => {
                      const v = e.target.value;
                      setExtractedData({ ...extractedData, contractNumber: v });
                      if (String(v || '').trim() && requiredErrors.contractNumber) {
                        setRequiredErrors(prev => ({ ...prev, contractNumber: false }));
                      }
                    }}
                    className={`cupInput ${requiredErrors.contractNumber ? 'cupInputError' : ''} ${requiredFlash.contractNumber ? 'cupFlash' : ''}`}
                  />
                </div>
              </div>

              {/* Amount + Due Date */}
              <div className="cupGrid2">
                <div>
                  <label className={`cupLabel ${requiredErrors.amount ? 'cupLabelError' : ''}`}>
                    Total Amount<span className="cupRequiredStar">*</span>
                  </label>
                  <div className="cupMoneyWrap">
                    <div className="cupMoneySymbol">$</div>
                    <input
                      type="number"
                      value={(extractedData as any)?.amount ?? ''}
                      onChange={e => {
                        const raw = e.target.value;
                        const nextAmount = raw === '' ? undefined : Number(raw);
                        setExtractedData({ ...extractedData, amount: nextAmount as any });
                        const ok = nextAmount != null && !Number.isNaN(nextAmount);
                        if (ok && requiredErrors.amount) {
                          setRequiredErrors(prev => ({ ...prev, amount: false }));
                        }
                      }}
                      className={`cupInput cupMoneyInput ${requiredErrors.amount ? 'cupInputError' : ''} ${requiredFlash.amount ? 'cupFlash' : ''}`}
                    />
                  </div>
                </div>

                <div>
                  <label className="cupLabel">Due Date</label>
                  <input
                    type="date"
                    value={(extractedData.dueDate as any) || ''}
                    onChange={e => setExtractedData({ ...extractedData, dueDate: e.target.value })}
                    className="cupDate"
                  />
                </div>
              </div>

              {/* Sign Date + Project */}
              <div className="cupGrid2">
                <div>
                  <label className="cupLabel">
                    Sign Date<span className="cupRequiredStar">*</span>
                  </label>
                  <input
                    type="date"
                    value={(extractedData.issueDate as any) || ''}
                    onChange={e => setExtractedData({ ...extractedData, issueDate: e.target.value })}
                    className="cupDate"
                  />
                </div>

                <div>
                  <label className="cupLabel">Project Name</label>
                  <select
                    value={(extractedData.projectId as any) || ''}
                    onChange={(e) => setExtractedData({ ...extractedData, projectId: e.target.value })}
                    className="cupSelect"
                  >
                    <option value="" disabled>SELECT PROJECT</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Purchase Order */}
              <div>
                <label className="cupLabel">Purchase Order</label>
                <input
                  type="text"
                  placeholder="ENTER PURCHASE ORDER"
                  value={(extractedData.purchaseOrderNumber as any) || ''}
                  onChange={(e) => setExtractedData({ ...extractedData, purchaseOrderNumber: e.target.value })}
                  className="cupInput"
                />
              </div>

              {/* Transaction Type + Category */}
              <div className="cupGrid2">
                <div className={requiredErrors.type ? 'cupTxTypeUnchosen' : ''}>
                  <label className="cupLabel">
                    Transaction Type<span className="cupRequiredStar">*</span>
                  </label>
                  <div className={`cupToggleWrap ${requiredErrors.type ? 'cupToggleWrapError' : ''} ${requiredFlash.type ? 'cupFlash' : ''}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setExtractedData({ ...extractedData, type: 'receivable' });
                        if (requiredErrors.type) setRequiredErrors(prev => ({ ...prev, type: false }));
                      }}
                      className={`cupToggleBtn ${extractedData.type === 'receivable' ? 'cupToggleActiveIn' : ''}`}
                    >
                      IN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExtractedData({ ...extractedData, type: 'payable' });
                        if (requiredErrors.type) setRequiredErrors(prev => ({ ...prev, type: false }));
                      }}
                      className={`cupToggleBtn ${extractedData.type === 'payable' ? 'cupToggleActiveOut' : ''}`}
                    >
                      OUT
                    </button>
                  </div>
                </div>

                <div className={requiredErrors.category ? 'cupCategoryUnchosen' : ''}>
                  <label className="cupLabel">
                    Category<span className="cupRequiredStar">*</span>
                  </label>
                  <div className={`cupToggleWrap ${requiredErrors.category ? 'cupToggleWrapError' : ''} ${requiredFlash.category ? 'cupFlash' : ''}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setCategory('fixed');
                        if (requiredErrors.category) setRequiredErrors(prev => ({ ...prev, category: false }));
                      }}
                      className={`cupToggleBtn ${category === 'fixed' ? 'cupToggleActiveIn' : ''}`}
                    >
                      Fixed
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCategory('variable');
                        if (requiredErrors.category) setRequiredErrors(prev => ({ ...prev, category: false }));
                      }}
                      className={`cupToggleBtn ${category === 'variable' ? 'cupToggleActiveIn' : ''}`}
                    >
                      Variable
                    </button>
                  </div>
                </div>
              </div>

              {/* Payment Schedule */}
              <div className="cupSectionDivider">
                <div className="cupSectionTitle">
                  Payment Schedule
                </div>

                <div className="cupPaymentsBox">
                  <div className="cupPaymentsHeader">
                    <div className="cupPaymentsGrid">
                      <div className="cupPaymentsHeaderCell">ITEM</div>
                      <div className="cupPaymentsHeaderCell">AMOUNT</div>
                      <div className="cupPaymentsHeaderCell">DUE DATE</div>
                      <div className="cupPaymentsHeaderCell">PAYMENT POLICY</div>
                    </div>
                    <div className="cupPaymentsXSpacer" />
                  </div>

                  {extractedData.payments?.map((payment: any, idx: number) => (
                    <div key={idx} className="cupPaymentRow">
                      <div className="cupPaymentsGrid">
                        {/* stage_name */}
                        <textarea
                          value={payment.stage_name || ''}
                          placeholder="Stage Name"
                          onChange={(e) => {
                            const newPayments = [...(extractedData.payments || [])];
                            newPayments[idx] = { ...payment, stage_name: e.target.value };
                            setExtractedData({ ...extractedData, payments: newPayments });
                          }}
                          rows={2}
                          className="cupStageTextarea"
                        />

                        {/* amount */}
                        <div className="cupMoneyWrap">
                          <div className="cupMoneySymbol">$</div>
                          <input
                            type="number"
                            value={payment.amount}
                            onChange={(e) => {
                              const newPayments = [...(extractedData.payments || [])];
                              newPayments[idx] = { ...payment, amount: Number(e.target.value) };
                              setExtractedData({ ...extractedData, payments: newPayments });
                            }}
                            className={`cupSmallInput cupMoneyInput`}
                          />
                        </div>

                        {/* dueDate */}
                        <input
                          type="date"
                          value={payment.dueDate}
                          onChange={(e) => {
                            const newPayments = [...(extractedData.payments || [])];
                            newPayments[idx] = { ...payment, dueDate: e.target.value };
                            setExtractedData({ ...extractedData, payments: newPayments });
                          }}
                          className="cupSmallInput"
                        />

                        {/* policy */}
                        <select
                          value={payment.payment_policy_id || ''}
                          onChange={(e) => {
                            const policyId = e.target.value;
                            const policy = POLICY_OPTIONS.find(p => p.id === policyId);

                            const newPayments = [...(extractedData.payments || [])];
                            newPayments[idx] = {
                              ...payment,
                              payment_policy_id: policyId,
                              payment_policy_name: policy?.name || '',
                            };
                            setExtractedData({ ...extractedData, payments: newPayments });
                          }}
                          className="cupSmallSelect"
                        >
                          <option value="" disabled>CHOOSE</option>
                          {POLICY_OPTIONS.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </div>

                      <button
                        onClick={() => {
                          const newPayments = extractedData.payments?.filter((_: any, i: number) => i !== idx);
                          setExtractedData({ ...extractedData, payments: newPayments });
                        }}
                        className="cupRemoveBtn"
                        aria-label="Remove payment"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}

                  <button
                    onClick={() => {
                      const newPayments = [
                        ...(extractedData.payments || []),
                        { stage_name: '', amount: 0, dueDate: '', paidDate: undefined, payment_policy_id: null, payment_policy_name: null }
                      ];
                      setExtractedData({ ...extractedData, payments: newPayments });
                    }}
                    className="cupAddPaymentBtn"
                  >
                    <Plus size={14} /> Add Payment
                  </button>
                </div>
              </div>

              {/* Payment Terms Summary */}
              <div>
                <div className="cupSummaryLabel">PAYMENT TERMS SUMMARY</div>
                <div className="cupSummaryBox">
                  <div className="cupSummaryRow">
                    <div className="cupGreenDot" />
                    {/* <textarea
                      rows={4}
                      placeholder="Describe payment terms here..."
                      value={(extractedData.paymentTermsSummary as any) || ''}
                      onChange={(e) => setExtractedData({ ...extractedData, paymentTermsSummary: e.target.value })}
                      className="cupSummaryTextarea"
                    /> */}
                    <div className="cupSummaryText">
                      {(extractedData.paymentTermsSummary as any) || '—'}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>

          {/* Customer Creation Panel (Right Side) */}
          {showCustomerPanel && (
            <div className="cupCustomerPanel">
              <div className="cupCustomerPanelHeader">
                <div className="cupCustomerPanelTitle">
                  <UserPlus size={16} style={{ color: 'var(--accent)' }} />
                  Create Customer
                </div>
                <button
                  type="button"
                  onClick={handleCloseCustomerPanel}
                  className="cupCustomerPanelClose"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleCreateCustomerInline} className="cupCustomerPanelBody">
                {/* Section 1: Core Identity */}
                <div className="cupCustomerPanelSection">
                  <div className="cupCustomerPanelSectionTitle">
                    <div className="cupCustomerPanelSectionIcon">
                      <Building size={12} />
                    </div>
                    Core Identity
                  </div>

                  <div className="cupCustomerPanelField">
                    <label className="cupCustomerPanelLabel">
                      Customer Name <span className="cupCustomerPanelRequired">*</span>
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="E.G. ACME INTERNATIONAL"
                      className={`cupCustomerPanelInput ${extractedCustomerName ? 'cupCustomerPanelInputHighlight' : ''}`}
                      value={customerFormData.customerName}
                      onChange={e => setCustomerFormData({ ...customerFormData, customerName: e.target.value })}
                    />
                  </div>

                  <div className="cupCustomerPanelField">
                    <label className="cupCustomerPanelLabel">
                      <Hash size={10} style={{ display: 'inline', marginRight: 4 }} />
                      Registration/Tax ID <span className="cupCustomerPanelRequired">*</span>
                    </label>
                    <input
                      required
                      type="text"
                      id="inline-identity-number-input"
                      placeholder="E.G. 123-456-789"
                      className="cupCustomerPanelInput"
                      value={customerFormData.identityNumber}
                      onChange={e => setCustomerFormData({ ...customerFormData, identityNumber: e.target.value })}
                    />
                  </div>
                </div>

                {/* Section 2: Contact Information */}
                <div className="cupCustomerPanelSection">
                  <div className="cupCustomerPanelSectionTitle">
                    <div className="cupCustomerPanelSectionIcon">
                      <User size={12} />
                    </div>
                    Primary Contact
                  </div>

                  <div className="cupCustomerPanelField">
                    <label className="cupCustomerPanelLabel">
                      Contact Person
                      <span style={{ 
                        marginLeft: 8, 
                        fontSize: 9, 
                        padding: '1px 4px', 
                        border: '1px solid currentColor',
                        opacity: 0.7 
                      }}>OPTIONAL</span>
                    </label>
                    <input
                      type="text"
                      placeholder="E.G. JOHN SMITH"
                      className="cupCustomerPanelInput"
                      value={customerFormData.contactPerson}
                      onChange={e => setCustomerFormData({ ...customerFormData, contactPerson: e.target.value })}
                    />
                  </div>

                  <div className="cupCustomerPanelField">
                    <label className="cupCustomerPanelLabel">
                      Contact Email <span className="cupCustomerPanelRequired">*</span>
                    </label>
                    <div className="cupCustomerPanelInputWithIcon">
                      <div className="cupCustomerPanelInputIcon">
                        <Mail size={14} />
                      </div>
                      <input
                        required
                        type="email"
                        placeholder="E.G. ACCOUNTS@COMPANY.COM"
                        className="cupCustomerPanelInput"
                        value={customerFormData.contactEmail}
                        onChange={e => setCustomerFormData({ ...customerFormData, contactEmail: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="cupCustomerPanelActions">
                    <button
                      type="button"
                      onClick={handleCloseCustomerPanel}
                      disabled={isCreatingCustomer}
                      className="cupCustomerPanelCancelBtn"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateCustomerInline}
                      disabled={isCreatingCustomer || !customerFormData.customerName || !customerFormData.identityNumber || !customerFormData.contactEmail}
                      className="cupCustomerPanelSubmitBtn"
                    >
                      {isCreatingCustomer ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Loader2 size={14} className="animate-spin" style={{ animation: 'cupSpin 0.9s linear infinite' }} />
                          Creating...
                        </span>
                      ) : (
                        'Create'
                      )}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>

        {customerMatchModalMsg && (
          <div className="cupModalOverlay" role="dialog" aria-modal="true">
            <div className="cupModal">
              <div className="cupModalMessage">
                {customerMatchModalMsg}
              </div>

              <button
                type="button"
                className="cupModalBtn"
                onClick={() => {
                  // Extract customer name from the message
                  const match = customerMatchModalMsg.match(/Customer not found: "([^"]+)"/);
                  const extractedName = match ? match[1] : '';
                  handleOpenCustomerPanel(extractedName);
                }}
              >
                Create Customer
              </button>

            </div>
          </div>
        )}

        {partyMismatchWarning && (
          <div className="cupModalOverlay" role="dialog" aria-modal="true">
            <div className="cupModal">
              <div className="cupModalMessage">
                {partyMismatchWarning}
              </div>
              <button
                type="button"
                className="cupModalBtn"
                onClick={() => {
                  setPartyMismatchWarning(null);
                  onCancel(); // 跳转到合同列表
                }}
              >
                OK
              </button>
            </div>
          </div>
        )}

      </div>
    );
  }

  // --- UPLOAD VIEW ---
  return (
    <div className="cup" data-theme={theme}>
      <div className="cupHeader">
        <div className="cupTitleRow">
          <Upload size={36} style={{ color: theme === 'dark' ? 'var(--accent)' : '#000' }} />
          <h1>Add Contract</h1>
        </div>
        <div className="cupSubTitle">Upload a contract for AI extraction</div>
      </div>

      <div className="cupMainGrid">
        {/* Left: Upload */}
        <div className={`${step === 'processing' ? 'cupPanel' : 'cupPanel'} `}>
          {step === 'processing' ? (
            <div className="cupProcessing">
              <div className="cupSpinnerWrap">
                <div className="cupSpinner" />
                <div className="cupSpinnerIcon">
                  <Sparkles size={32} style={{ color: 'var(--accent)' }} />
                </div>
              </div>

              <h3 className="cupProcessingTitle">Analyzing Document</h3>
              <div className="cupProcessingHint">
                <span className="cupPulseDot" />
                AI Extraction in progress...
              </div>
            </div>
          ) : (
            <div
              className="cupUploadSplit cupPanelNoShadow"
              style={{
                boxShadow: 'var(--shadow)',
                // 处理中时，让grid只有一列，转圈动画占满整个区域
                ...(mobileStatus !== "WAITING" && mobileStatus !== "FAILED" && mobileStatus !== "EXPIRED"
                  ? { gridTemplateColumns: '1fr' }
                  : {})
              }}
            >
              {/* 二维码上传处理中：转圈动画占满整个左半边 */}
              {mobileStatus !== "WAITING" && mobileStatus !== "FAILED" && mobileStatus !== "EXPIRED" ? (
                <div
                  className="cupUploadDrop"
                  style={{
                    cursor: 'default',
                    borderRight: 'none',
                    borderBottom: 'none'
                  }}
                >
                  <div className="cupProcessing">
                    <div className="cupSpinnerWrap">
                      <div className="cupSpinner" />
                      <div className="cupSpinnerIcon">
                        <Sparkles size={32} style={{ color: 'var(--accent)' }} />
                      </div>
                    </div>

                    <h3 className="cupProcessingTitle">Analyzing Document</h3>
                    <div className="cupProcessingHint">
                      <span className="cupPulseDot" />
                      AI Extraction in progress...
                    </div>

                    {/* 步骤提示放在转圈下方 */}
                    <div style={{ marginTop: 32, width: '100%', maxWidth: 400 }}>
                      <div style={{ display: "grid", gap: 8, fontSize: 12, lineHeight: 1.35, color: 'var(--text-primary)' }}>
                        {STATUS_FLOW.map((s, idx) => {
                          const isDone = flowIndex > idx;
                          const isCurrent = flowIndex === idx;

                          return (
                            <div key={s.key} style={{ opacity: isDone ? 0.9 : isCurrent ? 1 : 0.55 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                {/* left dot */}
                                <span
                                  style={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: 999,
                                    background: isDone
                                      ? "#22c55e"
                                      : isCurrent
                                        ? "var(--accent)"
                                        : isDark
                                          ? "rgba(255,255,255,0.25)"
                                          : "rgba(0,0,0,0.25)",
                                    display: "inline-block",
                                  }}
                                />
                                <span>{s.title}</span>
                              </div>

                              {(isDone || isCurrent) && (
                                <div style={{ marginLeft: 16, opacity: 0.9 }}>
                                  {isDone ? s.done : s.done}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* 等待状态：显示上传区域 */}
                  <div
                    className="cupUploadDrop"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleFileDrop}
                    onClick={() => document.getElementById('fileInput')?.click()}
                  >
                    <input
                      type="file"
                      id="fileInput"
                      style={{ display: 'none' }}
                      accept=".pdf,.jpg,.png"
                      onChange={handleFileSelect}
                    />

                    <div className="cupUploadIconCircle">
                      <Upload size={40} />
                    </div>

                    <h3 className="cupUploadTitle">Click to Upload</h3>
                    <p className="cupUploadDesc">
                      Drag & drop PDF or Image <br /> (Auto-starts extraction)
                    </p>
                  </div>

                  {/* Right: QR Code */}
                  <div className="cupQrSide">
                    <div className="cupQrBox">
                      {qrValue ? (
                        <QRCodeCanvas value={qrValue} size={128} includeMargin />
                      ) : (
                        <div style={{ width: 128, height: 128, display: 'grid', placeItems: 'center', fontSize: 12, fontFamily: 'ui-monospace' }}>
                          Loading...
                        </div>
                      )}
                    </div>

                    <div className="cupQrTitle">
                      <Smartphone size={20} />
                      Mobile Upload
                    </div>

                    <div className="cupQrStatus">
                      {mobileStatus === "WAITING" ? (
                        <div style={{ fontSize: 12, opacity: 0.85 }}>
                          Waiting for upload...
                        </div>
                      ) : mobileStatus === "FAILED" ? (
                        <div style={{ fontSize: 12, color: "#ef4444" }}>
                          Failed. Please try again.
                        </div>
                      ) : mobileStatus === "EXPIRED" ? (
                        <div style={{ fontSize: 12, color: "#f59e0b" }}>
                          Session expired. Refresh the QR code.
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, opacity: 0.85 }}>
                          Processing...
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: History */}
        <div className="cupPanel cupHistory">
          <div className="cupHistoryHeader">
            <div className="cupHistoryHeaderLeft">
              <History size={16} style={{ color: 'var(--text-secondary)' }} />
              Recent Uploads
            </div>
            <span className="cupHistoryBadge">LAST 5</span>
          </div>

          <div className="cupHistoryBody">
            {recentLoading ? (
              <div style={{ fontSize: 12, opacity: 0.8 }}>Loading...</div>
            ) : recentError ? (
              <div style={{ fontSize: 12, color: "#ef4444" }}>{recentError}</div>
            ) : recentUploads.length === 0 ? (
              <div style={{ fontSize: 12, opacity: 0.8 }}>No uploads yet.</div>
            ) : (
              recentUploads.map((item) => (
                <div key={item.id} className="cupHistoryItem">
                  <div className="cupHistoryItemLeft">
                    <div className="cupHistoryIconBox">
                      <FileText size={20} />
                    </div>

                    <div className="cupHistoryText">
                      <div className="cupHistoryFile">{item.title || "UNTITLED CONTRACT"}</div>
                      <div className="cupHistoryTime">{item.createdAt ? timeAgo(item.createdAt) : ""}</div>
                    </div>
                  </div>

                  <CheckCircle size={20} style={{ color: "#22c55e" }} />
                </div>
              ))
            )}

          </div>
        </div>
      </div>

      {/* 手机端上传时的账户不匹配警告 modal */}
      {partyMismatchWarning && (
        <div className="cupModalOverlay" role="dialog" aria-modal="true">
          <div className="cupModal">
            <div className="cupModalMessage">
              {partyMismatchWarning}
            </div>
            <button
              type="button"
              className="cupModalBtn"
              onClick={() => {
                setPartyMismatchWarning(null);
                onCancel(); // 跳转到合同列表
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
};