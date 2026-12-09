import "@/components/kit/theme.css";
import "@/components/kit/kit.css";
import "./guided.css";
import GuidedTuning from "./guided-tuning";

export const metadata = { title: "Guided tuning (prototype) | YinYang EQ", robots: { index: false } };

// Local prototype of the guided Personal EQ flow. It sits beside the Tune editor and sends nothing anywhere.
export default function GuidedTuningPage() {
  return <GuidedTuning/>;
}
