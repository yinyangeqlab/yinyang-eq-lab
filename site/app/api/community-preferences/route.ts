import { COMMUNITY_METHOD } from "@/lib/community-method";
// No participant-level or unvalidated numerical community results are public.
export async function GET() { return Response.json({ method: COMMUNITY_METHOD, publicReady: false, status: 'validation-pilot', message: 'Community Preferences is collecting prospective, separately opted-in evidence. Public numeric results await independent listener validation and privacy review.' }, { headers: { 'Cache-Control': 'no-store' } }); }
