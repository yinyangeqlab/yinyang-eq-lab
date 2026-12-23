import Link from "next/link";
import { Headphones, SlidersHorizontal, Trophy } from "lucide-react";
import { shareMetadata } from "@/lib/share-metadata";
import { listenHref } from "@/lib/site-nav";
import AboutScene from "./about-scene";
import "@/components/kit/kit.css";
import "./style.css";

export const metadata = shareMetadata("/about");

// What the site does and why it works that way, in the order someone would use it. Each panel is one link.
const parts = [
  { icon: Headphones, title: "Let Your Ears Decide", href: listenHref("blind"),
    text: "Start with a song you know and switch between two sounds on the same passage. Blind tests hide the names and shuffle which is A and which is B, so you judge the sound instead of the label." },
  { icon: SlidersHorizontal, title: "Fit It to Your Headphones", href: "/preference-tuning/quick",
    text: "A target is the overall sound balance an EQ aims for. Every pair of headphones starts somewhere different, so each target is fitted to a measurement of yours. You can also tune a sound of your own by ear." },
  { icon: Trophy, title: "Compare Notes with Others", href: "/shootout?tab=rankings",
    text: "Blind votes from people who agree to take part build the public rankings. Each person’s repeat votes are averaged, so voting often doesn’t count for more. The final call is always yours." },
] as const;

export default function AboutPage() {
  return <main className="about-page">
    <AboutScene>
      <div className="intro">
        <h1 id="about-title">About YinYang EQ</h1>
        <p>A listening lab for anyone curious about how their headphones sound.</p>
      </div>
    </AboutScene>
    <div className="about-body">
      <ul className="about-parts">{parts.map(({ icon: Icon, title, text, href }) => <li key={title}>
        <Link className="yy-surface about-part" href={href}><Icon size={26} strokeWidth={1.75} aria-hidden="true"/><h2>{title}</h2><p>{text}</p></Link></li>)}</ul>
      <div className="about-notes">
        <section><h2>The Mountains Follow the Music</h2>
          <p>On the homepage, light runs along the ridge with each beat, on the side you are hearing. Red is Sound A and blue is Sound B, here and in every comparison on the site. The yin-yang stands for the balance an EQ is after: bass and treble in proportion, tuned to your ears.</p></section>
        <section><h2>Who Makes It</h2>
          <p>YinYang EQ is made by Yin Yang EQ Lab. It is free and noncommercial, and its source code is public. Music files you add for listening stay on your device, and participant data isn’t sold or used for advertising.</p></section>
      </div>
    </div>
  </main>;
}
