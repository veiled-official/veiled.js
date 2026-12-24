import { Eye } from 'lucide-react';

export default function PrivateFooter() {
  return (
    <p className="veiled-muted mt-1.5 flex items-center gap-1.5 text-xs">
      <Eye aria-hidden="true" className="size-4" />
      <span>Only you can see this</span>
      <span aria-hidden="true">•</span>
      <span className="text-sky-400">Dismiss message</span>
    </p>
  );
}
