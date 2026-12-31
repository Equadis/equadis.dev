export interface Project {
  slug: string;
  name: string;
  href: string;
  /** Its own logo, or one of the line icons in /themes.css. */
  logo?: string;
  glyph?: string;
}

// Order is the 2x2 grid order: row 1 OctoBot, EqUpdater; row 2 EqVoice, EqAzeroth: Reimagined.
export const projects: Project[] = [
  {slug: 'octobot', name: 'OctoBot', href: '/octobot/', logo: '/assets/octobot.png'},
  {slug: 'equpdater', name: 'EqUpdater', href: '/equpdater/', logo: '/assets/equpdater.png'},
  {slug: 'eqvoice', name: 'EqVoice', href: '/eqvoice/', glyph: 'sound'},
  {slug: 'eqazeroth', name: 'EqAzeroth: Reimagined', href: '/eqazeroth/', glyph: 'globe'}
];

/** Projects that get a placeholder page; OctoBot is the real application copied in at build time. */
export const placeholders = projects.filter(p => p.slug !== 'octobot');
