const offers = Object.freeze({
  Start: { monthly: 'hwq4476', annual: 'hmmjjyh' },
  Reach: { monthly: '3fx9jge', annual: '9venr84' },
  Expansion: { monthly: 'pwycc5u', annual: 'wtw9ojn' },
});

export async function GET() {
  const enabled = process.env.CAKTO_CHECKOUTS_ENABLED === 'true';
  const checkouts = Object.fromEntries(Object.entries(offers).map(([plan, periods]) => [plan,
    Object.fromEntries(Object.entries(periods).map(([period, offer]) => [period, enabled ? `https://pay.cakto.com.br/${offer}` : null]))]));
  return Response.json({ enabled, checkouts }, {
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
  });
}

