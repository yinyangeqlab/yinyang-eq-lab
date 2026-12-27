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
      <h1>Sync &amp; Devices</h1>
      <nav className="collection-tools" aria-label="Sync sections"><a href="#approved-devices">Devices</a><a href="#saved-sync-data">Saved data</a><a href="#sync-connect-title">Connect</a><a href="#sync-options">Recovery</a></nav>
    </header>
    <ListeningAccountSignIn />
    <AccountAutoSync inline />
    <div id="approved-devices"><AccountDeviceStatus settingsPage promptCurrent /></div>
    <div id="saved-sync-data"><AccountSyncManager /></div>
    <nav className="sync-connect" aria-labelledby="sync-connect-title">
      <h2 id="sync-connect-title">Connect a Device</h2>
      <div className="sync-connect-list">
        <a className="account-quiet-link" href="/sync">Link another browser</a>
        <a className="account-quiet-link" href="/companion-link">Linked phones</a>
      </div>
    </nav>
    <div className="sync-options" id="sync-options">
      <SyncRecoverySettings />
      <details className="sync-policy">
        <summary>What syncs</summary>
        <p>Saved music details and fingerprints sync across browsers. Select your audio files again on each browser. Active playback and credentials stay on the current device.</p>
        <a href="/participation?review=1&return_to=/account-sync">Review data choices</a>
      </details>
    </div>
  </main>;
}
