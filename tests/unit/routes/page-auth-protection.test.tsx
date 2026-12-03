/**
 * Resource-level auth protection for every protected layout and page.
 *
 * The proxy no longer gates `/app` or `/admin` (Clerk deprecated
 * `createRouteMatcher`), so each layout and page must check auth itself,
 * before it touches any data.
 */
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import ChatLayout from "@/app/(chat)/layout";
import ChatPage from "@/app/(chat)/app/page";
import ConversationPage from "@/app/(chat)/app/c/[conversationId]/page";
import LibraryPage from "@/app/(chat)/app/library/page";
import NewConversationPage from "@/app/(chat)/app/new/page";
import OnboardingPage from "@/app/(chat)/app/onboarding/page";
import AppPlansPage from "@/app/(chat)/app/plans/page";
import AppProfilePage from "@/app/(chat)/app/profile/page";
import SettingsPage from "@/app/(chat)/app/settings/page";
import AdminDashboardPage from "@/app/(admin)/admin/page";
import AdminSettingsPage from "@/app/(admin)/admin/settings/page";
import AdminTransactionDetailPage from "@/app/(admin)/admin/transactions/[transactionId]/page";
import AdminTransactionsPage from "@/app/(admin)/admin/transactions/page";
import AdminUsagePage from "@/app/(admin)/admin/usage/page";
import AdminUserDetailPage from "@/app/(admin)/admin/users/[userId]/page";
import AdminUsersPage from "@/app/(admin)/admin/users/page";
import AdminWebsiteEditorPage from "@/app/(admin)/admin/website/[pageId]/page";
import AdminWebsitePage from "@/app/(admin)/admin/website/page";
import { requireAdminPageAccess } from "@/lib/utils/admin-auth";
import * as adminQueries from "@/lib/utils/admin-queries";
import { getEffectiveCurrencySymbol } from "@/lib/utils/effective-plan-config";
import { ensureUserSynced } from "@/lib/utils/ensure-user-synced";
import { getTaskByIdForUser } from "@/lib/utils/task-queries";
import { mockAuth } from "../test-support";

const ADMIN_GATE_ERROR = "ADMIN_GATE_REJECTED";

vi.mock("@clerk/nextjs/server", () => ({
  auth: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({ get: () => null })),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/utils/ensure-user-synced", () => ({
  ensureUserSynced: vi.fn(),
}));

vi.mock("@/lib/utils/task-queries", () => ({
  getTaskByIdForUser: vi.fn(),
}));

vi.mock("@/lib/utils/admin-auth", () => ({
  requireAdminPageAccess: vi.fn(),
}));

vi.mock("@/lib/utils/admin-queries", () => ({
  getAdminDashboardStats: vi.fn(),
  getAdminUsers: vi.fn(),
  getAdminUserDetail: vi.fn(),
  getAdminTransactions: vi.fn(),
  getAdminTransactionDetail: vi.fn(),
  getAdminUsageAnalytics: vi.fn(),
  getAdminSettingsSnapshot: vi.fn(),
  getAdminWebsitePages: vi.fn(),
  getAdminPublicPage: vi.fn(),
}));

vi.mock("@/lib/utils/effective-plan-config", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/utils/effective-plan-config")
  >()),
  getEffectiveCurrencySymbol: vi.fn(),
}));

