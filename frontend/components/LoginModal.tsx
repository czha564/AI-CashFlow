import React, { useState, useEffect } from 'react';
import { X, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface LoginModalProps {
    isOpen: boolean;
    onClose: () => void;
    onLoginSuccess: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
    isOpen,
    onClose,
    onLoginSuccess,
}) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showPassword, setShowPassword] = useState(false);

    // Load saved email when modal opens (password NOT saved for security)
    useEffect(() => {
        if (isOpen) {
            const savedEmail = localStorage.getItem('saved_email') || '';
            setEmail(savedEmail);
            // Password is NOT saved - browser password manager handles this securely
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setIsLoading(true);

        try {
            const { data, error: authError } = await supabase.auth.signInWithPassword({
                email,
                password,
            });

            if (authError) {
                setError(authError.message);
                setIsLoading(false);
                return;
            }

            if (data.user) {
                // Login successful - save email only (password NOT saved for security)
                localStorage.setItem('saved_email', email);
                // Password is NOT stored - browser password manager handles this securely

                setIsLoading(false);
                onLoginSuccess();
                onClose();
                setError(null);
                // Reset password field for security
                setPassword('');
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unexpected error occurred');
            setIsLoading(false);
        }
    };

    const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
            onClose();
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
            onClick={handleBackdropClick}
        >
            <div className="relative w-full max-w-md bg-[#0a0a0a] border-2 border-[#333] p-8 m-4 shadow-[8px_8px_0px_0px_rgba(204,255,0,0.3)]">
                {/* Close Button */}
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 p-2 hover:bg-[#1a1a1a] border border-[#333] transition-colors"
                    aria-label="Close"
                >
                    <X className="w-5 h-5 text-white" />
                </button>

                {/* Header */}
                <div className="mb-8">
                    <h2 className="text-3xl font-black text-[#ccff00] uppercase tracking-tighter italic mb-2">Login</h2>
                    <p className="text-sm text-gray-400 font-mono uppercase tracking-wider">Sign in to your account</p>
                </div>

                {/* Error Message */}
                {error && (
                    <div className="mb-6 p-4 bg-red-900/20 border-2 border-red-500 text-red-400 text-sm font-bold uppercase tracking-wider">
                        {error}
                    </div>
                )}

                {/* Form */}
                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label htmlFor="email" className="block text-xs font-black text-[#ccff00] uppercase tracking-widest mb-2">
                            Email
                        </label>
                        <input
                            id="email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            autoComplete="email"
                            className="w-full px-4 py-3 bg-white border-2 border-gray-300 text-black font-mono focus:outline-none focus:border-[#ccff00] focus:bg-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                            placeholder="your@email.com"
                            disabled={isLoading}
                        />
                    </div>

                    <div>
                        <label htmlFor="password" className="block text-xs font-black text-[#ccff00] uppercase tracking-widest mb-2">
                            Password
                        </label>
                        <div className="relative">
                            <input
                                id="password"
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                autoComplete="current-password"
                                className="w-full px-4 py-3 pr-12 bg-white border-2 border-gray-300 text-black font-mono focus:outline-none focus:border-[#ccff00] focus:bg-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                placeholder="••••••••"
                                disabled={isLoading}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-black"
                            >
                                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full py-4 px-6 bg-[#ccff00] text-black font-black uppercase tracking-widest border-2 border-black hover:-translate-y-1 hover:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] focus:outline-none focus:ring-2 focus:ring-[#ccff00] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none transition-all skew-x-[-10deg]"
                    >
                        <span className="skew-x-[10deg] inline-block">
                            {isLoading ? 'Signing in...' : 'Sign in'}
                        </span>
                    </button>
                </form>
            </div>
        </div>
    );
};

