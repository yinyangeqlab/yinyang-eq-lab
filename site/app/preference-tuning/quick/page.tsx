import type { Metadata } from "next";
import { shareMetadata } from "@/lib/share-metadata";
export const metadata: Metadata = shareMetadata("/preference-tuning/quick");
// Like Advanced Tuning, the shared site layout draws this page, so music and the result carry over between the two.
export default function QuickAutoEqPage() {
  return null;
}
