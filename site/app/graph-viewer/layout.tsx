import type { Metadata } from "next";
import { shareMetadata } from "@/lib/share-metadata";

export const metadata: Metadata = shareMetadata("/graph-viewer");

export default function GraphViewerLayout({ children }: { children: React.ReactNode }) { return children; }
