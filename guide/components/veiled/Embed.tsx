import type { ReactNode } from 'react';

type Field = { name: string; value: string };
type Props = { color?: string; author?: string; title?: string; footer?: string; fields?: Field[]; children?: ReactNode };

export default function Embed({ color = '#6366f1', author, title, footer, fields = [], children }: Props) {
  return (
    <div className="veiled-panel flex max-w-md flex-col gap-2 rounded-xl border-l-4 px-4 py-3 text-sm" style={{ borderLeftColor: color }}>
      {author && <span className="text-xs font-medium">{author}</span>}
      {title && <span className="text-base font-semibold">{title}</span>}
      {children && <div className="flex flex-col gap-2 opacity-90">{children}</div>}
      {fields.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          {fields.map((field) => (
            <div key={field.name}>
              <dt className="font-semibold">{field.name}</dt>
              <dd className="opacity-80">{field.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {footer && <span className="veiled-muted text-xs">{footer}</span>}
    </div>
  );
}
