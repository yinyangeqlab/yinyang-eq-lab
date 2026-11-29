import { releaseInfo, versionLabel } from "@/lib/release-info";

export default function SiteVersionBadge() {
  return <span className="site-version-pill">{versionLabel} {releaseInfo.build.preview ? "Preview" : releaseInfo.channel}</span>;
}
