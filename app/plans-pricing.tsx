import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import PricingSection from "../components/ui/pricing-section";

type RenderOptions = {
  access?: { available?: boolean; plan?: "Start" | "Reach" | "Expansion" | null; planStatus?: string | null } | null;
  selectedPlan?: "Start" | "Reach" | "Expansion" | null;
  onStartTrial?: () => Promise<{ ok: boolean; message?: string }>;
};

export function renderPlansPricing(host: HTMLElement, surface: "app" | "landing" = "app", options: RenderOptions = {}) {
  const root = createRoot(host);
  const render = () => root.render(<PricingSection surface={surface} {...options} />);
  if (surface === "landing") flushSync(render);
  else render();
}

