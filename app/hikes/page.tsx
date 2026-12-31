import HikesClient from "@/components/HikesClient";
import { readPlan } from "@/lib/hike-plan";

export const dynamic = "force-dynamic";

export default async function HikesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) params.set(key, value.join(","));
  }
  const search = params.toString();
  const plan = readPlan(search);
  return <HikesClient initialPlan={plan} planRejected={search.length > 0 && plan === null} />;
}
