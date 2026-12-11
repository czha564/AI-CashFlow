
import React, { useState } from 'react';
import { Search, Plus, Building, Mail, User, Hash, Loader2, Edit, Trash2, AlertCircle } from 'lucide-react';
import { Customer, Contract, Theme } from '../types';
import { BarChart2 } from 'lucide-react';
import { CustomerBehaviorSidebar } from '../components/CustomerBehaviorSidebar';


interface CustomerInsightsPageProps {
  customers: Customer[];
  isLoadingCustomers?: boolean;
  contracts: Contract[];
  setContracts: React.Dispatch<React.SetStateAction<Contract[]>>;
  onNavigate: (view: string) => void;
  theme: Theme;
  onEdit?: (customer: Customer) => void; 
  onDelete?: (customerId: string) => void;
}

// 定义客户统计数据的类型 
export interface ClientStats {
  clientId: string;
  clientName: string;
  totalPayments: number;
  onTimeCount: number;
  overdueCount: number;
  avgOverdueDays: number;
  totalAmount: number;
  creditScore: number; // 假设 0-100
}

export const CustomerInsightsPage: React.FC<CustomerInsightsPageProps> = ({ customers, isLoadingCustomers, onNavigate, theme, onEdit, onDelete, contracts }) => {
  const [searchTerm, setSearchTerm] = useState('');

  // Theme Helpers
  const isDark = theme === 'dark';
  const bgMain = isDark ? 'bg-[#0a0a0a]' : 'bg-[#f0f0f0]';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

  const filteredCustomers = customers.filter(c => {
    const matchesSearch =
      (c.customer_name || c.company || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.identity_number || c.taxId || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.contact_person || c.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.contact_email || c.email || '').toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const [analyzingCustomer, setAnalyzingCustomer] = useState<{id: string, name: string} | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState<{isOpen: boolean, customerId: string | null}>({
    isOpen: false,
    customerId: null
  });

  // 检查客户是否绑定了合同
  const isCustomerLinkedToContract = (customerId: string): boolean => {
    return contracts.some(c => c.customerId === customerId || c.customerId === customerId);
  };

  // 处理删除点击
  const handleDeleteClick = (customer: Customer) => {
    if (isCustomerLinkedToContract(customer.id)) {
      alert("Cannot delete: This customer has active contracts.");
      return;
    }
    setDeleteConfirm({ isOpen: true, customerId: customer.id });
  };

  // 确认删除
  const confirmDelete = () => {
    if (deleteConfirm.customerId && onDelete) {
      onDelete(deleteConfirm.customerId);
    }
    setDeleteConfirm({ isOpen: false, customerId: null });
  };

  return (
    <div className={`h-full ${bgMain} ${textPrimary} font-sans flex flex-col p-6 gap-6`}>

      {/* Header Section */}
      <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-4 ${borderMain} pb-6`}>
        <div>
          <h1 className="text-2xl md:text-3xl font-black uppercase tracking-tighter leading-none">
            Customers
          </h1>
          <p className={`font-mono font-bold text-sm ${textSecondary} mt-2 uppercase`}>// View and manage customer identities</p>
        </div>
        <button
          onClick={() => onNavigate('customers-new')}
          className={`
                flex items-center gap-2 px-5 py-2
                bg-[#ccff00] text-black font-black uppercase tracking-widest text-sm
                border-2 border-black ${shadowStyle}
                hover:-translate-y-1 hover:shadow-none transition-all
            `}
        >
          <Plus className="w-4 h-4" /> New Customer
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
            placeholder="SEARCH NAME, TAX ID, OR EMAIL..."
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

      {/* Customer List Table */}
      <div className={`
          ${bgPanel} border-2 ${borderMain} ${shadowStyle} overflow-hidden flex-1 flex flex-col
      `}>
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left text-sm">
            <thead className={`${isDark ? 'bg-[#111]' : 'bg-white'} ${textSecondary} font-black uppercase tracking-wider border-b-2 ${borderMain}`}>
              <tr>
                <th className="px-4 py-3 text-xs">Identity Details</th>
                <th className="px-4 py-3 text-xs">Registration ID</th>
                <th className="px-4 py-3 text-xs">Contact Person</th>
                <th className="px-4 py-3 text-xs">Email</th>
                <th className="px-4 py-3 text-xs">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y-2 ${isDark ? 'divide-[#333]' : 'divide-black'}`}>

              {isLoadingCustomers ? (
                <tr>
                  <td colSpan={5} className="px-6 py-20 text-center">
                    <div className="flex flex-col items-center justify-center gap-3 opacity-50">
                      <Loader2 className={`w-8 h-8 animate-spin ${textPrimary}`} />
                      <span className={`font-mono font-bold uppercase tracking-widest text-xs ${textSecondary}`}>
                        Loading Customers...
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                <>
                  {filteredCustomers.map((customer) => (
                    <tr
                      key={customer.id}
                      className={`group cursor-pointer transition-all ${isDark ? 'hover:bg-[#333]' : 'hover:bg-[#e5e5e5]'}`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-start gap-2">
                          {/* ... Identity Details ... */}
                          <div className={`mt-0.5 ${textSecondary}`}>
                            <Building className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className={`font-bold text-sm uppercase ${textPrimary}`}>{customer.customer_name || customer.company}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className={`inline-flex items-center font-mono font-bold text-xs px-1.5 py-0.5 border border-current ${isDark ? 'text-[#ccff00] border-[#ccff00]/30' : 'text-black border-black/20 bg-slate-100'}`}>
                          <Hash className="w-3 h-3 mr-1 opacity-50" />
                          {customer.identity_number || customer.taxId}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                          {(customer.contact_person || customer.name) ? (
                            <div className={`flex items-center font-bold uppercase text-xs ${textSecondary}`}>
                              <User className="w-3 h-3 mr-1 opacity-70" />
                              {customer.contact_person || customer.name}
                            </div>
                          ) : (
                            <span className={`font-mono text-xs opacity-50 ${textSecondary}`}>N/A</span>
                          )}
                      </td>
                      <td className="px-4 py-3">
                        <div className={`flex items-center font-mono font-bold text-xs ${isDark ? 'text-[#ccff00]' : 'text-blue-600'}`}>
                          <Mail className="w-3 h-3 mr-1" />
                          {(customer.contact_email || customer.email || '').toUpperCase()}
                        </div>
                      </td>
                      <td className="px-4 py-3">

                        <div className="flex gap-2">
                        
                          {/* 1. View Analysis Button (原有功能) */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setAnalyzingCustomer({ 
                                id: customer.id, 
                                name: customer.customer_name || customer.company 
                              });
                            }}
                            className={`
                              p-1.5 border-2 ${borderMain} 
                              hover:bg-[#ccff00] hover:text-black hover:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]
                              transition-all active:translate-y-0.5
                            `}
                            title="View Behavior Analysis"
                          >
                            <BarChart2 className="w-4 h-4" />
                          </button>

                          {/* 2. Edit Button*/}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onEdit) onEdit(customer);
                            }}
                            className={`
                              p-1.5 border-2 ${borderMain} 
                              hover:bg-blue-400 hover:text-black hover:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]
                              transition-all active:translate-y-0.5
                              ${isDark ? 'text-blue-400' : 'text-blue-600'}
                            `}
                            title="Edit Customer"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          {/* 3. Delete Button */}
                          {(() => {
                            const hasContract = isCustomerLinkedToContract(customer.id);
                            return (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!hasContract) handleDeleteClick(customer);
                                }}
                                disabled={hasContract}
                                className={`
                                  p-1.5 border-2 
                                  transition-all 
                                  ${hasContract 
                                    ? `border-gray-500 opacity-30 cursor-not-allowed ${textSecondary}` // 禁用样式
                                    : `${borderMain} hover:bg-red-500 hover:text-white hover:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 ${isDark ? 'text-red-400' : 'text-red-600'}` // 启用样式
                                  }
                                `}
                                title={hasContract ? "Cannot delete: Active contracts exist" : "Delete Customer"}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            );
                          })()}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredCustomers.length === 0 && (
                    <tr>
                      <td colSpan={5} className={`px-6 py-12 text-center font-mono font-bold uppercase ${textSecondary}`}>
                        No customers found matching search.
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirm.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className={`${bgPanel} border-2 ${borderMain} p-6 max-w-sm w-full shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] relative`}>
            
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="p-3 bg-red-100 border-2 border-black rounded-full text-red-600">
                <AlertCircle className="w-8 h-8" />
              </div>
              
              <h3 className={`text-xl font-black uppercase ${textPrimary}`}>Confirm Deletion</h3>
              
              <p className={`font-mono text-sm ${textSecondary}`}>
                Are you sure you want to delete this customer? This action cannot be undone.
              </p>

              <div className="flex gap-4 w-full mt-2">
                <button
                  onClick={() => setDeleteConfirm({ isOpen: false, customerId: null })}
                  className={`flex-1 py-2 font-bold uppercase border-2 ${borderMain} hover:bg-gray-200 ${textPrimary}`}
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  className="flex-1 py-2 font-bold uppercase border-2 border-black bg-red-500 text-white hover:bg-red-600 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 transition-all"
                >
                  Delete
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      <CustomerBehaviorSidebar
          isOpen={!!analyzingCustomer}
          onClose={() => setAnalyzingCustomer(null)}
          clientId={analyzingCustomer?.id || null}
          clientName={analyzingCustomer?.name || ''}
          theme={theme}
      />
    </div>
  );
};
