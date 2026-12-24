import { createMDX } from 'fumadocs-mdx/next';
import type { NextConfig } from 'next';
import { basePath } from './lib/site';

const config: NextConfig = {
  output: 'export',
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: { root: import.meta.dirname },
};

export default createMDX()(config);
