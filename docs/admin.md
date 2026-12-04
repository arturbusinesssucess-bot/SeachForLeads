# Administração

URL: `/admin/`. Interface com Dashboard, Usuários (50 por página, busca por e-mail completo), Vendas mensais, Analytics e logs de consultas autorizadas.

## Autorização

O servidor fixa o UID `6vObXtFcSkaQV0Qts5geKTqns3w1` da conta Google verificada `artur.business.sucess@gmail.com`. O endereço com ponto antes do @ informado no pedido não é o endereço cadastrado no Firebase. Não há cadastro público de administradores ou papel editável no navegador.

Cada consulta valida o ID token com Firebase Admin `verifyIdToken(token, true)` (assinatura, projeto, validade, revogação e conta desativada), exige provedor Google, UID e email exatos, email verificado e autenticação nos últimos 15 minutos. O UserRecord atual também é conferido. Token ausente ou inválido: 401; outra identidade: 403; reautenticação necessária: 428. Falta de credencial: 503, sem dados.

O frontend usa sessão Firebase separada (`sfl-admin`), apaga dados da tela ao sair ou ocultar a página e não salva respostas em localStorage. O service worker ignora /admin e /api. O código HTML da tela de entrada é público; os dados e todas as consultas são protegidos no servidor.

## Ativação obrigatória na Vercel

Adicionar em Production a variável sensível `FIREBASE_ADMIN_SERVICE_ACCOUNT`, contendo o JSON de uma conta de serviço do projeto `seachforleads`. A conta precisa consultar Firebase Auth e Firestore e inserir documentos de auditoria. Preferir conta dedicada com privilégios mínimos (Firebase Authentication Viewer e acesso Firestore limitado ao necessário). Não conceder Owner/Editor. Não usar credenciais pessoais do Firebase CLI em produção. Reimplantar depois de configurar. Nunca colocar o arquivo JSON na pasta do projeto nem enviar por chat.

Uma credencial de curta duração via Workload Identity Federation pode substituir a chave no futuro. A conta proprietária deve usar proteção forte no Google; o app não consegue verificar se o Google exigiu segundo fator em cada login federado.

## Dados e limites

- Usuários: Firebase Authentication. Apenas campos projetados; hashes, salts, tokens e provedores completos não são retornados.
- Cadastros mensais e último login: leitura de até 5.000 contas, com aviso de amostra se excedido. Último login não mede todas as sessões ativas.
- CRM: contagem de workspaces; amostra de até 1.000 workspaces para leads/etapas. Dados do CRM escritos por usuários são métricas de uso, não fonte financeira.
- Vendas: indisponível até integração real da Cakto. Nenhuma receita ou assinatura é inventada, e etapas `won` do CRM não contam como venda do produto.
- Logs: `sflAdminLogs`, escritos somente pelo servidor, com UID do operador, ação, resultado e hora. Regras atuais negam acesso de clientes a essa coleção. UI mostra as últimas 100 consultas. Falhas/negações ficam nos logs de execução da Vercel, sem tokens ou emails consultados. Não há histórico retroativo.

Painel é de consulta; não altera contas, assinaturas ou cobranças. Endpoints são GET, sem operações financeiras ou exclusões.

## Verificação

SDK fixado em firebase-admin 13.10.0: a versão 14.5.1 falhou no runtime Node da Vercel com ERR_REQUIRE_ESM em jwks-rsa/jose. Override de uuid 11.1.1 corrige o alerta transitivo GHSA-w5hq-g745-h8pq mantendo suporte CommonJS. `npm audit` sem vulnerabilidades após a correção; reavaliar a compatibilidade ao atualizar o SDK.

`node --test server/admin.test.mjs service-worker.test.mjs`

Após ativar: entrar com a conta proprietária, conferir os dados reais, tentar outra conta (403), reautenticar após 15 min (428), verificar logs e ausência de cache. A ativação e consulta real dependem da credencial de servidor.
