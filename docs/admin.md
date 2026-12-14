# Administração

URL: `/admin/`. O painel contém visão geral, usuários, vendas mensais, analytics e logs.

## Acesso

O backend aceita somente JWT do Neon Auth com assinatura JWKS válida, emissor e audiência da Auth Base URL e e-mail verificado `artur.business.sucess@gmail.com`. O navegador só mostra o atalho nas configurações quando a sessão corresponde a essa conta; a autorização real ocorre nas rotas do servidor.

A sessão administrativa usa cookies HttpOnly, Secure e SameSite=Strict por 15 minutos. A rota `/admin/` só entrega o painel e seus arquivos quando o cookie administrativo é válido; sem sessão, com sessão inválida ou em outra conta, responde 404. Faça login no app com a conta autorizada e então abra `/admin/`. A sessão administrativa dura 15 minutos; depois disso, entre novamente no app para renová-la. O service worker não armazena `/admin` nem `/api`; respostas do painel usam `no-store`.

## Ambiente Vercel

- `DATABASE_URL`: criado pela integração Neon e mantido apenas no servidor.
- `NEON_AUTH_BASE_URL`: Auth Base URL público da instância Neon. O código também reconhece `DATABASE_NEON_AUTH_BASE_URL` da integração.

O endpoint `/api/auth-config` publica apenas a Auth Base URL necessária ao SDK do navegador. Não colocar connection strings ou chaves privadas no código, nos logs ou no chat. A primeira chamada autenticada cria `sfl_workspaces` e `sfl_admin_logs` no Neon.

## Dados e limites

- Usuários: tabela de usuários do Neon Auth; somente campos necessários são retornados.
- CRM: amostra de até 1.000 workspaces para contagem de leads e etapas.
- Vendas: permanece indisponível até sincronizar pagamentos confirmados da Cakto.
- Logs: tabela `sfl_admin_logs`, com até 100 consultas recentes. Tentativas negadas são registradas nos logs da Vercel sem tokens ou e-mails consultados.

O painel é somente leitura; não altera contas, assinaturas ou cobranças. Os dados legados do Firebase são lidos apenas pela importação de workspace na primeira sessão Neon; nenhuma informação é apagada do Firebase.
