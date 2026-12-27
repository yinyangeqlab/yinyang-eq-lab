import Link from "next/link";
import { Bug, FilePlus2, Lightbulb } from "lucide-react";
import { bugReportUrl, featureRequestUrl, formatRequestUrl } from "@/lib/release-info";
import DisplayPreferencesPanel from "@/components/display-preferences-panel";
import { shareMetadata } from "@/lib/share-metadata";
import "./help.css";

export const metadata = shareMetadata("/shortcuts");

const shortcuts = [
  ["Space", "Play or pause the active listening player."],
  ["1 / 2", "Select target A or B. The adjacent number keys keep both choices close together."],
  ["S", "Switch to the other sample."],
  ["A / B", "Alternative keys for selecting A or B."],
  ["← / →", "Seek a quarter second in the active comparison. Native sliders keep their own arrow controls."],
  ["Shift + ← / →", "Seek one second in the active comparison."],
  ["[ / ]", "Set the start or end of a loop at the playhead of the homepage sample while its position slider is focused. Escape ends the loop."],
  ["Ctrl / ⌘ + Z", "Undo an Advanced Tuning adjustment."],
  ["Ctrl / ⌘ + Shift + Z", "Redo an Advanced Tuning adjustment."],
  ["Shift + drag", "Toggle between exact-point and whole-region curve dragging in Advanced Tuning."],
  ["Tab / Shift + Tab", "Move between available controls. Enter or Space activates the focused button."],
  ["Escape", "Close supported dialogs or the Settings menu and return to its button."],
];

const reports = [
  { href: bugReportUrl, Icon: Bug, title: "Report a problem", text: "Something broke or looks wrong." },
  { href: featureRequestUrl, Icon: Lightbulb, title: "Suggest an idea", text: "Tell us what would make the site better." },
  {
    id: "request-a-format",
    href: formatRequestUrl,
    Icon: FilePlus2,
    title: "Ask for a file format",
    text: "Your EQ app needs a preset file we don’t make yet."
  },
];

export default function Shortcuts() {
  return <main className="alpha-help-page">
    <h1>Help &amp; Hotkeys</h1>
    <p>
      <Link href="/glossary" prefetch={false}>Glossary</Link> — a reference for targets, measurements, EQ and the other terms used here.
    </p>
    <section className="sound-guide">
      <h2>Your First Listen</h2>
      <ol>
        <li>
          Open Personal Tournament and search for your exact headphone brand and model. The saved measurement helps
          calculate its sound settings.
        </li>
        <li>Choose whether to share your results. Every tool works either way.</li>
        <li>Choose a library song or audio from your device. Set a comfortable volume and turn off other EQ or sound presets.</li>
        <li>Press Play both to hear the same short section on A and B. Choose the sound you enjoy more, or no preference.</li>
        <li>Read the save message, then compare another pair or view your favorites so far.</li>
      </ol>
      <p>
        EQ adjusts the balance of bass, voices and higher sounds. A target is the desired balance; a measurement
        describes the headphones; a preset is the resulting set of adjustments.
      </p>
      <Link href="/listen?mode=personal" prefetch={false}>Find a sound I like</Link>
    </section>
    <h2>Hotkeys</h2>
    <p>
      Playback hotkeys apply to the active comparison. They do not override typing, native form controls, a concealed
      player or an open dialog. “Anywhere on this page” applies to supported keys on this page; “After using the player”
      requires focus or a click in its playback area. Shared shootouts use Space or S to switch sides, while the main
      player and Tuning use Space to play or pause. The A/B EQs page currently uses on-screen controls.
    </p>
    <table className="alpha-help-table">
      <thead><tr><th scope="col">Key</th><th scope="col">Action</th></tr></thead>
      <tbody>{shortcuts.map(([key, action]) => <tr key={key}><td><kbd>{key}</kbd></td><td>{action}</td></tr>)}</tbody>
    </table>
    <p>
      Choose where hotkeys work in Hotkey Settings below, under the player in Advanced Tuning, or under More in Compare.
      Keys keep working after a mouse click; Space still presses a button you reached with Tab. In the Peak &amp; Dip
      Finder, keys work while its player has the focus, and the arrow keys change the frequency.
    </p>
    <DisplayPreferencesPanel/>
    <section className="alpha-help-card help-report" id="report-or-request" aria-labelledby="report-or-request-title">
      <h2 id="report-or-request-title">Report or Request</h2>
      <ul className="help-actions">{reports.map(({ id, href, Icon, title, text }) => <li key={title} id={id}>
        <a className="help-action" href={href} target="_blank" rel="noopener noreferrer">
          <Icon className="help-action-icon" aria-hidden="true" />
          <strong>{title}</strong>
          <span>{text}</span>
        </a></li>)}</ul>
      <p className="help-public">
        <strong>These open GitHub, which is public.</strong> Leave out personal data, sign-in codes, private presets,
        audio and account links. Use made-up examples when reporting a file problem. Please don’t post security problems
        there; a private channel for them has not been confirmed yet.
      </p>
    </section>
    <section className="alpha-help-card" aria-labelledby="more-help-title">
      <h2 id="more-help-title">More Help</h2>
      <dl className="help-more">
        <div>
          <dt>No GitHub account?</dt>
          <dd><a href="mailto:yinyangeqlab@gmail.com?subject=YinYang%20EQ%20feedback">Email us your feedback</a></dd>
        </div>
        <div>
          <dt>Your data and privacy</dt>
          <dd>
            <Link href="/my-data" prefetch={false}>See or delete your data</Link>
            <Link href="/privacy" prefetch={false}>Privacy Notice</Link>
            <Link href="/privacy#privacy-access-storage-and-contact" prefetch={false}>Private contact</Link>
          </dd>
        </div>
        <div>
          <dt>How the site works</dt>
          <dd>
            <a href="https://github.com/yinyangeqlab/yinyang-eq-lab/blob/main/README.md" target="_blank" rel="noopener noreferrer">
              Read the project guide on GitHub
            </a>
          </dd>
        </div>
      </dl>
    </section>
  </main>;
}
