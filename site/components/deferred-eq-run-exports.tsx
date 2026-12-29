"use client";
import type { ComponentProps } from "react";
import type EqRunExports from "./eq-run-exports";
import LoadPart from "./load-part";

// Fitting and file export are only available once a comparison has a result.
const loadExports = () => import("./eq-run-exports");

export default function DeferredEqRunExports(props: ComponentProps<typeof EqRunExports>) {
  return <LoadPart name="EQ exports" load={loadExports} props={props}
    loading={<p role="status">Loading EQ exports…</p>}/>;
}
