import { NextFetchEvent, NextRequest, NextResponse } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";

// Auth is enforced at the resource, not here: every protected layout, page,
// Route Handler and Server Action checks the session itself. Clerk deprecated
// path-based gating with createRouteMatcher(), because path matching can
// diverge from how Next.js routes requests. clerkMiddleware() stays because
// Clerk needs it to make auth() available downstream.
const clerkProxy = clerkMiddleware(async (_auth, req: NextRequest) => {
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-next-pathname", req.nextUrl.pathname);

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
});

export function proxy(request: NextRequest, event: NextFetchEvent) {
  return clerkProxy(request, event);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
