import type { ReactNode } from 'react';

export default function Chat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure aria-label={label} className="not-prose veiled-chat my-6 flex flex-col gap-4 overflow-hidden rounded-lg border py-4 text-[15px] leading-[1.375rem]">
      {children}
    </figure>
  );
}
