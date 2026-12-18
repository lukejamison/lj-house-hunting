import { Dashboard } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <Dashboard mapboxToken={process.env.MAPBOX_TOKEN?.trim() ?? ""} />;
}