// The auth check must run before any JSX is built, so these pages never
// reach their UI. Empty stubs keep the UI tree out of this suite (and out of
// the coverage report); a page that skipped its check would hit a missing
// export here and still fail the assertions below.
vi.mock("@/components/admin/admin-form-submit-button", () => ({}));
vi.mock("@/components/admin/admin-managed-form", () => ({}));
vi.mock("@/components/admin/settings/admin-limits-section", () => ({}));
vi.mock("@/components/admin/settings/admin-models-section", () => ({}));
vi.mock("@/components/admin/settings/admin-personas-section", () => ({}));
vi.mock("@/components/admin/settings/admin-pricing-section", () => ({}));
vi.mock("@/components/admin/settings/admin-promo-content-section", () => ({}));
vi.mock("@/components/admin/settings/admin-settings-tabs", () => ({}));
vi.mock("@/components/admin/settings/admin-stop-reasons-section", () => ({}));
vi.mock("@/components/admin/settings/admin-support-section", () => ({}));
vi.mock("@/components/admin/settings/admin-theme-section", () => ({}));
vi.mock(
  "@/components/admin/settings/admin-website-content-section",
  () => ({}),
);
vi.mock("@/components/admin/tiptap-editor", () => ({}));
vi.mock("@/components/admin/transactions/admin-transactions-table", () => ({}));
vi.mock("@/components/admin/users/admin-users-table", () => ({}));
vi.mock("@/components/admin/website/admin-website-manager", () => ({}));
vi.mock("@/components/chat/chat-header", () => ({}));
vi.mock("@/components/chat/ChatLayoutWrapper", () => ({}));
vi.mock("@/components/chat/chat-page-wrapper", () => ({}));
vi.mock("@/components/chat/chat-wrapper", () => ({}));
vi.mock("@/components/chat/library-tabs", () => ({}));
vi.mock("@/components/chat/onboarding/onboarding-wizard", () => ({}));
vi.mock("@/components/chat/settings/settings-form", () => ({}));
vi.mock("@/components/chat/sidebar/ChatSidebar", () => ({}));
vi.mock("@/components/layout/PageHead", () => ({}));
vi.mock("@/components/sections/profile/profile-billing", () => ({}));
vi.mock("@/components/sections/profile/profile-danger-zone", () => ({}));
vi.mock("@/components/sections/profile/profile-hero", () => ({}));
vi.mock("@/components/sections/profile/profile-hero-editor", () => ({}));
vi.mock("@/components/sections/profile/profile-usage", () => ({}));
vi.mock("@/components/sections/shared/FaqsSection", () => ({}));
vi.mock("@/components/sections/shared/PlansSection", () => ({}));
vi.mock("@/components/shared/account-load-error-state", () => ({}));
vi.mock("@/components/shared/Button", () => ({}));
vi.mock("@/components/shared/ChatAccountLoadErrorState", () => ({}));
vi.mock("@/components/shared/form-input", () => ({}));
vi.mock("@/components/shared/usage-metric-row", () => ({}));

type ServerComponentCall = () => Promise<ReactNode> | ReactNode;

const signedOutChatRoutes: Array<[string, ServerComponentCall]> = [
  ["(chat) layout", () => ChatLayout({ children: <div>Protected</div> })],
  ["/app", () => ChatPage({ searchParams: Promise.resolve({}) })],
  [
    "/app/c/[conversationId]",
    () =>
      ConversationPage({
        params: Promise.resolve({ conversationId: "task_123" }),
      }),
  ],
  ["/app/library", () => LibraryPage({ searchParams: Promise.resolve({}) })],
  ["/app/new", () => NewConversationPage()],
  ["/app/onboarding", () => OnboardingPage()],
  ["/app/plans", () => AppPlansPage()],
  ["/app/profile", () => AppProfilePage()],
  ["/app/settings", () => SettingsPage()],
];

const adminPages: Array<[string, ServerComponentCall]> = [
  ["/admin", () => AdminDashboardPage()],
  ["/admin/settings", () => AdminSettingsPage()],
  [
    "/admin/transactions",
    () => AdminTransactionsPage({ searchParams: Promise.resolve({}) }),
  ],
  [
    "/admin/transactions/[transactionId]",
    () =>
      AdminTransactionDetailPage({
        params: Promise.resolve({ transactionId: "txn_123" }),
      }),
  ],
  ["/admin/usage", () => AdminUsagePage()],
  ["/admin/users", () => AdminUsersPage({ searchParams: Promise.resolve({}) })],
  [
    "/admin/users/[userId]",
    () =>
      AdminUserDetailPage({ params: Promise.resolve({ userId: "user_123" }) }),
  ],
  ["/admin/website", () => AdminWebsitePage()],
  [
    "/admin/website/[pageId]",
    () =>
      AdminWebsiteEditorPage({ params: Promise.resolve({ pageId: "page_1" }) }),
  ],
];

describe("protected chat routes without a session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth(vi.mocked(auth), {
      userId: null,
      isAuthenticated: false,
    });
  });

  it.each(signedOutChatRoutes)(
    "%s redirects to /sign-in before loading any user data",
    async (_route, render) => {
      await expect(async () => render()).rejects.toThrow(
        "NEXT_REDIRECT:/sign-in",
      );

      expect(redirect).toHaveBeenCalledWith("/sign-in");
      expect(ensureUserSynced).not.toHaveBeenCalled();
      expect(getTaskByIdForUser).not.toHaveBeenCalled();
    },
  );
});

describe("admin pages check admin access themselves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdminPageAccess).mockRejectedValue(
      new Error(ADMIN_GATE_ERROR),
    );
  });

  it.each(adminPages)(
    "%s calls requireAdminPageAccess before loading admin data",
    async (_route, render) => {
      await expect(async () => render()).rejects.toThrow(ADMIN_GATE_ERROR);

      expect(requireAdminPageAccess).toHaveBeenCalledTimes(1);
      for (const query of Object.values(adminQueries)) {
        expect(query).not.toHaveBeenCalled();
      }
      expect(getEffectiveCurrencySymbol).not.toHaveBeenCalled();
    },
  );
});
