"use client";

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { mountSample } from '@/components/first-listen/audio';
import { liveLevels } from '@/components/first-listen/live-levels';
import { sampleCredit, sampleWaveform } from '@/components/first-listen/sample-waveform';
import ToolIllustration from '@/components/first-listen/tool-illustration';
import '@/components/play-button.css';
import '@/components/first-listen/home.css';
import '@/components/first-listen/tool-motion.css';
import { Pause, Play, Sparkles } from 'lucide-react';
import WelcomeLandscape from '@/components/welcome-landscape';
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from '@/lib/display-preferences';
import '@/app/welcome.css';

// Each listening tool: its card (title, one line, action) and the full description beside it.
// Facts come from the tools' own pages, guides and data-choice copy; keep them in step.
const destinations = [
  {
    id: "ranking", title: "Personal EQ ranking", description: "Pick your favorite sound in each matchup.",
    action: "Set up a personal tournament", href: "/shootout/personal", lead: true,
    summary: "Hear two hidden settings at a time and pick the one you prefer. The tournament adapts as you go and rechecks your favorites on different songs.",
    points: [
      "10, 20 or 40 comparisons. Pause whenever you like.",
      "See your winner and full standings, then turn it into EQ settings.",
      "Picks stay in this browser unless you turn on sharing or Sync.",
    ],
    idea: "There’s no single best target for everyone, so your ears decide, not the label on the curve.",
  },
  {
    id: "tuning", title: "Personal EQ tuning", description: "Adjust bass, mids and treble as you listen.",
    action: "Start tuning", href: "/preference-tuning", lead: true,
    summary: "Start from a target or a saved EQ and move bass, mids and treble while the music plays, or drag the curve itself.",
    points: [
      "Switch between your tuning and the starting sound to hear what changed.",
      "Match loudness so a level change doesn’t pass for a better sound.",
      "Save the result, or download it for Equalizer APO, EasyEffects or a Qudelix 5K.",
    ],
    idea: "Adjusting one region at a time is how listening studies find the bass and treble people prefer.",
  },
  {
    id: "comparison", title: "Compare EQs", description: "Compare two EQ presets side by side.",
    action: "Compare two presets", href: "/eq-compare", lead: false,
    summary: "Load an EQ on each side and tap A or B to switch while the song plays, at the same moment in the music.",
    points: [
      "Loudness matching is on from the start.",
      "Listen blind to hide the names and shuffle the sides.",
      "Nothing is saved or sent.",
    ],
    idea: "Same music, same level, no labels: the only difference left is the EQ.",
  },
  {
    id: "contribute", title: "Blind tests", description: "Vote between two hidden targets to shape the public rankings.",
    action: "Start a blind test", href: "/shootout?mode=blind", lead: false,
    summary: "Vote between two hidden target curves, each fitted to your headphones, on the same song. Both are revealed after you vote.",
    points: [
      "Ranked mode matches each side’s loudness after EQ.",
      "Your votes count toward the public Research rankings.",
      "Voting asks you to agree to share completed comparisons.",
    ],
    idea: "Hidden names keep reputations out of it, so the rankings show what listeners actually prefer.",
  },
] as const;

// Everything else on the site, named as each page names itself.
const moreOnSite = [
  { label: "Listen", href: "/listen", description: "Choose how to listen: a personal ranking, a blind test or an open comparison of two named targets." },
  { label: "Peak & dip finder", href: "/ear-tuning", description: "Find peaks that sound too strong and dips that sound too quiet." },
  { label: "My collection", href: "/shootout?tab=profile", description: "Your results, headphones, saved targets and EQs." },
  { label: "Research", href: "/shootout?tab=rankings", description: "Public EQ leaderboards from blind listening, and the sources behind each target." },
  { label: "Music library", href: "/music-library", description: "Play a recording or try a saved EQ." },
  { label: "Glossary & guides", href: "/glossary", description: "The words you’ll see when comparing headphones and adjusting EQ, and how each method works." },
  { label: "Sync & devices", href: "/account-sync", description: "Sync saved listening data, measurements, EQs and settings across approved browsers." },
  { label: "Miscellaneous", href: "/miscellaneous", description: "EQ apps for Android and free wallpapers." },
] as const;

