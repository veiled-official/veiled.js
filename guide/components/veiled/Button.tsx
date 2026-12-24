import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';

const NEUTRAL = 'bg-[var(--veiled-sunken)] text-[var(--veiled-text)]';
const STYLES = {
  primary: 'bg-[#6366f1] text-white',
  secondary: NEUTRAL,
  success: 'bg-emerald-600 text-white',
  danger: 'bg-rose-600 text-white',
  link: NEUTRAL,
};

type Props = { variant?: keyof typeof STYLES; disabled?: boolean; loading?: boolean; children: ReactNode };

export default function Button({ variant = 'primary', disabled = false, loading = false, children }: Props) {
  return (
    <span className={`relative inline-flex h-8 items-center gap-1.5 rounded-lg px-4 text-sm font-medium leading-none ${STYLES[variant]} ${disabled ? 'opacity-50' : ''}`}>
      <span className={loading ? 'opacity-0' : ''}>{children}</span>
      {loading && <LoadingDots />}
      {variant === 'link' && <ExternalLink aria-hidden="true" className="size-3.5" />}
    </span>
  );
}

function LoadingDots() {
  return (
    <span aria-label="Loading" role="img" className="absolute inset-0 flex items-center justify-center gap-1">
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="size-1.5 rounded-full bg-current motion-safe:animate-pulse" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </span>
  );
}
