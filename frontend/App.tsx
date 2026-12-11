import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { LandingPage } from './pages/LandingPage';
import { HomePage } from './pages/HomePage';
import { CustomerInsightsPage } from './pages/CustomerInsightsPage';
import { ContractUploadPage } from './pages/ContractUploadPage';
import { ContractListPage } from './pages/ContractListPage';
import { ProjectAnalyticsPage } from './pages/ProjectAnalyticsPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { NewCustomerPage } from './pages/NewCustomerPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { LoginModal } from './components/LoginModal';
import { SessionTimeoutModal } from './components/SessionTimeoutModal';
import { getCustomers, createCustomer, updateCustomer, deleteCustomer } from './services/customerService';
import { getProjects, createProject, deleteProject } from './services/projectService';
import { clearCashflowCache } from './services/analysisChartService';
import { clearHomeCache } from './services/homeService';
import { supabase } from './lib/supabase';
import { getAuthHeaders } from './lib/auth';
import { setSessionTimeoutCallback, getApiBaseUrl } from './lib/api';
import { Contract, Project, Customer, ContractStatus, PaymentStatus, Theme } from './types';
import { MobileUploadPage } from './pages/MobileUploadPage';
import { X, Save, AlertCircle } from 'lucide-react';

// ===== 后端 /api/contract 返回结构 + 映射函数 =====

// 后端 /api/contract 一条记录的结构（按你 Supabase contracts 表）
interface ApiContract {
  id: string;
  contract_number: string;
  title: string;
  direction: 'RECEIVABLE' | 'PAYABLE';
  cashflow_type: 'FIXED' | 'VARIABLE';
  total_amount: number;
  created_at?: string;
  signed_date: string | null;
  expiration_date: string | null;
  status: string | null;
  customer_id?: string;
  project_id?: string;
  paymentTerms?: Array<{
    id: string;
    contract_id: string;
    sort_order: number;
    stage_name: string | null;
    amount: number;
    invoice_date: string | null;
    invoice_url: string | null;
    payment_policy_name: string | null;
    custom_days_offset: number | null;
    due_date: string | null;
    paid_date: string | null;
    direction: 'RECEIVABLE' | 'PAYABLE';
    status: 'PENDING' | 'PAID' | 'PARTIAL' | 'OVERDUE';
    paid_amount: number;
    organization_id: string;
  }>;
}

// 把后端字段映射成前端 UI 使用的 Contract 类型（后端 toApiContract 返回 camelCase：contractNumber, totalAmount）
const mapApiContractToUi = (api: ApiContract): Contract => {
  const amount = Number((api as any).totalAmount ?? api.total_amount ?? 0);

  const type: Contract['type'] =
    api.direction === 'RECEIVABLE' ? 'receivable' : 'payable';

  const signedDate = (api as any).signedDate ?? api.signed_date ?? '';

  // Map backend status to frontend - contracts only have NORMAL/ABNORMAL
  let uiStatus: ContractStatus = ContractStatus.NORMAL;
  if (api.status === 'ABNORMAL') uiStatus = ContractStatus.ABNORMAL;

  // Map payment terms if they exist
  const payments = (api.paymentTerms || []).map(term => ({
    id: term.id,
    stage_name: term.stage_name || '',
    amount: term.amount,
    due_date: term.due_date || '',
    paid_date: term.paid_date || undefined,
    status: term.status as PaymentStatus,
    paid_amount: term.paid_amount,
  }));

  return {
    id: api.id,
    createdAt: (api as any).createdAt ?? (api as any).created_at ?? '',
    customerId: (api as any).customerId ?? api.customer_id ?? '',
    projectId: (api as any).projectId ?? api.project_id ?? null,
    contractNumber: (api as any).contractNumber ?? api.contract_number ?? '',
    contractTitle: api.title ?? (api as any).contractTitle ?? '',
    purchaseOrderNumber: (api as any).purchaseOrderNumber ?? '',
    clientName: (api as any).clientName ?? api.title ?? '',
    type,
    amount,
    signedDate,
    dueDate: '', 
    status: uiStatus,
    archived: false,
    issueDate: '',
    paidDate: undefined,
    items: [],
    payments, // ✅ Include mapped payment terms
  };
};

