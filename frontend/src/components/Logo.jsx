export function Logo({ size = 'md', showTagline = false }) {
  const iconDim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconDim} rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-md shadow-blue-600/20 text-white`}
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 21s-6-5.33-6-10a6 6 0 1112 0c0 4.67-6 10-6 10z"
          />
          <circle cx="12" cy="11" r="2.2" fill="currentColor" />
        </svg>
      </div>
      <div className="leading-tight">
        <span className={`${textSize} font-bold tracking-tight text-slate-900 dark:text-white`}>
          Geo<span className="text-blue-600 dark:text-blue-400">Pulse</span>
        </span>
        {showTagline && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Consent-First Live Location
          </p>
        )}
      </div>
    </div>
  );
}
