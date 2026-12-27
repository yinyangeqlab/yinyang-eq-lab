export default function PlaybackEdgeToggle({ expanded, playing, onToggle, label = "playback", controls }: {
  expanded: boolean;
  playing: boolean;
  onToggle: () => void;
  label?: string;
  controls?: string;
}) {
  const action = expanded ? `Hide ${label}` : `Show ${label} · ${playing ? "playing" : "paused"}`;
  return <button
    type="button"
    className="edge-panel-toggle"
    aria-label={action}
    title={action}
    aria-expanded={expanded}
    aria-controls={controls}
    onClick={onToggle}
  >
    <span className="edge-spectrum" aria-hidden="true"><i/><i/><i/><i/></span>
    <span className="alpha-edge-label">{action}</span>
    <span className="edge-collapse-arrow" aria-hidden="true">−</span>
  </button>;
}
