import ListeningAccountSignIn from "@/components/listening-account-signin";
import ProfileDeviceSignIn from "@/components/profile-device-signin";
import AccountPageHeading from "@/components/account-page-heading";
export default function Page(){
  return <main className="profile-page alpha-account">
    <AccountPageHeading eyebrow="Private listening account" title="Sign Into YinYangEQ" backHref="/" backLabel="Welcome">
      <p>
        This is the owner’s participant account. It has no admin privileges. Connect new devices from a browser already
        signed into your account. A private recovery approval is available if you need it.
      </p>
    </AccountPageHeading>
    <ListeningAccountSignIn/>
    <section aria-label="Device sign-in"><ProfileDeviceSignIn /></section>
    <p className="account-scope-note">
      For an ordinary participant browser, use <a href="/sync">browser linking</a>
      . A device name or listener nickname never grants account access.
    </p>
  </main>;
}
