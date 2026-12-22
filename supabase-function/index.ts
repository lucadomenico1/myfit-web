// Manda la notifica "Recupero finito" alla fine del timer (web app MyFit).
// GET  -> chiave pubblica VAPID (per iscriversi alle notifiche)
// POST -> invia le notifiche scadute e aspetta quelle del minuto successivo
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

// Chiave del server fornita da Supabase alla funzione (vecchio o nuovo formato)
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const o = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return o.default || (Object.values(o)[0] as string);
  } catch {
    return "";
  }
}
const sb = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function keys() {
  const { data } = await sb.from("vapid_keys").select("public_key, private_key").eq("id", 1).maybeSingle();
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  const { error } = await sb.from("vapid_keys").insert({ id: 1, public_key: k.publicKey, private_key: k.privateKey });
  if (error) {
    const { data: again } = await sb.from("vapid_keys").select("public_key, private_key").eq("id", 1).single();
    return again!;
  }
  return { public_key: k.publicKey, private_key: k.privateKey };
}

/** Prende (cancellandole) le sveglie scadute e manda le notifiche */
async function sendDue() {
  const { data: due } = await sb.from("rest_alarms").select("id").lte("fire_at", new Date().toISOString()).limit(200);
  if (!due?.length) return 0;
  const { data: claimed } = await sb.from("rest_alarms").delete().in("id", due.map((d) => d.id)).select("user_id, title, body, fire_at");
  let sent = 0;
  for (const a of claimed || []) {
    // Troppo vecchia (es. server fermo): meglio non suonare a vuoto
    if (Date.now() - new Date(a.fire_at).getTime() > 3 * 60_000) continue;
    const { data: subs } = await sb.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", a.user_id);
    for (const s of subs || []) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: a.title, body: a.body, tag: "rest" }),
          { TTL: 60, urgency: "high" },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        else console.error("push", code, (e as Error).message);
      }
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const k = await keys();
    if (req.method === "GET") return json({ publicKey: k.public_key });
    webpush.setVapidDetails("mailto:lucadomenico1@users.noreply.github.com", k.public_key, k.private_key);

    // Lavora per circa 55 secondi: manda subito le scadute e aspetta le prossime
    const until = Date.now() + 55_000;
    let sent = 0;
    while (true) {
      sent += await sendDue();
      const { data: next } = await sb.from("rest_alarms").select("fire_at").order("fire_at").limit(1);
      const at = next?.[0] ? new Date(next[0].fire_at).getTime() : null;
      const now = Date.now();
      if (now >= until) break;
      if (at === null || at > until) break // la prossima la prende il controllo del minuto dopo
      await sleep(Math.max(250, Math.min(2000, (at ?? now + 2000) - now)));
    }
    return json({ ok: true, sent });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
