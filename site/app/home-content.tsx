"use client";

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { mountSample } from '@/components/first-listen/audio';
import { liveLevels } from '@/components/first-listen/live-levels';
import { sampleCredit, sampleWaveform } from '@/components/first-listen/sample-waveform';
import ToolIllustration, { type ListeningTool } from '@/components/first-listen/tool-illustration';
import { Row, Surface } from '@/components/kit';
import { BLIND_EQ_COMPARE_PATH } from '@/lib/blind-eq';
import { LISTEN_MODES, SITE_TABS, listenHref, type ListenMode } from '@/lib/site-nav';
import '@/components/play-button.css';
import '@/components/first-listen/home.css';
import '@/components/first-listen/tool-motion.css';
import { Pause, Play, Sparkles } from 'lucide-react';
import WelcomeLandscape from '@/components/welcome-landscape';
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from '@/lib/display-preferences';
import '@/app/welcome.css';

// The three Listen tests, named and ordered as the Listen screen's switch names them (lib/site-nav.ts).
// What happens and where the answers go come from each test's own setup and data-choice copy; keep them in step.
const tests: Record<ListenMode, { art: ListeningTool; action: string; points: readonly string[] }> = {
  personal: { art: "ranking", action: "Set up a personal tournament", points: [
    "Hear two sounds at a time with the names hidden. Your ranking builds as you choose.",
    "10, 20 or 40 comparisons a session. Check your top three on other music, then make EQ settings for your headphones.",
    "Your choices are saved on this device. Starting asks you to agree to also send each new choice to Private research and Community.",
  ] },
  blind: { art: "contribute", action: "Set up a blind test", points: [
    "Pick your headphone model. Each hidden target is fitted to it, and both play the same song.",
    "Listen to both, vote, then see which was which.",
    "Eligible votes count toward the public leaderboards.",
  ] },
  open: { art: "comparison", action: "Set up an open comparison", points: [
    "Choose any two named targets and hear them on the same song.",
    "Open choices are saved for private research and never change the public leaderboards.",
    "Choices that include a private target stay in this browser.",
  ] },
};

// One line for each page in the Tune and Library menus. The names and their order come from the site menu
// (lib/site-nav.ts); each line follows the page's own description.
const pageLines: Record<string, string> = {
  "/preference-tuning": "Choose a target, drag its curve, and hear your changes with your own music.",
  "/preference-tuning/guided": "A prototype that tunes one step at a time on the same passage. Nothing is sent anywhere.",
  [BLIND_EQ_COMPARE_PATH]: "Switch between two EQ presets on one song. Hide the names to listen blind.",
  "/ear-tuning": "Practice hearing peaks and dips, then find and adjust them on your headphones.",
  "/music-library": "Music used under open licenses or with artist permission. Find recordings or suggest a song.",
  "/shootout?tab=rankings": "Results from blind comparisons and how the scores work.",
  "/curve-credits": "Creators, sources and reuse notes for every built-in target curve.",
  "/community-preferences": "Patterns from Personal tournaments, checked against a separate randomized reference sample.",
  "/glossary": "Listening and EQ terms, and guides to measuring IEMs, fitting EQ and checking audio claims.",
};
const indexTabs = SITE_TABS.filter(tab => tab.id === "tune" || tab.id === "library");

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
  const toolGrid = useRef<HTMLUListElement>(null);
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
      <a className="sample-next" href={listenHref("personal")}>Set up a personal tournament</a>
    </div>
  </section>
  <section className="home-tests" aria-labelledby="home-tests-title">
    <div className="home-head">
      <h2 id="home-tests-title">Choose a listening test</h2>
      <p>All three play two sound settings on the same music. They differ in whether you see the names and where your choices go.</p>
    </div>
    {/* One card per test, in the order of the Listen screen's switch. tool-motion.css runs the art while the list is in view. */}
    <ul ref={toolGrid} id="listening-tools" className="test-cards">
      {LISTEN_MODES.map(({ id, label, hint }) => {
        const { art, action, points } = tests[id];
        return <li key={id} className="test-card" data-mode={id}>
          <ToolIllustration tool={art} />
          <h3>{label}</h3>
          <p className="test-hint">{hint}</p>
          <ul className="test-points">{points.map(point => <li key={point}>{point}</li>)}</ul>
          <a className="yy-button" data-weight={id === "personal" ? "primary" : undefined} href={listenHref(id)}>{action}</a>
        </li>;
      })}
    </ul>
  </section>
  <section className="home-index" aria-labelledby="home-index-title">
    <h2 id="home-index-title">Tune and explore</h2>
    <div className="index-groups">
      {indexTabs.map(tab => <section key={tab.id} aria-labelledby={`index-${tab.id}`}>
        <h3 id={`index-${tab.id}`}>{tab.label}</h3>
        <Surface flat>{tab.items.map(item => <Row key={item.href} label={item.label} hint={pageLines[item.href]} href={item.href}><span aria-hidden="true">›</span></Row>)}</Surface>
      </section>)}
    </div>
  </section>
  </div>
</main>;
}
