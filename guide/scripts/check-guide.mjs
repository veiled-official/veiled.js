import { spawnSync } from 'node:child_process';
import { globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const guide = resolve(import.meta.dirname, '..');
const docs = join(guide, 'content/docs');
const output = join(guide, '.code-check');
const library = readFileSync(join(guide, '../src/index.ts'), 'utf8');
const readText = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

const VALUES = {
  client: 'V.Client<true>',
  interaction: "V.ChatInputCommandInteraction & { room: V.Room }",
  room: 'V.Room',
  lane: 'V.Lane',
  forum: 'V.Lane',
  thread: 'V.Thread',
  member: 'V.Member',
  message: 'V.Message',
  dm: 'V.DmLane',
  reply: 'V.InteractionReply',
  row: 'V.ActionRowBuilder',
  form: 'V.ModalBuilder',
  embed: 'V.EmbedBuilder',
  ping: 'V.SlashCommandBuilder',
  confirm: 'V.ButtonBuilder',
  cancel: 'V.ButtonBuilder',
  alerts: 'V.WebhookClient',
  buildReport: '() => Promise<string>',
  roomId: 'string',
  laneId: 'string',
  userId: 'string',
  roleId: 'string',
  messageId: 'string',
  commands: 'V.SlashCommandBuilder[]',
  text: 'string',
};

const mentions = (code, name) => new RegExp(`(?<![.\\w'/-])${name}\\b(?!:)`).test(code);
const declares = (code, name) => new RegExp(`(?:const|function) ${name}\\b|(?:const|import(?: \\* as)?) \\{?[^}=;\\n]*\\b${name}\\b[^=;\\n]*(?:=| from )`).test(code);

function header(code) {
  const values = Object.entries(VALUES)
    .filter(([name]) => mentions(code, name) && !declares(code, name))
    .map(([name, type]) => `declare const ${name}: ${type};`);
  if (code.includes("from '@veiled-org/js'")) return `import type * as V from '@veiled-org/js';\n${values.join('\n')}\nexport {};\n`;
  const exported = [...library.matchAll(/\b[A-Z]\w+\b/g)].map(([name]) => name);
  const imports = [...new Set(exported)].filter((name) => mentions(code, name));
  return `import type * as V from '@veiled-org/js';\nimport { ${imports.join(', ')} } from '@veiled-org/js';\n${values.join('\n')}\nexport {};\n`;
}

function writeBlocks(page) {
  const blocks = [...readText(join(docs, page)).matchAll(/```js(?: title="([^"]+)")?\n([\s\S]*?)```/g)];
  let count = 0;
  for (const [, title, code] of blocks) {
    if (title === 'discord.js') continue;
    count += 1;
    const file = join(output, page.replace('.mdx', ''), (title ?? `block-${count}.js`).replace(/\.js$/, '.ts'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, header(code) + code);
  }
  return count;
}

function brokenLinks(pages) {
  const urls = new Set(pages.map((page) => `/${page.replace(/\\/g, '/').replace(/(?:\/|^)?index\.mdx$|\.mdx$/, '')}`));
  return pages.flatMap((page) =>
    [...readText(join(docs, page)).matchAll(/\]\((\/[^)#]*)/g)].filter(([, url]) => !urls.has(url)).map(([, url]) => `${page}: ${url}`),
  );
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
const pages = globSync('**/*.mdx', { cwd: docs });
const count = pages.reduce((total, page) => total + writeBlocks(page), 0);
writeFileSync(
  join(output, 'tsconfig.json'),
  JSON.stringify({
    extends: '../../tsconfig.json',
    compilerOptions: {
      noImplicitAny: false,
      noUnusedLocals: false,
      noUnusedParameters: false,
      verbatimModuleSyntax: false,
      noUncheckedIndexedAccess: false,
      typeRoots: ['../../node_modules/@types'],
      paths: { '@veiled-org/js': ['../../src/index.ts'] },
    },
    include: ['**/*.ts'],
  }),
);

const links = brokenLinks(pages);
for (const link of links) console.error(`Broken link in ${link}`);
const { status } = spawnSync(process.execPath, [join(guide, '../node_modules/typescript/bin/tsc'), '-p', output], { stdio: 'inherit' });
console.log(`Checked ${count} code blocks on ${pages.length} pages.`);
process.exitCode = links.length > 0 || status !== 0 ? 1 : 0;