// 手机上传页面独立路由处理
const App: React.FC = () => {
  // ✅ 【URL 级别分流】——给 mobile upload 独立页面
  if (window.location.pathname === '/m/upload') {
    return <MobileUploadPage />;
  }

  // Routing State - Restore from URL hash or localStorage
  const getInitialView = () => {
    // Check URL hash first (e.g., #/contracts)
    const hash = window.location.hash.slice(1); // Remove #
    if (hash && hash !== '/') {
      const view = hash.substring(1); // Remove leading /
      // Validate it's a real view
      const validViews = ['home', 'contracts', 'contracts-upload', 'customers', 'customers-new', 'projects', 'projects-new', 'cashflow'];
      if (validViews.includes(view)) {
        return view;
      }
    }

    // Fall back to localStorage
    const savedView = localStorage.getItem('currentView');
    return savedView || 'landing';
  };

  const [currentView, setCurrentView] = useState<string>(getInitialView());
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isSessionTimeoutModalOpen, setIsSessionTimeoutModalOpen] = useState(false);

  // Theme State
  const [theme, setTheme] = useState<Theme>('light');

  // Global Data State
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(true);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [isEditCustomerModalOpen, setIsEditCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [deleteProjectConfirm, setDeleteProjectConfirm] = useState<{isOpen: boolean, projectId: string | null}>({
    isOpen: false,
    projectId: null
  });

  // User Profile State
  const [userProfile, setUserProfile] = useState<{
    id: string;
    name: string;
    email: string;
    role: string;
    organizationName: string;
    organizationId: string;
  } | null>(null);

  // Shared state for navigating to a specific contract
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  // Fetch user profile (name and organization) from Supabase
  const fetchUserProfile = async (userId: string, email: string) => {
    try {
      // Get user record with organization from database
      const { data: userData, error: userError } = await supabase
        .from('users')
        .select('username, role, organization_id, organizations(organization_name)')
        .eq('id', userId)
        .single();

      if (userError || !userData) {
        console.warn('[App] User profile not found, using email as fallback');
        setUserProfile({
          id: userId,
          name: email.split('@')[0],
          email,
          role: '',
          organizationName: '',
          organizationId: ''
        });
        return;
      }

      // Supabase nested select may return an object or an array depending on the relationship.
      const orgDataRaw: any = (userData as any).organizations;
      const orgData: { organization_name: string } | null = Array.isArray(orgDataRaw)
        ? (orgDataRaw[0] || null)
        : (orgDataRaw || null);
      setUserProfile({
        id: userId,
        name: userData.username || email.split('@')[0],
        email,
        role: userData.role || '',
        organizationName: orgData?.organization_name || '',
        organizationId: userData.organization_id || ''
      });
    } catch (error) {
      console.error('[App] Error fetching user profile:', error);
      setUserProfile({
        id: userId,
        name: email.split('@')[0],
        email,
        role: '',
        organizationName: '',
        organizationId: ''
      });
    }
  };

  // Handle session timeout - silently log out user without showing any error
  const handleSessionTimeout = async () => {
    console.log('[App] Token expired - logging out user silently');
    try {
      await supabase.auth.signOut();
    } catch (error) {
      // Silently handle sign out errors
      console.log('[App] Sign out error (suppressed):', error);
    }
    setIsLoggedIn(false);
    setCurrentView('landing');
    localStorage.removeItem('currentView');
    window.location.hash = '';
  };

  // Set up session timeout callback on mount
  useEffect(() => {
    setSessionTimeoutCallback(handleSessionTimeout);

    return () => {
      setSessionTimeoutCallback(() => {});
    };
  }, []);

  // Sync currentView with URL hash and localStorage
  useEffect(() => {
    // Update URL hash when view changes
    window.location.hash = `/${currentView}`;

    // Save to localStorage
    localStorage.setItem('currentView', currentView);
  }, [currentView]);

  // Listen for browser back/forward navigation
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.slice(1); // Remove #
      if (hash && hash !== '/') {
        const view = hash.substring(1); // Remove leading /
        setCurrentView(view);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Check for existing Supabase session on mount
  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          setIsLoggedIn(true);
          // Fetch user profile
          if (session.user) {
            fetchUserProfile(session.user.id, session.user.email || '');
          }
          // If user is logged in but on landing page, redirect to home
          if (currentView === 'landing') {
            setCurrentView('home');
          }
        }
      } catch (error) {
        console.error('Error checking session:', error);
      }
    };

    checkSession();

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('[App] Auth state change:', event, session ? 'has session' : 'no session');

      // Log token refresh events for debugging
      if (event === 'TOKEN_REFRESHED' && session) {
        const expiresAt = session.expires_at || 0;
        const expiryTime = new Date(expiresAt * 1000).toLocaleString();
        console.log(`[App] ✅ Token auto-refreshed successfully, new expiry: ${expiryTime}`);
      }

      if (session) {
        setIsLoggedIn(true);
        // ✅ If user just signed in while still on landing, go to home.
        // This fixes "blank page until refresh" caused by currentView staying as 'landing'
        // while the logged-in UI doesn't render the LandingPage.
        if (event === 'SIGNED_IN') {
          setCurrentView(prev => (prev === 'landing' ? 'home' : prev));
          // Fetch user profile on sign in
          if (session.user) {
            fetchUserProfile(session.user.id, session.user.email || '');
          }
        }
      } else {
        // No session - user needs to log out
        if (event === 'TOKEN_REFRESHED' && !session) {
          console.log('[App] ⚠️ Token refresh failed - session expired');
          handleSessionTimeout();
        } else if (event === 'SIGNED_OUT') {
          console.log('[App] User signed out');
        }
        setIsLoggedIn(false);
        setCurrentView('landing');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  // Periodic session check - verify session exists (rely on Supabase auto-refresh for token renewal)
  useEffect(() => {
    if (!isLoggedIn) return;

    const validateSession = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();

        // Only log out if there's no session at all (not just expired token)
        // Supabase auto-refresh will handle token renewal automatically
        if (error || !session) {
          console.log('[App] No active session found - logging out');
          handleSessionTimeout();
          return;
        }

        // Log session status for debugging
        const expiresAt = session.expires_at || 0;
        const now = Math.floor(Date.now() / 1000);
        const minutesUntilExpiry = Math.floor((expiresAt - now) / 60);
        console.log(`[App] Session valid, token expires in ${minutesUntilExpiry} minutes`);
      } catch (error) {
        console.log('[App] Error checking session:', error);
      }
    };

    // Check immediately
    validateSession();

    // Then check every 10 minutes (trust auto-refresh to handle token renewal)
    const intervalId = setInterval(validateSession, 600000);

    return () => clearInterval(intervalId);
  }, [isLoggedIn]);

  // Fetch customers from API on mount
  useEffect(() => {
    const fetchCustomersData = async () => {
      try {
        setIsLoadingCustomers(true);
        const data = await getCustomers();
        console.log('✅ Customers fetched from API:', data);
        setCustomers(data);
      } catch (error) {
        console.log('❌ Failed to fetch customers from API:', error);
        setCustomers([]);
        // Don't show alert if it's a 401 error (token expired) - user is being logged out silently
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        if (!errorMessage.includes('401')) {
          alert(`获取 Customers 失败：${errorMessage}。请确认后端已启动且你已完成登录鉴权。`);
        }
      } finally {
        setIsLoadingCustomers(false);
      }
    };

    if (isLoggedIn) {
      fetchCustomersData();
    }
  }, [isLoggedIn]);

  // Fetch projects from API on mount
  useEffect(() => {
    const fetchProjectsData = async () => {
      try {
        setIsLoadingProjects(true);
        const data = await getProjects();
        console.log('✅ Projects fetched from API:', data);
        setProjects(data);
      } catch (error) {
        console.log('❌ Failed to fetch projects from API:', error);
        setProjects([]);
        // Don't show alert if it's a 401 error (token expired) - user is being logged out silently
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        if (!errorMessage.includes('401')) {
          alert(`获取 Projects 失败：${errorMessage}。请确认后端已启动且你已完成登录鉴权。`);
        }
      } finally {
        setIsLoadingProjects(false);
      }
    };

    if (isLoggedIn) {
      fetchProjectsData();
    }
  }, [isLoggedIn]);

  // ✅ Fetch contracts from backend API on login（失败时打印 response body 便于排查 500）
  useEffect(() => {
    const fetchContractsData = async () => {
      try {
        const API_BASE = getApiBaseUrl();
        console.log('📡 Fetching contracts from', API_BASE || '(same origin)', '/api/contract ...');
        const res = await fetch(`${API_BASE}/api/contract`, {
          method: 'GET',
          headers: await getAuthHeaders(),
          credentials: 'include',
        });

        if (!res.ok) {
          const text = await res.text().catch(() => '');
          console.error('contracts API failed:', res.status, text);
          if (res.status === 401) {
            console.log('[App] 401 error fetching contracts - session expired');
            handleSessionTimeout();
            return;
          }
          throw new Error(`Failed to fetch contracts: ${res.status} ${text || ''}`);
        }

        const data: ApiContract[] = await res.json();
        console.log('✅ Contracts fetched from API:', data);

        const mapped = data.map(mapApiContractToUi);
        setContracts(mapped);
      } catch (error) {
        console.error('❌ Failed to fetch contracts from API:', error);
        setContracts([]);
      }
    };

    if (isLoggedIn) {
      fetchContractsData();
    }
  }, [isLoggedIn]);

  const handleOpenLoginModal = () => {
    setIsLoginModalOpen(true);
  };

  const handleCloseLoginModal = () => {
    setIsLoginModalOpen(false);
  };

  const handleLoginSuccess = () => {
    // Auth state change listener will handle setting isLoggedIn
    setIsLoginModalOpen(false);
  };

  const handleSessionTimeoutClose = () => {
    setIsSessionTimeoutModalOpen(false);
    // Redirect to landing page if not already there
    if (currentView !== 'landing') {
      setCurrentView('landing');
      localStorage.removeItem('currentView');
      window.location.hash = '';
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      setIsLoggedIn(false);
      setUserProfile(null);
      setCurrentView('landing');
      // Clear saved view from localStorage
      localStorage.removeItem('currentView');
      // Clear URL hash
      window.location.hash = '';
    } catch (error) {
      console.error('Error signing out:', error);
      // Still update UI even if signout fails
      setIsLoggedIn(false);
      setUserProfile(null);
      setCurrentView('landing');
      localStorage.removeItem('currentView');
      window.location.hash = '';
    }
  };

  const handleAddContract = (newContract: Contract) => {
    // 目前还是前端直接往状态里插；之后你可以改成真正调 POST /api/contract
    setContracts(prev => {
      // ✅ 防重复插入：如果已经存在同 id 合同，直接忽略
      if (prev.some(c => c.id === newContract.id)) return prev;
      return [newContract, ...prev];
    });
    // Clear caches when contract data changes
    clearCashflowCache();
    clearHomeCache();
    setCurrentView('contracts');
  };

  const handleAddProject = async (newProject: Project) => {
    try {
      const projectData = {
        project_name: newProject.name,
        organization_id: newProject.organization_id,
      };

      const savedProject = await createProject(projectData);
      setProjects(prev => [...prev, savedProject]);
      setCurrentView('projects');
    } catch (error) {
      console.error('Failed to create project:', error);
      alert(
        `Failed to create project: ${error instanceof Error ? error.message : 'Unknown error'
        }`
      );
    }
  };

