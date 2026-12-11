import React from 'react';
import { Theme } from '../types';

interface CircularProgressProps {
  percentage: number; // 0-100
  size?: number; // diameter in pixels
  strokeWidth?: number;
  theme?: Theme;
}

export const CircularProgress: React.FC<CircularProgressProps> = ({
  percentage,
  size = 48,
  strokeWidth = 4,
  theme = 'light',
}) => {
  const isDark = theme === 'dark';
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  // Color based on percentage
  const getColor = () => {
    if (percentage === 0) return isDark ? '#333' : '#e5e7eb';
    if (percentage < 30) return isDark ? '#5a7a9e' : '#93c5fd';
    if (percentage < 60) return isDark ? '#5a7a9e' : '#60a5fa';
    if (percentage < 90) return isDark ? '#4a6a8e' : '#3b82f6';
    return isDark ? '#2a4a6e' : '#1e40af';
  };

  const trackColor = isDark ? '#222' : '#e5e7eb';
  const progressColor = getColor();

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg
        width={size}
        height={size}
        className="transform -rotate-90"
      >
        {/* Background circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {/* Progress circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={progressColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-300 ease-in-out"
        />
      </svg>
      {/* Percentage text */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={`text-xs font-black ${isDark ? 'text-white' : 'text-black'}`}>
          {Math.round(percentage)}%
        </span>
      </div>
    </div>
  );
};
