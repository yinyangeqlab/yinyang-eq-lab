"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type RefObject } from 'react';
import { mountSample } from '@/components/first-listen/audio';
import { liveLevels } from '@/components/first-listen/live-levels';
import { sampleCredit, sampleWaveform } from '@/components/first-listen/sample-waveform';
import ToolIllustration, { type ListeningTool } from '@/components/first-listen/tool-illustration';
import { listenHref } from '@/lib/site-nav';
import '@/components/play-button.css';
import '@/components/first-listen/home.css';
import '@/components/first-listen/tool-motion.css';
import { ArrowDown, Pause, Play, Sparkles } from 'lucide-react';
import WelcomeLandscape from '@/components/welcome-landscape';
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from '@/lib/display-preferences';
import '@/app/welcome.css';

// What the site offers, in the order someone would use it: find a sound, make an EQ for it, measure your own
// earphones if you need to, and use the EQ on Android. The words are for someone new to all of this, of any age:
// short sentences, and no term without its meaning. Keep the facts in step with the page each panel opens.
// The first two are about something changing, so they get the animated drawings. The other two show the real thing.
type Offer = { id: string; title: string; text: string; href: string; art?: ListeningTool };
const offers: readonly Offer[] = [
  { id: "find", art: "ranking", title: "Find the sound you like", href: "/listen",
    text: "Hear one song with 2 changes, then pick the one you like more. Keep picking, and the site ranks your favorites. The names stay hidden, so only your ears decide." },
  { id: "eq", art: "tuning", title: "Make your headphones sound that way", href: "/preference-tuning/quick",
    text: "You become the DJ/producer. You choose whether you want deep bass, clear voices or bright highs. Pick your headphones, and the site makes the sound settings for them, called an EQ." },
  { id: "measure", title: "Measure your own earphones", href: "/glossary/iem-measurement",
    text: "Can\u2019t find your in-ear model on the site? This guide shows you how to measure it at home, one step at a time. You\u2019ll need a few tools, including one that stands in for your ear." },
  { id: "android", title: "Use your EQ on Android", href: "/android",
    text: "Two apps put your EQ to work. YYEQ PhoneEQ changes the sound of music and games on your phone. YYEQ 5K sets up the Qudelix 5K and 5K Plus, small boxes that your headphones plug into." },
];

const sampleLength = '0:' + String(Math.round(sampleWaveform.duration)).padStart(2, '0');
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
// Match the panoramic artwork breakpoint in first-listen/home.css.
const panoramaQuery = '(min-width: 1600px) and (min-aspect-ratio: 9/4)';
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

function useSceneMotion() {
  const preferences = parseDisplayPreferences(useSyncExternalStore(subscribeDisplayPreferences, displayPreferencesSnapshot, () => '{}'));
  const systemReduced = useSyncExternalStore(subscribeMotion, () => matchMedia(reducedMotionQuery).matches, () => false);
  return { flights: preferences.welcomeFlights, systemReduced, running: !systemReduced && preferences.motion !== 'reduced' };
}

// The live artwork fills the width of the page and stays in place while the page scrolls over it (home.css pins it).
// It rests once the first screen has scrolled away, so a covered picture costs no battery.
function FrozenScene({ hero }: { hero: RefObject<HTMLElement | null> }) {
  const { flights, running } = useSceneMotion();
  const panorama = useSyncExternalStore(subscribePanorama, () => matchMedia(panoramaQuery).matches, () => false);
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    if (!hero.current) return;
    const observer = new IntersectionObserver(([entry]) => setCovered(!entry.isIntersecting));
    observer.observe(hero.current);
    return () => observer.disconnect();
  }, [hero]);
  return <div className="scene-track"><div className="scene-pin">
    <section id="scene" className="landscape" aria-label="Animated YinYang EQ landscape">
      <WelcomeLandscape running={running && !covered} showFlights={flights} preserveStillSky panorama={panorama} audio={liveLevels} />
    </section>
    {/* The side that is playing lights up and its ridge lines follow the music; the other side dims. */}
    <span className="stage-glow" data-glow="A" aria-hidden="true" />
    <span className="stage-glow" data-glow="B" aria-hidden="true" />
  </div></div>;
}

// The artwork's two controls as faint icons in its corner: flying carpets and pause.
function SceneControls() {
  const { flights, systemReduced, running } = useSceneMotion();
  if (systemReduced) return null;
  const motionLabel = running ? 'Pause motion' : 'Resume motion';
  return <div className="scene-corner" role="group" aria-label="Artwork controls">
    <button type="button" disabled={!running} aria-pressed={flights}
      aria-label="Flying carpets" title={flights ? 'Hide flying carpets' : 'Show flying carpets'}
      onClick={() => writeDisplayPreferences({ welcomeFlights: !flights })}><Sparkles aria-hidden="true"/></button>
    <button type="button" className="motion-control" aria-label={motionLabel} aria-describedby="motion-benefit"
      title={running ? 'Pause motion (saves battery and processing)' : 'Resume motion'}
      onClick={() => writeDisplayPreferences({ motion: running ? 'reduced' : 'auto' })}>
      {running ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}
      <span id="motion-benefit" className="sr-only">{running ? 'Pausing saves battery and processing.' : 'Paused to save battery and processing.'}</span>
    </button>
  </div>;
}

