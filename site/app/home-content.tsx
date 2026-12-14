"use client";

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { mountSample } from '@/components/first-listen/audio';
import { liveLevels } from '@/components/first-listen/live-levels';
import { sampleCredit, sampleWaveform } from '@/components/first-listen/sample-waveform';
import ToolIllustration, { type ListeningTool } from '@/components/first-listen/tool-illustration';
import { listenHref } from '@/lib/site-nav';
import '@/components/play-button.css';
import '@/components/first-listen/home.css';
import '@/components/first-listen/tool-motion.css';
import { Pause, Play, Sparkles } from 'lucide-react';
import WelcomeLandscape from '@/components/welcome-landscape';
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from '@/lib/display-preferences';
import '@/app/welcome.css';

// What the site offers, in the order someone would use it: find a sound, make an EQ for it, measure your own
// IEMs if you need to, and use the EQ on Android. Each line follows its own page's description; keep them in step.
// The first two are about something changing, so they get the animated drawings. The other two show the real thing.
type Offer = { id: string; title: string; text: string; action: string; href: string; art?: ListeningTool };
const offers: readonly Offer[] = [
  { id: "find", art: "ranking", title: "Find your baseline sound", href: "/listen", action: "Start a listening test",
    text: "The Shootout plays two tunings on the same song with the names hidden. Your choices build a ranking, and the tuning at the top is your baseline: the overall balance your ears prefer, without brand names or graphs swaying you." },
  { id: "eq", art: "tuning", title: "Turn it into an EQ", href: "/preference-tuning", action: "Tune an EQ",
    text: "An EQ adjusts your headphones toward that baseline. Choose your headphone or IEM model and the site fits the EQ to its measurement. Use it as it is, or refine it by ear to your own taste, then export the settings." },
  { id: "measure", title: "Measure your own IEMs", href: "/glossary/iem-measurement", action: "Read the measuring guide",
    text: "If your model hasn\u2019t been measured, or you want to check your own pair, the guide walks through a first measurement with a 711 coupler." },
  { id: "android", title: "Take it with you on Android", href: "/android", action: "Get the Android apps",
    text: "YYEQ 5K builds and manages EQs for the Qudelix 5K and 5K Plus. YYEQ PhoneEQ applies EQ system-wide on your phone without a Qudelix. Both can create an EQ from a measurement on the phone, offline." },
];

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
    // Measure on the next frame: resizing the stage inside the observer's own callback makes the browser report
    // a ResizeObserver loop.
    let queued = 0;
    const observer = new ResizeObserver(() => { cancelAnimationFrame(queued); queued = requestAnimationFrame(measure); });
    // A notice above the page, such as the Sync reminder, can appear after the first measurement and push
    // the intro down without resizing it. The page body grows when that happens, so measure again then.
    observer.observe(intro); observer.observe(desk); observer.observe(document.body);
    window.addEventListener('resize', measure);
    measure();
    return () => { cancelAnimationFrame(queued); observer.disconnect(); window.removeEventListener('resize', measure); };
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
  <section className="home-offers" aria-labelledby="home-offers-title">
    <h2 id="home-offers-title">What you can do here</h2>
    {/* tool-motion.css runs the two drawings while the list is in view. */}
    <ul ref={toolGrid} id="listening-tools" className="offers">
      {offers.map(({ id, art, title, text, action, href }) => <li key={id} className="offer" data-offer={id}>
        <div className="offer-media">
          {art ? <ToolIllustration tool={art} />
            : id === "measure" ? <img src="/guides/iem-measurement/figure-02.webp" width={1536} height={1045} loading="lazy" alt="An IEM seated in a 711 coupler held in a padded stand" />
            : <>
                <img src="/android/screens/theme-tour/yinyangeq/main-eq.webp" width={720} height={1311} loading="lazy" alt="YYEQ 5K Main EQ screen for a 5K Plus, with its preset and filter controls" />
                <img src="/android/screens/phone-eq/create-eq.webp" width={720} height={1311} loading="lazy" alt="YYEQ PhoneEQ Create EQ screen with a searchable list of IEM measurements" />
              </>}
        </div>
        <h3>{title}</h3>
        <p>{text}</p>
        <a className="offer-link" href={href}>{action} <span aria-hidden="true">›</span></a>
      </li>)}
    </ul>
  </section>
  </div>
</main>;
}
