type Command = { name: string; description: string };

export default function CommandList({ typed, commands }: { typed: string; commands: Command[] }) {
  return (
    <div className="flex flex-col gap-2 px-4">
      <ul className="veiled-panel list-none rounded-xl border p-1.5 text-sm">
        {commands.map((command, index) => (
          <li key={command.name} className={`flex items-center justify-between gap-4 rounded-lg px-3 py-2 ${index === 0 ? 'bg-white/[0.07]' : ''}`}>
            <span>
              <span className="block font-medium">{command.name}</span>
              <span className="veiled-muted block text-xs">{command.description}</span>
            </span>
            <span className="veiled-muted text-xs">Helper</span>
          </li>
        ))}
      </ul>
      <span className="veiled-field rounded-xl border px-4 py-2.5 text-sm">{typed}</span>
    </div>
  );
}
