import NumberFlow from "@number-flow/react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

type PlanName = "Start" | "Reach" | "Expansion";
type PlanAccess = { available?: boolean; plan?: PlanName | null; planStatus?: string | null; accessUntil?: string | null } | null;
type PricingProps = {
  surface?: "app" | "landing";
  access?: PlanAccess;
  selectedPlan?: PlanName | null;
  onStartTrial?: () => Promise<{ ok: boolean; message?: string }>;
};

const plans = [
  {
    name: "Start",
    description: "Para começar a prospectar e organizar seus primeiros leads.",
    monthly: 3490,
    companies: 250,
    crm: 300,
  },
  {
    name: "Reach",
    description: "Para manter uma rotina de prospecção toda semana.",
    monthly: 4790,
    companies: 550,
    crm: 650,
    featured: true,
  },
  {
    name: "Expansion",
    description: "Para rodar mais campanhas e ampliar sua prospecção.",
    monthly: 6490,
    companies: 900,
    crm: 1100,
  },
];

const annualDiscount = 20;
const numbers = new Intl.NumberFormat("pt-BR");
const priceFormat = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
const included = ["CRM em lista e quadro", "Funil personalizável", "Analytics"];

function ProductGlyph({ name, className, landing }: { name: "check" | "company" | "crm"; className: string; landing: boolean }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <use href={`/public/app-icons/${landing ? "sprite-landing.svg" : "sprite.svg?v=heroicons-1"}#${name}`} />
  </svg>;
}

