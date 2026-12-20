"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type RefObject } from 'react';
import { mountSample } from '@/components/first-listen/audio';
import { liveLevels } from '@/components/first-listen/live-levels';
import { sampleCredit, sampleWaveform } from '@/components/first-listen/sample-waveform';
import ToolIllustration from '@/components/first-listen/tool-illustration';
import '@/components/first-listen/tool-motion.css';
import { FieldDayArt, GroveArt, RetroArcadeArt } from '@/components/personal-theme-picker';
import { listenHref } from '@/lib/site-nav';
import '@/components/play-button.css';
import '@/components/first-listen/home.css';
import { ArrowDown, Pause, Play, Sparkles } from 'lucide-react';
import { BANDS } from './preference-tuning/regions';
import { graphColor } from '@/lib/graph-theme';
import NightScene from '@/components/night-scene';
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from '@/lib/display-preferences';
import '@/app/welcome.css';

// What the site offers, in the order someone would use it: find a sound, make an EQ for it, measure your own
// earphones if you need to, and use the EQ on Android. The words are for someone new to all of this, of any age:
// short sentences, and no term without its meaning. Keep the facts in step with the page each panel opens.
type Offer = { id: string; title: string; text: string; href: string };
const offers: readonly Offer[] = [
  { id: "find", title: "Compare EQ targets", href: listenHref("blind"),
    text: "Listen blind and vote for A or B. Find your favorite EQ targets and help shape the community rankings." },
  { id: "eq", title: "Create an EQ", href: "/preference-tuning/quick",
    text: "Match your headphones to your chosen target in seconds." },
  { id: "measure", title: "Measure your IEMs", href: "/glossary/iem-measurement",
    text: "See what equipment you need and how to measure your in-ear monitors at home." },
  { id: "android", title: "System EQ for Android", href: "/android",
    text: "Create presets with AutoEQ on the go. Apply them system-wide to music and games with PhoneEQ." },
];

