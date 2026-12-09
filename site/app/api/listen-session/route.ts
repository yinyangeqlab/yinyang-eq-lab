import { getChatGPTUser } from "@/app/chatgpt-auth";
// Listen asks this before it opens a test. Only listening access counts: the private gate forwards this
// route only with a listener or admin session and passes that identity on. A data-management session alone
// (the longer-lived My data cookie) is refused at the gate, so Listen offers Continue or Sign in instead.
export async function GET() {
  const listener = await getChatGPTUser();
  return Response.json({ listening: listener !== null }, { status: listener ? 200 : 401, headers: { "Cache-Control": "private, no-store", "Vary": "Cookie" } });
}
