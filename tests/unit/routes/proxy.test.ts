import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { NextFetchEvent } from "next/server";

const authState = vi.hoisted(() => ({
  userId: null as string | null,
  role: null as string | null,
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware: (
    handler: (
      auth: () => Promise<{
        userId: string | null;
        sessionClaims?: { metadata?: { role?: string } };
      }>,
      req: NextRequest,
    ) => unknown,
  ) => {
    return (req: NextRequest) =>
      handler(
        async () => ({
          userId: authState.userId,
          sessionClaims: authState.role
            ? { metadata: { role: authState.role } }
            : undefined,
        }),
        req,
      );
  },
}));

import { proxy } from "@/proxy";

const mockEvent = {} as NextFetchEvent;

function expectPassThrough(
  response: Response | null | undefined | void,
  pathname: string,
) {
  expect(response?.status).toBe(200);
  expect(response?.headers.get("x-middleware-next")).toBe("1");
  expect(response?.headers.get("location")).toBeNull();
  expect(response?.headers.get("x-middleware-request-x-next-pathname")).toBe(
    pathname,
  );
}

describe("proxy", () => {
  beforeEach(() => {
    authState.userId = null;
    authState.role = null;
  });

  it("allows unauthenticated access to public routes", async () => {
    const request = new NextRequest("http://localhost:3000/");
    const response = await proxy(request, mockEvent);

    expect(response?.status).toBe(200);
    expect(response?.headers.get("x-middleware-next")).toBe("1");
    expect(response?.headers.get("x-middleware-request-x-next-pathname")).toBe(
      "/",
    );
  });

  it("allows unauthenticated webhook requests for Stripe and Clerk", async () => {
    const stripeWebhookRequest = new NextRequest(
      "http://localhost:3000/api/webhooks/stripe",
    );
    const clerkWebhookRequest = new NextRequest(
      "http://localhost:3000/api/webhooks/clerk",
    );

    const stripeResponse = await proxy(stripeWebhookRequest, mockEvent);
    const clerkResponse = await proxy(clerkWebhookRequest, mockEvent);

    expect(stripeResponse?.status).toBe(200);
    expect(stripeResponse?.headers.get("x-middleware-next")).toBe("1");
    expect(
      stripeResponse?.headers.get("x-middleware-request-x-next-pathname"),
    ).toBe("/api/webhooks/stripe");

    expect(clerkResponse?.status).toBe(200);
    expect(clerkResponse?.headers.get("x-middleware-next")).toBe("1");
    expect(
      clerkResponse?.headers.get("x-middleware-request-x-next-pathname"),
    ).toBe("/api/webhooks/clerk");
  });

  it("allows unauthenticated access to status routes", async () => {
    const unauthRequest = new NextRequest("http://localhost:3000/401");
    const forbiddenRequest = new NextRequest("http://localhost:3000/403");
    const serverErrorRequest = new NextRequest("http://localhost:3000/500");

    const unauthResponse = await proxy(unauthRequest, mockEvent);
    const forbiddenResponse = await proxy(forbiddenRequest, mockEvent);
    const serverErrorResponse = await proxy(serverErrorRequest, mockEvent);

    expect(unauthResponse?.status).toBe(200);
    expect(
      unauthResponse?.headers.get("x-middleware-request-x-next-pathname"),
    ).toBe("/401");

    expect(forbiddenResponse?.status).toBe(200);
    expect(
      forbiddenResponse?.headers.get("x-middleware-request-x-next-pathname"),
    ).toBe("/403");

    expect(serverErrorResponse?.status).toBe(200);
    expect(
      serverErrorResponse?.headers.get("x-middleware-request-x-next-pathname"),
    ).toBe("/500");
  });

  it("allows unknown unauthenticated routes so Next.js can render 404", async () => {
    const request = new NextRequest(
      "http://localhost:3000/this-route-does-not-exist",
    );
    const response = await proxy(request, mockEvent);

    expect(response?.status).toBe(200);
    expect(response?.headers.get("x-middleware-next")).toBe("1");
    expect(response?.headers.get("x-middleware-request-x-next-pathname")).toBe(
      "/this-route-does-not-exist",
    );
  });

  // Auth is enforced by each layout, page, Route Handler and Server Action
  // (see page-auth-protection.test.tsx), not by path matching in the proxy.
  it.each([
    "/app",
    "/app/profile",
    "/app/c/task_123",
    "/admin",
    "/admin/users",
  ])(
    "passes signed-out requests for %s through to the resource's own auth check",
    async (pathname) => {
      const response = await proxy(
        new NextRequest(`http://localhost:3000${pathname}`),
        mockEvent,
      );

      expectPassThrough(response, pathname);
    },
  );

  it.each([
    ["a signed-in non-admin", "user"],
    ["an admin", "admin"],
  ])("passes %s through to /admin", async (_label, role) => {
    authState.userId = "user_123";
    authState.role = role;

    const response = await proxy(
      new NextRequest("http://localhost:3000/admin"),
      mockEvent,
    );

    expectPassThrough(response, "/admin");
  });

  it("overwrites a client-supplied x-next-pathname header", async () => {
    const response = await proxy(
      new NextRequest("http://localhost:3000/app/settings", {
        headers: { "x-next-pathname": "/app/onboarding" },
      }),
      mockEvent,
    );

    expectPassThrough(response, "/app/settings");
  });
});
