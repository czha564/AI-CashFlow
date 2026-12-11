import React, { useState, useEffect } from 'react';
import { X, ArrowDownLeft, ArrowUpRight, Clock, AlertTriangle, CheckCircle, TrendingUp, Calendar, RefreshCw, DollarSign } from 'lucide-react';
import { Theme } from '../types'; 
import { ClientBehaviorStats, DirectionStats } from '../types'; 
import { getCustomerBehavior } from '../services/customerService';

// --- 1. 新增：Tooltip 组件 (定义在主组件外部) ---
const ScoreBreakdownTooltip = ({ 
  stats, 
  theme 
}: { 
  stats: ClientBehaviorStats, 
  theme: 'light' | 'dark' 
}) => {
  const isDark = theme === 'dark';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';

  // 只看 Receivables 的数据
  const { overdue } = stats.receivables;
  const overdueCount = overdue.count;
  const avgDays = overdue.avgOverdueDays;

  // 复现扣分逻辑
  const penaltyPerOccurence = 5;
  const penaltyPerDay = 1;
  const freqDeduction = overdueCount * penaltyPerOccurence;
  const daysDeduction = Math.floor(avgDays * penaltyPerDay);
  
  // 如果没有交易
  if (stats.receivables.total.count === 0) {
    return (
      <div className={`absolute top-full left-0 mt-4 w-64 p-3 z-50 border-2 ${borderMain} ${bgPanel} shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`}>
        <p className={`font-mono text-xs ${textSecondary}`}>No transaction history.</p>
        <p className={`font-bold text-sm ${textPrimary} mt-1`}>Default Score: 100</p>
      </div>
    );
  }

  return (
    <div className={`
      absolute top-full left-0 mt-4 w-72 p-4 z-50 
      border-2 ${borderMain} ${bgPanel} 
      shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]
      text-xs font-mono
    `}>

      <div className={`absolute -top-2 left-8 w-4 h-4 rotate-45 border-l-2 border-t-2 ${borderMain} ${bgPanel}`}></div>

      <h4 className="font-black uppercase mb-3 border-b-2 border-dashed border-gray-300 pb-2 text-black dark:text-white">Score Calculation</h4>

      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <span className={textSecondary}>Base Score</span>
          <span className="font-bold text-green-600">100</span>
        </div>

        <div className="flex justify-between items-center">
          <span className={textSecondary}>
             Overdue Freq. <br/>
             <span className="opacity-50 text-[10px]">({overdueCount} times × {penaltyPerOccurence}pts)</span>
          </span>
          <span className="font-bold text-red-500">-{freqDeduction}</span>
        </div>

        <div className="flex justify-between items-center">
          <span className={textSecondary}>
             Avg. Delay <br/>
             <span className="opacity-50 text-[10px]">({avgDays} days × {penaltyPerDay}pt)</span>
          </span>
          <span className="font-bold text-red-500">-{daysDeduction}</span>
        </div>
      </div>

      {/* 合计行 */}
      <div className={`mt-3 pt-2 border-t-2 ${borderMain} flex justify-between items-center text-sm`}>
        <span className={`font-black uppercase ${textPrimary}`}>Final Score</span>
        <span className={`font-black ${stats.creditScore < 60 ? 'text-red-600' : 'text-black dark:text-white'}`}>
          {stats.creditScore}
        </span>
      </div>
      
      <div className="mt-2 text-[10px] text-gray-400 italic">
        * Score floored at 0.
      </div>
    </div>
  );
};


// --- 2. 主组件 ---
interface CustomerBehaviorSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  clientId: string | null;
  clientName: string;
  theme: Theme;
}

