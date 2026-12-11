
import React, { useState, useEffect } from 'react';
import { Search, Filter, ArrowUpDown, Plus, FileText, ChevronRight } from 'lucide-react';
import { Contract, ContractStatus, Theme } from '../types';
import { ContractDetailModal } from '../components/ContractDetailModal';
import { CircularProgress } from '../components/CircularProgress';

import { getAuthHeaders } from '../lib/auth';

interface ContractListPageProps {
    contracts: Contract[];
    setContracts: React.Dispatch<React.SetStateAction<Contract[]>>;
    onNavigate: (view: string) => void;
    initialSelectedId?: string | null;
    onClearSelectedId?: () => void;
    theme: Theme;
}

export const ContractListPage: React.FC<ContractListPageProps> = ({ contracts, setContracts, onNavigate, initialSelectedId, onClearSelectedId, theme }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('All');
    const [typeFilter, setTypeFilter] = useState<'all' | 'payable' | 'receivable'>('all');
    const [sortBy, setSortBy] = useState<'created' | 'signed' | 'amount' | 'client'>('created');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [selectedContract, setSelectedContract] = useState<Contract | null>(null);

    // Theme Helpers
    const isDark = theme === 'dark';
    const bgMain = isDark ? 'bg-[#0a0a0a]' : 'bg-[#f0f0f0]';
    const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
    const borderMain = isDark ? 'border-[#333]' : 'border-black';
    const textPrimary = isDark ? 'text-white' : 'text-black';
    const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
    const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

    // Effect to handle opening a specific contract if passed via props
    useEffect(() => {
        if (initialSelectedId) {
            const found = contracts.find(c => c.id === initialSelectedId);
            if (found) {
                setSelectedContract(found);
            }
            if (onClearSelectedId) {
                // Handled by modal close
            }
        }
    }, [initialSelectedId, contracts]);

    // ✅ Fix clientName display by mapping customerId -> customer_name
    useEffect(() => {
    const patchClientNames = async () => {
        try {
        // 找出“明显不对”的条目：clientName 为空，或 clientName === contractTitle（你现在的症状）
        const needFix = contracts.filter(c =>
            !!c.customerId &&
            (
            !c.clientName ||
            c.clientName.trim() === '' ||
            c.clientName === c.contractTitle || // 你说的“变成合同名”
            c.clientName === (c as any).title
            )
        );

        if (needFix.length === 0) return;

        // 拉一次所有 customers（你后端 /api/customers 是有的）
        const res = await fetch('/api/customers', {
            headers: await getAuthHeaders(),
        });

        if (!res.ok) return;

        const customers = await res.json();

        // 建立 id -> name 映射（兼容不同字段命名）
        const idToName = new Map<string, string>();
        (customers || []).forEach((cu: any) => {
            const id = cu.id;
            const name = cu.customer_name || cu.customerName || cu.company || '';
            if (id && name) idToName.set(id, name);
        });

        // 用映射修正 contracts 的 clientName（只修需要修的）
        setContracts(prev =>
            prev.map(c => {
            if (!c.customerId) return c;
            const realName = idToName.get(c.customerId);
            if (!realName) return c;

            const shouldReplace =
                !c.clientName ||
                c.clientName.trim() === '' ||
                c.clientName === c.contractTitle ||
                c.clientName === (c as any).title;

            return shouldReplace ? { ...c, clientName: realName } : c;
            })
        );
        } catch (e) {
        console.warn('[ContractListPage] patchClientNames failed:', e);
        }
    };

    patchClientNames();
    // 只要 contracts 变化就尝试修一次（首次刷新/重新拉取时会触发）
    }, [contracts, setContracts]);

    const handleCloseModal = () => {
        setSelectedContract(null);
        if (onClearSelectedId) onClearSelectedId();
    };

    const filteredContracts = contracts
        .filter(c => !c.archived)
        .filter(c => {
            const matchSearch = c.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                c.contractNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                (c.contractTitle || '').toLowerCase().includes(searchTerm.toLowerCase());
            const matchFilter = statusFilter === 'All' || c.status === statusFilter;
            const matchType = typeFilter === 'all' || c.type === typeFilter;
            return matchSearch && matchFilter && matchType;
        })
        .sort((a, b) => {
            let cmp = 0;

            if (sortBy === 'created') {
            const aRaw = (a as any).createdAt ?? (a as any).created_at;
            const bRaw = (b as any).createdAt ?? (b as any).created_at;
            const aTime = aRaw ? new Date(aRaw).getTime() : 0;
            const bTime = bRaw ? new Date(bRaw).getTime() : 0;
            cmp = aTime - bTime;
            }

            if (sortBy === 'signed') {
                const aRaw = (a as any).signedDate ?? (a as any).signed_date;
                const bRaw = (b as any).signedDate ?? (b as any).signed_date;
                const aTime = aRaw ? new Date(aRaw).getTime() : 0;
                const bTime = bRaw ? new Date(bRaw).getTime() : 0;
                cmp = aTime - bTime;
            }

            if (sortBy === 'amount') cmp = a.amount - b.amount;
            if (sortBy === 'client') cmp = a.clientName.localeCompare(b.clientName);

            return sortOrder === 'asc' ? cmp : -cmp;
            });

    const handleUpdateContract = (updated: Contract) => {
        setContracts(prev => prev.map(c => c.id === updated.id ? updated : c));
        setSelectedContract(updated);
    };

    const handleDeleteContract = async (id: string) => {
        try {
            const res = await fetch(`/api/contract/${id}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
            });

            if (!res.ok) {
            const msg = await res.text();
            console.error('❌ Failed to delete contract:', msg);
            alert('Failed to delete contract');
            return;
            }

            // ✅ 删除成功后再更新前端列表
            setContracts(prev => prev.filter(c => c.id !== id));
            setSelectedContract(null);
        } catch (e) {
            console.error('❌ Failed to delete contract:', e);
            alert('Failed to delete contract');
        }
        };

    // Calculate payment completion percentage for a contract (based on paid amount vs total amount)
    const getPaymentProgress = (contract: Contract): number => {
        const payments = contract.payments || contract.payment_terms || [];
        if (payments.length === 0) return 0;

        const totalAmount = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        const paidAmount = payments.reduce((sum, p) => sum + (Number(p.paid_amount) || 0), 0);

        if (totalAmount === 0) return 0;

        const percentage = (paidAmount / totalAmount) * 100;
        return percentage;
    };

    const toggleSort = (field: 'created' | 'signed' | 'amount' | 'client') => {
        if (sortBy === field) {
            setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
        } else {
            setSortBy(field);
            setSortOrder('desc');
        }
    };

    return (
        <div className={`h-full ${bgMain} ${textPrimary} font-sans flex flex-col p-6 gap-6`}>

            {/* Header Section */}
            <div className={`flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-4 ${borderMain} pb-6`}>
                <div>
                    <h1 className="text-2xl md:text-3xl font-black uppercase tracking-tighter leading-none">
                        Contracts
                    </h1>
                    <p className={`font-mono font-bold text-sm ${textSecondary} mt-2 uppercase`}>// Manage legal agreements & invoices</p>
                </div>
                <button
                    onClick={() => onNavigate('contracts-upload')}
                    className={`
                flex items-center gap-2 px-5 py-2
                bg-[#ccff00] text-black font-black uppercase tracking-widest text-sm
                border-2 border-black ${shadowStyle}
                hover:-translate-y-1 hover:shadow-none transition-all
            `}
                >
                    <Plus className="w-4 h-4" /> New Contract
                </button>
            </div>

            {/* Toolbar */}
            <div className={`flex flex-col lg:flex-row gap-3 ${bgPanel} p-3 border-2 ${borderMain} ${shadowStyle}`}>

                {/* Search */}
                <div className="relative flex-1">
                    <div className={`absolute left-0 top-0 bottom-0 w-10 flex items-center justify-center border-r-2 ${borderMain}`}>
                        <Search className={`w-4 h-4 ${textSecondary}`} />
                    </div>
                    <input
                        type="text"
                        placeholder="SEARCH TITLE, CLIENT OR ID..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className={`
                    w-full pl-12 pr-4 py-2
                    bg-transparent border-none outline-none
                    font-mono font-bold uppercase text-xs ${textPrimary} placeholder:opacity-40
                    focus:outline-none focus:bg-[rgba(255,255,255,0.05)]
                `}
                    />
                </div>

                {/* Filters & Sort */}
                <div className="flex flex-wrap gap-2">
                    {/* Status Select */}
                    <div className={`relative flex items-center px-0 border-2 ${borderMain} ${isDark ? 'bg-[#1a1a1a]' : 'bg-white'}`}>
                        <div className={`px-2 py-2 border-r-2 ${borderMain} ${textSecondary}`}>
                            <Filter className="w-3.5 h-3.5" />
                        </div>
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className={`
                        h-full bg-transparent outline-none font-bold uppercase text-xs px-3 py-1.5 cursor-pointer appearance-none min-w-[110px] ${textPrimary}
                    `}
                        >
                            <option value="All">All Status</option>
                            <option value={ContractStatus.NORMAL}>Normal</option>
                            <option value={ContractStatus.ABNORMAL}>Abnormal</option>
                        </select>
                        <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                            <ArrowUpDown className="w-3 h-3 opacity-50" />
                        </div>
                    </div>

                    {/* Type Filter */}
                    <div className={`flex border-2 ${borderMain} ${isDark ? 'bg-[#1a1a1a]' : 'bg-white'}`}>
                        {['all', 'receivable', 'payable'].map((t) => (
                            <button
                                key={t}
                                onClick={() => setTypeFilter(t as any)}
                                className={`
                            px-3 py-1.5 text-xs font-black uppercase transition-all
                            ${typeFilter === t
                                        ? `${isDark ? 'bg-[#ccff00] text-black' : 'bg-black text-white'}`
                                        : `text-[#888] hover:text-current hover:bg-[rgba(0,0,0,0.05)]`
                                    }
                            ${t !== 'payable' ? `border-r-2 ${borderMain}` : ''}
                        `}
                            >
                                {t}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Contract List Table */}
            <div className={`
          ${bgPanel} border-2 ${borderMain} ${shadowStyle} overflow-hidden flex-1 flex flex-col
      `}>
                <div className="overflow-x-auto flex-1">
                    <table className="w-full text-left text-sm">
                        <thead className={`${isDark ? 'bg-[#111]' : 'bg-white'} ${textSecondary} font-black uppercase tracking-wider border-b-2 ${borderMain}`}>
                            <tr>
                                <th className="px-4 py-3 text-xs">Title</th>
                                <th className="px-4 py-3 cursor-pointer transition-colors text-xs" onClick={() => toggleSort('client')}>
                                    Client {sortBy === 'client' && (sortOrder === 'asc' ? '↑' : '↓')}
                                </th>
                                <th className="px-4 py-3 text-xs">Contract ID</th>
                                <th className="px-4 py-3 cursor-pointer transition-colors text-xs" onClick={() => toggleSort('amount')}>
                                    Amount {sortBy === 'amount' && (sortOrder === 'asc' ? '↑' : '↓')}
                                </th>
                                <th
                                className="px-4 py-3 cursor-pointer transition-colors text-xs"
                                onClick={() => toggleSort('created')}
                                >
                                Created {sortBy === 'created' && (sortOrder === 'asc' ? '↑' : '↓')}
                                </th>

                                <th
                                className="px-4 py-3 cursor-pointer transition-colors text-xs"
                                onClick={() => toggleSort('signed')}
                                >
                                Signed Date {sortBy === 'signed' && (sortOrder === 'asc' ? '↑' : '↓')}
                                </th>
                                <th className="px-4 py-3 text-xs">Status</th>
                                <th className="px-4 py-3 text-center text-xs">Progress</th>
                                <th className="px-4 py-3 text-right text-xs">Action</th>
                            </tr>
                        </thead>
                        <tbody className={`divide-y-2 ${isDark ? 'divide-[#333]' : 'divide-black'}`}>
                            {filteredContracts.map(contract => (
                                <tr
                                    key={contract.id}
                                    onClick={() => setSelectedContract(contract)}
                                    className={`group cursor-pointer transition-all ${isDark ? 'hover:bg-[#333]' : 'hover:bg-[#e5e5e5]'}`}
                                >
                                    <td className="px-4 py-3 font-bold uppercase text-sm">
                                        {contract.contractTitle || 'UNTITLED'}
                                    </td>
                                    <td className="px-4 py-3 font-bold uppercase text-sm">
                                        {contract.clientName}
                                    </td>
                                    <td className="px-4 py-3 font-mono text-xs font-bold opacity-70">
                                        {contract.contractNumber}
                                    </td>
                                    <td className={`px-4 py-3 font-mono font-bold text-base ${contract.type === 'receivable' ? (isDark ? 'text-[#ccff00]' : 'text-green-600') : 'text-[#ff3366]'}`}>
                                        {contract.type === 'receivable' ? '+' : '-'}${contract.amount.toLocaleString()}
                                    </td>
                                    <td className="px-4 py-3 font-mono text-xs font-bold uppercase">
                                    {(contract as any).createdAt
                                        ? new Date((contract as any).createdAt).toISOString().slice(0, 10)
                                        : (contract as any).created_at
                                        ? new Date((contract as any).created_at).toISOString().slice(0, 10)
                                        : '—'}
                                    </td>

                                    <td className="px-4 py-3 font-mono text-xs font-bold uppercase">
                                    {(() => {
                                        const raw = (contract as any).signedDate ?? (contract as any).signed_date;
                                        const v = raw == null ? '' : String(raw).trim();
                                        return v ? v : '—';
                                    })()}
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className={`
                                    inline-block px-2 py-0.5 text-[10px] font-black uppercase border-2 tracking-wider
                                    ${contract.status === ContractStatus.NORMAL ? 'bg-green-100 text-green-800 border-green-800' :
                                                contract.status === ContractStatus.ABNORMAL ? 'bg-red-100 text-red-800 border-red-800' :
                                                    'bg-gray-100 text-gray-800 border-gray-800'}
                                `}>
                                            {contract.status}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex justify-center">
                                            <CircularProgress
                                                percentage={getPaymentProgress(contract)}
                                                size={40}
                                                strokeWidth={3}
                                                theme={theme}
                                            />
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        <button className={`p-1.5 border-2 ${borderMain} hover:bg-[#ccff00] hover:text-black transition-colors`}>
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {filteredContracts.length === 0 && (
                                <tr>
                                    <td colSpan={9} className={`px-6 py-12 text-center font-mono font-bold uppercase ${textSecondary}`}>
                                        No contracts found matching criteria.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {selectedContract && (
                <ContractDetailModal
                    contract={selectedContract}
                    onClose={handleCloseModal}
                    onUpdate={handleUpdateContract}
                    onDelete={handleDeleteContract}
                    theme={theme}
                />
            )}
        </div>
    );
};
