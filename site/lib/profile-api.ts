import { requestInputResponse } from "@/lib/request-json";
export const profileHeaders={"Cache-Control":"private, no-store","Vary":"Cookie","X-Content-Type-Options":"nosniff"};
/** For the two routes that publish entries of a profile. */
export const PUBLICATION_UNCONFIRMED="The site could not answer just now. No publication was confirmed. Try again in a minute.";
/** A failure can follow a write, so the text does not say that nothing was changed. */
export function profileFailure(error:unknown,unavailable="The site could not answer just now. Try again in a minute."){const response=requestInputResponse(error)||Response.json({error:unavailable},{status:503});for(const [key,value]of Object.entries(profileHeaders))response.headers.set(key,value);return response;}
export function profilePageNumber(request:Request){return Math.max(1,Math.min(1000,Number.parseInt(new URL(request.url).searchParams.get("page")||"1",10)||1));}
