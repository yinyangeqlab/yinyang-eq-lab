"use client";

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { mountSample } from '@/components/first-listen/audio';
import ToolIllustration from '@/components/first-listen/tool-illustration';
import '@/components/first-listen/home.css';
import '@/components/first-listen/tool-motion.css';
import { Eye, EyeOff, Pause, Play } from 'lucide-react';
import { CompanionAppIcons, DownloadAppManager } from '@/components/companion-app-brand';
import WelcomeLandscape from '@/components/welcome-landscape';
import WelcomeWallpapers from '@/components/welcome-wallpapers';
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from '@/lib/display-preferences';
import '@/app/welcome.css';

const destinations = [
  { id: "ranking", title: "Personal EQ ranking", description: "Pick your favorite sound in each matchup.", action: "Set up a personal tournament", href: "/shootout/personal" },
  { id: "tuning", title: "Personal EQ tuning", description: "Adjust bass, mids and treble as you listen.", action: "Start tuning", href: "/preference-tuning" },
  { id: "comparison", title: "Compare EQs", description: "Compare two EQ presets side by side.", action: "Compare two presets", href: "/eq-compare" },
  { id: "contribute", title: "Contribute to public EQ rankings", description: "Cast your vote in a blind listening test.", action: "Open blind listening test", href: "/shootout?mode=blind" },
] as const;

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

function Panorama() {
  const preferences = parseDisplayPreferences(useSyncExternalStore(subscribeDisplayPreferences, displayPreferencesSnapshot, () => '{}'));
  const systemReduced = useSyncExternalStore(subscribeMotion, () => matchMedia(reducedMotionQuery).matches, () => false);
  const panorama = useSyncExternalStore(subscribePanorama, () => matchMedia(panoramaQuery).matches, () => false);
  const running = !systemReduced && preferences.motion !== 'reduced';
  const motionLabel = running ? 'Pause motion' : 'Resume motion';
  const flightsLabel = preferences.welcomeFlights ? 'Hide carpets' : 'Show carpets';
  return <>
    <section id="scene" className="landscape" aria-label="Animated YinYang EQ landscape">
      <WelcomeLandscape running={running} showFlights={preferences.welcomeFlights} preserveStillSky panorama={panorama} />
    </section>
    {systemReduced ? null : <div className="scene-controls" role="group" aria-label="Landscape controls">
      <button type="button" className="motion-control" aria-label={motionLabel} aria-describedby="motion-benefit"
        onClick={() => writeDisplayPreferences({ motion: running ? 'reduced' : 'auto' })}>
        <span className="scene-control-face">{running ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}{motionLabel}</span>
        <small id="motion-benefit">{running ? 'Saves battery & compute' : 'Saving battery & compute'}</small>
      </button>
      <button type="button" disabled={!running} onClick={() => writeDisplayPreferences({ welcomeFlights: !preferences.welcomeFlights })}>
        <span className="scene-control-face">{preferences.welcomeFlights ? <EyeOff aria-hidden="true"/> : <Eye aria-hidden="true"/>}{flightsLabel}</span>
      </button>
    </div>}
  </>;
}

export default function FirstListenHome() {
  const root = useRef<HTMLElement>(null);
  const toolGrid = useRef<HTMLElement>(null);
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
  return <main ref={root} id="first-listen-home">
  <Panorama />
  <div className="frame">
  <section className="first" aria-labelledby="home-title">
    <div className="intro">
      <h1 id="home-title">Compare two headphone <span>sounds.</span></h1>
      <p className="lead">Hear the same part of a song with two EQ settings and pick the one you prefer.</p>
      <p className="headphone-note">Start at a comfortable volume.</p>
    </div>
    <section className="player" id="sample" tabIndex={-1} aria-labelledby="sample-title">
      <div className="desk">
        <div className="track"><h2 id="sample-title">A/B audio preview</h2><span className="time"><span id="clock">0:00</span> / 0:12</span></div>
        <p className="sr-only" id="sample-status" role="status" />
        <div className="timeline">
          <button id="transport" aria-label="Play sample" title="Play sample"><span className="play-icon" aria-hidden="true"></span></button>
          <div className="rail"><canvas aria-hidden="true"></canvas><input id="seek" type="range" aria-label="Sample position" aria-valuetext="0 seconds" min="0" max="11.99" step="0.01" defaultValue="0" /></div>
        </div>
        <div className="channels" role="group" aria-label="Listen with either EQ setting">
          <button type="button" data-side="A" aria-pressed="false">Sound A</button>
          <button type="button" data-side="B" aria-pressed="false">Sound B</button>
        </div>
      </div>
    </section>
  </section>
  <section className="home-tools" aria-labelledby="listening-tools-title">
    <h2 id="listening-tools-title">Listening tools</h2>
    {/* Each card is one link, named by the action it takes; the title and description add context. */}
    <nav ref={toolGrid} id="listening-tools" className="destination-grid" aria-labelledby="listening-tools-title">
      {destinations.map(({ id, title, description, action, href }) => (
        <a key={id} href={href} className="destination-panel" data-tool={id}
          aria-labelledby={`tool-${id}-action`} aria-describedby={`tool-${id} tool-${id}-description`}>
          <ToolIllustration tool={id} />
          <div className="destination-copy">
            <h3 id={`tool-${id}`}>{title}</h3>
            <p id={`tool-${id}-description`}>{description}</p>
            <span id={`tool-${id}-action`} className="destination-action">{action}</span>
          </div>
        </a>
      ))}
    </nav>
  </section>
  <section className="home-companion" aria-labelledby="home-companion-title">
    <CompanionAppIcons/>
    <h2 id="home-companion-title">EQ apps for Android</h2>
    <p className="home-companion-copy">Build and manage presets for the Qudelix 5K and 5K Plus, or use Phone EQ for system-wide equalization on your phone.</p>
    <div className="home-companion-actions">
      <DownloadAppManager className="home-manager-download"/>
      <a className="companion-more" href="/android#trailer">Watch trailer</a>
      <a className="companion-more" href="/android">See app features</a>
    </div>
    <p className="home-companion-hint">Install and update Companion and Phone EQ with App Manager.</p>
  </section>
  <WelcomeWallpapers />
  </div>
</main>;
}