export const CustomerBehaviorSidebar: React.FC<CustomerBehaviorSidebarProps> = ({
  isOpen,
  onClose,
  clientId,
  clientName,
  theme
}) => {
  const [activeTab, setActiveTab] = useState<'receivables' | 'payables'>('receivables');
  const [stats, setStats] = useState<ClientBehaviorStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Theme Helpers
  const isDark = theme === 'dark';
  const bgMain = isDark ? 'bg-[#111]' : 'bg-white';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';

  // --- Fetch Data ---
  useEffect(() => {
    if (isOpen && clientId) {
      loadData(clientId);
    }
  }, [isOpen, clientId]);

  const loadData = async (id: string) => {
    setLoading(true);
    setError(null);
    try {      
      const data = await getCustomerBehavior(id);
      setStats(data);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load analysis data.');
    } finally {
      setLoading(false);
    }
  };

  const currentStats: DirectionStats | null = stats 
    ? (activeTab === 'receivables' ? stats.receivables : stats.payables)
    : null;

  const fmtMoney = (amount: number) => 
    new Intl.NumberFormat('en-NZ', { style: 'currency', currency: 'NZD' }).format(amount);

  const StatCard = ({ label, value, subValue, icon: Icon, colorClass }: any) => (
    <div className={`p-4 border-2 ${borderMain} ${isDark ? 'bg-[#1a1a1a]' : 'bg-gray-50'} relative group `}>
      <div className="flex justify-between items-start mb-2">
        <span className={`font-mono text-[10px] font-bold uppercase tracking-wider ${textSecondary}`}>{label}</span>
        <Icon className={`w-4 h-4 ${colorClass}`} />
      </div>
      <div className={`text-xl font-black ${textPrimary} truncate`}>{value}</div>
      {subValue && <div className={`font-mono text-xs font-bold mt-1 ${textSecondary}`}>{subValue}</div>}
    </div>
  );

  return (
    <>
      {/* Backdrop */}
      <div 
        className={`fixed inset-0 bg-black/50 z-40 backdrop-blur-sm transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
      />

      {/* Drawer Container */}
      <div className={`
        fixed inset-y-0 right-0 z-50 w-full sm:w-[450px]
        ${bgMain} ${textPrimary} border-l-4 ${borderMain}
        transform transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]
        ${isOpen ? 'translate-x-0 shadow-[-20px_0px_50px_rgba(0,0,0,0.3)]' : 'translate-x-full shadow-none'}
        flex flex-col
      `}>
        
        {/* 1. Header Area */}
        <div className={`p-6 border-b-4 ${borderMain} bg-[#ccff00] text-black flex flex-col justify-between min-h-[160px]`}>
          <div className="flex justify-between items-start">
            <div className="w-full">
              <div className="font-mono text-xs font-bold mb-1 opacity-70">BEHAVIOR ANALYSIS</div>
              {/* Title Skeleton */}
              {loading && !stats ? (
                 <div className="h-8 bg-black/10 w-3/4 animate-pulse mt-1 rounded-sm"></div>
              ) : (
                 <h2 className="text-2xl font-black uppercase tracking-tight leading-none break-words">
                   {stats?.clientName || clientName}
                 </h2>
              )}
            </div>
            <button onClick={onClose} className="p-2 border-2 border-black hover:bg-black hover:text-[#ccff00] transition-colors bg-white/20 backdrop-blur-sm ml-4">
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {/* Trust Score Badge (Integrated with Tooltip) */}
          {!loading && stats && (
            <div className="flex items-center gap-3 mt-4 animate-in fade-in duration-500">
              
              {/* 分数数字 + Tooltip 触发区域 */}
              <div className="relative group cursor-help">
                <div className={`text-5xl font-black ${stats.creditScore > 70 ? 'text-green-800' : stats.creditScore > 50 ? 'text-orange-800' : 'text-red-700'}`}>
                  {stats.creditScore}
                  <span className="absolute -top-1 -right-3 text-xs font-bold text-black/40">?</span>
                </div>
                
                {/* Tooltip 悬停显示 */}
                <div className="hidden group-hover:block transition-opacity opacity-0 group-hover:opacity-100 duration-200">
                   <ScoreBreakdownTooltip stats={stats} theme={theme === 'dark' ? 'dark' : 'light'} />
                </div>
              </div>

              {/* 进度条 */}
              <div className="flex flex-col flex-1">
                <span className="font-bold text-xs uppercase">Trust Score</span>
                <div className="w-full h-3 bg-black/10 mt-1 border border-black/20">
                  <div 
                    className="h-full bg-black transition-all duration-1000 ease-out" 
                    style={{ width: `${stats.creditScore}%` }} 
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 2. Content Area */}
        <div className="flex-1 overflow-y-auto flex flex-col">

          {/* Case A: Loading */}
          {loading && (
             <div className="flex-1 flex flex-col items-center justify-center space-y-4 opacity-50 min-h-[300px]">
                <RefreshCw className="w-8 h-8 animate-spin" />
                <span className="font-mono font-bold animate-pulse uppercase">Retrieving Data...</span>
             </div>
          )}

          {/* Case B: Error */}
          {!loading && error && (
             <div className="p-6">
                <div className="border-2 border-red-500 bg-red-50 p-6 text-center">
                   <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-3" />
                   <h3 className="font-black text-red-600 uppercase mb-2">Connection Failed</h3>
                   <p className="font-mono text-xs text-red-800 mb-4">{error}</p>
                   <button 
                      onClick={() => clientId && loadData(clientId)}
                      className="px-6 py-3 bg-red-600 text-white font-black uppercase text-xs hover:bg-red-700 border-2 border-transparent hover:border-black transition-all"
                   >
                      Retry
                   </button>
                </div>
             </div>
          )}

          {/* Case C: Success Data */}
          {!loading && !error && stats && currentStats && (
             <>
                {/* 2.1 Tabs */}
                <div className={`grid grid-cols-2 border-b-4 ${borderMain}`}>
                  <button
                    onClick={() => setActiveTab('receivables')}
                    className={`
                      p-3 flex flex-col items-center justify-center gap-1 transition-colors relative overflow-hidden group
                      ${activeTab === 'receivables' 
                        ? `${isDark ? 'bg-white text-black' : 'bg-black text-white'}` 
                        : `${isDark ? 'bg-[#111] text-[#888]' : 'bg-gray-100 text-gray-500'} hover:bg-gray-200 dark:hover:bg-[#222]`
                      }
                    `}
                  >
                    <div className="flex items-center gap-2 font-black uppercase text-sm tracking-widest z-10">
                      <ArrowDownLeft className={`w-4 h-4 ${activeTab === 'receivables' ? 'text-[#ccff00]' : ''}`} />
                      INCOMING
                    </div>
                    <span className={`font-mono text-[10px] font-bold uppercase z-10 ${activeTab === 'receivables' ? 'opacity-100' : 'opacity-60'}`}>
                      - Customer Pays Us
                    </span>
                  </button>

                  <button
                    onClick={() => setActiveTab('payables')}
                    className={`
                      p-3 flex flex-col items-center justify-center gap-1 transition-colors border-l-2 ${borderMain} relative overflow-hidden group
                      ${activeTab === 'payables' 
                        ? `${isDark ? 'bg-white text-black' : 'bg-black text-white'}` 
                        : `${isDark ? 'bg-[#111] text-[#888]' : 'bg-gray-100 text-gray-500'} hover:bg-gray-200 dark:hover:bg-[#222]`
                      }
                    `}
                  >
                     <div className="flex items-center gap-2 font-black uppercase text-sm tracking-widest z-10">
                       OUTGOING 
                       <ArrowUpRight className={`w-4 h-4 ${activeTab === 'payables' ? 'text-[#ccff00]' : ''}`} />
                     </div>
                     <span className={`font-mono text-[10px] font-bold uppercase z-10 ${activeTab === 'payables' ? 'opacity-100' : 'opacity-60'}`}>
                      - We Pay Customer
                    </span>
                  </button>
                </div>

                {/* 2.2 Visualization */}
                <div className="p-6 space-y-6 animate-in slide-in-from-bottom-4 duration-500">
                  
                  {/* Summary */}
                  <div>
                    <h3 className={`font-black uppercase text-sm mb-4 flex items-center gap-2 ${textSecondary}`}>
                      <TrendingUp className="w-4 h-4" /> Transaction Summary
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                      <StatCard 
                        label="Total Volume" 
                        value={fmtMoney(currentStats.total.amount)} 
                        subValue={`${currentStats.total.count} transactions`}
                        icon={DollarSign}
                        colorClass="text-blue-500"
                      />
                      <StatCard 
                        label="Performance" 
                        value={`${(currentStats.onTimeRate * 100).toFixed(0)}%`} 
                        subValue="On-Time Rate"
                        icon={currentStats.onTimeRate > 0.9 ? CheckCircle : AlertTriangle}
                        colorClass={currentStats.onTimeRate > 0.9 ? "text-green-500" : "text-yellow-500"}
                      />
                    </div>
                  </div>

                  {/* Breakdown Bar */}
                  <div className={`border-2 ${borderMain} p-4 ${isDark ? 'bg-[#151515]' : 'bg-white'}`}>
                     <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2 text-green-600">
                           <CheckCircle className="w-4 h-4" />
                           <span className="font-bold text-xs uppercase">On Time</span>
                        </div>
                        <div className="text-right">
                           <div className="font-black text-sm">{fmtMoney(currentStats.onTime.amount)}</div>
                           <div className={`text-[10px] font-mono font-bold ${textSecondary}`}>{currentStats.onTime.count} txns</div>
                        </div>
                     </div>
                     
                        {/* 1. 计算各种比例 */}
                        {(() => {
                          const totalCount = currentStats.total.count;
                          // 避免分母为0
                          if (totalCount === 0) return <div className="w-full h-4 bg-gray-100 border-2 border-black" />;

                          const onTimePct = (currentStats.onTime.count / totalCount) * 100;
                          const overduePct = (currentStats.overdue.count / totalCount) * 100;
                          // 剩下的就是 Pending，自动留白即可
                          
                          return (
                            // 2. 修改容器背景色：bg-red-100 改为 bg-gray-100 (灰色代表中性/待定)
                            <div className="w-full h-4 bg-gray-100 border-2 border-black flex overflow-hidden mb-4 relative">
                              
                              {/* 3. 绿色条 (On Time) */}
                              <div 
                                className="h-full bg-[#ccff00] border-r-2 border-black transition-all duration-1000 ease-out z-10" 
                                style={{ width: `${onTimePct}%` }}
                              />

                              {/* 4. 红色条 (Overdue) - 只有真正 Overdue 时才会出现 */}
                              {overduePct > 0 && (
                                <div 
                                  className="h-full bg-red-500 border-r-2 border-black transition-all duration-1000 ease-out z-10" 
                                  style={{ width: `${overduePct}%` }}
                                />
                              )}
                              
                            </div>
                          );
                        })()}

                     <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-red-600">
                           <Clock className="w-4 h-4" />
                           <span className="font-bold text-xs uppercase">Overdue</span>
                        </div>
                        <div className="text-right">
                           <div className="font-black text-sm text-red-600">{fmtMoney(currentStats.overdue.amount)}</div>
                           <div className={`text-[10px] font-mono font-bold ${textSecondary}`}>{currentStats.overdue.count} txns</div>
                        </div>
                     </div>
                  </div>

                  {/* Risk Section */}
                  {currentStats.overdue.count > 0 && (
                    <div className={`border-2 border-red-500 ${isDark ? 'bg-red-900/10' : 'bg-red-50'} p-4`}>
                      <h4 className="font-black text-xs uppercase text-red-500 mb-3 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" /> Risk Analysis
                      </h4>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <div className={`text-[10px] uppercase font-bold ${textSecondary}`}>Avg. Delay</div>
                          <div className="text-2xl font-black text-red-500">{currentStats.overdue.avgOverdueDays} <span className="text-xs text-black dark:text-white">days</span></div>
                        </div>
                        <div>
                          <div className={`text-[10px] uppercase font-bold ${textSecondary}`}>Max Delay</div>
                          <div className="text-2xl font-black text-red-500">{currentStats.overdue.maxOverdueDays} <span className="text-xs text-black dark:text-white">days</span></div>
                        </div>
                      </div>
                      <p className={`font-mono text-[10px] mt-3 ${textSecondary} leading-relaxed`}>
                        * Maximum delay record is {currentStats.overdue.maxOverdueDays} days.
                      </p>
                    </div>
                  )}

                  {/* Footer */}
                  <div className={`flex items-center gap-2 font-mono text-xs font-bold ${textSecondary} pt-4 border-t-2 ${borderMain}`}>
                    <Calendar className="w-4 h-4" />
                    Last Transaction: {stats.lastTransactionDate}
                  </div>
                </div>
             </>
          )}

        </div>
      </div>
    </>
  );
};