# Serviço de busca do SearchForLeads

Este serviço recebe os critérios da API do app e consulta a instância privada do Overpass no VPS. Retorna até 10 empresas cadastradas no OpenStreetMap. A cobertura e os contatos dependem dos dados publicados no mapa; não consulta diretamente WhatsApp, Instagram ou Google e não inventa avaliações.

## Fonte e atribuição

Os resultados usam dados do OpenStreetMap sob ODbL. O app exibe o crédito [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) junto aos resultados.

## Implantar no VPS para teste

Pré-requisito: o container `sfl-overpass` está em execução e na rede Docker externa `sfl-search`.

1. Clone a branch `vps-overpass-search` do repositório para `/srv/searchforleads/app`.
2. Em `/srv/searchforleads/app/vps-search`, crie `.env` com um token aleatório de no mínimo 32 caracteres. Mantenha o token privado e configure o mesmo valor no Vercel como `LEAD_SEARCH_TOKEN`. Não envie o token pelo chat.
3. Restrinja o arquivo: `chmod 600 .env`.
4. Inicie os dois containers: `docker compose up -d --build`.
5. Veja os logs de `cloudflared` até aparecer um endereço `https://….trycloudflare.com`. Esse é um túnel rápido temporário para teste.
6. No Vercel, configure `LEAD_SEARCH_URL=https://….trycloudflare.com/search` e `LEAD_SEARCH_TOKEN` como segredo. Depois redeploy a aplicação.

O Compose não publica portas do serviço nem do Overpass no IP do VPS. O túnel encaminha apenas para o gateway autenticado. A URL `trycloudflare.com` é temporária, muda se o túnel for recriado e não tem garantia de disponibilidade; use-a só para validar. Se reiniciar o túnel e a URL mudar, atualize `LEAD_SEARCH_URL` no Vercel e faça novo deploy.

Sem `LEAD_SEARCH_URL`, a API do app continua no modo de demonstração com empresas fictícias.
