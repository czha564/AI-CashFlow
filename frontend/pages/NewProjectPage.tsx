
import React, { useState } from 'react';
import { Project, Theme } from '../types';
import { ChevronLeft, Briefcase } from 'lucide-react';

interface NewProjectPageProps {
  onSave: (project: Project) => void;
  onCancel: () => void;
  theme: Theme;
}

export const NewProjectPage: React.FC<NewProjectPageProps> = ({ onSave, onCancel, theme }) => {
  const [projectName, setProjectName] = useState('');

  // Theme Helpers
  const isDark = theme === 'dark';
  const bgMain = isDark ? 'bg-[#0a0a0a]' : 'bg-[#f0f0f0]';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newProject: Project = {
      id: `p${Date.now()}`,
      name: projectName,
      shortName: projectName,
      companyName: projectName,
      entityType: 'Company',
      taxId: `${Date.now()}`,
      logo: 'blue',
      totalRevenue: 0,
      activeContracts: 0,
      outstandingAmount: 0,
      healthScore: 100
    };
    onSave(newProject);
  };

  return (
    <div className={`min-h-full ${bgMain} ${textPrimary} font-sans flex flex-col items-center p-6`}>
      <div className="w-full max-w-3xl">
        <button
          onClick={onCancel}
          className={`flex items-center font-black uppercase tracking-widest mb-6 transition-all hover:-translate-x-1 ${textSecondary} hover:${textPrimary}`}
        >
          <ChevronLeft className="w-5 h-5 mr-1" /> Back to Project List
        </button>

        <div className={`
            ${bgPanel} border-2 ${borderMain} ${shadowStyle}
        `}>
          {/* Header Area */}
          <div className={`p-6 border-b-2 ${borderMain} ${isDark ? 'bg-[#1a1a1a]' : 'bg-slate-50'}`}>
            <h1 className="text-3xl font-black uppercase tracking-tighter leading-none">New Project</h1>
            <p className={`font-mono text-xs font-bold ${textSecondary} mt-2 uppercase`}>// Create a new project entity</p>
          </div>

          <form onSubmit={handleSubmit} className="p-8">
            <div>
              <div className="flex items-start mb-8">
                <div className={`
                            w-12 h-12 border-2 ${borderMain} flex items-center justify-center mr-6 shrink-0
                            ${isDark ? 'bg-[#222] text-[#ccff00]' : 'bg-black text-[#ccff00]'}
                        `}>
                  <Briefcase className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tight">Project Details</h3>
                  <p className={`text-sm font-bold ${textSecondary} mt-1`}>Enter the primary name for this tracking entity.</p>
                </div>
              </div>

              <div className="pl-0 md:pl-18">
                <div className="space-y-3">
                  <label className="text-sm font-black uppercase tracking-wider block">
                    Project Name <span className="text-[#ff3366]">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    className={`
                                    w-full h-14 px-4 bg-transparent border-2 ${borderMain} 
                                    text-lg font-bold font-mono placeholder:opacity-30 uppercase
                                    focus:outline-none focus:bg-[rgba(255,255,255,0.05)] focus:border-[#ccff00]
                                    transition-all
                                `}
                    placeholder="E.G. MOBILE APP DEVELOPMENT"
                    value={projectName}
                    onChange={e => setProjectName(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>
            </div>

            <div className={`pt-8 mt-8 border-t-2 ${borderMain} border-dashed flex justify-end gap-4`}>
              <button
                type="button"
                onClick={onCancel}
                className={`
                            px-8 py-3 font-black uppercase tracking-widest border-2 border-transparent 
                            ${textSecondary} hover:${textPrimary} hover:border-current transition-all
                        `}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`
                            px-8 py-3 bg-[#ccff00] text-black font-black uppercase tracking-widest
                            border-2 border-black hover:-translate-y-1 hover:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]
                            transition-all
                        `}
              >
                Create Project
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
