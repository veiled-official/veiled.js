import { X } from 'lucide-react';
import Button from './Button';

type Field = { label: string; hint?: string; placeholder?: string; long?: boolean; optional?: boolean };

export default function Form({ title, fields }: { title: string; fields: Field[] }) {
  return (
    <div className="veiled-panel mx-auto flex w-[calc(100%-2rem)] max-w-md flex-col gap-4 rounded-xl border p-5 text-sm">
      <p className="flex items-center justify-between text-lg font-semibold">
        {title}
        <X aria-hidden="true" className="veiled-muted size-5" />
      </p>
      {fields.map((field) => (
        <div key={field.label} className="flex flex-col gap-1.5">
          <span className="font-medium">
            {field.label}
            {!field.optional && <span className="text-rose-400"> *</span>}
          </span>
          {field.hint && <span className="veiled-muted text-xs">{field.hint}</span>}
          <span className={`veiled-field veiled-muted rounded-lg border px-3 py-2.5 ${field.long ? 'h-24' : 'h-10'}`}>{field.placeholder}</span>
        </div>
      ))}
      <div className="flex justify-end gap-2">
        <Button variant="secondary">Cancel</Button>
        <Button>Submit</Button>
      </div>
    </div>
  );
}
