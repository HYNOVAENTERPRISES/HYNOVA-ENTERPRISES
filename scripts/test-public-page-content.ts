import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const home = read('src/components/HomeView.tsx');
const solutions = read('src/components/SolutionsView.tsx');
const how = read('src/components/HowItWorksView.tsx');
const about = read('src/components/AboutView.tsx');
const navbar = read('src/components/Navbar.tsx');
const app = read('src/App.tsx');

const required: Array<[string, string, string]> = [
  ['Home headline', home, 'Your Property. Trusted Technicians. One Reliable Connection.'],
  ['Solutions headline', solutions, 'Technical Solutions for Every Property.'],
  ['About headline', about, 'Making Reliable Technical Services Easier to Access.'],
  ['Home CTA', home, 'GET A QUOTE'],
  ['Home secondary CTA', home, 'EXPLORE OUR SOLUTIONS'],
  ['Home category', home, 'HYNOVA HOME'],
  ['Business category', home, 'HYNOVA BUSINESS'],
  ['Diaspora property section', solutions, 'Manage Your Property from Anywhere.'],
  ['Get a Quote navigation', navbar, "{ label: 'Get a Quote', view: 'ai-recommendation' }"],
  ['Guided enquiry route retained', app, "{currentView === 'ai-recommendation' && (\n          <GuidedDiscovery initialCounty={selectedCounty} />"],
];
for (const [name, source, value] of required) {
  if (!source.includes(value)) throw new Error('Missing approved public-page content: ' + name);
}
for (const [name, value] of [
  ['How it works first step', 'Tell Us What You Need.'],
  ['How it works second step', 'Receive Your Quote.'],
  ['How it works third step', 'Confirm Your Booking.'],
  ['How it works fourth step', 'Get It Done.'],
]) if (!how.includes(value)) throw new Error('Missing customer journey step: ' + name);

if (/12[- ]Step Customer Journey|12 Operational Milestones|Step \\$\\{s\\.step\\} of 12/.test(how)) {
  throw new Error('The old 12-step operational journey is still present.');
}
if (how.includes('technician_payout') || how.includes('platform_fee') || how.includes('approvedHours')) {
  throw new Error('Internal compensation or operational data is exposed on How It Works.');
}
if (!navbar.includes("{ label: 'Solutions', view: 'solutions' }") ||
    !navbar.includes("{ label: 'How It Works', view: 'how-it-works' }") ||
    !navbar.includes("{ label: 'About', view: 'about' }") ||
    !navbar.includes("{ label: 'Join HYNOVA', view: 'technician-apply' }")) {
  throw new Error('Required public navigation link is missing.');
}
console.log('Approved HYNOVA public-page content and navigation regression checks passed.');
