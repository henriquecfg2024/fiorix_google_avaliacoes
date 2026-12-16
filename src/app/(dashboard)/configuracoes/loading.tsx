import React from 'react';

function Pulse({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl border border-slate-800/70 bg-[#0C111D] ${className}`} />;
}

export default function Loading() {
  return (
    <div className="min-h-screen bg-[#060911] px-4 sm:px-6 lg:px-8 pt-6 pb-16 max-w-[1600px] mx-auto space-y-6">
      <div className="space-y-2 pb-3 border-b border-slate-800/80">
        <Pulse className="h-3 w-48 rounded-lg" />
        <Pulse className="h-7 w-64 rounded-lg" />
      </div>
      <Pulse className="h-[130px]" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Pulse className="h-[150px]" />
        <Pulse className="h-[150px]" />
        <Pulse className="h-[150px]" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Pulse className="h-[150px]" />
        <Pulse className="h-[150px]" />
        <Pulse className="h-[150px]" />
      </div>
      <Pulse className="h-[140px]" />
    </div>
  );
}
