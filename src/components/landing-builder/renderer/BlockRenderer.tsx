"use client";

import type { LandingSection } from "@/lib/landing";
import type { LandingRenderContext } from "./context";
import { HeroBlock } from "../blocks/HeroBlock";
import { CountdownBlock } from "../blocks/CountdownBlock";
import { HighlightsBlock } from "../blocks/HighlightsBlock";
import { AboutBlock } from "../blocks/AboutBlock";
import { AgendaBlock } from "../blocks/AgendaBlock";
import { SpeakersBlock } from "../blocks/SpeakersBlock";
import { TicketsBlock } from "../blocks/TicketsBlock";
import { RegistrationBlock } from "../blocks/RegistrationBlock";
import { VenueBlock } from "../blocks/VenueBlock";
import { SponsorsBlock } from "../blocks/SponsorsBlock";
import { GalleryBlock } from "../blocks/GalleryBlock";
import { FaqBlock } from "../blocks/FaqBlock";
import { CtaBannerBlock } from "../blocks/CtaBannerBlock";
import { FooterBlock } from "../blocks/FooterBlock";
import { CustomBlock } from "../blocks/CustomBlock";

export function BlockRenderer({
  section,
  ctx,
}: {
  section: LandingSection;
  ctx: LandingRenderContext;
}) {
  switch (section.type) {
    case "hero":
      return <HeroBlock section={section} ctx={ctx} />;
    case "countdown":
      return <CountdownBlock section={section} ctx={ctx} />;
    case "highlights":
      return <HighlightsBlock section={section} ctx={ctx} />;
    case "about":
      return <AboutBlock section={section} ctx={ctx} />;
    case "agenda":
      return <AgendaBlock section={section} ctx={ctx} />;
    case "speakers":
      return <SpeakersBlock section={section} ctx={ctx} />;
    case "tickets":
      return <TicketsBlock section={section} ctx={ctx} />;
    case "registration":
      return <RegistrationBlock section={section} ctx={ctx} />;
    case "venue":
      return <VenueBlock section={section} ctx={ctx} />;
    case "sponsors":
      return <SponsorsBlock section={section} ctx={ctx} />;
    case "gallery":
      return <GalleryBlock section={section} ctx={ctx} />;
    case "faq":
      return <FaqBlock section={section} ctx={ctx} />;
    case "cta_banner":
      return <CtaBannerBlock section={section} ctx={ctx} />;
    case "footer":
      return <FooterBlock section={section} ctx={ctx} />;
    case "custom_block":
      return <CustomBlock section={section} ctx={ctx} />;
  }
}
