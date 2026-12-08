export const USAGE_LIMITS = Object.freeze({ crm: 10, search: 10, pipeline: 15 });

export function remainingCapacity(used, limit) {
  if (!Number.isInteger(used) || used < 0 || !Number.isInteger(limit) || limit < 0) return null;
  return Math.max(0, limit - used);
}

function capacityCard(key, label, used, limit, unit, confirmed = true) {
  const remaining = remainingCapacity(used, limit);
  return {
    key, label,
    value: remaining === null ? '—' : String(used),
    suffix: `de ${limit} ${unit}`,
    detail: remaining === null ? 'Aguardando os dados da conta.'
      : !confirmed ? 'Aguardando atualização da conta.'
        : remaining === 0 ? 'Limite atingido.' : `${remaining} ${remaining === 1 ? 'vaga disponível' : 'vagas disponíveis'}.`,
    progress: remaining === null ? null : { used, limit },
    state: !confirmed ? 'pending' : remaining === 0 ? 'full' : 'ready',
  };
}

export function buildUsageCards({ signedIn = false, access = null, crmCount = null, crmConfirmed = false, search = null, pipelineCount = null } = {}) {
  const planName = !signedIn ? 'Entre na sua conta' : access === null ? 'Verificando acesso'
    : access.verificationFailed ? 'Acesso não confirmado' : !access.available ? 'Sem plano ativo' : access.plan || (access.mode === 'live' ? 'Acesso antecipado' : 'Plano de teste');
  const crmLimit = Number.isInteger(access?.limits?.crm) ? access.limits.crm : USAGE_LIMITS.crm;
  const companyLimit = Number.isInteger(access?.limits?.companies) ? access.limits.companies : USAGE_LIMITS.search;
  const companiesUsed = Number.isInteger(access?.usage?.companies) ? access.usage.companies : null;
  const crmCard = capacityCard('crm', 'Leads salvos no CRM', signedIn ? crmCount : null, crmLimit, 'leads', crmConfirmed);
  const lastSearch = Number.isInteger(search?.count) && search.count >= 0 ? search.count : null;
  const companyCard = capacityCard('search', 'Empresas encontradas neste mês', signedIn ? companiesUsed : null, companyLimit, 'empresas', Boolean(access?.available));
  companyCard.detail = companiesUsed === null
    ? 'O limite é renovado no início de cada mês.'
    : `${companiesUsed} de ${companyLimit} empresas usadas neste mês.`;
  companyCard.note = lastSearch === null ? 'Até 10 empresas por busca.'
    : `Até 10 por busca. Última busca: ${lastSearch} ${lastSearch === 1 ? 'empresa encontrada' : 'empresas encontradas'}.`;
  return [
    { key: 'access', label: 'Plano em uso', value: planName, suffix: '', detail: access?.accessUntil ? `Acesso até ${new Date(access.accessUntil).toLocaleDateString('pt-BR')}.` : access?.available ? 'Plano e acesso ativos nesta conta.' : access?.verificationFailed ? 'Recarregue a página para confirmar o acesso.' : 'Assinaturas dos planos Start, Reach e Expansion liberam a busca após a confirmação do pagamento.', state: 'plan' },
    crmCard,
    companyCard,
    capacityCard('pipeline', 'Etapas do funil', signedIn ? pipelineCount : null,
      Number.isInteger(access?.limits?.pipeline) ? access.limits.pipeline : USAGE_LIMITS.pipeline, 'etapas'),
  ];
}
