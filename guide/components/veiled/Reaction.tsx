export default function Reaction({ emoji, count = 1 }: { emoji: string; count?: number }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#6366f1]/60 bg-[#6366f1]/15 px-2 text-sm">
      <span>{emoji}</span>
      <span className="text-xs font-medium">{count}</span>
    </span>
  );
}
