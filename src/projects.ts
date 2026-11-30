export interface Project {
  slug: string;
  name: string;
  href: string;
}

// Order is the 2x2 grid order: row 1 OctoBot, EqUpdater; row 2 EqVoice, EqAzeroth: Reimagined.
export const projects: Project[] = [
  {slug: 'octobot', name: 'OctoBot', href: '/octobot/'},
  {slug: 'equpdater', name: 'EqUpdater', href: '/equpdater/'},
  {slug: 'eqvoice', name: 'EqVoice', href: '/eqvoice/'},
  {slug: 'eqazeroth', name: 'EqAzeroth: Reimagined', href: '/eqazeroth/'}
];

/** Projects that get a placeholder page; OctoBot is the real application copied in at build time. */
export const placeholders = projects.filter(p => p.slug !== 'octobot');
