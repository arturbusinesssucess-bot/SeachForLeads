async function d(e){let a=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(`sfl-referral-v1:${e}`));return Array.from(new Uint8Array(a).slice(0,16),r=>r.toString(16).padStart(2,"0")).join("")}async function u(e,a){if(!e||!a)return;let r=await d(a.uid);if(!e.isConnected||e.dataset.referralUser!==a.uid)return;let t=`https://searchforleads.vercel.app/?ref=${r}`;e.innerHTML=`
    <header class="referral-heading"><h1 id="referrals-title">Boas conex\xF5es.<br><span>Mais dias para prospectar.</span></h1><p>Seu pr\xF3ximo convite poder\xE1 valer 30 dias gr\xE1tis. O benef\xEDcio ser\xE1 liberado com a ativa\xE7\xE3o do programa de indica\xE7\xF5es.</p></header>
    <section class="referral-invite" aria-labelledby="referral-share-title">
      <h2 id="referral-share-title"><label for="referral-link">Seu link de indica\xE7\xE3o</label></h2>
      <input id="referral-link" readonly type="url" spellcheck="false">
      <div class="referral-share-actions">
        <button type="button" class="app-button app-button--primary" id="referral-copy" aria-describedby="referral-program-status">
          <span class="app-button-label">Copiar link</span>
        </button>
        <a class="app-button referral-whatsapp" id="referral-whatsapp" target="_blank" rel="noopener noreferrer" aria-describedby="referral-program-status">
          <span class="app-button-label">Compartilhar no WhatsApp</span>
        </a>
      </div>
      <p class="referral-share-help" id="referral-program-status">Pr\xE9via do seu link. O registro de novos clientes e a libera\xE7\xE3o de b\xF4nus ainda n\xE3o est\xE3o ativos.</p>
      <p class="referral-feedback" id="referral-feedback" role="status"></p>
    </section>
    <section class="referral-balance referral-card" aria-labelledby="referral-balance-title"><div><span class="referral-eyebrow">Suas recompensas</span><h2 id="referral-balance-title">Dias extras para ir mais longe</h2><p>Suas indica\xE7\xF5es e b\xF4nus aparecer\xE3o aqui quando o programa estiver ativo.</p></div><div class="referral-balance-value"><strong>\u2014</strong><span>dias dispon\xEDveis</span></div><button class="app-button" type="button" disabled><span class="app-button-label">Resgate em breve</span></button></section>
    <div class="referral-summary" aria-label="Indicadores dispon\xEDveis ap\xF3s a ativa\xE7\xE3o do programa"><article><span>Novos clientes</span><strong>\u2014</strong></article><article><span>Pagamentos confirmados</span><strong>\u2014</strong></article><article><span>Dias resgatados</span><strong>\u2014</strong></article></div>
    `;let o=document.querySelector('[data-view-link="referrals"] svg');for(let p of e.querySelectorAll(".app-button--primary"))if(o){let n=o.cloneNode(!0);n.setAttribute("class","app-button-icon"),n.setAttribute("aria-hidden","true"),p.prepend(n)}let s=e.querySelector("#referral-link"),l=e.querySelector("#referral-feedback"),i=e.querySelector("#referral-whatsapp"),c=document.querySelector("#trial-result-template")?.content.querySelector("[data-result-whatsapp] svg");c&&i.prepend(c.cloneNode(!0)),s.value=t,i.href=`https://wa.me/?text=${encodeURIComponent(`Conhe\xE7a o SearchForLeads pelo meu link de indica\xE7\xE3o: ${t}`)}`,e.querySelector("#referral-copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(t),l.textContent="Link copiado."}catch{s.focus(),s.select(),l.textContent="Copie o link selecionado."}})}export{d as createReferralCode,u as mountReferrals};
