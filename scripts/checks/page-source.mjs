// Three screens keep their behaviour in a hook and their markup in a view file. Checks that read one of those
// screens as text get both files, hook first, so they see the same code they saw when it was one file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const split = {
  'site/components/music-panel.tsx': 'site/components/use-music-engine.tsx',
  'site/app/shootout/page.tsx': 'site/components/use-blind-open-session.tsx',
  'site/app/shootout/personal/page.tsx': 'site/components/use-personal-session.tsx',
};

// The two old test pages are now routes that redirect; their markup moved to a view file beside them.
const views = {
  'site/app/shootout/page.tsx': 'site/app/shootout/shootout-view.tsx',
  'site/app/shootout/personal/page.tsx': 'site/app/shootout/personal/personal-view.tsx',
};

/** Source text of `path` (repository-relative string, absolute path or file URL), with its hook file in front when it has one. */
export function pageSource(path) {
  const absolute = path instanceof URL ? fileURLToPath(path) : String(path);
  const view = Object.keys(split).find(name => absolute === name || absolute.endsWith('/' + name));
  const text = view && views[view] ? readFileSync(new URL(views[view], root), 'utf8') : readFileSync(path instanceof URL ? path : absolute, 'utf8');
  return view ? readFileSync(new URL(split[view], root), 'utf8') + '\n' + text : text;
}
