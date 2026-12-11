
import React, { useEffect, useRef, useState } from 'react';
import { Project, Contract, Theme } from '../types';
import { Plus, Search, FileText, ChevronRight, ChevronDown, Trash2 } from 'lucide-react';
import { ContractDetailModal } from '../components/ContractDetailModal';

interface ProjectAnalyticsPageProps {
  projects: Project[];
  contracts: Contract[];
  setContracts: React.Dispatch<React.SetStateAction<Contract[]>>;
  onNavigate: (view: string) => void;
  onOpenContract: (contractId: string) => void;
  theme: Theme;
  onDelete?: (projectId: string) => void;
}

export const ProjectAnalyticsPage: React.FC<ProjectAnalyticsPageProps> = ({ projects, contracts, setContracts, onNavigate, onOpenContract, theme, onDelete }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [openProjectId, setOpenProjectId] = useState<string | null>(null);
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number } | null>(null);
  const [selectedContract, setSelectedContract] = useState<Contract | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Theme Helpers
  const isDark = theme === 'dark';
  const bgMain = isDark ? 'bg-[#0a0a0a]' : 'bg-[#f0f0f0]';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

  const filteredProjects = projects.filter(p =>
    p.companyName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getProjectContracts = (project: Project) => {
    // Get contract IDs from project.contracts if available
    const projectContractIds = project.contracts?.map(c => c.id) || [];

    // Always use global contracts array to get full data with payment_terms
    if (projectContractIds.length > 0) {
      return contracts.filter(c => projectContractIds.includes(c.id));
    }

    // Fallback to global contracts array by projectId
    const byProjectId = contracts.filter(c => c.projectId && c.projectId === project.id);
    if (byProjectId.length > 0) return byProjectId;

    // 不再用"名字匹配"来猜关联，避免显示错误的真实数据
    return [];
  };

  // Calculate payment progress for a project (based on paid amount vs total amount from payment_terms)
  const calculatePaymentProgress = (projectContracts: Contract[]) => {
    let totalReceivable = 0;
    let receivedAmount = 0;
    let totalPayable = 0;
    let paidAmount = 0;

    projectContracts.forEach((contract: any) => {
      // Calculate from payment_terms, same logic as ContractListPage
      const payments = contract.payments || contract.payment_terms || [];
      let contractTotal = payments.reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0);
      let contractPaid = payments.reduce((sum: number, p: any) => sum + (Number(p.paid_amount) || 0), 0);

      // Fallback to contract-level amount if payment_terms are empty
      if (contractTotal === 0 && contract.amount) {
        contractTotal = Number(contract.amount) || 0;
        contractPaid = Number(contract.paidAmount) || 0;
      }

      // type is 'RECEIVABLE' or 'PAYABLE' (from backend direction field)
      const type = (contract.type || '').toUpperCase();
      const isReceivable = type === 'RECEIVABLE';
      const isPayable = type === 'PAYABLE';

      if (isReceivable) {
        totalReceivable += contractTotal;
        receivedAmount += contractPaid;
      } else if (isPayable) {
        totalPayable += contractTotal;
        paidAmount += contractPaid;
      }
    });

    return { totalReceivable, receivedAmount, totalPayable, paidAmount };
  };

  // Format currency
  const formatCurrency = (value: number) => {
    if (value >= 1000000) {
      return `$${(value / 1000000).toFixed(1)}M`;
    } else if (value >= 1000) {
      return `$${(value / 1000).toFixed(1)}K`;
    }
    return `$${value.toFixed(0)}`;
  };

  useEffect(() => {
    if (!openProjectId) {
      setPopoverPosition(null);
      return;
    }

    // Calculate position based on button
    const button = buttonRefs.current.get(openProjectId);
    if (button) {
      const rect = button.getBoundingClientRect();
      setPopoverPosition({
        top: rect.bottom + 4,
        left: rect.left,
      });
    }

    const onDocMouseDown = (event: MouseEvent) => {
      if (!popoverRef.current) return;
      const button = buttonRefs.current.get(openProjectId);
      if (button?.contains(event.target as Node)) return;
      if (!popoverRef.current.contains(event.target as Node)) {
        setOpenProjectId(null);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenProjectId(null);
    };

    const onScroll = () => {
      // Update position on scroll
      const button = buttonRefs.current.get(openProjectId);
      if (button) {
        const rect = button.getBoundingClientRect();
        setPopoverPosition({
          top: rect.bottom + 4,
          left: rect.left,
        });
      }
    };

    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [openProjectId]);

  return (
    <div className={`h-full ${bgMain} ${textPrimary} font-sans flex flex-col p-6 gap-6`}>

      {/* Header Section */}
      <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-4 ${borderMain} pb-6`}>
        <div>
          <h1 className="text-2xl md:text-3xl font-black uppercase tracking-tighter leading-none">
            Projects
          </h1>
          <p className={`font-mono font-bold text-sm ${textSecondary} mt-2 uppercase`}>// Manage project entities and details</p>
        </div>
        <button
          onClick={() => onNavigate('projects-new')}
          className={`
                flex items-center gap-2 px-5 py-2
                bg-[#ccff00] text-black font-black uppercase tracking-widest text-sm
                border-2 border-black ${shadowStyle}
                hover:-translate-y-1 hover:shadow-none transition-all
            `}
        >
          <Plus className="w-4 h-4" /> New Project
        </button>
      </div>

      {/* Search Bar */}
      <div className={`
          ${bgPanel} p-1 rounded-none border-2 ${borderMain} ${shadowStyle} mb-2
      `}>
        <div className="relative">
          <div className={`absolute left-0 top-0 bottom-0 w-10 flex items-center justify-center border-r-2 ${borderMain}`}>
            <Search className={`w-4 h-4 ${textSecondary}`} />
          </div>
          <input
            type="text"
            placeholder="SEARCH PROJECTS BY NAME, COMPANY, OR ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`
                    w-full pl-12 pr-4 py-2
                    bg-transparent border-none outline-none
                    font-mono font-bold uppercase text-xs ${textPrimary} placeholder:opacity-40
                `}
          />
        </div>
      </div>

      {/* Project List Table */}
      <div className={`
          ${bgPanel} border-2 ${borderMain} ${shadowStyle} flex-1 flex flex-col
      `}>
        <div className="overflow-x-auto overflow-y-visible flex-1">
          <table className="w-full text-left text-sm">
            <thead className={`${isDark ? 'bg-[#1a1a1a]' : 'bg-slate-50'} ${textSecondary} font-black uppercase tracking-wider border-b-2 ${borderMain}`}>
              <tr>
                <th className="px-4 py-3 text-xs">Project Name</th>
                <th className="px-4 py-3 text-xs">Contracts</th>
                <th className="px-4 py-3 text-xs">Accounts Receivable</th>
                <th className="px-4 py-3 text-xs">Accounts Payable</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-[#333]' : 'divide-black/10'}`}>
              {filteredProjects.map((project) => {
                const projectContracts = getProjectContracts(project);
                const isPopoverOpen = openProjectId === project.id;
                const { totalReceivable, receivedAmount, totalPayable, paidAmount } = calculatePaymentProgress(projectContracts);
                const receivePercent = totalReceivable > 0 ? Math.min((receivedAmount / totalReceivable) * 100, 100) : 0;
                const paidPercent = totalPayable > 0 ? Math.min((paidAmount / totalPayable) * 100, 100) : 0;
                const linkedContractsCount = contracts.filter(c => c.projectId === project.id).length;
                const hasContracts = linkedContractsCount > 0;
                return (
                  <tr key={project.id} className={`group cursor-pointer transition-all ${isDark ? 'hover:bg-[#333]' : 'hover:bg-[#e5e5e5]'}`}>
                    <td className="px-4 py-3">
                      <span className={`text-sm font-bold uppercase ${textPrimary}`}>
                        {project.name}
                      </span>
                    </td>

                    {/* Contracts Column (2nd) */}
                    <td className="px-4 py-3">
                      {projectContracts.length === 0 && (
                        <span className={`font-mono text-xs font-bold opacity-40 uppercase ${textSecondary}`}>--</span>
                      )}

                      {projectContracts.length === 1 && (
                        <button
                          onClick={() => setSelectedContract(projectContracts[0])}
                          className={`
                            inline-flex items-center gap-1.5 px-2 py-1
                            border-2 ${borderMain}
                            ${isDark ? 'bg-[#111] hover:bg-[#ccff00] hover:text-black' : 'bg-white hover:bg-black hover:text-[#ccff00]'}
                            transition-all font-mono text-xs font-bold uppercase
                          `}
                        >
                          <FileText className="w-3 h-3" />
                          <span>{projectContracts[0].contractNumber}</span>
                          <ChevronRight className="w-3 h-3 opacity-50" />
                        </button>
                      )}

                      {projectContracts.length > 1 && (
                        <button
                          ref={(el) => { if (el) buttonRefs.current.set(project.id, el); }}
                          type="button"
                          aria-haspopup="dialog"
                          aria-expanded={isPopoverOpen}
                          onClick={() => setOpenProjectId(prev => prev === project.id ? null : project.id)}
                          className={`
                            inline-flex items-center gap-1.5 px-2 py-1
                            border-2 ${borderMain}
                            ${isPopoverOpen ? 'bg-[#ccff00] text-black' : isDark ? 'bg-[#111] hover:bg-[#ccff00] hover:text-black' : 'bg-white hover:bg-black hover:text-[#ccff00]'}
                            transition-all font-mono text-xs font-bold uppercase
                          `}
                        >
                          <FileText className="w-3 h-3" />
                          <span>{projectContracts.length} contracts</span>
                          <ChevronDown className={`w-3 h-3 opacity-50 transition-transform ${isPopoverOpen ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </td>

                    {/* Accounts Receivable Column (3rd) */}
                    <td className="px-4 py-3 min-w-[160px]">
                      {totalReceivable > 0 ? (
                        <div className={`relative h-7 w-full ${isDark ? 'bg-[#333]' : 'bg-gray-200'} border-2 ${borderMain} overflow-hidden`}>
                          <div
                            className="h-full transition-all duration-500 bg-[#ccff00]"
                            style={{ width: `${receivePercent}%` }}
                          />
                          <div className="absolute inset-0 flex items-center justify-between px-2">
                            <span className={`text-xs font-mono font-black ${isDark ? 'text-white' : 'text-black'}`}>
                              {formatCurrency(receivedAmount)} / {formatCurrency(totalReceivable)}
                            </span>
                            <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                              {receivePercent < 1 && receivePercent > 0 ? receivePercent.toFixed(1) : receivePercent.toFixed(0)}%
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className={`font-mono text-xs font-bold opacity-40 uppercase ${textSecondary}`}>--</span>
                      )}
                    </td>

                    {/* Accounts Payable Column (4th) */}
                    <td className="px-4 py-3 min-w-[160px]">
                      {totalPayable > 0 ? (
                        <div className={`relative h-7 w-full ${isDark ? 'bg-[#333]' : 'bg-gray-200'} border-2 ${borderMain} overflow-hidden`}>
                          <div
                            className="h-full transition-all duration-500 bg-[#ccff00]"
                            style={{ width: `${paidPercent}%` }}
                          />
                          <div className="absolute inset-0 flex items-center justify-between px-2">
                            <span className={`text-xs font-mono font-black ${isDark ? 'text-white' : 'text-black'}`}>
                              {formatCurrency(paidAmount)} / {formatCurrency(totalPayable)}
                            </span>
                            <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                              {paidPercent < 1 && paidPercent > 0 ? paidPercent.toFixed(1) : paidPercent.toFixed(0)}%
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className={`font-mono text-xs font-bold opacity-40 uppercase ${textSecondary}`}>--</span>
                      )}
                    </td>
                    
                    <td>
                      {/* 删除按钮 */}
                        <button
                         onClick={(e) => {
                           e.stopPropagation();
                           if (!hasContracts && onDelete) {
                             onDelete(project.id);
                           }
                         }}
                         disabled={hasContracts} 
                         className={`
                           p-1.5 border-2 transition-all
                           ${hasContracts 
                             ? `border-gray-400 opacity-30 cursor-not-allowed ${textSecondary}` // 禁用样式：灰色、半透明、禁止手势
                             : `${borderMain} hover:bg-red-500 hover:text-white hover:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 ${isDark ? 'text-red-400' : 'text-red-600'}` // 启用样式：红色、悬停效果
                           }
                         `}
                         title={hasContracts ? `Cannot delete: ${linkedContractsCount} active contracts linked` : "Delete Project"}
                       >
                         <Trash2 className="w-4 h-4" />
                       </button>
                    </td>
                  </tr>
                );
              })}

              {filteredProjects.length === 0 && (
                <tr>
                  <td colSpan={5} className={`px-6 py-12 text-center font-mono font-bold uppercase ${textSecondary}`}>
                    No projects found matching query.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fixed-position dropdown portal */}
      {openProjectId && popoverPosition && (() => {
        const project = filteredProjects.find(p => p.id === openProjectId);
        if (!project) return null;
        const projectContracts = getProjectContracts(project);
        if (projectContracts.length <= 1) return null;

        return (
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Related contracts"
            className={`
              fixed w-72
              border-2 ${borderMain}
              ${isDark ? 'bg-[#111] text-white' : 'bg-white text-black'}
              ${shadowStyle}
              z-[9999]
            `}
            style={{
              top: popoverPosition.top,
              left: popoverPosition.left,
              minWidth: '280px',
            }}
          >
            <div className={`px-3 py-2 border-b-2 ${borderMain} font-mono font-black uppercase text-[11px] ${textSecondary}`}>
              Contracts ({projectContracts.length})
            </div>
            <div className="max-h-64 overflow-auto">
              {projectContracts.map((contract) => (
                <button
                  key={contract.id}
                  onClick={() => {
                    setOpenProjectId(null);
                    setSelectedContract(contract);
                  }}
                  className={`
                    w-full flex items-center justify-between gap-2 px-3 py-2
                    border-b ${isDark ? 'border-[#333]' : 'border-black/10'}
                    ${isDark ? 'hover:bg-[#222]' : 'hover:bg-yellow-50'}
                    font-mono font-bold uppercase text-xs text-left
                  `}
                >
                  <span className="truncate">{contract.contractNumber}</span>
                  <ChevronRight className="w-3 h-3 opacity-60 flex-shrink-0" />
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Contract Detail Modal */}
      {selectedContract && (
        <ContractDetailModal
          contract={selectedContract}
          onClose={() => setSelectedContract(null)}
          onUpdate={(updated) => {
            setContracts(prev => prev.map(c => c.id === updated.id ? updated : c));
            setSelectedContract(updated);
          }}
          onDelete={(id) => {
            setContracts(prev => prev.filter(c => c.id !== id));
            setSelectedContract(null);
          }}
          theme={theme}
        />
      )}
    </div>
  );
};
