'use client';

import { RootProvider } from 'fumadocs-ui/provider/next';
import type { ReactNode } from 'react';
import SearchBox from './SearchBox';

export default function Provider({ children }: { children: ReactNode }) {
  return (
    <RootProvider search={{ SearchDialog: SearchBox }} theme={{ defaultTheme: 'dark' }}>
      {children}
    </RootProvider>
  );
}
