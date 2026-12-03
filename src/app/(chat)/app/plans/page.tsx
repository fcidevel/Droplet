import Faqs from "@/components/sections/shared/FaqsSection";
import ChatPageWrapper from "@/components/chat/chat-page-wrapper";
import PlansSection from "@/components/sections/shared/PlansSection";
import { ensureUserSynced } from "@/lib/utils/ensure-user-synced";
import { auth } from "@clerk/nextjs/server";
import { buildPlans } from "@/constants/plans";
import { getEffectiveFaqContent } from "@/lib/utils/effective-faq-content";
import {
  getEffectivePlanConfig,
  getEffectiveSupportEmail,
} from "@/lib/utils/effective-plan-config";
import { getEffectiveStripeBillingConfig } from "@/lib/utils/effective-stripe-billing-config";
import { getEffectivePersonaAccessByPlan } from "@/lib/utils/effective-persona-access";
import { getEffectivePromoContent } from "@/lib/utils/effective-promo-content";
import PageHead from "@/components/layout/PageHead";
import AccountLoadErrorState from "@/components/shared/account-load-error-state";
import { redirect } from "next/navigation";

export default async function AppPlansPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  const userData = await ensureUserSynced(userId);
  const [
    effectivePlanConfig,
    personaAccessByPlan,
    supportEmail,
    promoContent,
    stripeBillingConfig,
  ] = await Promise.all([
    getEffectivePlanConfig(),
    getEffectivePersonaAccessByPlan(),
    getEffectiveSupportEmail(),
    getEffectivePromoContent(),
    getEffectiveStripeBillingConfig(),
  ]);
  const plans = buildPlans({
    pricing: effectivePlanConfig.pricing,
    limits: effectivePlanConfig.limits,
    personaAccess: personaAccessByPlan,
    trialLimits: effectivePlanConfig.trialLimits,
  });
  const faqs = await getEffectiveFaqContent({
    pricing: effectivePlanConfig.pricing,
    personaAccessByPlan,
    currencySymbol: effectivePlanConfig.pricing.currencySymbol,
    supportEmail,
  });

  return userData ? (
    <ChatPageWrapper id="AppPlansPage" scrollable>
      <PageHead
        id="app-plans-head"
        title="Upgrade your plan"
        subtitle="Select the plan that suits your needs!"
        align="center"
      />

      <PlansSection
        userData={userData}
        hasLoader
        plansData={plans}
        currencySymbol={effectivePlanConfig.pricing.currencySymbol}
        subscribeCtaLabel={promoContent.plansSubscribeCta}
        popularBadgeLabel={promoContent.planPopularBadge}
        yearlyDiscount={stripeBillingConfig.yearlyDiscount}
      />

      <Faqs faqsData={faqs} />
    </ChatPageWrapper>
  ) : (
    <AccountLoadErrorState
      supportEmail={supportEmail}
      retryHref="/app/plans"
      containerClassName="AppPlansPage"
    />
  );
}
