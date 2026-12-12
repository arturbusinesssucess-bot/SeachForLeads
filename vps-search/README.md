# Serviço de busca do SearchForLeads

Este serviço implementa o contrato usado por api/search-trial.mjs: recebe os critérios de busca do Vercel, consulta o Google Places API (New) e devolve até a quantidade solicitada, limitada a 900 empresas e à cota mensal restante da conta. O Google pode retornar menos resultados por disponibilidade e duplicidade entre consultas.

Para ampliar uma busca, o VPS usa consultas relacionadas ao nicho e páginas do Google Places (até 20 empresas por página e 3 páginas por consulta). Se as consultas iniciais não encontrarem empresas, tenta até duas variações adicionais; essas tentativas também podem gerar cobrança do Google. A quantidade cobrada da cota do usuário é ajustada ao número de empresas únicas que o serviço realmente devolve.

## Segurança e cobrança

- A imagem não contém chaves. Guarde GOOGLE_MAPS_API_KEY e LEAD_SEARCH_TOKEN somente em vps-search/.env no VPS.
- O token deve ter pelo menos 32 caracteres e ser igual ao valor de produção LEAD_SEARCH_TOKEN configurado no Vercel.
- Restrinja a chave Google à Places API (New), configure cotas e alertas de orçamento antes de ativar buscas. O serviço solicita nome, endereço, URL do Maps, telefone e site; os campos solicitados podem alterar o SKU cobrado.
- Este repositório não contém credenciais, e a integração não faz chamadas até estar instalada, configurada com uma chave válida e receber uma busca autenticada.
- Instagram não é descoberto por esta fonte. O serviço retorna links de Maps, site e WhatsApp quando os dados estiverem disponíveis no Google Places; o app pode continuar exibindo Instagram como indisponível.

## Executar no VPS

1. Copie vps-search/.env.example para vps-search/.env no VPS.
2. Gere um segredo forte para LEAD_SEARCH_TOKEN (por exemplo, openssl rand -hex 32) e guarde-o em um gerenciador de senhas. Coloque a mesma string no ambiente Production do Vercel.
3. Preencha GOOGLE_MAPS_API_KEY apenas depois de restringir a chave e configurar limites de uso no Google Cloud.
4. Defina as permissões do arquivo para o root (chmod 600 vps-search/.env).
5. Inicie a imagem com cd vps-search && docker compose up -d --build.

O container escuta na porta 3000 internamente, publicada apenas em 127.0.0.1:3001 no VPS. O endpoint /health pode ser conferido localmente; /search exige Authorization: Bearer <LEAD_SEARCH_TOKEN>. Ainda será necessário configurar um domínio com HTTPS e um proxy reverso para o Vercel alcançar /search. Não abra portas públicas até essa etapa estar configurada.

No Vercel Production, após publicar o serviço com HTTPS:

- LEAD_SEARCH_URL=https://<dominio-do-servico>/search
- LEAD_SEARCH_TOKEN=<o mesmo segredo salvo no VPS>

