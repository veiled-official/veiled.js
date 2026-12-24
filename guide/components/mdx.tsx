import { Step, Steps } from 'fumadocs-ui/components/steps';
import { Tab, Tabs } from 'fumadocs-ui/components/tabs';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';
import RepositoryCard from './RepositoryCard';
import * as veiled from './veiled';

export const mdxComponents: MDXComponents = { ...defaultMdxComponents, Step, Steps, Tab, Tabs, RepositoryCard, ...veiled };
