import SiteBetaNotice from "@/components/site-beta-notice";
import { bugReportUrl, buildLabel, repositoryUrl } from "@/lib/release-info";

const repository = `${repositoryUrl}/blob/main`;

// Tool pages get the short footer (owner, 2026-12-12: the full footer on every page was excessive). The
// homepage and the reference pages (About, Privacy, Terms, Version, licences, credits, guides) keep the full one.
// /shootout also covers Leaderboards, which shares its path.
const TOOL_PAGE = /^\/(?:listen|shootout|preference-tuning|personal-tuning|ear-tuning|music-library|test-history|you|my-data|my-profile|profile-access|account-sync|sync-recovery|companion-link)(?:\/|$)/;

/** The short footer keeps the beta notice, the legal links and both licence attributions. Bug reporting,
 * contact and the full list stay one step away on Version & release notes and About us. */
function CompactFooter() {
  return <footer className="site-data-footer" data-compact="" aria-label="Site footer">
    <div className="site-footer-inner">
      <SiteBetaNotice />
      <nav className="site-footer-compact" aria-label="Footer links">
        <a href="/privacy">Privacy notice</a>
        <a href="/terms">Terms of use</a>
        <a href="/software-licenses">Software licenses · PEQdB</a>
        <a href="/about">About us</a>
        <a href="/version">Version &amp; release notes <small>{buildLabel}</small></a>
      </nav>
      <p className="site-footer-license">© 2026 Yin Yang EQ Lab. Original software code is reusable under <a href={`${repository}/LICENSE`}>Apache 2.0</a>, subject to its terms and notices. The code license does not cover branding, artwork, music, target curves, measurements or third-party materials: <a href={`${repository}/LICENSE_SCOPE.md`}>Reuse &amp; licensing</a>. AutoEQ engine: © 2026 PEQdB Inc. · LGPL-3.0-or-later.</p>
    </div>
  </footer>;
}

// The admin sign-in link stays off the public homepage, as in update242.
export default function SiteDataFooter({ pathname }: { pathname?: string | null }) {
  if (pathname && TOOL_PAGE.test(pathname)) return <CompactFooter />;
  return <footer className="site-data-footer" aria-label="Site footer">
    <div className="site-footer-inner">
      <SiteBetaNotice />
      <nav className="site-footer-links" aria-label="Footer links">
        <div>
          <strong>Project</strong>
          <a href="/about">About us</a>
          <a href="/android">Android apps</a>
          <a className="site-footer-version" href="/version">
            Version &amp; release notes
            <small>{buildLabel}</small>
          </a>
          <a href={repositoryUrl} target="_blank" rel="noopener noreferrer">Source code on GitHub</a>
        </div>
        <div>
          <strong>Contact</strong>
          <a href="mailto:yinyangeqlab@gmail.com">Email Yin Yang EQ Lab</a>
          <a href={bugReportUrl} target="_blank" rel="noopener noreferrer">Report a bug on GitHub</a>
          <small>Bug reports are public. Leave out personal data.</small>
        </div>
        <div>
          <strong>Data &amp; privacy</strong>
          <a href="/terms">Terms of use</a>
          <a href="/privacy">Privacy notice</a>
          <a href="/my-data">My data</a>
          <a href="/account-sync">Sync &amp; devices</a>
        </div>
        <div>
          <strong>Credits &amp; licensing</strong>
          <a href="/software-licenses">Software licenses · PEQdB</a>
          <a href="/curve-credits">Curve credits</a>
          <a href={`${repository}/LICENSE_SCOPE.md`}>Reuse &amp; licensing</a>
          <a href={`${repository}/THIRD_PARTY.md`}>Third-party notices</a>
        </div>
      </nav>
      <div className="site-footer-meta">
        <div>
          <p className="site-footer-license">© 2026 Yin Yang EQ Lab. Original software code is reusable under <a href={`${repository}/LICENSE`}>Apache 2.0</a>, including commercially, subject to its terms and notices. Original branding, artwork, site copy and visual design are reserved unless separately licensed. Music, target curves, measurements and third-party materials have their own rights and notices; the code license does not grant permission to reuse them.</p>
          <p className="site-footer-license">AutoEQ engine: © 2026 PEQdB Inc. · LGPL-3.0-or-later.</p>
        </div>
      </div>
    </div>
  </footer>;
}
