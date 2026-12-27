export const metadata = {
  title: "Page Not Found | YinYang EQ",
  description: "The link may have moved or the address may be incomplete.",
};

export default function NotFound() {
  return (
    <main className="reference-document">
      <h1>Page Not Found</h1>
      <p>The link may have moved or the address may be incomplete.</p>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- A fresh document can show the error page if a file is missing. */}
      <p><a href="/">Go to the YinYang EQ homepage</a></p>
    </main>
  );
}