const sampleLength = '0:' + String(Math.round(sampleWaveform.duration)).padStart(2, '0');
// These images are already sized and encoded at packaging time.
function OfferImage({ src, fallback }: { src: string; fallback?: string }) {
  const url = process.env.NODE_ENV === "production" ? src : fallback ?? src;
  // eslint-disable-next-line @next/next/no-img-element -- Static WebP slides work without a runtime image service.
  return <img src={url} loading="lazy" decoding="async" alt="" onError={e => {
    if (fallback && e.currentTarget.getAttribute("src") !== fallback) e.currentTarget.src = fallback;
  }}/>;
}

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
function subscribeMotion(change: () => void) {
  const media = matchMedia(reducedMotionQuery);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

function useSceneMotion() {
  const preferences = parseDisplayPreferences(useSyncExternalStore(subscribeDisplayPreferences, displayPreferencesSnapshot, () => '{}'));
  const systemReduced = useSyncExternalStore(subscribeMotion, () => matchMedia(reducedMotionQuery).matches, () => false);
  return { flights: preferences.welcomeFlights, systemReduced, running: !systemReduced && preferences.motion !== 'reduced' };
}

// Only the first guide photo is visible without motion. The phone images, by
// contrast, remain visible side by side even when their rotation is paused.
function GuideSlides() {
  const { running } = useSceneMotion();
  if (!running) return null;
  return <>
    <OfferImage src="/sample-assets/guide-figure-16.webp" fallback="/guides/iem-measurement/figure-16.jpg"/>
    <OfferImage src="/sample-assets/guide-figure-04.webp" fallback="/guides/iem-measurement/figure-04.webp"/>
  </>;
}

// The live artwork fills the width of the page and stays in place while the page scrolls over it (home.css pins it).
// It rests once the first screen has scrolled away, so a covered picture costs no battery.
function FrozenScene({ hero }: { hero: RefObject<HTMLElement | null> }) {
  const { flights, running } = useSceneMotion();
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    if (!hero.current) return;
    const observer = new IntersectionObserver(([entry]) => setCovered(!entry.isIntersecting));
    observer.observe(hero.current);
    return () => observer.disconnect();
  }, [hero]);
  return <div className="scene-track"><div className="scene-pin">
    <section id="scene" className="landscape" aria-label="Animated YinYang EQ landscape">
      {/* The side that is playing lights up and its lines and water follow the music; the other side dims. */}
      <NightScene hero={hero} moving={running} covered={covered} showFlights={flights} audio={liveLevels} />
    </section>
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
  const [showSlides,setShowSlides] = useState(false);
  useEffect(() => {
    const grid = toolGrid.current;
    if (!grid) return;
    // Start with the equipment photo. Vary the order of the next two guide figures per visit.
    grid.toggleAttribute('data-photo-first', Math.random() < .5);
    let inView = false;
    const sync = () => grid.toggleAttribute('data-playing', inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { inView = entry.intersectionRatio >= .18; if (entry.isIntersecting) setShowSlides(true); sync(); }, { threshold: [0,.18] });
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
    <div className="first-copy">
      <SceneControls />
      <div className="intro">
        <h1 id="home-title">Find your sound</h1>
        <p className="lead">Compare tunings with music. Turn your favorite into an EQ for your headphones or IEMs.</p>
      </div>
      {/* Locked until Play is first pressed: everything but Play is dimmed, so nobody picks a sound before hearing one.
          audio.js lifts data-locked and enables the controls. */}
      <section className="player stage" id="sample" data-locked="" tabIndex={-1} aria-labelledby="sample-title">
        <div className="sample-head">
          <h2 id="sample-title">Try it: which do you prefer?</h2>
          <p>Press play, then choose. Start at a comfortable volume.</p>
          {/* Appears once a sound button has been pressed; audio.js unhides it. Its space is kept from the start. */}
          <button type="button" id="sample-reveal-toggle" className="sample-reveal-toggle" aria-expanded="false" aria-controls="sample-reveal" hidden>Show what changed</button>
        </div>
        {/* Opens above the heading, so the buttons stay where they are. */}
        <div id="sample-reveal" className="sample-reveal" hidden>
          <p>Same song at the same loudness. Only the EQ changed, by up to 3.5 dB in the bass and treble. A personal tournament finds the balance you prefer.</p>
          <a className="sample-next" href={listenHref("personal")}>Set up a personal tournament</a>
        </div>
        <p className="sr-only" id="sample-status" role="status" />
        {/* A button names its EQ only once it has been pressed (audio.js sets data-named), so the name can't sway the
            first choice. The red one is the bass tilt and the blue one the treble tilt, as rendered by
            scripts/build/first-listen-excerpt.py; keep the words and the audio in step. */}
        <div className="channels" role="group" aria-label="Listen with either EQ setting">
          <button type="button" data-side="A" aria-pressed="false" disabled><span className="side-pick">Prefer A</span><span className="side-eq"><span>More Bass /</span> <span>Less Treble</span></span></button>
          <button type="button" data-side="B" aria-pressed="false" disabled><span className="side-pick">Prefer B</span><span className="side-eq"><span>Less Bass /</span> <span>More Treble</span></span></button>
        </div>
        <div className="now-playing">
          <button id="transport" className="yy-playbtn" data-size="lg" aria-label="Play sample" title="Play sample"><span className="play-icon" aria-hidden="true"></span></button>
          <div className="track">
            <p className="song">{sampleCredit ? <a href={sampleCredit.sourceUrl}>{sampleCredit.title}</a> : 'Sample'}</p>
            <span className="time"><span id="clock">0:00</span> / {sampleLength}</span>
            {/* Library excerpts carry their licence credit; the synthetic sample has none. */}
            {sampleCredit ? <>
              <p className="artist">{sampleCredit.artist}</p>
              <p className="license"><a href={sampleCredit.licenseUrl} rel="license">{sampleCredit.license}</a> · Excerpt, EQ applied</p>
            </> : null}
            <div className="rail"><span className="rail-bar" aria-hidden="true"><i /></span><input id="seek" type="range" aria-label="Sample position" aria-valuetext="0 seconds" min="0" max={(sampleWaveform.duration - .01).toFixed(2)} step="0.01" defaultValue="0" disabled /></div>
          </div>
        </div>
      </section>
    </div>
  </section>
  {/* One scroll cue leads to the four panels. */}
  <h2 className="home-next"><a id="home-offers-title" href="#home-offers" onClick={showOffers}>What you can do here <ArrowDown aria-hidden="true"/></a></h2>
  <section id="home-offers" className="home-offers" tabIndex={-1} aria-labelledby="home-offers-title">
    {/* Only animate the previews while the list is in view. */}
    <ul ref={toolGrid} id="listening-tools" className="offers">
      {offers.map(({ id, title, text, href }) => id === "eq" ? (
        <li key={id} className="offer eq-options" data-offer="eq">
          <h3>{title}</h3>
          <div className="eq-paths">
            <a href={href} aria-labelledby="offer-quick" aria-describedby="offer-quick-text fit-example">
              <div className="eq-art" aria-hidden="true">
                <svg className="fit-art" viewBox="0 0 180 80" fill="none" strokeLinecap="round">
                  <defs>
                    <linearGradient id="home-eq-spectrum" gradientUnits="userSpaceOnUse" x1="4" x2="176" y1="0" y2="0">
                      {BANDS.map(band => <stop key={band.name}
                        offset={Math.log(Math.sqrt(band.low * Math.min(20000,band.high))/20) / Math.log(1000)}
                        stopColor={graphColor(band.color,band.lightColor)}/>)}
                    </linearGradient>
                  </defs>
                  <path stroke="currentColor" opacity=".12" d="M4 15H176M4 40H176M4 65H176M25 6V74M68 6V74M111 6V74M154 6V74"/>
                  {/* Small-screen traces from Quick's EPZ G10 / YinYang EQ II preview, in SVG pixels. */}
                  <path className="fit-trace" stroke="url(#home-eq-spectrum)" strokeWidth="4" d="M4 15.25C6.67 15.39 9.33 15.79 12 16.42C14.67 17.05 17.33 17.90 20 19.00C22.67 20.11 25.33 21.49 28 23.00C30.67 24.50 33.33 26.11 36 27.59C38.67 29.06 41.33 30.39 44 31.40C46.67 32.42 49.33 33.12 52 33.60C54.67 34.07 57.33 34.29 60 34.40C62.67 34.50 65.33 34.51 68 34.48C70.67 34.45 73.33 34.47 76 34.44C78.67 34.41 81.33 34.04 84 33.74C86.67 33.45 89.33 33.29 92 33.39C94.67 33.49 97.33 34.15 100 34.68C101.33 34.94 102.67 35.11 104 34.91C105.33 34.72 106.67 34.16 108 33.20C109.33 32.25 110.67 30.92 112 29.33C113.33 27.73 114.67 25.86 116 23.90C117.33 21.94 118.67 19.88 120 17.85C121.33 15.82 122.67 13.81 124 12.23C125.33 10.66 126.67 9.56 128 8.96C129.33 8.35 130.67 8.20 132 8.25C133.33 8.31 134.67 8.56 136 8.83C137.33 9.10 138.67 9.38 140 9.56C141.33 9.75 142.67 9.83 144 9.83C145.33 9.82 146.67 9.74 148 9.63C149.33 9.52 150.67 9.38 152 9.48C153.33 9.58 154.67 9.94 156 10.52C157.33 11.10 158.67 11.85 160 12.72C161.33 13.59 162.67 14.60 164 15.69C165.33 16.78 166.67 17.94 168 19.09C169.33 20.25 170.67 21.46 172 22.49C173.33 23.53 174.67 24.32 176 24.80"/>
                  <path className="fit-goal" stroke="currentColor" strokeWidth="2.2" strokeDasharray=".2 6" d="M4 15.25C6.67 15.40 9.33 15.79 12 16.42C14.67 17.05 17.33 17.90 20 19.00C22.67 20.11 25.33 21.50 28 23.00C30.67 24.50 33.33 26.11 36 27.59C38.67 29.06 41.33 30.39 44 31.41C46.67 32.42 49.33 33.12 52 33.60C54.67 34.07 57.33 34.29 60 34.39C62.67 34.50 65.33 34.51 68 34.48C70.67 34.45 73.33 34.47 76 34.44C78.67 34.41 81.33 34.04 84 33.74C86.67 33.44 89.33 33.29 92 33.39C94.67 33.49 97.33 34.15 100 34.68C101.33 34.95 102.67 35.10 104 34.91C105.33 34.71 106.67 34.16 108 33.20C109.33 32.25 110.67 30.92 112 29.33C113.33 27.73 114.67 25.86 116 23.90C117.33 21.94 118.67 19.87 120 17.85C121.33 15.82 122.67 13.80 124 12.23C125.33 10.65 126.67 9.56 128 8.96C129.33 8.36 130.67 8.21 132 8.26C133.33 8.31 134.67 8.57 136 8.83C137.33 9.10 138.67 9.38 140 9.57C141.33 9.75 142.67 9.83 144 9.83C145.33 9.83 146.67 9.74 148 9.63C149.33 9.52 150.67 9.38 152 9.48C153.33 9.57 154.67 9.94 156 10.52C157.33 11.10 158.67 11.85 160 12.72C161.33 13.59 162.67 14.60 164 15.69C165.33 16.78 166.67 17.93 168 19.09C169.33 20.25 170.67 21.46 172 22.49C173.33 23.53 174.67 24.32 176 24.80"/>
                </svg>
              </div>
              <div><h4 id="offer-quick">Quick AutoEQ</h4><p id="offer-quick-text">{text}</p>
                <small id="fit-example" title="EPZ G10 · Hi End Portable 711 via AutoEq · YinYang EQ II rev. 2 · 30 bands · weighted RMS error before device rounding">
                  EPZ G10 · 30-band example <strong>0.006 dB from target</strong>
                  Thanks to the spectacular YinYang All-Band Fit.
                </small>
              </div>
            </a>
            <a href="/preference-tuning/guided" aria-labelledby="offer-guided" aria-describedby="offer-guided-text">
              <div className="eq-art" aria-hidden="true"><span className="eq-wheel"/></div>
              <div><h4 id="offer-guided">Guided EQ</h4><p id="offer-guided-text">Tune by ear, step by step, to create your own personal EQ.</p></div>
            </a>
          </div>
        </li>
      ) : <li key={id}>
        <a className="offer" data-offer={id} href={href} aria-labelledby={`offer-${id}`} aria-describedby={`offer-${id}-text`}>
          <h3 id={`offer-${id}`}>{title}</h3>
          <div className="offer-media" aria-hidden="true">
            {id === "find" ? <div className="offer-slides">
              <ToolIllustration tool="contribute" />
              <ToolIllustration tool="comparison" />
              <FieldDayArt />
              <RetroArcadeArt />
              <GroveArt />
            </div> : id === "measure" ? <div className="offer-slides">
              <OfferImage src="/sample-assets/guide-figure-02.webp" fallback="/guides/iem-measurement/figure-02.webp"/>
              {showSlides && <GuideSlides/>}
            </div> : <div className="offer-phones">
              <OfferImage src="/android/screens/phone-eq/home.webp"/>
              {showSlides && <OfferImage src="/android/screens/phone-eq/create-eq.webp"/>}
              {showSlides && <OfferImage src="/android/screens/theme-tour/yinyangeq/main-eq.webp"/>}
            </div>}
          </div>
          <div className="offer-copy">
            <p id={`offer-${id}-text`}>{text}</p>
          </div>
        </a>
      </li>)}
    </ul>
  </section>
</main>;
}
