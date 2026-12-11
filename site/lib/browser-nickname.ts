// Older submissions have a browser ID but no account link, so the owner research page could not name
// them. When every account-linked submission from a browser belongs to one account, that account's
// nickname is shown on the browser's unlinked submissions too. Display only: nothing is written, and
// the submission's own account link stays empty.
export type BrowserAccountLink = { browserId: string | null | undefined; accountId: string | null | undefined };

/** Browser IDs whose linked submissions all belong to a single account. */
export function singleAccountBrowsers(links: Iterable<BrowserAccountLink>): Map<string, string> {
  const seen = new Map<string, string | null>();
  for (const { browserId, accountId } of links) {
    if (!browserId || !accountId) continue;
    const current = seen.get(browserId);
    seen.set(browserId, current === undefined || current === accountId ? accountId : null);
  }
  return new Map([...seen].filter((entry): entry is [string, string] => entry[1] !== null));
}
