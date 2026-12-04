import { LandingStudio } from "@/components/landing-builder/studio/LandingStudio";

export default async function EventLandingStudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <LandingStudio eventId={id} />;
}
