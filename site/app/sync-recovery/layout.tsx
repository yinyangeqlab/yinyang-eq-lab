import type { Metadata } from "next";
import { shareMetadata } from "@/lib/share-metadata";
export const metadata: Metadata = shareMetadata("/sync-recovery");
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
