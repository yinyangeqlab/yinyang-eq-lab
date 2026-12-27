/** A lost connection is a TypeError and an answer cut short a SyntaxError. Their own words, such as "Failed to fetch",
 *  help nobody. */
function words(cause: unknown, fallback: string, advice: string) {
  const { name, message } = (cause ?? {}) as Partial<Error>;
  return name === "TypeError" || name === "SyntaxError" ? `The site could not be reached. Check your connection${advice}` : message || fallback;
}
/** For a request that only reads. */
export const loadError = (cause: unknown, fallback: string) => words(cause, fallback, " and try again.");
/** For a request that changes something. The answer can be lost after the change was saved, so this names what to check first. */
export const saveError = (cause: unknown, fallback: string, check = "your choices") => words(cause, fallback, `, then check ${check} before trying again.`);
