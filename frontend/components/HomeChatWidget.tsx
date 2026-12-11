
import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, Maximize2, Minimize2, MessageSquare, Info} from 'lucide-react';
import { Theme } from '../types';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface Message {
  role: 'user' | 'ai';
  text: string;
}

interface HomeChatWidgetProps {
  isFullScreen: boolean;
  onToggleFullScreen: () => void;
  theme?: Theme;
  
  messages: Message[];           
  input: string;                 
  setInput: (val: string) => void; 
  onSendMessage: (text: string) => void; 
  isLoading: boolean;            
}

export const HomeChatWidget: React.FC<HomeChatWidgetProps> = ({ 
  isFullScreen, onToggleFullScreen, theme = 'light',
  messages, input, setInput, onSendMessage, isLoading
}) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isDark = theme === 'dark';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const sampleQuestions = [
    "WHAT'S THE NET FLOW TREND?", 
    "PREDICT NEXT 30 DAYS",      
    "BIGGEST EXPENSE SOURCE?",    
  ];

  const handleInternalSend = (text: string) => {
    onSendMessage(text);
  };

  return (
    <div className={`
        ${bgPanel} border-2 ${borderMain} flex flex-col overflow-hidden h-full transition-all duration-300 
        ${isFullScreen
        ? `border-l-0 shadow-none`
        : `${shadowStyle}`
      }`}>

      {/* Header */}
      <div className={`p-4 border-b-2 ${borderMain} flex justify-between items-center ${isDark ? 'bg-[#1a1a1a]' : 'bg-slate-50'}`}>
        <div className="flex items-center gap-3">
          <div className={`p-1.5 border-2 ${borderMain} ${isDark ? 'bg-[#ccff00] text-black' : 'bg-black text-[#ccff00]'}`}>
            <MessageSquare className="w-4 h-4" />
          </div>
          
          <div className="flex flex-col justify-center">
            <h3 className="font-black uppercase tracking-wider text-sm">AI Assistant</h3>
            <div className={`font-mono text-[10px] uppercase mb-1 ${textSecondary}`}>MODEL: gemini 2.5 flash</div>
          </div>
         </div>
        <button
          onClick={onToggleFullScreen}
          className={`w-8 h-8 border-2 ${borderMain} bg-[#ccff00] text-black flex items-center justify-center shrink-0 transition-transform hover:-translate-y-0.5`}
          title={isFullScreen ? "Exit Full Screen" : "Full Screen View"}
          style={{ boxShadow: '2px 2px 0px 0px rgba(0,0,0,1)' }}
        >
          {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Messages */}
      <div className={`flex-1 overflow-y-auto p-4 space-y-4 ${bgPanel} scrollbar-thin scrollbar-thumb-current`}>
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`
                    max-w-[85%] p-3 text-xs font-bold font-mono whitespace-pre-wrap normal-case border-2 ${borderMain}
                    ${msg.role === 'user'
                ? `bg-blue-600 text-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]`
                : `${isDark ? 'bg-[#222] text-[#ccc]' : 'bg-slate-100 text-slate-800'}`
              }
                `}>
              {msg.role === 'user' ? (
                <span className="whitespace-pre-wrap font-bold font-mono">{msg.text}</span>
              ) : (
              /* AI messages using Markdown */
              <ReactMarkdown 
                remarkPlugins={[remarkGfm]}
                components={{
                  // 1. 包装表格容器，实现水平滚动
                  table: ({node, ...props}) => (
                  <div className="w-full overflow-x-auto border-2 border-black my-2 scrollbar-thin">
                    <table className="w-full border-collapse min-w-[400px] text-[10px]" {...props} />
                  </div>
                  ),
                  // 2. 优化表头
                  thead: ({node, ...props}) => <thead className={`${isDark ? 'bg-[#333]' : 'bg-slate-200'} font-black uppercase`} {...props} />,
                  // 3. 单元格样式：紧凑排版，防止文字折行太乱
                  th: ({node, ...props}) => <th className="border border-current p-1 text-left" {...props} />,
                  td: ({node, ...props}) => <td className="border border-current p-1 break-words" {...props} />,
                  
                  ul: ({node, ...props}) => <ul className="list-disc pl-5 mb-2 space-y-1" {...props} />,

                  ol: ({node, ...props}) => <ol className="list-decimal pl-5 mb-2 space-y-1" {...props} />,

                  li: ({node, ...props}) => <li className="pl-1" {...props} />,

                  h3: ({node, ...props}) => (<h3 className="text-lg font-black uppercase mt-2 mb-1 tracking-wide border-b border-gray-300 pb-1" {...props} />),
                    
                  p: ({node, children, ...props}) => {
                        const content = String(children);
                        const isEmpty = !content || content.trim() === '';
                        if (isEmpty) return null;
                        return <p className="mb-2 leading-relaxed text-sm last:mb-0" {...props}>{children}</p>;
                      },

                  strong: ({node, ...props}) => <span className="font-bold text-blue-600 bg-blue-50 px-1 rounded mx-0.5" {...props} />,
                }}
              >
                {msg.text}
              </ReactMarkdown>
            )}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex justify-start">
            <div className={`px-3 py-2 border-2 ${borderMain} ${isDark ? 'bg-[#222]' : 'bg-slate-100'}`}>
              <div className="flex gap-1">
                <div className={`w-1.5 h-1.5 rounded-full animate-bounce ${isDark ? 'bg-white' : 'bg-black'}`}></div>
                <div className={`w-1.5 h-1.5 rounded-full animate-bounce delay-75 ${isDark ? 'bg-white' : 'bg-black'}`}></div>
                <div className={`w-1.5 h-1.5 rounded-full animate-bounce delay-150 ${isDark ? 'bg-white' : 'bg-black'}`}></div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Sample Questions */}
      { !isLoading && (
        <div className={`px-4 pb-2 ${bgPanel}`}>
          <p className={`text-[10px] font-black uppercase tracking-wider mb-2 ${textSecondary}`}>Quick Ask</p>
          <div className="flex flex-wrap gap-2">
            {sampleQuestions.map((q, i) => (
              <button
                key={i}
                onClick={() => handleInternalSend(q)}
                className={`
                    text-[10px] font-bold uppercase px-2 py-1.5 border-2 ${borderMain}
                    hover:bg-blue-600 hover:text-white transition-colors
                    ${isDark ? 'bg-[#222] text-[#ccc]' : 'bg-slate-50 text-slate-600'}
                 `}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Hint Section - Add this right before the Input section or after Quick Ask */}
      <div className={`mx-4 mb-2 p-2 border ${borderMain} flex items-start gap-2 ${isDark ? 'bg-blue-900/20 text-blue-200' : 'bg-blue-50 text-blue-800'}`}>
        {/* <Info className="w-3 h-3 mt-0.5 flex-shrink-0" /> */}
        <p className="text-[10px] font-mono leading-tight">
          <span className="font-bold">Hint:</span> Type <span className="font-bold bg-black/10 px-1 rounded">Balance: 5000</span> or <span className="font-bold bg-black/10 px-1 rounded">Safe: 2000</span> to update Current Balance or Safe Balance for better analysis.
        </p>
      </div>

      {/* Input */}
      <div className={`p-3 border-t-2 ${borderMain} ${isDark ? 'bg-[#1a1a1a]' : 'bg-slate-50'}`}>
        <div className="relative">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && onSendMessage(input)}
            placeholder="ASK MORE HERE..."
            className={`
                    w-full pl-3 pr-10 py-3 border-2 ${borderMain} 
                    font-mono text-xs font-bold focus:outline-none 
                    focus:bg-[rgba(255,255,255,0.05)]
                    ${isDark ? 'bg-[#111] text-white placeholder:text-[#444]' : 'bg-white text-black placeholder:text-slate-400'}
               `}
          />
          <button
            onClick={() => onSendMessage(input)}
            disabled={!input.trim() || isLoading}
            className={`
                    absolute right-1.5 top-1.5 p-1.5 border-2 ${borderMain}
                    active:translate-y-0.5 active:shadow-none
                    disabled:opacity-50 disabled:cursor-not-allowed transition-all
                    ${isDark ? 'bg-[#ccff00] text-black hover:bg-white' : 'bg-black text-white hover:bg-[#ccff00] hover:text-black'}
               `}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
