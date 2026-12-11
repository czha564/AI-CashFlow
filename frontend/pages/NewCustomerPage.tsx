
import React, { useState } from 'react';
import { Customer, Theme } from '../types';
import { ChevronLeft, Building, Mail, User, Hash, Loader2 } from 'lucide-react';

interface NewCustomerPageProps {
  onSave: (customer: Pick<Customer, 'customer_name' | 'identity_number' | 'contact_email' | 'contact_person'>) => Promise<void> | void;
  onCancel: () => void;
  theme: Theme;
}

export const NewCustomerPage: React.FC<NewCustomerPageProps> = ({ onSave, onCancel, theme }) => {
  const [formData, setFormData] = useState({
    customerName: '',
    identityNumber: '',
    contactPerson: '',
    contactEmail: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Theme Helpers
  const isDark = theme === 'dark';
  const bgMain = isDark ? 'bg-[#0a0a0a]' : 'bg-[#f0f0f0]';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      await onSave({
        customer_name: formData.customerName,
        identity_number: formData.identityNumber,
        contact_person: formData.contactPerson || undefined,
        contact_email: formData.contactEmail,
      });
    } catch (err: any) {
      console.error('Error creating customer:', err);
      const errorMessage = err?.message || 'Failed to create customer';
      
      // Show user-friendly error message
      alert(errorMessage);
      
      // If it's a duplicate identity_number error, highlight the field
      if (errorMessage.includes('identity_number') || errorMessage.includes('Registration/Tax ID') || errorMessage.includes('already exists')) {
        // Focus on the identity number input field
        setTimeout(() => {
          const identityInput = document.getElementById('identity-number-input') as HTMLInputElement;
          if (identityInput) {
            identityInput.focus();
            identityInput.select();
          }
        }, 100);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`min-h-full ${bgMain} ${textPrimary} font-sans flex flex-col items-center p-6`}>
      <div className="w-full max-w-4xl">
        <button
          onClick={onCancel}
          disabled={isSubmitting}
          className={`flex items-center font-black uppercase tracking-widest mb-6 transition-all hover:-translate-x-1 ${textSecondary} hover:${textPrimary}`}
        >
          <ChevronLeft className="w-5 h-5 mr-1" /> Back to Customer List
        </button>

        <div className={`${bgPanel} border-2 ${borderMain} ${shadowStyle}`}>

          {/* Header */}
          <div className={`p-6 border-b-2 ${borderMain} ${isDark ? 'bg-[#1a1a1a]' : 'bg-slate-50'}`}>
            <h1 className="text-3xl font-black uppercase tracking-tighter leading-none">Add New Customer</h1>
            <p className={`font-mono text-xs font-bold ${textSecondary} mt-2 uppercase`}>// Enter core identity details for IDP matching</p>
          </div>

          <form onSubmit={handleSubmit} className="p-8 space-y-12">

            {/* Section 1: Core Identity */}
            <section>
              <div className="flex items-start mb-8">
                <div className={`
                            w-12 h-12 border-2 ${borderMain} flex items-center justify-center mr-6 shrink-0
                            ${isDark ? 'bg-[#222] text-[#ccff00]' : 'bg-black text-[#ccff00]'}
                        `}>
                  <Building className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tight">1. Core Identity</h3>
                  <p className={`text-sm font-bold ${textSecondary} mt-1 uppercase`}>Basic Identity used for IDP matching</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pl-0 md:pl-18">
                {/* Customer Name */}
                <div className="space-y-3 col-span-2 md:col-span-1">
                  <label className="text-sm font-black uppercase tracking-wider block">
                    Customer Name <span className="text-[#ff3366]">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="E.G. ACME INTERNATIONAL"
                    className={`
                                    w-full h-12 px-4 bg-transparent border-2 ${borderMain} 
                                    text-base font-bold font-mono placeholder:opacity-30 uppercase
                                    focus:outline-none focus:bg-[rgba(255,255,255,0.05)] focus:border-[#ccff00]
                                    transition-all
                                `}
                    value={formData.customerName}
                    onChange={e => setFormData({ ...formData, customerName: e.target.value })}
                  />
                </div>

                {/* Registration/Tax ID */}
                <div className="space-y-3 col-span-2 md:col-span-1">
                  <label className="text-sm font-black uppercase tracking-wider block flex items-center">
                    <Hash className={`w-3 h-3 mr-1 ${textSecondary}`} />
                    Registration/Tax ID <span className="text-[#ff3366] ml-1">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="E.G. 123-456-789"
                    id="identity-number-input"
                    className={`
                                    w-full h-12 px-4 bg-transparent border-2 ${borderMain} 
                                    text-base font-bold font-mono placeholder:opacity-30 uppercase
                                    focus:outline-none focus:bg-[rgba(255,255,255,0.05)] focus:border-[#ccff00]
                                    transition-all
                                `}
                    value={formData.identityNumber}
                    onChange={e => setFormData({ ...formData, identityNumber: e.target.value })}
                  />
                </div>
              </div>
            </section>

            <hr className={`border-t-2 ${borderMain} border-dashed`} />

            {/* Section 2: Contact Information */}
            <section>
              <div className="flex items-start mb-8">
                <div className={`
                            w-12 h-12 border-2 ${borderMain} flex items-center justify-center mr-6 shrink-0
                            ${isDark ? 'bg-[#222] text-[#ccff00]' : 'bg-black text-[#ccff00]'}
                        `}>
                  <User className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tight">2. Primary Contact</h3>
                  <p className={`text-sm font-bold ${textSecondary} mt-1 uppercase`}>For billing and important notifications</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pl-0 md:pl-18">
                {/* Contact Person Name */}
                <div className="space-y-3 col-span-2 md:col-span-1">
                  <label className="text-sm font-black uppercase tracking-wider block flex items-center">
                    Contact Person
                    <span className={`ml-2 text-[10px] ${textSecondary} font-mono border border-current px-1`}>OPTIONAL</span>
                  </label>
                  <input
                    type="text"
                    placeholder="E.G. JOHN SMITH"
                    className={`
                                    w-full h-12 px-4 bg-transparent border-2 ${borderMain} 
                                    text-base font-bold font-mono placeholder:opacity-30 uppercase
                                    focus:outline-none focus:bg-[rgba(255,255,255,0.05)] focus:border-[#ccff00]
                                    transition-all
                                `}
                    value={formData.contactPerson}
                    onChange={e => setFormData({ ...formData, contactPerson: e.target.value })}
                  />
                </div>

                {/* Contact Email */}
                <div className="space-y-3 col-span-2 md:col-span-1">
                  <label className="text-sm font-black uppercase tracking-wider block">
                    Contact Email <span className="text-[#ff3366]">*</span>
                  </label>
                  <div className="relative">
                    <div className={`absolute left-0 top-0 bottom-0 w-12 flex items-center justify-center border-r-2 ${borderMain}`}>
                      <Mail className={`w-5 h-5 ${textSecondary}`} />
                    </div>
                    <input
                      required
                      type="email"
                      placeholder="E.G. ACCOUNTS@COMPANY.COM"
                      className={`
                                        w-full h-12 pl-16 pr-4 bg-transparent border-2 ${borderMain} 
                                        text-base font-bold font-mono placeholder:opacity-30 uppercase
                                        focus:outline-none focus:bg-[rgba(255,255,255,0.05)] focus:border-[#ccff00]
                                        transition-all
                                    `}
                      value={formData.contactEmail}
                      onChange={e => setFormData({ ...formData, contactEmail: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            </section>

            <div className={`pt-8 border-t-2 ${borderMain} border-dashed flex justify-end gap-4`}>
              <button
                type="button"
                onClick={onCancel}
                disabled={isSubmitting}
                className={`
                            px-8 py-3 font-black uppercase tracking-widest border-2 border-transparent 
                            ${textSecondary} hover:${textPrimary} hover:border-current transition-all
                        `}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`
                            px-8 py-3 bg-[#ccff00] text-black font-black uppercase tracking-widest 
                            border-2 border-black hover:-translate-y-1 hover:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] 
                            transition-all
                            disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:-translate-y-0 disabled:hover:shadow-none
                        `}
              >
                {isSubmitting ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating...
                  </span>
                ) : (
                  'Create Customer'
                )}
              </button>
            </div>

          </form>
        </div>
      </div>
    </div>
  );
};
