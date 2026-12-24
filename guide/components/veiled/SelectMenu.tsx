import { ChevronDown } from 'lucide-react';

type Choice = { label: string; description?: string };

export default function SelectMenu({ placeholder, choices = [] }: { placeholder: string; choices?: Choice[] }) {
  return (
    <div className="flex w-full max-w-sm flex-col gap-1">
      <span className="veiled-field flex h-10 items-center justify-between rounded-lg border px-3 text-sm">
        <span className="veiled-muted">{placeholder}</span>
        <ChevronDown aria-hidden="true" className="veiled-muted size-4" />
      </span>
      {choices.length > 0 && (
        <ul className="veiled-field list-none rounded-lg border p-1 text-sm">
          {choices.map((choice, index) => (
            <li key={choice.label} className={`rounded-md px-2.5 py-1.5 ${index === 0 ? 'bg-white/[0.07]' : ''}`}>
              <span className="block font-medium">{choice.label}</span>
              {choice.description && <span className="veiled-muted block text-xs">{choice.description}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
