/** Restore a removed comparison control without moving the listener's viewport. False while it is hidden or missing. */
export function focusComparisonPlayback(root: Pick<ParentNode, "querySelector">, options: FocusOptions = { preventScroll: true }): boolean {
  const control = root.querySelector<HTMLButtonElement>('.listening-band .strip-play:not(:disabled), .listening-band .deck-play:not(:disabled), [data-player-region] [data-player-toggle]:not(:disabled)');
  if (!control) return false;
  control.focus(options);
  return control.ownerDocument.activeElement === control;
}
