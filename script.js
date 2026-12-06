const entranceBlocks = document.querySelectorAll(".animar");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const landingTopbar = document.querySelector('.site-shell > .topbar');
const landingFooter = document.querySelector('#footer');
if (landingTopbar && landingFooter && 'IntersectionObserver' in window) {
  const footerObserver = new IntersectionObserver(([entry]) => {
    landingTopbar.classList.toggle('is-at-footer', entry.isIntersecting);
  }, { rootMargin: '0px 0px -70% 0px' });
  footerObserver.observe(landingFooter);
}

const plans = document.querySelector("#landing-plans-pricing");
if (plans) {
  let loadingPlans;
  const loadPlans = () => {
    if (loadingPlans) return;
    loadingPlans = import("./public/plans-pricing.v1.js?v=cakto-checkout-20261206")
      .then(({ renderPlansPricing }) => {
        renderPlansPricing(plans, "landing");
        if (location.hash === "#duvidas") document.querySelector("#duvidas")?.scrollIntoView({ behavior: "instant" });
      })
      .catch(() => {
        plans.querySelector("[role=status]").textContent = "Não foi possível carregar os planos. Atualize a página para tentar novamente.";
      });
  };
  const openLinkedPlans = () => {
    if (location.hash === "#planos" || location.hash === "#duvidas") loadPlans();
  };
  openLinkedPlans();
  window.addEventListener("hashchange", openLinkedPlans);
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      observer.disconnect();
      loadPlans();
    }, { rootMargin: "500px 0px" });
    observer.observe(plans);
  } else {
    loadPlans();
  }
}

if (entranceBlocks.length && "IntersectionObserver" in window && !reduceMotion) {
  document.documentElement.classList.add("motion-ready");

  const entranceObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("run");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -72px 0px" });

  entranceBlocks.forEach((block) => entranceObserver.observe(block));
}



// Animate FAQ answers on open and close, keeping only one answer open.
const faqItems = [...document.querySelectorAll(".faq-item")];
const faqAnimations = new WeakMap();
const faqOpenTargets = new WeakMap();

function setFaqOpen(item, open) {
  const answer = item.querySelector(".faq-answer");
  if (!answer) return;

  const activeAnimation = faqAnimations.get(item);
  if (!activeAnimation && item.open === open) return;

  const currentHeight = item.open ? answer.getBoundingClientRect().height : 0;
  const currentOpacity = item.open ? Number.parseFloat(getComputedStyle(answer).opacity) || 0 : 0;
  activeAnimation?.cancel();
  faqOpenTargets.set(item, open);

  if (reduceMotion) {
    item.open = open;
    faqOpenTargets.delete(item);
    return;
  }

  if (open) item.open = true;
  const targetHeight = open ? answer.scrollHeight : 0;
  answer.style.height = `${currentHeight}px`;
  answer.style.opacity = String(currentOpacity);
  answer.style.overflow = "hidden";
  answer.getBoundingClientRect();

  const animation = answer.animate(
    [
      { height: `${currentHeight}px`, opacity: currentOpacity },
      { height: `${targetHeight}px`, opacity: open ? 1 : 0 },
    ],
    {
      duration: open ? 380 : 340,
      easing: open ? "cubic-bezier(.16, 1, .3, 1)" : "cubic-bezier(.4, 0, .2, 1)",
    },
  );
  faqAnimations.set(item, animation);
  animation.onfinish = () => {
    if (!open) item.open = false;
    answer.style.height = "";
    answer.style.opacity = "";
    answer.style.overflow = "";
    faqAnimations.delete(item);
    faqOpenTargets.delete(item);
  };
}

faqItems.forEach((item) => {
  item.querySelector("summary")?.addEventListener("click", (event) => {
    event.preventDefault();
    const currentlyOpening = faqOpenTargets.get(item) ?? item.open;
    const opening = !currentlyOpening;
    if (opening) faqItems.forEach((other) => {
      if (other !== item && (faqOpenTargets.get(other) ?? other.open)) setFaqOpen(other, false);
    });
    setFaqOpen(item, opening);
  });
});

