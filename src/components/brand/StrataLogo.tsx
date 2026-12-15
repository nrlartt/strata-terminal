import React from 'react';

export function StrataLogo() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M12 2.5L21 7L12 11.5L3 7L12 2.5Z"
          stroke="#4C8DFF"
          strokeWidth="1.5"
          fill="rgba(76, 141, 255, 0.14)"
        />
        <path
          d="M3 12L12 16.5L21 12"
          stroke="#00D182"
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        <path
          d="M3 17L12 21.5L21 17"
          stroke="#F0B429"
          strokeWidth="1.5"
          strokeLinecap="square"
        />
      </svg>
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-[13px] font-semibold tracking-[0.22em] text-slate-100">
          STRATA
        </span>
        <span className="hidden font-mono text-[10px] tracking-[0.14em] text-slate-500 2xl:inline">
          TAIL RISK &amp; EXECUTION
        </span>
      </div>
    </div>
  );
}
