import type { LayoutTab } from 'fumadocs-ui/layouts/shared';
import { Book, LibraryBig } from 'lucide-react';
import { apiUrl } from './site';
import { source } from './source';

const ICON = 'size-full text-fd-primary';

export const tabs: LayoutTab[] = [
  {
    title: 'veiled.js',
    description: 'The veiled.js guide',
    url: '/',
    icon: <Book className={ICON} />,
    urls: new Set(source.getPages().map((page) => page.url)),
  },
  {
    title: 'API reference',
    description: 'Every class, method and type',
    url: apiUrl,
    icon: <LibraryBig className={ICON} />,
    props: { target: '_blank', rel: 'noreferrer' },
  },
];
