"use client";
import { useRef, useState } from 'react';
import { moveMissingRowsLocked } from '@/lib/account-sync-cache.mjs';
import { missingRows, settleMissingRows, type MissingRow } from '@/lib/account-sync.mjs';

const SHOWN = 10;
/** Runs while the page renders, so blocked storage must not throw here. */
export function waitingResults(): MissingRow[] {
  try { return missingRows(localStorage); } catch { return []; }
}
export const missingTitle = (count: number) => count === 1 ? '1 result is missing from the server' : `${count} results are missing from the server`;
function resultName(row: MissingRow) {
  const pair = Array.isArray(row.pairNames) ? row.pairNames.join(' or ') : '', date = row.createdAt ? new Date(row.createdAt).toLocaleString() : '';
  return [pair, date].filter(Boolean).join(', ') || 'Saved result';
}

/** Results that this browser shared and the server no longer has. Only the listener knows whether they were deleted on purpose. */
export default function MissingResults({ rows, onSettled }: { rows: MissingRow[]; onSettled: () => void }) {
  const [answer, setAnswer] = useState(''), [problem, setProblem] = useState('');
  const said = useRef<HTMLParagraphElement>(null);
  const one = rows.length === 1;
  function settle(keep: boolean) {
    setProblem('');
    try { settleMissingRows(localStorage, rows.map(row => row.id), keep); }
    catch { setProblem('Your answer could not be saved. Nothing was removed. Free some browser storage, then try again.'); onSettled(); return; }
    setAnswer(`${one ? '1 result' : `${rows.length} results`} ${keep ? 'kept as private.' : 'removed from this browser.'}`);
    onSettled();
    // The buttons are gone now, so the keyboard continues at the answer.
    requestAnimationFrame(() => said.current?.focus());
    // The answer is saved. If kept results cannot return to the list yet, the next check does it, or says that space is missing.
    void moveMissingRowsLocked(localStorage).catch(() => {}).then(() => {
      window.dispatchEvent(new Event('yinyang-data-changed'));
      window.dispatchEvent(new Event('yinyang-sync-check-now'));
    });
  }
  if (!rows.length) return answer ? <p ref={said} tabIndex={-1} role="status" className="sync-missing">{answer}</p> : null;
  return <div role="group" className="sync-missing" aria-labelledby="sync-missing-title">
    <h3 id="sync-missing-title">{missingTitle(rows.length)}</h3>
    <p>This browser still has {one ? 'it. It' : 'them. They'} may have been deleted on another device. Remove {one ? 'it' : 'them'} here too, or keep {one ? 'it as a private result' : 'them as private results'}?</p>
    <ul>
      {rows.slice(0, SHOWN).map(row => <li key={row.id}>{resultName(row)}</li>)}
      {rows.length > SHOWN && <li>and {rows.length - SHOWN} more</li>}
    </ul>
    <p>Private results count only for you and sync to your own devices. Removing also deletes your notes on {one ? 'it' : 'them'} and can’t be undone.</p>
    {problem && <p role="alert">{problem}</p>}
    <div className="sync-current-actions">
      <button type="button" onClick={() => settle(true)}>Keep as private</button>
      <button type="button" onClick={() => settle(false)}>Remove from this browser</button>
    </div>
  </div>;
}
