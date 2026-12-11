import React, { useState, useEffect, useRef } from 'react';
import { CheckCircle2, GripVertical } from 'lucide-react';
import { Theme } from '../types';

interface ActionPlanCarouselProps {
  actionItems: string[];
  theme?: Theme;
  autoRotateInterval?: number; // milliseconds
  carouselRef?: React.RefObject<HTMLDivElement>; // Expose ref to parent
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const ActionPlanCarousel: React.FC<ActionPlanCarouselProps> = ({
  actionItems,
  theme = 'light',
  autoRotateInterval = 4000, // Default 4 seconds
  carouselRef: externalRef,
  onMouseEnter,
  onMouseLeave,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const internalRef = useRef<HTMLDivElement>(null);
  const carouselRef = externalRef || internalRef;

  const isDark = theme === 'dark';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

  // Auto-rotate carousel
  useEffect(() => {
    if (actionItems.length <= 1 || isPaused || isDragging) return;

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % actionItems.length);
    }, autoRotateInterval);

    return () => clearInterval(interval);
  }, [actionItems.length, autoRotateInterval, isPaused, isDragging]);

  // Drag handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (carouselRef.current) {
      setIsDragging(true);
      setDragStart({
        x: e.clientX - position.x,
        y: e.clientY - position.y,
      });
    }
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const newX = e.clientX - dragStart.x;
        const newY = e.clientY - dragStart.y;
        
        // Constrain to viewport
        const maxX = window.innerWidth - (carouselRef.current?.offsetWidth || 320);
        const maxY = window.innerHeight - (carouselRef.current?.offsetHeight || 200);
        
        setPosition({
          x: Math.max(0, Math.min(newX, maxX)),
          y: Math.max(0, Math.min(newY, maxY)),
        });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, dragStart]);

  // Don't render if no action items
  if (!actionItems || actionItems.length === 0) {
    return null;
  }

  const goToPrevious = () => {
    setCurrentIndex((prev) => (prev - 1 + actionItems.length) % actionItems.length);
    setIsPaused(true);
    setTimeout(() => setIsPaused(false), 5000); // Resume auto-rotate after 5 seconds
  };

  const goToNext = () => {
    setCurrentIndex((prev) => (prev + 1) % actionItems.length);
    setIsPaused(true);
    setTimeout(() => setIsPaused(false), 5000);
  };

  const goToSlide = (index: number) => {
    setCurrentIndex(index);
    setIsPaused(true);
    setTimeout(() => setIsPaused(false), 5000);
  };

  return (
    <div
      ref={carouselRef}
      className={`${bgPanel} border-2 ${borderMain} ${shadowStyle} rounded-lg overflow-hidden relative w-[320px] min-h-[200px] max-h-[300px] cursor-move flex flex-col ${isDragging ? 'cursor-grabbing' : ''}`}
      style={{
        position: 'absolute',
        top: position.y || '16px',
        right: position.x ? 'auto' : '16px',
        left: position.x ? `${position.x}px` : 'auto',
        zIndex: isDragging ? 50 : 10,
      }}
      onMouseEnter={() => {
        if (!isDragging) {
          setIsPaused(true);
          onMouseEnter?.();
        }
      }}
      onMouseLeave={() => {
        if (!isDragging) {
          setIsPaused(false);
          onMouseLeave?.();
        }
      }}
    >
      {/* Header with drag handle */}
      <div 
        className={`p-3 border-b-2 ${borderMain} ${isDark ? 'bg-[#151515]' : 'bg-slate-50'} flex items-center gap-2 cursor-grab active:cursor-grabbing`}
        onMouseDown={handleMouseDown}
      >
        <GripVertical className={`w-4 h-4 ${textSecondary}`} />
        <CheckCircle2 className={`w-4 h-4 ${isDark ? 'text-[#ccff00]' : 'text-emerald-600'}`} />
        <h3 className="font-black uppercase text-sm tracking-tighter">Action Plan</h3>
        <span className={`text-xs font-mono ${textSecondary} ml-auto`}>
          {currentIndex + 1} / {actionItems.length}
        </span>
      </div>

      {/* Content Area */}
      <div className="relative flex-1 flex items-center justify-center p-4 overflow-y-auto min-h-0">
        {/* Slide Content */}
        <div className="flex-1 text-center flex items-center justify-center min-h-full">
          <p className={`font-mono text-sm font-bold leading-relaxed ${textPrimary} break-words whitespace-normal`}>
            {actionItems[currentIndex]}
          </p>
        </div>
      </div>

      {/* Dots Navigation */}
      {actionItems.length > 1 && (
        <div className={`p-3 border-t-2 ${borderMain} ${isDark ? 'bg-[#151515]' : 'bg-slate-50'} flex justify-center gap-2`}>
          {actionItems.map((_, index) => (
            <button
              key={index}
              onClick={() => goToSlide(index)}
              className={`transition-all ${
                index === currentIndex
                  ? `${isDark ? 'bg-[#ccff00]' : 'bg-black'} w-8`
                  : `${isDark ? 'bg-[#333] hover:bg-[#444]' : 'bg-slate-300 hover:bg-slate-400'} w-2`
              } h-2 rounded-full`}
              aria-label={`Go to action item ${index + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

