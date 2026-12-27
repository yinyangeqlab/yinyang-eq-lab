const sectionNames: Record<string, string> = {
  'target-lab-trials': 'Listening results',
  'target-lab-measurements': 'Measurements',
  'target-lab-private-targets': 'Private targets',
  'target-lab-library-eqs-v1': 'Saved EQs',
  'target-lab-music-shortlist-v1': 'Music shortlist',
  'target-lab-browser-reviews': 'Listening reviews',
  'target-lab-show-curves': 'Curve display',
  'target-lab-synced-preferences-v1': 'Site preferences',
  'target-lab-personal-shootouts-v1': 'Personal tournaments',
  'target-lab-personal-playback-v1': 'Personal playback settings',
  'target-lab-personal-music-tokens-v1': 'Saved music details',
  'personal-tuning-v1': 'Advanced Tuning',
  'preference-tuning-axis-v1': 'Advanced Tuning',
};
export function savedSectionName(key: string): string {
  return sectionNames[key] ?? key.replace(/^target-lab-/, '').replace(/-v\d+$/, '').replaceAll('-', ' ');
}
// One set of choices, not a list of things a person saved.
const settings = new Set(['target-lab-show-curves', 'target-lab-synced-preferences-v1', 'target-lab-personal-playback-v1', 'personal-tuning-v1', 'preference-tuning-axis-v1']);
const plain = (value: unknown) => typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
/** The name a person gave an entry, if it has one. */
function entryLabel(row: unknown) {
  if (!row || typeof row !== 'object') return plain(row);
  const item = row as Record<string, unknown>;
  return [item.name, item.title, item.device, item.targetName].map(plain).find(label => label.trim()) ?? '';
}
/** A song is saved under its address, which ends in its file name. */
function keyLabel(key: string) {
  const file = key.split(/[?#]/)[0].split('/').filter(Boolean).at(-1) ?? key;
  try { return decodeURIComponent(file); } catch { return file; }
}
export function savedSectionSummary(raw: string | undefined, section = ''): { description: string; entries: string[] } {
  if (raw === undefined) return { description: 'No copy in this location.', entries: [] };
  try {
    const value: unknown = JSON.parse(raw);
    if (settings.has(section)) return { description: 'Settings for this section.', entries: [] };
    const labels = Array.isArray(value) ? value.map((row, index) => entryLabel(row) || `Saved entry ${index + 1}`)
      : value && typeof value === 'object' ? Object.entries(value).map(([key, row]) => [keyLabel(key), entryLabel(row)].filter(Boolean).join(': '))
        : [plain(value) || 'Saved value'];
    return {
      description: `${labels.length} ${labels.length === 1 ? 'entry' : 'entries'} in this section. ${labels.length > 8 ? 'First 8 shown.' : ''}`,
      entries: labels.slice(0, 8).map(label => label.slice(0, 160)),
    };
  } catch { return { description: 'Saved value could not be summarized. Review technical details before deciding.', entries: [] }; }
}
