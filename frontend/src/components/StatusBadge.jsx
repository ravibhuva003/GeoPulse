const STYLES = {
  active:
    'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
  stopped:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  expired:
    'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
  revoked:
    'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
};

export function StatusBadge({ status }) {
  const normalized = (status || 'stopped').toLowerCase();
  const cls = STYLES[normalized] || STYLES.stopped;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border capitalize ${cls}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          normalized === 'active'
            ? 'bg-emerald-500 animate-pulse'
            : normalized === 'revoked'
            ? 'bg-rose-500'
            : normalized === 'expired'
            ? 'bg-amber-500'
            : 'bg-slate-400'
        }`}
      />
      {normalized}
    </span>
  );
}