// Scroll to the panels, and move the keyboard there too. Motion settings decide whether it glides or jumps.
function showOffers(event: MouseEvent<HTMLAnchorElement>) {
  const panels = document.getElementById('home-offers');
  if (!panels || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  const still = matchMedia(reducedMotionQuery).matches || document.documentElement.dataset.motion === 'reduced';
  panels.focus({ preventScroll: true });
  panels.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
}

export default function FirstListenHome() {
  const root = useRef<HTMLElement>(null);
  const hero = useRef<HTMLElement>(null);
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
  return <main ref={root} id="first-listen-home" className="home-page">
  <FrozenScene hero={hero} />
  <section ref={hero} className="first" aria-labelledby="home-title">
    <SceneControls />
    <div className="first-copy">
      <div className="intro">
        <h1 id="home-title">Find your <span>sound</span></h1>
        <p className="lead">Compare tunings by ear with music, then turn your favorite into an EQ for your own headphones or IEMs</p>
      </div>
      {/* Locked until Play is first pressed: everything but Play is dimmed, so nobody picks a sound before hearing one.
          audio.js lifts data-locked and enables the controls. */}
      <section className="player stage" id="sample" data-locked="" tabIndex={-1} aria-labelledby="sample-title">
        <div className="sample-head">
          <h2 id="sample-title">Try it: which do you prefer?</h2>
          <p>Press play, then choose. Start at a comfortable volume.</p>
        </div>
        <p className="sr-only" id="sample-status" role="status" />
        {/* A button names its EQ only once it has been pressed (audio.js sets data-named), so the name can't sway the
            first choice. The red one is the bass tilt and the blue one the treble tilt, as rendered by
            scripts/build/first-listen-excerpt.py; keep the words and the audio in step. */}
        <div className="channels" role="group" aria-label="Listen with either EQ setting">
          <button type="button" data-side="A" aria-pressed="false" disabled><span className="side-pick">Prefer A</span><span className="side-eq"><span>More bass /</span> <span>less treble</span></span></button>
          <button type="button" data-side="B" aria-pressed="false" disabled><span className="side-pick">Prefer B</span><span className="side-eq"><span>Less bass /</span> <span>more treble</span></span></button>
        </div>
        <div className="timeline">
          <button id="transport" className="yy-playbtn" data-size="md" aria-label="Play sample" title="Play sample"><span className="play-icon" aria-hidden="true"></span></button>
          <div className="rail"><canvas aria-hidden="true"></canvas><input id="seek" type="range" aria-label="Sample position" aria-valuetext="0 seconds" min="0" max={(sampleWaveform.duration - .01).toFixed(2)} step="0.01" defaultValue="0" disabled /></div>
          <span className="time"><span id="clock">0:00</span> / {sampleLength}</span>
        </div>
        <div className="sample-foot">
          {/* Library excerpts carry their licence credit; the synthetic sample has none. */}
          {sampleCredit ? <p className="sample-credit">Song: <a href={sampleCredit.sourceUrl}>{sampleCredit.title}</a> by {sampleCredit.artist}, <a href={sampleCredit.licenseUrl} rel="license">{sampleCredit.license}</a>. Excerpt with EQ applied.</p> : null}
          {/* Appears once a sound button has been pressed; audio.js unhides it. Its space is kept from the start. */}
          <button type="button" id="sample-reveal-toggle" className="sample-reveal-toggle" aria-expanded="false" aria-controls="sample-reveal" hidden>Show what changed</button>
        </div>
        <div id="sample-reveal" className="sample-reveal" hidden>
          <p>Same song at the same loudness. Only the EQ changed, by up to 3.5 dB in the bass and treble. A personal tournament finds the balance you prefer.</p>
          <a className="sample-next" href={listenHref("personal")}>Set up a personal tournament</a>
        </div>
      </section>
    </div>
  </section>
  {/* The last line of the first screen, at the bottom edge of any window; it then heads the panels below it. */}
  <h2 className="home-next"><a id="home-offers-title" href="#home-offers" onClick={showOffers}>What you can do here <ArrowDown aria-hidden="true"/></a></h2>
  <section id="home-offers" className="home-offers" tabIndex={-1} aria-labelledby="home-offers-title">
    {/* tool-motion.css runs the two drawings while the list is in view. */}
    <ul ref={toolGrid} id="listening-tools" className="offers">
      {/* Each panel is one link: picture, title and text. Its name is the title alone, so a screen reader's list of
          links stays short; the text is its description. */}
      {offers.map(({ id, art, title, text, href }) => <li key={id}>
        <a className="offer" data-offer={id} href={href} aria-labelledby={`offer-${id}`} aria-describedby={`offer-${id}-text`}>
          <div className="offer-media">
            {art ? <ToolIllustration tool={art} />
              : id === "measure" ? <img src="/guides/iem-measurement/figure-02.webp" width={1536} height={1045} loading="lazy" alt="An IEM seated in a 711 coupler held in a padded stand" />
              : <>
                  <img src="/android/screens/theme-tour/yinyangeq/main-eq.webp" width={720} height={1311} loading="lazy" alt="YYEQ 5K Main EQ screen for a 5K Plus, with its preset and filter controls" />
                  <img src="/android/screens/phone-eq/create-eq.webp" width={720} height={1311} loading="lazy" alt="YYEQ PhoneEQ Create EQ screen with a searchable list of IEM measurements" />
                </>}
          </div>
          <div className="offer-copy">
            <h3 id={`offer-${id}`}>{title}</h3>
            <p id={`offer-${id}-text`}>{text}</p>
          </div>
        </a>
      </li>)}
    </ul>
  </section>
</main>;
}
