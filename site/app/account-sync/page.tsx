import AccountAutoSync from '@/components/account-auto-sync';
import AccountDeviceStatus from '@/components/account-device-status';
import AccountSyncManager from '@/components/account-sync-manager';
import ListeningAccountSignIn from '@/components/listening-account-signin';
import SyncRecoverySettings from '@/components/sync-recovery-settings';
import '@/components/account-presentation.css';
import './sync.css';

export default function Page() {
  return <main className="profile-page alpha-account sync-page">
    <header className="sync-heading">
      <a href="/my-data">My data</a>
      <h1>Sync &amp; devices</h1>
      <p>Sync saved listening data, measurements, EQs and settings across approved browsers.</p>
    </header>
    <ListeningAccountSignIn />
    <AccountAutoSync inline />
    <div className="sync-workspace">
      <nav className="sync-connect" aria-labelledby="sync-connect-title">
        <h2 id="sync-connect-title">Connect a device</h2>
        <a href="/sync">Link another browser</a>
        <a href="/companion-link">Android Companion</a>
      </nav>
      <div className="sync-browser-panel">
        <div id="approved-devices"><AccountDeviceStatus settingsPage promptCurrent /></div>
        <div id="saved-sync-data"><AccountSyncManager /></div>
      </div>
      <aside className="sync-options" aria-label="Recovery and data choices">
        <SyncRecoverySettings />
        <details className="sync-policy">
          <summary>What syncs</summary>
          <p>Saved music details and fingerprints sync across browsers. Select your audio files again on each browser. Active playback and credentials stay on the current device.</p>
          <a href="/participation?review=1&return_to=/account-sync">Review data choices</a>
        </details>
      </aside>
    </div>
  </main>;
}
