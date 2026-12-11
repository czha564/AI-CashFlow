import { TrendingUp } from 'lucide-react';


export const GrowthIndicator = ({ 
  value, 
  type, 
  isDark 
}: { 
  value?: number; 
  type: 'inflow' | 'outflow' | 'net'; 
  isDark: boolean 
}) => {
  // 处理无数据的情况
  if (value === undefined || value === null) {
    return (
      <div 
        className={`flex items-center gap-1 text-[10px] sm:text-xs font-mono px-1.5 py-0.5 rounded cursor-help
        ${isDark ? 'text-gray-500 bg-[#222]' : 'text-slate-400 bg-slate-100'}`}
        title="No data available from the previous period"
      >
        <span> NO PREV DATA  </span>
      </div>
    );
  }
 
  const isPositive = value >= 0;
  let isGood = isPositive;
  
  if (type === 'outflow') {
    isGood = !isPositive; // 支出增加了，反而是坏事
  }
  // 颜色定义
  const goodColor = '#10b981'; // Green
  const badColor = '#ff3366';  // Red
  const colorClass = isGood ? `text-[${goodColor}]` : `text-[${badColor}]`;
  const bgClass = isGood ? 'bg-emerald-500/10' : 'bg-rose-500/10';

  return (
    <div className={`flex items-center gap-1 text-[10px] sm:text-xs font-bold font-mono ${colorClass} ${bgClass} rounded px-1.5 py-0.5`}>
      {/* 箭头：如果是正数向上，负数向下 */}
      <TrendingUp className={`w-3 h-3 ${!isPositive ? 'rotate-180' : ''}`} />
      <span>{Math.abs(value).toFixed(1)}%</span>
    </div>
  );
};