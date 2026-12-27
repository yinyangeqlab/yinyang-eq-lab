"use client";
// The four comparisons side by side, for someone deciding which one to start. /listen shows it when the address names no
// test; the Compare tab opens it until the listener has used one, and again from inside a comparison.
import "@/components/kit/theme.css";
import "@/components/first-listen/tool-motion.css";
import "./listen-chooser.css";
import ToolIllustration, { type ListeningTool } from "@/components/first-listen/tool-illustration";
import { listenHref, LISTEN_MODES, type ListenMode } from "@/lib/site-nav";

const cards: Record<ListenMode, { title: string; art: ListeningTool; pick: string }> = {
  personal: { title: "Personal", art: "ranking", pick: "You want a ranking for your own ears." },
  blind: { title: "Blind", art: "contribute", pick: "You want to judge by sound alone and help rank the targets." },
  open: { title: "Open", art: "comparison", pick: "You already know which targets you want to hear." },
  compare: { title: "A/B EQs", art: "tuning", pick: "You have EQ presets of your own to compare." },
};

/** Plays a card's drawing again once it has come to rest. Its parts start together, so they stay in step. */
function replay({ currentTarget }: { currentTarget: HTMLElement }) {
  const moves = currentTarget.getAnimations({ subtree: true }).filter(move => move instanceof CSSAnimation);
  if (moves.every(move => move.playState === "finished")) for (const move of moves) move.play();
}

export default function ListenChooser() {
  return <main className="yy-modes">
    <header>
      <h1 id="welcome-modes-title">Choose a Comparison</h1>
      <p>Each one plays the same song through two sounds, A and B. They differ in what you compare and whether you see the names.</p>
    </header>
    <ul>
      {LISTEN_MODES.map(({ id, about }) => { const { title, art, pick } = cards[id]; return <li key={id}>
        {/* A plain link: each test loads fresh, as the switch above the player does. */}
        <a className="yy-mode" href={listenHref(id)} onPointerEnter={replay} onFocus={replay} aria-labelledby={`mode-${id}`} aria-describedby={`mode-${id}-about mode-${id}-pick`}>
          <span className="yy-mode-art"><ToolIllustration tool={art}/></span>
          <span className="yy-mode-copy">
            <strong id={`mode-${id}`}>{title}</strong>
            <span id={`mode-${id}-about`}>{about}</span>
            <small id={`mode-${id}-pick`}><b>Pick this if</b> {pick.charAt(0).toLowerCase() + pick.slice(1)}</small>
          </span>
        </a>
      </li>; })}
    </ul>
  </main>;
}
