import AccountAutoSync from '@/components/account-auto-sync';
import AccountDeviceStatus from '@/components/account-device-status';
import AccountSyncManager from '@/components/account-sync-manager';
import ListeningAccountSignIn from '@/components/listening-account-signin';
import SyncRecoverySettings from '@/components/sync-recovery-settings';
import '@/components/kit/theme.css';
import '@/components/account-presentation.css';
import './sync.css';

// One column, in the order someone sets Sync up: this browser, the approved browsers, what is saved,
// adding another device, then recovery. The You menu above already says where this page is.
export default function Page() {
  return <main className="profile-page alpha-account sync-page">
    <header className="sync-heading">
      <h1>Sync &amp; devices</h1>
      <p>Sync saved listening data, measurements, EQs and settings across approved browsers.</p>
    </header>
    <ListeningAccountSignIn />
    <AccountAutoSync inline />
    <div id="approved-devices"><AccountDeviceStatus settingsPage promptCurrent /></div>
    <div id="saved-sync-data"><AccountSyncManager /></div>
    <nav className="sync-connect" aria-labelledby="sync-connect-title">
      <h2 id="sync-connect-title">Connect a device</h2>
      <div className="sync-connect-list">
        <a href="/sync">Link another browser</a>
        <a href="/companion-link">Android Companion</a>
      </div>
    </nav>
    <div className="sync-options">
      <SyncRecoverySettings />
      <details className="sync-policy">
        <summary>What syncs</summary>
        <p>Saved music details and fingerprints sync across browsers. Select your audio files again on each browser. Active playback and credentials stay on the current device.</p>
        <a href="/participation?review=1&return_to=/account-sync">Review data choices</a>
      </details>
    </div>
  </main>;
}
