import { PortalDesignEditor } from "@/components/hscc-portal/admin/PortalDesignEditor";

type DesignPageProps = {
  searchParams: Promise<{ group?: string }>;
};

export default async function EventPortalDesignPage({ searchParams }: DesignPageProps) {
  const query = await searchParams;
  return <PortalDesignEditor initialGroup={query.group} />;
}
