import type { IdentityAuth } from "./auth";
import { json } from "./http";

type Session = NonNullable<Awaited<ReturnType<IdentityAuth["api"]["getSession"]>>>;
type SignedIn = Session & { user: Session["user"] & { realmsId: string } };
type SessionRefusal = { error: "authentication_unavailable"; status: 503 } | { error: "unauthorized"; status: 401 };

export const signedInSession = async (request: Request, auth: IdentityAuth): Promise<SignedIn | SessionRefusal> => {
  const session = await Promise.resolve()
    .then(() => auth.api.getSession({ headers: request.headers }))
    .catch(() => undefined);
  if (session === undefined) return { error: "authentication_unavailable", status: 503 };
  const realmsId = session?.user.realmsId;
  return realmsId ? { ...session, user: { ...session.user, realmsId } } : { error: "unauthorized", status: 401 };
};

export const isSessionRefusal = (signedIn: SignedIn | SessionRefusal): signedIn is SessionRefusal =>
  "error" in signedIn;

export const signedInRealmsId = async (request: Request, auth: IdentityAuth): Promise<string | Response> => {
  const signedIn = await signedInSession(request, auth);
  return isSessionRefusal(signedIn) ? json({ error: signedIn.error }, signedIn.status) : signedIn.user.realmsId;
};
