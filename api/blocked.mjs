// Usado para bloquear caminhos que não devem ser servidos como arquivo estático
// (código do servidor, scripts internos, documentos antigos). Sempre responde 404,
// sem corpo e sem cache, para nenhum rewrite acabar reaproveitando conteúdo antigo.
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' };

export function GET() {
  return new Response(null, { status: 404, headers });
}
export const POST = GET;
export const HEAD = GET;
