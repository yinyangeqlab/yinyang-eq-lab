import "@/components/kit/theme.css";
import "@/components/kit/kit.css";
import "./guided.css";
import GuidedTuning from "./guided-tuning";
import { shareMetadata } from "@/lib/share-metadata";

export const metadata = shareMetadata("/preference-tuning/guided");

// The guide stores its run in the browser and shares the starting-sound picker with Advanced Tuning.
export default function GuidedTuningPage() {
  return <GuidedTuning/>;
}
