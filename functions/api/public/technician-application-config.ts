interface Env { TURNSTILE_SITE_KEY?: string; }
export const onRequestGet = async ({ env }: { env: Env }): Promise<Response> =>
  new Response(JSON.stringify({ success: true, turnstileSiteKey: env.TURNSTILE_SITE_KEY || '' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
