import "@/components/kit/theme.css";
import "@/components/kit/kit.css";
import "./guided.css";
import GuidedTuning from "./guided-tuning";

export const metadata = { title: "Guided personal EQ | YinYang EQ", robots: { index: false } };

// The guide stores its run in the browser and shares the starting-sound picker with Advanced tuning.
export default function GuidedTuningPage() {
  return <GuidedTuning/>;
}
