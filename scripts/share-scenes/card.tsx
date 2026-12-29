import type { Point } from "../../site/lib/curves";

export type Fixture = { name: string; targetName: string; points: Point[]; target: Point[] };
/** The homepage song: its outline, and what the player's analyser reads from it 30 times a second. */
export type Song = { seconds: number; peaks: number[]; spectrum: number[][] };
declare global { interface Window { shareFixtures: Fixture[]; shareSong: Song; drawShareCard: (slug: string, phase: number) => void; shareError: number } }

export const ease = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x ** 3 * (x * (6 * x - 15) + 10); };

export function Card({ title, facts, value, children, kind }: { title: string; facts: string; value?: React.ReactNode; children?: React.ReactNode; kind: string }) {
  return <main className={`card card-${kind} alpha-app`} id="tuning-page">
    <header><img src="/brand-mark.svg" alt=""/><div><h1>{title}</h1><p>{facts}</p></div>{value}</header>
    {children}
  </main>;
}
