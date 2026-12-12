# Auditoria de UX — SearchForLeads

**Data:** 12/12/2026
**Público:** misto (novos e recorrentes)
**Plataforma observada:** app web autenticado, desktop Chrome, viewport aproximado de 1536 × 768 px
**Jornada observada:** navegação → Busca → CRM/Analytics → Planos e notificações → Indique e ganhe → Configurações.

## Como foi avaliado

As telas foram abertas no site de produção. A busca não foi enviada para evitar consumo do serviço externo. Os vídeos fornecidos serviram como referências visuais de transição e composição; não são gravações deste app e não foram usados como evidência de comportamento.

As capturas foram observadas ao vivo, mas não exportadas para arquivos locais. As evidências abaixo descrevem o que estava visível no Chrome. A revisão mobile foi limitada à inspeção das regras responsivas; o viewport não pôde ser emulado nesta sessão. Latência real, navegação por teclado completa, leitor de tela e erro do serviço de busca não foram avaliados.

## Achados priorizados

| ID / gravidade | Tela e evidência | Princípio | Correção |
|---|---|---|---|
| **F-01 · Major (3)** | **Planos.** Na captura desktop, título, descrições, preços e cotas aparecem em azul-marinho/cinza escuro sobre cartões grafite `#303030`, dificultando ler e comparar preços. O app aplica fundo escuro em [dashboard-shell.v1.css](../public/dashboard-shell.v1.css), enquanto a folha compartilhada de planos ainda definia texto e esquema claro em [plans-pricing.v1.css](../public/plans-pricing.v1.css). | Estética-usabilidade; consistência (Jakob / Nielsen #4). | Aplicar cores de texto e ícones com contraste alto, escopadas à tela autenticada de Planos. **Corrigido nesta alteração.** |
| **F-02 · Minor, condicional** | **Notificações.** A conta mostra Reach em teste grátis com acesso até **24/12/2026**, mas o popover apresenta “Nenhuma notificação por enquanto”. O código permite dispensar avisos e persiste a dispensa por usuário em [notifications.js](../app/notifications.js); portanto, a captura pode refletir uma dispensa anterior. Não limpei dados locais para forçar o aviso a reaparecer. | Visibilidade do estado (Nielsen #1); Zeigarnik, se o prazo não estiver visível noutro lugar. | Repetir em uma conta de teste com aviso não dispensado. Não dá para concluir pela captura se há falha de integração ou dispensa intencional. |
| **F-03 · Minor** | **Busca.** No viewport desktop, o cartão do formulário segue abaixo da dobra: após tipo de empresa e localidade, quantidade e botão Buscar empresas exigem rolagem. O botão continua acessível ao rolar; não é bloqueio. | Fitts; posição serial. | Considerar reduzir apenas o espaçamento vertical do formulário em viewports baixos, depois de validar o mobile visualmente. **Não alterado** para preservar o fluxo atual. |
| **F-04 · Minor** | **Analytics sem leads.** A captura exibe “0 de 0 leads”, um aviso para começar a busca e cartões/métricas zerados na mesma tela, repetindo o estado vazio. | Nielsen #8 (minimalismo); Miller (agrupamento). | Quando não houver leads, avaliar priorizar o aviso e deixar os detalhes analíticos para quando existirem dados. **Não alterado** nesta entrega para evitar mudança de conteúdo da tela principal. |

## O que funcionou bem

- **Busca:** rótulos visíveis, cidade marcada como opcional e bloqueada até escolher o estado; o limite mensal está junto da quantidade. Evidência no formulário e em [index.html](../app/index.html) / [search-criteria.js](../app/search-criteria.js).
- **CRM:** estado vazio explica o próximo passo e oferece acesso direto à Busca; os indicadores ficam no topo. Evidência em [index.html](../app/index.html).
- **Navegação:** estado ativo azul é fácil de localizar; os tooltips identificam os ícones compactos. As regras responsivas mantêm alvos de toque de 44 px em [dashboard-shell.v1.css](../public/dashboard-shell.v1.css).
- **Indicações:** a tela mostra claramente que o programa ainda não está ativo e que os números são uma prévia, sem sugerir bônus já ganhos. Conteúdo em [referrals.js](../app/referrals.js).

## Falha encontrada na integração dos ícones

A primeira publicação da biblioteca de ícones deixou os círculos da sidebar e da topbar sem glifos. O app usa arquivos estáticos publicados com o prefixo `/public/` (por exemplo, `/public/brand-cat-v1-192.png`), mas as novas referências apontavam para `/app-icons/...`. A verificação HTTP em produção confirmou `404` em `/app-icons/sprite.svg` e `200` em `/public/app-icons/sprite.svg`. Corrigi as referências estáticas e dinâmicas, a folha de estilos, o bundle de Planos e a chave do cache do service worker. A raiz do sprite também não deve usar `display:none` quando chamada por referências externas. Depois da correção, conferi visualmente em desktop: glifos da sidebar e do topo e ícones dos cartões aparecem na produção.

## Princípios considerados

| Princípio | Observação |
|---|---|
| Jakob / consistência | A navegação por abas e o estado ativo seguem padrões conhecidos; Planos era a exceção visual e foi corrigido. |
| Fitts | Alvos da navegação móvel têm 44 px no CSS. Não foi possível validar o tamanho efetivo em tela mobile nesta sessão. |
| Hick-Hyman | Seis itens de navegação e duas opções de cobrança são grupos pequenos; sem problema observado. |
| Miller | As informações de cada plano estão agrupadas no cartão correspondente; Analytics vazio reúne detalhes redundantes (F-04). |
| Estética-usabilidade | Contraste inadequado em Planos foi confirmado e corrigido (F-01). |
| Doherty | Não medi latência, então não avalio a lei de tempo de resposta. |
| Von Restorff | A cor azul diferencia a aba ativa sem competir com todas as opções inativas. |
| Posição serial | A ação de busca fica no fim do formulário e pode cair abaixo da dobra (F-03). |
| Tesler | Não há evidência suficiente para afirmar que a complexidade do processo possa ser reduzida sem alterar critérios de busca. |
| Postel | Tratamento de entradas inválidas e mensagens de erro não foi exercitado. |
| Pico-Fim | Não foi feita uma jornada completa de conversão; não avalio o momento final. |
| Zeigarnik | O prazo do teste não aparece no popover observado, mas pode ter sido dispensado; confirmar em estado de teste novo (F-02). |

## Alterações feitas

1. Corrigido o contraste de títulos, descrições, preços, cotas e recursos apenas no contexto autenticado de Planos, preservando a paleta da landing page.
2. Substituídos os três ícones Lucide restantes do componente de preços pelos símbolos sólidos compartilhados (`check`, `company`, `crm`). A tela de Planos e a seção de preços da landing usam o mesmo componente.
3. Atualizada a versão da folha e do módulo para renovar o cache do navegador.
4. Corrigidos os caminhos da biblioteca para `/public/app-icons/` após confirmar o `404` no endereço antigo e o `200` no caminho usado pelo projeto. O bundle de Planos e os ícones dinâmicos de Configurações e detalhes do CRM também usam o caminho correto.

## Verificação

- Build do projeto: `node scripts/build-analytics-funnel.mjs` concluiu com sucesso.
- Inventário gerado: 37 ícones / 37 símbolos; as 63 referências estáticas da app apontam para símbolos existentes; sem referências faltantes.
- `node --test service-worker.test.mjs`: passou.
- Publicação final `ae569ca84a9f361219f60018a3f2d8c747d1a7da`: pronta na Vercel; `/public/app-icons/sprite.svg` e `/public/app-icons/icons.css` respondem `200`, e a rota do app responde `200`.
- Conferência visual desktop pós-publicação: os ícones da sidebar, topbar e cartões de planos aparecem; contraste e textos de preços legíveis.
- `node --test shared/usage-model.test.mjs`: 2 testes falharam por divergência preexistente entre expectativas e modelo atual (espera 5 cartões, o modelo retorna 4; espera “leads por busca”, recebe “de 10 empresas”). Nenhum dos arquivos envolvidos foi alterado nesta tarefa.
- A validação oficial Python da biblioteca de ícones não executou: o ambiente bloqueou a inicialização do Python instalado pelo Windows Store. A checagem estrutural com Node passou.
- A responsividade mobile foi examinada no CSS, mas não visualmente em viewport móvel nesta sessão. Nenhuma busca real foi disparada.
