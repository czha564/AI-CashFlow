import React, { useEffect, useState, useRef } from 'react';
import { ShieldCheck, Zap, ArrowRight, Activity, MessageSquare, Sparkles, Terminal, TrendingUp, AlertCircle, Clock, Users } from 'lucide-react';

export const LandingPage: React.FC<{ onLogin: () => void }> = ({ onLogin }) => {
  const [scrollY, setScrollY] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(1000);
  const dashboardRef = useRef<HTMLDivElement>(null);
  const [isDashboardVisible, setIsDashboardVisible] = useState(false);

  // Dashboard Interactivity States
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const [aiMessage, setAiMessage] = useState("System Standby...");
  const [typingIndex, setTypingIndex] = useState(0);

  // Reverted AI Message for Operational Dashboard
  const fullAiMessage = useRef("Analyzing real-time operations... Inflow velocity: OPTIMAL. Outflow: STABLE. Net position: +24%.");

  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    const handleResize = () => setViewportHeight(window.innerHeight);
    setViewportHeight(window.innerHeight);
    window.addEventListener('scroll', handleScroll);
    window.addEventListener('resize', handleResize);

    // Intersection Observer for Dashboard Reveal
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setIsDashboardVisible(true);
      },
      { threshold: 0.1 }
    );

    if (dashboardRef.current) observer.observe(dashboardRef.current);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      observer.disconnect();
    };
  }, []);

  // AI Typing Effect
  useEffect(() => {
    if (isDashboardVisible) {
      const interval = setInterval(() => {
        setTypingIndex(prev => {
          if (prev < fullAiMessage.current.length) {
            return prev + 1;
          }
          return prev;
        });
      }, 50);
      return () => clearInterval(interval);
    }
  }, [isDashboardVisible]);

  useEffect(() => {
    setAiMessage(fullAiMessage.current.substring(0, typingIndex));
  }, [typingIndex]);

  // Dynamic Chart Interaction (Reverted to Month/Cash Flow logic)
  const handleBarHover = (index: number | null) => {
    setHoveredBar(index);
    if (index !== null) {
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const month = months[index];
      setAiMessage(`Scanning ${month} operations... Inflow: High. Outflow: Nominal.`);
      setTypingIndex(100);
    } else {
      setAiMessage(fullAiMessage.current);
    }
  };

  // Animation Constants
  const animationDuration = viewportHeight * 0.6;
  const clutterProgress = Math.min(Math.max(scrollY / animationDuration, 0), 1);

  // Contracts configuration
  const contracts = [
    { x: 10, y: 20, r: -15, scale: 1.1 },
    { x: 75, y: 15, r: 10, scale: 0.9 },
    { x: 30, y: 60, r: -5, scale: 1.2 },
    { x: 80, y: 70, r: 25, scale: 1.0 },
    { x: 5, y: 80, r: -20, scale: 0.95 },
    { x: 45, y: 30, r: 5, scale: 1.3 },
    { x: 20, y: 10, r: 45, scale: 0.8 },
    { x: 90, y: 40, r: -30, scale: 1.1 },
    { x: 15, y: 50, r: 15, scale: 0.85 },
    { x: 85, y: 85, r: -10, scale: 1.05 },
  ];

  // Mock Chart Data
  const chartData = [30, 45, 35, 60, 50, 70, 55, 80, 75, 90, 85, 100];

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans overflow-x-hidden selection:bg-[#ccff00] selection:text-black">

      {/* --- Sticky Header --- */}
      <header className="fixed top-0 left-0 w-full z-50 flex justify-between items-center px-8 py-6 mix-blend-difference pointer-events-none">
        <div className="text-3xl font-black tracking-tighter italic flex items-center text-[#ccff00] pointer-events-auto">
          <span className="mr-2 text-4xl">$</span> AI.CASHFLOW
        </div>
        <button onClick={onLogin} className="pointer-events-auto px-8 py-3 bg-[#ccff00] text-black text-sm font-bold uppercase tracking-widest hover:bg-white transition-colors skew-x-[-10deg]">
          Login // Welcome Back
        </button>
      </header>

      {/* --- Section 1: The Chaos (Sticky Scroll) --- */}
      <div className="relative h-[160vh] w-full">
        <div className="sticky top-0 h-screen w-full overflow-hidden perspective-1000">

          {/* Background */}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-[#1a1a1a] to-black z-0"></div>

          {/* Hero Text */}
          <div
            className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none"
            style={{
              opacity: Math.max(0, 1 - (clutterProgress * 3)),
              transform: `scale(${1 + clutterProgress}) translateY(${clutterProgress * -100}px)`
            }}
          >
            <div className="text-center px-4 flex flex-col items-center">
              <h1 className="text-6xl md:text-8xl font-black uppercase leading-tight tracking-tighter flex flex-col items-center gap-4 mb-8">
                <span className="bg-black text-white px-6 py-2 shadow-2xl">Your Cashflow,</span>
                <span className="bg-black text-[#ccff00] px-6 py-2 shadow-2xl">Clearly.</span>
              </h1>
              <p className="text-lg md:text-xl text-white bg-black inline-block px-4 py-2 font-mono animate-bounce shadow-xl">
                ▼ SCROLL TO PROFIT
              </p>
            </div>
          </div>

          {/* Contracts */}
          {contracts.map((c, i) => {
            const moveX = (c.x - 50) * 80 * clutterProgress;
            const moveY = (c.y - 50) * 80 * clutterProgress + (1000 * clutterProgress);
            const rotate = c.r + (clutterProgress * 360);
            const opacity = Math.max(0, 1 - (clutterProgress * 1.2));

            return (
              <div
                key={i}
                className="absolute z-20 pointer-events-none will-change-transform"
                style={{
                  left: `${c.x}%`,
                  top: `${c.y}%`,
                  transform: `translate(${moveX}px, ${moveY}px) rotate(${rotate}deg) scale(${c.scale})`,
                  opacity: opacity
                }}
              >
                <div className="w-48 md:w-64 h-64 md:h-80 bg-[#f0f0f0] text-black p-6 shadow-2xl relative">
                  <div className="absolute top-0 right-0 w-16 h-16 bg-[#ddd] -z-10 transform translate-x-2 -translate-y-2"></div>
                  <div className="flex justify-between items-center mb-6 border-b-2 border-black pb-2">
                    <div className="font-bold text-lg md:text-xl uppercase">Invoice</div>
                    <div className="text-red-600 font-mono font-bold">#DUE</div>
                  </div>
                  <div className="space-y-4 opacity-40 blur-[1px]">
                    <div className="h-2 bg-black w-full"></div>
                    <div className="h-2 bg-black w-3/4"></div>
                    <div className="h-2 bg-black w-1/2"></div>
                    <div className="h-20 bg-black w-full mt-4 opacity-10"></div>
                  </div>
                  <div className="absolute bottom-6 right-6">
                    <div className="w-20 md:w-24 h-10 md:h-12 border-4 border-red-600 text-red-600 font-black text-lg md:text-xl flex items-center justify-center -rotate-12 opacity-80">
                      UNPAID
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* --- Section 2: The Solution (Dashboard) --- */}
      <section className="relative z-30 bg-[#0a0a0a] pb-32 pt-10 -mt-[20vh]">

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2
              className={`text-6xl md:text-8xl font-black uppercase leading-[0.85] tracking-tighter text-white transition-all duration-1000 transform ${isDashboardVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}
            >
              From Chaos <br /> <span className="text-[#ccff00]">to Clarity</span>
            </h2>
            <p className={`text-xl md:text-3xl font-bold text-slate-400 tracking-widest uppercase mt-6 transition-all duration-1000 delay-200 transform ${isDashboardVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}>
              AI Knows Your Flow.
            </p>
          </div>

          {/* THE DASHBOARD */}
          <div
            ref={dashboardRef}
            className={`w-full transition-all duration-1000 ease-out transform ${isDashboardVisible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-24 scale-95'}`}
          >
            <div className="w-full bg-[#111] border border-[#333] rounded-3xl p-2 shadow-[0_0_100px_rgba(204,255,0,0.15)] relative group mx-auto">
              {/* Glowing Border Effect */}
              <div className="absolute -inset-1 bg-gradient-to-r from-[#ccff00] to-[#ff3366] rounded-3xl opacity-20 blur-lg group-hover:opacity-40 transition-opacity"></div>

              {/* Dashboard Header */}
              <div className="h-12 bg-[#000] rounded-t-2xl border-b border-[#222] flex items-center px-6 justify-between">
                <div className="flex space-x-2">
                  <div className="w-3 h-3 rounded-full bg-[#ff3366]"></div>
                  <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
                  <div className="w-3 h-3 rounded-full bg-[#ccff00]"></div>
                </div>
                <div className="text-[#444] font-mono text-xs hidden sm:block flex items-center gap-2">
                  <span className="w-2 h-2 bg-[#ccff00] rounded-full animate-pulse"></span>
                  AI_ENGINE // CONNECTED
                </div>
              </div>

              {/* Dashboard Content */}
              <div className="bg-[#0a0a0a] p-4 sm:p-8 rounded-b-2xl grid grid-cols-1 lg:grid-cols-3 gap-6 h-auto lg:h-[600px]">

                {/* MAIN CHART - Interactive (Reverted to Net Cash Flow) */}
                <div className="lg:col-span-2 bg-[#111] rounded-xl border border-[#222] p-6 relative flex flex-col justify-between group-hover:border-[#333] transition-colors overflow-hidden">
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[#ccff00] to-transparent opacity-0 group-hover:opacity-50 transition-opacity duration-1000"></div>

                  <div className="flex justify-between items-start z-10">
                    <div>
                      <h3 className="text-[#888] text-sm uppercase tracking-widest mb-1 flex items-center gap-2">
                        <Activity className="w-4 h-4 text-[#ccff00]" />
                        Net Cash Flow
                      </h3>
                      <div className="text-4xl md:text-6xl font-bold text-white mb-2 flex items-baseline tracking-tight">
                        $1,240,500
                        <span className="text-[#ccff00] text-lg ml-4 font-mono animate-pulse">+24% ▲</span>
                      </div>
                    </div>
                    <div className="hidden sm:flex gap-2 text-xs font-mono text-[#666]">
                      <div className="flex items-center"><div className="w-2 h-2 bg-[#ccff00] mr-2"></div> Inflow</div>
                      <div className="flex items-center"><div className="w-2 h-2 bg-[#ff3366] mr-2"></div> Outflow</div>
                    </div>
                  </div>

                  {/* INTERACTIVE CHART AREA */}
                  <div className="flex items-end justify-between h-64 gap-2 mt-8 relative z-10" onMouseLeave={() => handleBarHover(null)}>
                    {chartData.map((h, i) => {
                      const isHovered = hoveredBar === i;
                      const isDimmed = hoveredBar !== null && hoveredBar !== i;

                      return (
                        <div
                          key={i}
                          className="relative w-full h-full flex items-end group/bar cursor-crosshair transition-all duration-300"
                          onMouseEnter={() => handleBarHover(i)}
                        >
                          {/* Tooltip on Hover */}
                          <div className={`absolute -top-12 left-1/2 -translate-x-1/2 bg-white text-black text-xs font-bold px-2 py-1 rounded opacity-0 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-20 ${isHovered ? 'opacity-100' : ''}`}>
                            ${(h * 1240).toLocaleString()}
                          </div>

                          {/* The Bar */}
                          <div
                            className={`w-full rounded-t-sm transition-all duration-300 relative overflow-hidden ${isDimmed ? 'opacity-20 scale-y-95' : 'opacity-100'}`}
                            style={{ height: `${h}%` }}
                          >
                            {/* Inflow Part (Green) */}
                            <div className="absolute bottom-0 w-full bg-[#ccff00]" style={{ height: '70%', opacity: isHovered ? 1 : 0.8 }}></div>
                            {/* Outflow Part (Pink) */}
                            <div className="absolute top-0 w-full bg-[#ff3366]" style={{ height: '30%', opacity: isHovered ? 1 : 0.6 }}></div>

                            {/* Scan Line Effect */}
                            {isHovered && <div className="absolute inset-0 bg-white/20 animate-pulse"></div>}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Background Grid Lines */}
                  <div className="absolute inset-0 z-0 pointer-events-none opacity-10 flex flex-col justify-end pb-6 px-6">
                    {[1, 2, 3, 4].map(i => <div key={i} className="w-full h-px bg-white mb-16"></div>)}
                  </div>
                </div>

                {/* SIDEBAR: AI & Prediction (Reverted) */}
                <div className="space-y-6 flex flex-col">

                  {/* AI Insight Terminal */}
                  <div className="bg-[#1a1a1a] rounded-xl border border-[#333] p-6 flex flex-col flex-1 relative overflow-hidden group/terminal hover:border-[#ccff00]/50 transition-colors">
                    <div className="flex items-center justify-between mb-4 border-b border-[#333] pb-2">
                      <div className="flex items-center gap-2 text-[#ccff00]">
                        <Terminal className="w-4 h-4" />
                        <span className="text-xs font-bold tracking-widest uppercase">AI Insight</span>
                      </div>
                      <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
                    </div>

                    {/* Typing Content */}
                    <div className="font-mono text-sm text-[#ddd] leading-relaxed relative z-10">
                      <span className="text-[#ff3366] mr-2">root@ai:~$</span>
                      {aiMessage}
                      <span className="inline-block w-2 h-4 bg-[#ccff00] ml-1 animate-pulse align-middle"></span>
                    </div>

                    {/* Decorative Background */}
                    <div className="absolute right-0 bottom-0 opacity-5">
                      <MessageSquare className="w-32 h-32" />
                    </div>
                  </div>

                  {/* Prediction Card */}
                  <div className="bg-[#ccff00] rounded-xl p-6 text-black flex flex-col justify-center relative overflow-hidden group/card hover:scale-[1.02] transition-transform h-48">
                    <div className="flex justify-between items-start mb-2 relative z-10">
                      <div className="bg-black/10 px-2 py-1 rounded text-xs font-bold uppercase flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Predicted
                      </div>
                      <ArrowRight className="w-5 h-5 -rotate-45" />
                    </div>

                    <div className="relative z-10">
                      <div className="text-sm font-bold uppercase opacity-60">Next Month Forecast</div>
                      <div className="text-5xl font-black tracking-tighter flex items-center gap-2">
                        +15%
                      </div>
                      <div className="text-xs font-medium mt-1 opacity-80 border-t border-black/10 pt-1">
                        Based on current inflow velocity
                      </div>
                    </div>

                    {/* Decorative Graph Line */}
                    <div className="absolute inset-0 opacity-20 pointer-events-none">
                      <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                        <path d="M0 100 L30 60 L60 80 L100 20" stroke="black" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
                        <path d="M0 100 L30 60 L60 80 L100 20 L100 100 Z" fill="black" opacity="0.2" />
                      </svg>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --- Section 3: The Future is Predictable (PROMOTIONAL TEXT HERE) --- */}
      <section className="relative bg-[#ccff00] text-black py-32 overflow-hidden z-20">
        <div className="absolute top-0 left-0 w-full overflow-hidden opacity-10 pointer-events-none">
          {[1, 2, 3].map(i => (
            <div key={i} className="whitespace-nowrap text-[200px] font-black leading-none animate-marquee">
              PREDICT OPTIMIZE GROW PREDICT OPTIMIZE GROW
            </div>
          ))}
        </div>

        <div className="max-w-7xl mx-auto px-6 relative z-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-20 items-center">
            <div>
              <h2 className="text-6xl md:text-8xl font-black mb-8 leading-none tracking-tighter">
                PREDICT. <br /> OPTIMIZE. <br /> <span className="text-white bg-black px-4">GROW.</span>
              </h2>
              <p className="text-2xl font-bold leading-tight max-w-md">
                Stop guessing. Start knowing. Our live network processes millions in real-time to predict your cash flow with 99.9% accuracy.
              </p>
              <button onClick={onLogin} className="mt-12 group flex items-center gap-4 text-xl font-bold uppercase tracking-widest border-b-4 border-black pb-2 hover:gap-8 transition-all">
                Start Prediction Engine <ArrowRight className="group-hover:translate-x-2 transition-transform" />
              </button>
            </div>

            {/* Promotional Stats Grid (Kept specific client/risk stats as requested) */}
            <div className="grid grid-cols-1 gap-6">
              {[
                { label: "High-Value Clients", val: "10 Active", sub: "Your Revenue Drivers", bg: "bg-black text-[#ccff00]" },
                { label: "Payment Watchlist", val: "5 Alerts", sub: "> 30 Days Overdue", bg: "bg-white text-black" },
                { label: "Revenue Optimized", val: "$450k+", sub: "Via AI Risk Mitigation", bg: "bg-[#ff3366] text-white" }
              ].map((stat, i) => (
                <div key={i} className={`${stat.bg} p-8 shadow-[10px_10px_0px_0px_rgba(0,0,0,0.2)] hover:shadow-[15px_15px_0px_0px_rgba(0,0,0,0.3)] hover:-translate-y-2 transition-all border-4 border-black`}>
                  <div className="flex justify-between items-end">
                    <div>
                      <p className="font-mono text-sm uppercase font-bold mb-2 opacity-80">{stat.label}</p>
                      <h3 className="text-6xl font-black tracking-tighter">{stat.val}</h3>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold uppercase border border-current px-2 py-1 rounded-full">{stat.sub}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* --- Section 4: Call to Action (Updated Text) --- */}
      <section className="bg-black py-40 text-center relative overflow-hidden z-20">
        <div className="absolute inset-0 flex items-center justify-center opacity-20 pointer-events-none">
          <div className="w-[800px] h-[800px] border-[100px] border-[#333] rounded-full animate-[spin_20s_linear_infinite]"></div>
        </div>

        <div className="relative z-10 max-w-4xl mx-auto px-6">
          <h2 className="text-5xl md:text-7xl font-bold text-white mb-10 tracking-tight">
            BUSINESS IS HARD? <br /> <span className="text-[#ff3366] italic">NOT ANYMORE</span>
          </h2>
          <div className="flex flex-col md:flex-row justify-center gap-6">
            <button onClick={onLogin} className="px-10 py-5 bg-[#ccff00] text-black text-xl font-bold uppercase tracking-widest hover:bg-white hover:scale-105 transition-all shadow-[0_0_50px_rgba(204,255,0,0.4)]">
              Try Us for Free
            </button>
            <button onClick={onLogin} className="px-10 py-5 border border-[#333] text-white text-xl font-bold uppercase tracking-widest hover:bg-[#333] transition-all">
              View Live Demo
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#050505] py-12 border-t border-[#222] text-[#444] text-center text-sm font-mono z-20 relative">
        <p>&copy; {new Date().getFullYear()} AI.CASHFLOW // JCALM</p>
      </footer>

      {/* Global Styles for marquee */}
      <style>{`
        @keyframes marquee {
            0% { transform: translateX(0); }
            100% { transform: translateX(-50%); }
        }
        .animate-marquee {
            animation: marquee 20s linear infinite;
        }
      `}</style>
    </div>
  );
};