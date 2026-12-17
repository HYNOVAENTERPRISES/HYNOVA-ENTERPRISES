import { readdirSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';

const root = process.cwd();
const forbidden = ['HY','TECH'].join('');
const extensions = new Set(['.ts','.tsx','.js','.jsx','.sql','.md','.json','.yml','.yaml','.html','.css','.txt']);
const ignored = new Set(['node_modules','.git','dist','coverage']);
const matches: string[] = [];
function walk(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (extensions.has(extname(entry.name).toLowerCase())) {
      const content = readFileSync(full, 'utf8');
      if (new RegExp(forbidden, 'i').test(content)) matches.push(full.slice(root.length + 1));
    }
  }
}
walk(root);
if (matches.length) throw new Error('Legacy technician branding remains in repository: ' + matches.join(', '));

const application = readFileSync(join(root,'src/components/TechnicianApplication.tsx'),'utf8');
const navigation = readFileSync(join(root,'src/components/Navbar.tsx'),'utf8');
const api = readFileSync(join(root,'functions/api/[[path]].ts'),'utf8');
const pricing = readFileSync(join(root,'src/components/TechnicianPricingCalculator.tsx'),'utf8');
for (const [name, ok] of [
  ['HYNOVA Technician Application heading', application.includes('HYNOVA Technician Application')],
  ['HYNOVA Technician Network label', application.includes('HYNOVA Technician Network')],
  ['Join HYNOVA navigation', navigation.includes('Join HYNOVA')],
  ['HYNOVA Technician application reference prefix', api.includes('HYN-TECH-')],
  ['HYNOVA Associate label', pricing.includes('HYNOVA Associate')],
  ['HYNOVA Professional label', pricing.includes('HYNOVA Professional')],
  ['HYNOVA Specialist label', pricing.includes('HYNOVA Specialist')],
] as const) if (!ok) throw new Error('Missing branding requirement: ' + name);
console.log('HYNOVA technician branding checks passed; no legacy terminology remains in repository text files.');