const sampleLength = '0:' + String(Math.round(sampleWaveform.duration)).padStart(2, '0');
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
// Match the panoramic artwork breakpoint in first-listen/home.css.
const panoramaQuery = '(min-width: 1600px) and (min-aspect-ratio: 2/1)';
function subscribeMotion(change: () => void) {
  const media = matchMedia(reducedMotionQuery);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}
function subscribePanorama(change: () => void) {
  const media = matchMedia(panoramaQuery);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

// The live artwork band, with its two controls as faint icons in the corner: flying carpets and pause.
function Panorama() {
  const preferences = parseDisplayPreferences(useSyncExternalStore(subscribeDisplayPreferences, displayPreferencesSnapshot, () => '{}'));
  const systemReduced = useSyncExternalStore(subscribeMotion, () => matchMedia(reducedMotionQuery).matches, () => false);
  const panorama = useSyncExternalStore(subscribePanorama, () => matchMedia(panoramaQuery).matches, () => false);
  const running = !systemReduced && preferences.motion !== 'reduced';
  const motionLabel = running ? 'Pause motion' : 'Resume motion';
  return <>
    <section id="scene" className="landscape" aria-label="Animated YinYang EQ landscape">
      <WelcomeLandscape running={running} showFlights={preferences.welcomeFlights} preserveStillSky panorama={panorama} audio={liveLevels} />
    </section>
    {systemReduced ? null : <div className="scene-corner" role="group" aria-label="Artwork controls">
      <button type="button" disabled={!running} aria-pressed={preferences.welcomeFlights}
        aria-label="Flying carpets" title={preferences.welcomeFlights ? 'Hide flying carpets' : 'Show flying carpets'}
        onClick={() => writeDisplayPreferences({ welcomeFlights: !preferences.welcomeFlights })}><Sparkles aria-hidden="true"/></button>
      <button type="button" className="motion-control" aria-label={motionLabel} aria-describedby="motion-benefit"
        title={running ? 'Pause motion (saves battery and processing)' : 'Resume motion'}
        onClick={() => writeDisplayPreferences({ motion: running ? 'reduced' : 'auto' })}>
        {running ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}
        <span id="motion-benefit" className="sr-only">{running ? 'Pausing saves battery and processing.' : 'Paused to save battery and processing.'}</span>
      </button>
    </div>}
  </>;
}

export default function FirstListenHome() {
  const root = useRef<HTMLElement>(null);
  const toolGrid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const grid = toolGrid.current;
    if (!grid) return;
    let inView = false;
    const sync = () => grid.toggleAttribute('data-playing', inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
    observer.observe(grid);
    document.addEventListener('visibilitychange', sync);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, []);
  useEffect(() => {
    if (root.current) return mountSample(root.current);
  }, []);
  // Size the stage so the headline, the whole artwork and the player fit the window together.
  // The artwork scales with both width and height and is never cropped; home.css turns the
  // measured space taken by everything except the art into the stage width.
  useEffect(() => {
    const page = root.current, first = page?.querySelector<HTMLElement>('.first'),
      intro = first?.querySelector<HTMLElement>('.intro'), desk = first?.querySelector<HTMLElement>('.desk');
    if (!page || !first || !intro || !desk) return;
    let reserve = 0;
    const measure = () => {
      const top = intro.getBoundingClientRect().top + window.scrollY;
      const gap = parseFloat(getComputedStyle(first).rowGap) || 0;
      const next = Math.round(top + intro.offsetHeight + gap + desk.offsetHeight + 16);
      if (Math.abs(next - reserve) < 2) return;
      reserve = next;
      page.style.setProperty('--stage-reserve', next + 'px');
    };
    const observer = new ResizeObserver(measure);
    // A notice above the page, such as the Sync reminder, can appear after the first measurement and push
    // the intro down without resizing it. The page body grows when that happens, so measure again then.
    observer.observe(intro); observer.observe(desk); observer.observe(document.body);
    window.addEventListener('resize', measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  return <main ref={root} id="first-listen-home">
  <div className="frame">
  <section className="first" aria-labelledby="home-title">
    <div className="intro">
      <h1 id="home-title">Compare two headphone <span>sounds.</span></h1>
      <p className="lead">Hear the same part of a song with two EQ settings and pick the one you prefer.</p>
      <p className="headphone-note">Start at a comfortable volume.</p>
    </div>
    <section className="player stage" id="sample" tabIndex={-1} aria-labelledby="sample-title">
      {/* The artwork is the stage; the player sits beneath it. */}
      <div className="stage-art">
        <Panorama />
        {/* The side that is playing lights up and its ridge lines follow the music; the other side dims. */}
        <span className="stage-glow" data-glow="A" aria-hidden="true" />
        <span className="stage-glow" data-glow="B" aria-hidden="true" />
      </div>
      <div className="desk">
        <h2 id="sample-title" className="sr-only">A/B audio preview</h2>
        <p className="sr-only" id="sample-status" role="status" />
        <div className="channels" role="group" aria-label="Listen with either EQ setting">
          <button type="button" data-side="A" aria-pressed="false">Sound A</button>
          <button type="button" data-side="B" aria-pressed="false">Sound B</button>
        </div>
        <div className="timeline">
          <button id="transport" className="yy-playbtn" data-size="md" aria-label="Play sample" title="Play sample"><span className="play-icon" aria-hidden="true"></span></button>
          <div className="rail"><canvas aria-hidden="true"></canvas><input id="seek" type="range" aria-label="Sample position" aria-valuetext="0 seconds" min="0" max={(sampleWaveform.duration - .01).toFixed(2)} step="0.01" defaultValue="0" /></div>
          <span className="time"><span id="clock">0:00</span> / {sampleLength}</span>
        </div>
        {/* Library excerpts carry their licence credit; the synthetic sample has none. */}
        {sampleCredit ? <p className="sample-credit">Song: <a href={sampleCredit.sourceUrl}>{sampleCredit.title}</a> by {sampleCredit.artist}, <a href={sampleCredit.licenseUrl} rel="license">{sampleCredit.license}</a>. Excerpt with EQ applied.</p> : null}
      </div>
    </section>
    {/* Appears once both sounds have played for a moment; audio.js unhides it. */}
    <button type="button" id="sample-reveal-toggle" className="sample-reveal-toggle" aria-expanded="false" aria-controls="sample-reveal" hidden>Show what changed</button>
    <div id="sample-reveal" className="sample-reveal" hidden>
      <dl>
        <div data-sound="A"><dt>Sound A</dt><dd>Warmer: more bass, softer treble</dd></div>
        <div data-sound="B"><dt>Sound B</dt><dd>Brighter: less bass, more treble</dd></div>
      </dl>
      <p>Same song at the same loudness. Only the EQ changed, by up to 3.5 dB in the bass and treble. A personal tournament finds the balance you prefer.</p>
      <a className="sample-next" href="/shootout/personal">Set up a personal tournament</a>
    </div>
  </section>
  <section className="home-tools" aria-labelledby="listening-tools-title">
    <div className="tools-intro">
      <h2 id="listening-tools-title">Listening tools</h2>
      <p>Every tool plays the same music with two EQ settings and lets you decide by ear, with names hidden and loudness matched where it matters. The final call is always yours.</p>
    </div>
    {/* One row per tool: the card on one side, its full description on the other, alternating. */}
    <div ref={toolGrid} id="listening-tools" className="tool-rows">
      {destinations.map(({ id, title, description, action, href, lead, summary, points, idea }) => (
        <article key={id} className="tool-row" data-tool={id} aria-labelledby={`tool-${id}`}>
          {/* The card is one link, named by the action it takes; the title and line add context. */}
          <a href={href} className="destination-panel" data-lead={lead || undefined}
            aria-labelledby={`tool-${id}-action`} aria-describedby={`tool-${id} tool-${id}-description`}>
            <ToolIllustration tool={id} />
            <div className="destination-copy">
              <h3 id={`tool-${id}`}>{title}</h3>
              <p id={`tool-${id}-description`}>{description}</p>
              <span id={`tool-${id}-action`} className="destination-action">{action}</span>
            </div>
          </a>
          <div className="tool-details">
            <p>{summary}</p>
            <ul className="tool-points">{points.map(point => <li key={point}>{point}</li>)}</ul>
            <p className="tool-idea"><strong>The idea:</strong> {idea}</p>
          </div>
        </article>
      ))}
    </div>
  </section>
  <section className="home-more" aria-labelledby="home-more-title">
    <h2 id="home-more-title">More on YinYang EQ</h2>
    <ul className="more-grid">
      {moreOnSite.map(({ label, href, description }) => (
        <li key={href}><a href={href}><strong>{label}</strong><span>{description}</span></a></li>
      ))}
    </ul>
  </section>
  </div>
</main>;
}
