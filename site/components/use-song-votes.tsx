"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConsentPrompt } from "@/components/use-consent-prompt";
import { adminMusicChoices, saveAdminMusicChoice } from "@/lib/admin-test-store";
import { ownSongVotes, rememberSongVotes, SONG_VOTES_CHANGED, type MusicChoice, type MusicCounts } from "@/lib/music-preferences";
import { sharingDeclined } from "@/lib/sharing-choice";

export type SongVotes = { testOnly?: boolean; byTrack?: MusicCounts; signedIn?: boolean; totals?: { keep: number; pass: number }; mine?: Record<string, MusicChoice>; error?: string };
type Votes = Record<string, MusicChoice>;
export type SongVoting = ReturnType<typeof useSongVotes>;

/** Everyone's song votes and the listener's own, with one way to vote for every page. A vote counts in the community
 *  ranking when the listener shares; otherwise it is kept in this browser and still steers their own Random. */
export function useSongVotes(enabled = true) {
  const consent = useConsentPrompt("Your rating works either way. Shared ratings also count in the community ranking.");
  const [data, setData] = useState<SongVotes | null>(null), [mine, setMine] = useState<Votes>({});
  const [failed, setFailed] = useState(false), [ready, setReady] = useState(!enabled);
  const [saving, setSaving] = useState<string | null>(null), [message, setMessage] = useState("");
  const version = useRef(0);
  const apply = useCallback((result: SongVotes) => {
    setData(result);
    setMine(result.testOnly ? adminMusicChoices() : ownSongVotes(result.mine, result.signedIn === true && !sharingDeclined()));
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const requests = version;
    const load = async () => {
      const current = ++requests.current;
      try {
        const response = await fetch("/api/music-votes", { cache: "no-store" });
        const result = response.ok ? await response.json() as SongVotes : null;
        if (current !== requests.current) return;
        setFailed(!result?.byTrack);
        if (result?.byTrack) apply(result); else setMine(ownSongVotes({}, false));
      } catch { if (current === requests.current) { setFailed(true); setMine(ownSongVotes({}, false)); } }
      if (current === requests.current) setReady(true);
    };
    const reload = () => void load();
    reload();
    for (const event of [SONG_VOTES_CHANGED, "yinyang-data-changed"]) window.addEventListener(event, reload);
    return () => { requests.current++; for (const event of [SONG_VOTES_CHANGED, "yinyang-data-changed"]) window.removeEventListener(event, reload); };
  }, [enabled, apply]);

  const keepHere = useCallback((url: string, choice: MusicChoice | null) => {
    const next = ownSongVotes(data?.mine, false);
    if (choice) next[url] = choice; else delete next[url];
    if (!rememberSongVotes(next)) throw Error("This browser could not save the rating.");
    setMine(next);
  }, [data?.mine]);
  /** Saves one vote where the listener's answer puts it. Throws when it was not saved. */
  const save = useCallback(async (url: string, choice: MusicChoice | null, shared: boolean) => {
    if (data?.testOnly) { setMine(saveAdminMusicChoice(url, choice)); return; }
    if (!shared) { keepHere(url, choice); return; }
    const current = ++version.current;
    const response = await fetch("/api/music-votes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trackUrl: url, choice }), cache: "no-store" });
    const result = await response.json() as SongVotes;
    if (!response.ok) throw Error(result.error || "Could not save your rating.");
    rememberSongVotes(result.mine ?? {});
    if (current === version.current) apply(result);
  }, [data?.testOnly, keepHere, apply]);
  /** Pressing the chosen thumb again takes the vote back. */
  const rate = useCallback(async (url: string, choice: MusicChoice) => {
    const next = mine[url] === choice ? null : choice;
    const run = async (shared: boolean) => {
      setSaving(url); setMessage("");
      try {
        await save(url, next, shared);
        window.dispatchEvent(new Event(SONG_VOTES_CHANGED));
        setMessage(data?.testOnly ? "Private test rating saved in this browser." : !next ? "Rating removed."
          : shared ? "Rated. It counts in the community ranking." : "Rated. Saved for you only.");
      } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save your rating."); }
      finally { setSaving(null); }
    };
    if (data?.testOnly || !data?.signedIn) return run(false);
    await consent.ask(shared => void run(shared));
  }, [mine, data, save, consent]);
  return { ask: consent.ask, byTrack: data?.byTrack, dialog: consent.dialog, failed, message, mine, rate, ready, save, saving, setMessage, signedIn: data?.signedIn === true, testOnly: data?.testOnly === true, totals: data?.totals };
}
