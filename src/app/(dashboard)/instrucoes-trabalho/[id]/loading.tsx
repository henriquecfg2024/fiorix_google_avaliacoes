export default function InstrucaoTrabalhoDetailLoading() {
  return (
    <div className="min-h-screen bg-[#070A12] px-4 py-6 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-5xl space-y-6 animate-pulse">
        <div className="h-4 w-48 rounded bg-white/10" />
        <div className="rounded-2xl border border-white/10 bg-[#0B1020] p-6 space-y-4">
          <div className="h-7 w-2/3 rounded bg-white/10" />
          <div className="h-4 w-1/3 rounded bg-white/5" />
          <div className="flex gap-2 pt-2">
            <div className="h-6 w-20 rounded-full bg-white/10" />
            <div className="h-6 w-28 rounded-full bg-white/10" />
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0B1020] p-6 space-y-3">
          <div className="h-4 w-full rounded bg-white/10" />
          <div className="h-4 w-5/6 rounded bg-white/10" />
          <div className="h-4 w-3/4 rounded bg-white/10" />
        </div>
      </div>
    </div>
  );
}
