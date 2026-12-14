import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { PublicSurveyView } from "@/components/survey/PublicSurveyView";
import { SiteLegalFooter } from "@/components/legal/SiteLegalFooter";
import { notFound, redirect } from "next/navigation";
import { createBoothServiceClient } from "@/lib/server/booth-public-access";
import { UUID_RE } from "@/lib/prize-draw";
import type { Survey, SurveyQuestion } from "@/lib/surveys";

export const dynamic = "force-dynamic";

const PUBLIC_SURVEY_COLUMNS = [
  "id",
  "prize_campaign_id",
  "quiz_id",
  "form_type",
  "position",
  "title",
  "is_anonymous",
  "thank_you_message",
  "banner_url",
  "accent_color",
  "redirect_url",
  "redirect_delay",
  "checkin_theme",
  "scoring_config",
  "payment_config",
  "vip_checkin_enabled",
  "is_closed",
  "close_at",
  "created_at",
].join(", ");

const PUBLIC_SURVEY_FALLBACK_COLUMNS = [
  "id",
  "quiz_id",
  "position",
  "title",
  "is_anonymous",
  "thank_you_message",
  "banner_url",
  "accent_color",
  "redirect_url",
  "redirect_delay",
  "checkin_theme",
  "vip_checkin_enabled",
  "is_closed",
  "close_at",
  "created_at",
].join(", ");

const PUBLIC_QUESTION_COLUMNS = [
  "id",
  "survey_id",
  "position",
  "type",
  "text",
  "options",
  "required",
  "allow_multiple",
  "show_if",
  "is_hall_selector",
].join(", ");

function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("placeholder")) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadInitialPublicSurvey(
  id: string,
): Promise<{ survey: Survey | null; questions: SurveyQuestion[] } | null> {
  if (!UUID_RE.test(id)) return null;
  const client = createBoothServiceClient() ?? getServerSupabase();
  if (!client) return null;

  let surveyResult = await client
    .from("surveys")
    .select(PUBLIC_SURVEY_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (surveyResult.error) {
    surveyResult = await client
      .from("surveys")
      .select(PUBLIC_SURVEY_FALLBACK_COLUMNS)
      .eq("id", id)
      .maybeSingle();
  }

  if (surveyResult.error || !surveyResult.data) return null;

  const { data: questions, error: qError } = await client
    .from("survey_questions")
    .select(PUBLIC_QUESTION_COLUMNS)
    .eq("survey_id", id)
    .order("position", { ascending: true });

  if (qError) return null;

  const raw = surveyResult.data as unknown as Partial<Survey> & { id: string; quiz_id: string; title: string };
  const safeSurvey: Survey = {
    id: raw.id,
    prize_campaign_id: raw.prize_campaign_id ?? null,
    quiz_id: raw.quiz_id,
    form_type: raw.form_type ?? "registration",
    position: raw.position ?? 0,
    title: raw.title,
    is_anonymous: raw.is_anonymous ?? true,
    thank_you_message: raw.thank_you_message ?? "Cảm ơn bạn đã đăng ký!",
    banner_url: raw.banner_url ?? null,
    accent_color: raw.accent_color ?? null,
    redirect_url: raw.redirect_url ?? null,
    redirect_delay: raw.redirect_delay ?? 5,
    email_subject: null,
    email_body: null,
    checkin_pin: null,
    checkin_theme: raw.checkin_theme ?? null,
    scoring_config: raw.scoring_config ?? null,
    payment_config: raw.payment_config ?? null,
    vip_checkin_enabled: !!raw.vip_checkin_enabled,
    is_closed: !!raw.is_closed,
    close_at: raw.close_at ?? null,
    created_at: raw.created_at ?? new Date().toISOString(),
  };

  return {
    survey: safeSurvey,
    questions: (questions ?? []) as unknown as SurveyQuestion[],
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = getServerSupabase();
  if (!supabase) return { title: "Form đăng ký - I-solution Manager" };

  const { data: survey } = await supabase
    .from("surveys")
    .select("title, banner_url")
    .eq("id", id)
    .maybeSingle();

  const title = survey?.title ?? "Form đăng ký";
  const description = "Đăng ký sự kiện và nhận mã QR check-in.";
  const ogImage = survey?.banner_url || "/icon.png";

  return {
    title: `${title} - I-solution Manager`,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
      siteName: "I-solution Manager",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function PublicSurveyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  // Preserve printed QR links for campaigns migrated out of the CME form system.
  if (UUID_RE.test(id) && query.preview !== "1") {
    const service = createBoothServiceClient();
    if (service) {
      const { data: campaign } = await service
        .from("prize_campaigns")
        .select("id,deleted_at")
        .eq("legacy_form_id", id)
        .maybeSingle();
      if (campaign?.deleted_at) notFound();
      if (campaign) redirect(`/prize-draw/${campaign.id}/register`);
    }
  }

  const preloaded = await loadInitialPublicSurvey(id);

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex-1">
        <PublicSurveyView
          surveyId={id}
          preview={query.preview === "1"}
          initialSurvey={preloaded?.survey}
          initialQuestions={preloaded?.questions}
        />
      </div>
      <SiteLegalFooter variant="subpage-light" />
    </div>
  );
}
