import { basePath } from '@/lib/site';

const PERSON_COLORS: Record<string, string> = { Mara: '#0d9488', Theo: '#b45309' };

export default function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  const size = small ? 'size-4 text-[9px]' : 'size-10 text-base';
  const color = PERSON_COLORS[name];
  if (color) {
    return (
      <span aria-hidden="true" className={`${size} inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white`} style={{ backgroundColor: color }}>
        {name[0]}
      </span>
    );
  }
  return <img src={`${basePath}/icon.png`} alt="" className={`${size} shrink-0 rounded-full`} />;
}
