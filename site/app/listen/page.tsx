import { Suspense } from "react";
import ListenScreen from "@/components/listen/listen-screen";

export default function ListenPage() {
  return <Suspense fallback={null}><ListenScreen/></Suspense>;
}
