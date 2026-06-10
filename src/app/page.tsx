import { DashboardApp } from "@/components/DashboardApp";
import { appRoot } from "@/lib/paths";

export const dynamic = "force-dynamic";

export default function Home() {
  return <DashboardApp initialCwd={appRoot} />;
}