// Upgrade the existing FAQ only when it approaches the viewport. The native
// details remain usable if the optional React bundle cannot load.
const landingFaqRoot = document.querySelector("#landing-faq-root");
if (landingFaqRoot) {
  let faqLoading;
  const loadLiquidFaq = () => {
    if (faqLoading) return;
    faqLoading = import("./public/landing-faq.v1.js?v=liquid-accordion")
      .then(({ mountLandingFaq }) => mountLandingFaq(landingFaqRoot))
      .catch(() => {
        faqLoading = null;
      });
  };

  if (location.hash === "#duvidas") loadLiquidFaq();
  window.addEventListener("hashchange", () => {
    if (location.hash === "#duvidas") loadLiquidFaq();
  });
  if ("IntersectionObserver" in window) {
    const faqObserver = new IntersectionObserver((entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      faqObserver.disconnect();
      loadLiquidFaq();
    }, { rootMargin: "700px 0px" });
    faqObserver.observe(landingFaqRoot);
  } else {
    loadLiquidFaq();
  }
}


// Keep the radar's ambient movement in view and stop it offscreen.
const radarVisual = document.querySelector(".radar-visual");
if (radarVisual && !reduceMotion) {
  import("https://cdn.jsdelivr.net/npm/motion@14.13.0/+esm")
    .then(({ animate, inView, stagger }) => {
      const sweep = radarVisual.querySelector(".radar-sweep");
      const signals = radarVisual.querySelectorAll(".radar-signal");
      const floatingCards = radarVisual.querySelectorAll(".radar-float");
      if (!sweep || !signals.length || !floatingCards.length) return;

      inView(radarVisual, () => {
        const sweepMotion = animate(sweep, { rotate: 360 }, {
          duration: 12,
          ease: "linear",
          repeat: Infinity,
        });
        const signalMotion = animate(signals, {
          scale: [0.78, 1.12, 0.78],
          opacity: [0.55, 1, 0.55],
        }, {
          duration: 2.7,
          delay: stagger(0.34),
          ease: "easeInOut",
          repeat: Infinity,
        });
        const cardMotion = animate(floatingCards, { y: [0, -5, 0] }, {
          duration: 4.2,
          delay: stagger(0.55),
          ease: "easeInOut",
          repeat: Infinity,
        });

        return () => {
          sweepMotion.stop();
          signalMotion.stop();
          cardMotion.stop();
        };
      }, { amount: 0.2 });
    })
    .catch(() => {
      // The landing remains complete if the animation module cannot load.
    });
}


// Show the privacy notice five seconds after landing entry.
const privacyNotice = document.querySelector("#privacy-notice");
const privacyNoticeDismiss = document.querySelector("#privacy-notice-dismiss");
const privacyNoticeKey = "sfl-privacy-notice-seen";
const privacyNoticeCookie = "sfl_privacy_notice_seen";
let privacyNoticeSeen = document.cookie.split(/;\s*/).includes(`${privacyNoticeCookie}=1`);
try {
  privacyNoticeSeen = privacyNoticeSeen || localStorage.getItem(privacyNoticeKey) === "1";
} catch {}

if (privacyNotice && privacyNoticeDismiss && !privacyNoticeSeen) {
  window.setTimeout(() => {
    privacyNotice.hidden = false;
    window.requestAnimationFrame(() => privacyNotice.classList.add("is-visible"));
  }, 5000);

  privacyNoticeDismiss.addEventListener("click", () => {
    privacyNotice.classList.remove("is-visible");
    try {
      localStorage.setItem(privacyNoticeKey, "1");
    } catch {}
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${privacyNoticeCookie}=1; Max-Age=315360000; Path=/; SameSite=Lax${secure}`;
    window.setTimeout(() => { privacyNotice.hidden = true; }, 330);
  });
}
