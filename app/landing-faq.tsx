import { createRoot } from "react-dom/client";
import { LiquidAccordion } from "../components/ui/liquid-glass-accordion";

export function mountLandingFaq(container: HTMLElement) {
  const fallbackItems = [...container.querySelectorAll<HTMLElement>(".faq-item")];
  if (!fallbackItems.length) return;

  const defaultOpen = fallbackItems.findIndex((item) => item.hasAttribute("open"));
  const items = fallbackItems.map((item, index) => {
    const summary = item.querySelector("summary");
    const question = [...(summary?.childNodes ?? [])]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim())
      .filter(Boolean)
      .join(" ");
    const answer = item.querySelector(".faq-answer p")?.textContent?.trim() ?? "";
    return { id: `faq-${index}`, question, answer: <p>{answer}</p> };
  });

  createRoot(container).render(
    <LiquidAccordion
      items={items}
      defaultOpen={defaultOpen < 0 ? null : defaultOpen}
      tone="dark"
      sound={false}
      headingLevel={3}
    />,
  );
}
