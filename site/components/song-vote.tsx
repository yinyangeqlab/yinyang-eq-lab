"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useSongVotes } from "@/components/use-song-votes";

const NOTE_MS = 6000;
/** Thumbs up and down for one library song. The votes load when it first appears. */
export default function SongVoteButtons({ url }: { url: string }) {
  const { dialog, message, mine, rate, ready, saving } = useSongVotes();
  const [seen, setSeen] = useState<ReactNode>("");
  useEffect(() => { const timer = setTimeout(() => setSeen(message), message ? NOTE_MS : 0); return () => clearTimeout(timer); }, [message]);
  const vote = (choice: "keep" | "pass") => { if (!saving) void rate(url, choice); };
  return <>
    <button type="button" className="song-button" aria-label="Upvote" title="I like this song" aria-pressed={mine[url] === "keep"} disabled={!ready} aria-disabled={!!saving || undefined} onClick={() => vote("keep")}><ThumbsUp aria-hidden="true"/></button>
    <button type="button" className="song-button" aria-label="Downvote" title="Skip this song in Next and Random" aria-pressed={mine[url] === "pass"} disabled={!ready} aria-disabled={!!saving || undefined} onClick={() => vote("pass")}><ThumbsDown aria-hidden="true"/></button>
    <span className="song-vote-note" role="status" data-shown={!!message && message !== seen || undefined}>{message}</span>
    {dialog}
  </>;
}