const handleDeleteProject = (projectId: string) => {
    // 可以在这里再做一次防守检查，虽然 UI 已经禁用了
    const hasContracts = contracts.some(c => c.projectId === projectId);
    if (hasContracts) {
       alert("Cannot delete project with active contracts.");
       return;
    }
    setDeleteProjectConfirm({ isOpen: true, projectId });
  };

  // 2. 在弹窗中点击 "Delete" 确认后触发
  const confirmDeleteProject = async () => {
    const projectId = deleteProjectConfirm.projectId;
    if (!projectId) return;

    try {
      await deleteProject(projectId); // 调用 Service

      // 更新本地状态
      setProjects(prev => prev.filter(p => p.id !== projectId));
      
      console.log(`Project ${projectId} deleted`);
      
      // 关闭弹窗
      setDeleteProjectConfirm({ isOpen: false, projectId: null });

    } catch (error: any) {
      console.error("Delete project failed", error);
      // 这里的错误处理是为了防止有人绕过前端 UI 直接调接口
      const isContractConflict = error.code === 'HAS_CONTRACTS' || error.status === 409;
      if (isContractConflict) {
        alert("🚫 无法删除：该项目下还有关联的合同。");
      } else {
        alert(`❌ 删除失败: ${error.message}`);
      }
      // 出错也要关闭弹窗
      setDeleteProjectConfirm({ isOpen: false, projectId: null });
    }
  };

  const handleAddCustomer = async (
    newCustomer: Pick<Customer, 'customer_name' | 'identity_number' | 'contact_email' | 'contact_person'>
  ) => {
    const customerData = {
      customer_name: newCustomer.customer_name,
      identity_number: newCustomer.identity_number,
      contact_email: newCustomer.contact_email,
      contact_person: newCustomer.contact_person,
    };

    const savedCustomer = await createCustomer(customerData);
    setCustomers(prev => [savedCustomer, ...prev]);
    setCurrentView('customers');
  };

  //  Handler: Click Edit Button
  const handleEditCustomerClick = (customer: Customer) => {
    setEditingCustomer({ ...customer }); // Create a copy to edit
    setIsEditCustomerModalOpen(true);
  };

  // Handler: Delete Customer
  const handleDeleteCustomer = async (customerId: string) => {
    try {
      await deleteCustomer(customerId);
      
      // Success: Update local state 
      setCustomers(prev => prev.filter(c => c.id !== customerId));
      
      console.log(`Customer ${customerId} deleted`);
      
    } catch (error: any) {
      console.error("Delete customer failed", error);

      // Targeted error handling (based on error code or status from Service layer)
      // Note: Ensure your service throws error objects with code or status properties
      const isContractConflict = 
        error.code === 'HAS_CONTRACTS' || 
        error.status === 409 || 
        (error.message && error.message.includes('contracts'));

      if (isContractConflict) {
        alert("🚫 Deletion failed: This customer has active contracts. Please resolve the contracts first.");
      } else {
        alert(`❌ Deletion failed: ${error.message || 'Unknown error'}`);
      }
    }
  };

  //  Save Edited Customer
  const handleSaveEditedCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;

    try {
      // Construct update data object (remove unnecessary fields)
      const updates = {
        customer_name: editingCustomer.customer_name,
        identity_number: editingCustomer.identity_number,
        contact_person: editingCustomer.contact_person,
        contact_email: editingCustomer.contact_email,
      };

      const updated = await updateCustomer(editingCustomer.id, updates);

      setCustomers(prev => prev.map(c => c.id === updated.id ? updated : c));

      setIsEditCustomerModalOpen(false);
      setEditingCustomer(null);
    } catch (error: any) {
      console.error("Update customer failed", error);
      alert(`Update customer failed: ${error.message}`);
    }
  };

  const handleOpenContract = (id: string) => {
    setSelectedContractId(id);
    setCurrentView('contracts');
  };

  const handleUpdateContract = (updatedContract: Contract) => {
    setContracts(prev =>
      prev.map(c => (c.id === updatedContract.id ? updatedContract : c))
    );
    // Clear caches when contract data changes
    clearCashflowCache();
    clearHomeCache();
  };

  const handleDeleteContract = (id: string) => {
    setContracts(prev => prev.filter(c => c.id !== id));
    // Clear caches when contract data changes
    clearCashflowCache();
    clearHomeCache();
  };

  if (!isLoggedIn) {
    return (
      <>
        <LandingPage onLogin={handleOpenLoginModal} />
        <LoginModal
          isOpen={isLoginModalOpen}
          onClose={handleCloseLoginModal}
          onLoginSuccess={handleLoginSuccess}
        />
        <SessionTimeoutModal
          isOpen={isSessionTimeoutModalOpen}
          onClose={handleSessionTimeoutClose}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      <Navbar
        currentView={currentView}
        setCurrentView={setCurrentView}
        onLogout={handleLogout}
        theme={theme}
        toggleTheme={toggleTheme}
        user={userProfile}
      />

      <main>
        <div style={{ display: currentView === 'home' ? 'block' : 'none' }}>
          <HomePage
            onNavigate={setCurrentView}
            contracts={contracts}
            onOpenContract={handleOpenContract}
            onUpdateContract={handleUpdateContract}
            onDeleteContract={handleDeleteContract}
            theme={theme}
          />
        </div>

        {currentView === 'cashflow' && (
          <AnalysisPage
            theme={theme}
            organizationId={userProfile?.organizationId}
            userId={userProfile?.id}
          />
        )}

        {currentView === 'contracts' && (
          <ContractListPage
            contracts={contracts}
            setContracts={setContracts}
            onNavigate={setCurrentView}
            initialSelectedId={selectedContractId}
            onClearSelectedId={() => setSelectedContractId(null)}
            theme={theme}
          />
        )}

        {currentView === 'contracts-upload' && (
          <ContractUploadPage
            onSave={handleAddContract}
            onCancel={() => setCurrentView('contracts')}
            projects={projects}
            theme={theme}
          />
        )}

        {currentView === 'customers' && (
          <CustomerInsightsPage
            customers={customers}
            isLoadingCustomers={isLoadingCustomers}
            contracts={contracts}
            setContracts={setContracts}
            onNavigate={setCurrentView}
            theme={theme}
            onEdit={handleEditCustomerClick}
            onDelete={handleDeleteCustomer}
          />
        )}

        {currentView === 'customers-new' && (
          <NewCustomerPage
            onSave={handleAddCustomer}
            onCancel={() => setCurrentView('customers')}
            theme={theme}
          />
        )}

        {currentView === 'projects' && (
          <ProjectAnalyticsPage
            projects={projects}
            contracts={contracts}
            setContracts={setContracts}
            onNavigate={setCurrentView}
            onOpenContract={handleOpenContract}
            theme={theme}
            onDelete={handleDeleteProject}
          />
        )}

        {currentView === 'projects-new' && (
          <NewProjectPage
            onSave={handleAddProject}
            onCancel={() => setCurrentView('projects')}
            theme={theme}
          />
        )}
      </main>

    {/* Edit Customer Modal */}
      {isEditCustomerModalOpen && editingCustomer && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className={`
            ${theme === 'dark' ? 'bg-[#111] text-white border-[#333]' : 'bg-white text-black border-black'}
            w-full max-w-lg border-2 
            shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] flex flex-col
          `}>
            
            {/* Modal Header */}
            <div className={`flex justify-between items-center p-4 border-b-4 ${theme === 'dark' 
                ? 'border-[#333] bg-[#222]'  
                : 'border-black bg-[#ccff00]' 
              }`}>
              <h2 className={`text-xl font-black uppercase ${theme === 'dark' ? 'text-white' : 'text-black'}`}>Edit Customer</h2>
              <button 
                onClick={() => setIsEditCustomerModalOpen(false)} 
                className="hover:bg-red-500 hover:text-white border border-transparent hover:border-current transition-all p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveEditedCustomer} className="p-6 flex flex-col gap-4">
              
              <div>
                <label className="block font-bold text-xs uppercase mb-1 opacity-70">Customer Name / Company</label>
                <input 
                  className={`w-full p-2 border-2 ${theme === 'dark' ? 'bg-black border-[#333] text-white focus:border-[#ccff00]' : 'bg-white border-black focus:bg-yellow-50'} font-mono text-sm outline-none transition-colors`}
                  value={editingCustomer.customer_name || ''}
                  onChange={e => setEditingCustomer({...editingCustomer, customer_name: e.target.value})}
                  required 
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-xs uppercase mb-1 opacity-70">Tax ID / Identity</label>
                  <input 
                    className={`w-full p-2 border-2 ${theme === 'dark' ? 'bg-black border-[#333] text-white focus:border-[#ccff00]' : 'bg-white border-black focus:bg-yellow-50'} font-mono text-sm outline-none transition-colors`}
                    value={editingCustomer.identity_number || ''}
                    onChange={e => setEditingCustomer({...editingCustomer, identity_number: e.target.value})}
                  />
                </div>
                 <div>
                  <label className="block font-bold text-xs uppercase mb-1 opacity-70">Contact Person</label>
                  <input 
                    className={`w-full p-2 border-2 ${theme === 'dark' ? 'bg-black border-[#333] text-white focus:border-[#ccff00]' : 'bg-white border-black focus:bg-yellow-50'} font-mono text-sm outline-none transition-colors`}
                    value={editingCustomer.contact_person || ''}
                    onChange={e => setEditingCustomer({...editingCustomer, contact_person: e.target.value})}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-xs uppercase mb-1 opacity-70">Email Address</label>
                <input 
                  type="email"
                  className={`w-full p-2 border-2 ${theme === 'dark' ? 'bg-black border-[#333] text-white focus:border-[#ccff00]' : 'bg-white border-black focus:bg-yellow-50'} font-mono text-sm outline-none transition-colors`}
                  value={editingCustomer.contact_email || ''}
                  onChange={e => setEditingCustomer({...editingCustomer, contact_email: e.target.value})}
                  required
                />
              </div>

              {/* Actions */}
              <div className={`flex justify-end gap-3 mt-4 pt-4 border-t-2 ${theme === 'dark' ? 'border-[#333]' : 'border-gray-100'}`}>
                <button 
                  type="button"
                  onClick={() => setIsEditCustomerModalOpen(false)}
                  className={`px-4 py-2 font-bold uppercase border-2 border-transparent ${theme === 'dark' ? 'hover:bg-[#333]' : 'hover:bg-gray-100'}`}
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="flex items-center gap-2 px-6 py-2 bg-[#ccff00] text-black font-black uppercase border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:translate-y-0.5 hover:shadow-none transition-all"
                >
                  <Save className="w-4 h-4" /> Save Changes
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

{/* ✅ Project Delete Confirmation Modal */}
      {deleteProjectConfirm.isOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className={`
            ${theme === 'dark' ? 'bg-[#111] border-[#333]' : 'bg-white border-black'}
            p-6 max-w-sm w-full border-2 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] relative
          `}>
            
            <div className="flex flex-col items-center gap-4 text-center">
              {/* Icon Circle */}
              <div className="p-3 bg-red-100 border-2 border-black rounded-full text-red-600">
                <AlertCircle className="w-8 h-8" />
              </div>
              
              <h3 className={`text-xl font-black uppercase ${theme === 'dark' ? 'text-white' : 'text-black'}`}>
                Delete Project?
              </h3>
              
              <p className={`font-mono text-sm ${theme === 'dark' ? 'text-[#888]' : 'text-slate-600'}`}>
                Are you sure you want to delete this project? This action cannot be undone.
              </p>

              {/* Buttons */}
              <div className="flex gap-4 w-full mt-2">
                <button
                  onClick={() => setDeleteProjectConfirm({ isOpen: false, projectId: null })}
                  className={`
                    flex-1 py-2 font-bold uppercase border-2 
                    ${theme === 'dark' 
                      ? 'border-[#333] hover:bg-[#333] text-white' 
                      : 'border-black hover:bg-gray-200 text-black'}
                  `}
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDeleteProject}
                  className="flex-1 py-2 font-bold uppercase border-2 border-black bg-red-500 text-white hover:bg-red-600 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 transition-all"
                >
                  Delete
                </button>
              </div>
            </div>

          </div>
        </div>
      )}


      <SessionTimeoutModal
        isOpen={isSessionTimeoutModalOpen}
        onClose={handleSessionTimeoutClose}
      />
    </div>
  );
};

export default App;