export default function PricingSection({ surface = "app", access: initialAccess = null, selectedPlan = null, onStartTrial }: PricingProps) {
  const [yearly, setYearly] = useState(false);
  const [checkoutConfig, setCheckoutConfig] = useState<{ enabled: boolean; checkouts: Record<string, Record<string, string | null>> } | null>(null);
  const [access, setAccess] = useState<PlanAccess>(initialAccess);
  const [busyPlan, setBusyPlan] = useState<PlanName | null>(null);
  const [trialMessage, setTrialMessage] = useState("");
  const reduceMotion = useReducedMotion();
  const onLanding = surface === "landing";
  useEffect(() => setAccess(initialAccess), [initialAccess]);
  useEffect(() => {
    const sync = (event: Event) => setAccess((event as CustomEvent<PlanAccess>).detail ?? null);
    window.addEventListener("sfl:plan-access-changed", sync);
    return () => window.removeEventListener("sfl:plan-access-changed", sync);
  }, []);
  useEffect(() => {
    let active = true;
    fetch("/api/billing-config", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((config) => { if (active && config?.checkouts) setCheckoutConfig(config); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const Title = onLanding ? motion.h2 : motion.h1;
  const reveal = (index: number) => {
    if (reduceMotion) return { initial: false as const };
    const initial = { opacity: 0, y: -20, filter: "blur(10px)" };
    const visible = { opacity: 1, y: 0, filter: "blur(0px)" };
    const transition = { delay: index * 0.25, duration: 0.5 };
    return onLanding
      ? { initial, whileInView: visible, transition, viewport: { once: true } }
      : { initial, animate: visible, transition };
  };

  return (
    <div className="plans-pricing">
      {onLanding ? <header className="plans-pricing-heading">
        <Title id="plans-title" {...reveal(0)}>
          Escolha o plano certo para a sua{" "}
          <motion.span {...reveal(1)}>prospecção</motion.span>
        </Title>
        <motion.p {...reveal(2)}>Compare quantas empresas você pode encontrar e quantos leads pode salvar no CRM.</motion.p>
      </header> : <header className="plans-app-heading">
        <h1 id="plans-title">Planos</h1>
        <p>Se sua conta já tiver um plano ativo, ele aparece como “Sendo Usado”.</p>
      </header>}

      <motion.div className="plans-period-wrap" {...reveal(3)}>
        <LayoutGroup id="plans-period">
          <div className="plans-period" role="group" aria-label="Período de cobrança">
            {[false, true].map((annual) => (
              <button key={String(annual)} type="button" aria-pressed={yearly === annual} onClick={() => setYearly(annual)}>
                {yearly === annual && (reduceMotion
                  ? <span className="plans-period-highlight" aria-hidden="true" />
                  : <motion.span className="plans-period-highlight" layoutId="selected" aria-hidden="true"
                      transition={{ type: "spring", stiffness: 500, damping: 30 }} />)}
                <span className="plans-period-label">
                  {annual ? "Anual" : "Mensal"}
                  {annual && <span className="plans-savings">≈{annualDiscount}% OFF</span>}
                </span>
              </button>
            ))}
          </div>
        </LayoutGroup>
      </motion.div>

      <div className="plans-cards">
        {plans.map((plan, index) => {
          const cents = yearly ? Math.round(plan.monthly * 12 * (100 - annualDiscount) / 10000) * 100 : plan.monthly;
          const price = cents / 100;
          const checkout = checkoutConfig?.checkouts?.[plan.name]?.[yearly ? "annual" : "monthly"] || null;
          const reachTrial = onLanding && plan.name === "Reach";
          const planName = plan.name as PlanName;
          const isCurrentPlan = !onLanding && access?.available === true && access.plan === planName;
          const canStartTrial = !onLanding && planName === "Reach" && access?.available !== true
            && access?.planStatus !== "trial_expired" && Boolean(onStartTrial);
          const isSelected = !onLanding && selectedPlan === planName;
          const displayFormat = yearly ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : priceFormat;
          const priceText = `R$ ${price.toLocaleString("pt-BR", displayFormat)}`;
          return (
            <motion.article className={`plans-card${plan.featured ? " plans-card--featured" : ""}${isSelected ? " plans-card--selected" : ""}`}
              key={plan.name} aria-labelledby={`plan-${plan.name}`} {...reveal(4 + index)}>
              <header className="plans-card-heading">
                <div className="plans-card-title">
                  {onLanding ? <h3 id={`plan-${plan.name}`}>{plan.name}</h3> : <h2 id={`plan-${plan.name}`}>{plan.name}</h2>}
                  {plan.featured && <span>Recomendado</span>}
                </div>
                <p>{plan.description}</p>
                <div className="plans-card-price">
                  <span className="plans-card-amount" aria-hidden="true">
                    R$ <NumberFlow value={price} locales="pt-BR" format={displayFormat} animated={!reduceMotion} />
                  </span>
                  <span className="plans-sr-only">{priceText}</span>
                  <span className="plans-card-period">/{yearly ? "ano" : "mês"}</span>
                </div>
              </header>

              <div className="plans-card-body">
                <button type="button" className={`plans-cta app-button${plan.featured ? " app-button--primary" : ""}`}
                  disabled={isCurrentPlan || busyPlan === planName || (!onLanding && !checkout && !reachTrial && !canStartTrial)} aria-describedby="plans-availability"
                  aria-label={onLanding ? undefined : `${plan.name}: ${isCurrentPlan ? "sendo usado" : canStartTrial ? "ativar teste grátis" : checkout ? "ir para o checkout" : "assinaturas indisponíveis"}`}
                  onClick={async () => {
                    setTrialMessage("");
                    if (onLanding) {
                      window.location.assign(`/auth?mode=signup&plan=${planName}${reachTrial ? "&trial=Reach" : ""}`);
                    } else if (canStartTrial && onStartTrial) {
                      setBusyPlan(planName);
                      try {
                        const result = await onStartTrial();
                        setTrialMessage(result.message || (result.ok ? "Teste grátis do Reach ativado por 14 dias." : "Não foi possível ativar o teste grátis."));
                      } catch {
                        setTrialMessage("Não foi possível ativar o teste grátis. Tente novamente.");
                      } finally { setBusyPlan(null); }
                    } else if (checkout) window.location.assign(checkout);
                  }}>
                  {onLanding && <ProductGlyph landing={onLanding} name="check" className="app-button-icon" />}
                  <span className="app-button-label">{isCurrentPlan
                    ? "Sendo Usado"
                    : busyPlan === planName
                      ? "Ativando teste grátis…"
                      : canStartTrial
                        ? "Ativar 14 dias grátis"
                        : onLanding && !reachTrial
                          ? `Escolher plano ${planName}`
                        : reachTrial
                    ? "Começar 14 dias grátis"
                    : checkout
                      ? `Assinar ${plan.name}`
                    : "Checkout em configuração"}</span>
                </button>
                <ul className="plans-card-quotas">
                  <li><ProductGlyph landing={onLanding} name="company" className="plans-feature-icon" /><span><strong>{numbers.format(plan.companies)}</strong> empresas novas por mês</span></li>
                  <li><ProductGlyph landing={onLanding} name="crm" className="plans-feature-icon" /><span><strong>{numbers.format(plan.crm)}</strong> leads salvos no CRM</span></li>
                </ul>
                <div className="plans-card-includes">
                  {onLanding ? <h4>Recursos do plano</h4> : <h3>Recursos do plano</h3>}
                  <ul>
                    {included.map((item) => (
                      <li key={item}><span className="plans-include-icon"><ProductGlyph landing={onLanding} name="check" className="plans-include-glyph" /></span>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.article>
          );
        })}
      </div>
      {!onLanding && <p id="plans-availability" className="plans-availability" role="status">{trialMessage || (access?.planStatus === "trial_expired" ? "Seu teste grátis terminou. Escolha um plano para continuar." : access?.available ? `Plano ${access.plan} ativo nesta conta.` : "Sem plano ativo: Busca e IA ficam bloqueadas. O Reach pode ser ativado por 14 dias grátis.")}</p>}
      {onLanding && <p id="plans-availability" className="plans-availability">{checkoutConfig?.enabled ? "Reach começa com 14 dias grátis após criar e confirmar sua conta. Depois, escolha um plano para continuar." : "Reach começa com 14 dias grátis após criar e confirmar sua conta. Os checkouts serão liberados após finalizar a configuração da Cakto."}</p>}
    </div>
  );
}

