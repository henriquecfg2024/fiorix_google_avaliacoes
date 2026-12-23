'use client';

import React, { useId } from "react";

interface FiorixLogoIconProps {
  className?: string;
  size?: number | string;
}

export function FiorixLogoIcon({ className = "w-9 h-9", size }: FiorixLogoIconProps) {
  const uid = useId();
  const indigoId = `${uid}-indigo`;
  const emeraldId = `${uid}-emerald`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
      style={size ? { width: size, height: size } : undefined}
    >
      <defs>
        <linearGradient id={indigoId} x1="10%" y1="10%" x2="90%" y2="85%">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id={emeraldId} x1="15%" y1="90%" x2="90%" y2="25%">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#1CC88A" />
        </linearGradient>
      </defs>
      <path
        d="M 27.5 10.8 L 70.0 10.8 L 61.9 19.4 L 31.9 19.4 L 16.9 41.1 L 37.8 65.0 L 32.2 71.1 L 6.1 41.9 Z"
        fill={`url(#${indigoId})`}
      />
      <path
        d="M 82.5 5.8 L 88.3 11.9 L 45.6 56.9 L 29.4 40.3 L 35.3 34.2 L 45.6 44.7 Z"
        fill={`url(#${indigoId})`}
      />
      <path
        d="M 84.4 24.2 L 96.7 41.9 L 51.1 92.8 L 35.8 75.0 L 41.4 69.2 L 47.2 75.0 L 47.2 63.3 L 55.3 54.7 L 55.6 74.7 L 63.3 66.9 L 63.3 46.4 L 71.7 37.8 L 72.2 56.7 L 86.1 41.1 L 78.9 30.3 Z"
        fill={`url(#${emeraldId})`}
      />
    </svg>
  );
}
