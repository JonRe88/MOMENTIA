import { createClient } from "npm:@supabase/supabase-js@2";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function validSignature(paymentId: string, requestId: string, signature: string, secret: string) {
  const fields = Object.fromEntries(signature.split(",").map((part) => {
    const [key, ...value] = part.trim().split("=");
    return [key, value.join("=")];
  }));
  if (!fields.ts || !fields.v1) return false;
  const manifest = `id:${paymentId.toLowerCase()};request-id:${requestId};ts:${fields.ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)));
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (expected.length !== fields.v1.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ fields.v1.charCodeAt(i);
  return mismatch === 0;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok");
  if (request.method !== "POST") return jsonResponse({ error: "Método no permitido." }, 405);

  try {
    const body = await request.json();
    const url = new URL(request.url);
    const topic = body.type ?? body.topic ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
    if (topic !== "payment" && topic !== "payment.updated") return jsonResponse({ received: true });

    const paymentId = String(body.data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "");
    const requestId = request.headers.get("x-request-id") ?? "";
    const signature = request.headers.get("x-signature") ?? "";
    const webhookSecret = Deno.env.get("MERCADOPAGO_WEBHOOK_SECRET");
    const accessToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!paymentId || !requestId || !signature || !webhookSecret || !accessToken || !supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Notificación incompleta o servidor sin configurar." }, 400);
    }
    if (!await validSignature(paymentId, requestId, signature, webhookSecret)) {
      return jsonResponse({ error: "Firma de notificación no válida." }, 401);
    }

    const providerResponse = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!providerResponse.ok) throw new Error("Mercado Pago no pudo verificar la notificación.");
    const providerPayment = await providerResponse.json();
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: payment, error: paymentError } = await admin
      .from("payments")
      .select("id, owner_id, slug, template_id, payload, amount, currency, preference_id")
      .eq("id", providerPayment.external_reference)
      .maybeSingle();
    if (paymentError) throw new Error("No se pudo encontrar el registro del pago.");
    if (!payment || String(providerPayment.id) !== paymentId ||
      providerPayment.preference_id !== payment.preference_id ||
      Number(providerPayment.transaction_amount) !== Number(payment.amount) ||
      providerPayment.currency_id !== payment.currency || payment.amount !== 199 || payment.currency !== "MXN") {
      return jsonResponse({ error: "Los datos del pago no coinciden con la orden." }, 400);
    }

    if (providerPayment.status === "approved") {
      const { error: inviteError } = await admin.from("momentia_invitations").upsert({
        payment_id: payment.id,
        owner_id: payment.owner_id,
        slug: payment.slug,
        template_id: payment.template_id,
        payload: payment.payload,
        published: true,
      }, { onConflict: "payment_id" });
      if (inviteError) throw new Error("No se pudo publicar la invitación.");
    } else if (providerPayment.status === "refunded" || providerPayment.status === "charged_back") {
      const { error: revokeError } = await admin
        .from("momentia_invitations")
        .update({ published: false })
        .eq("payment_id", payment.id);
      if (revokeError) throw new Error("No se pudo retirar una invitación cuyo pago fue reembolsado.");
    }

    const { error: updateError } = await admin
      .from("payments")
      .update({ status: providerPayment.status, provider_payment_id: String(providerPayment.id) })
      .eq("id", payment.id);
    if (updateError) throw new Error("No se pudo guardar el estado del pago.");
    return jsonResponse({ received: true });
  } catch (error) {
    console.error("Could not process Mercado Pago notification", error);
    return jsonResponse({ error: "No se pudo procesar la notificación; el proveedor puede reintentar." }, 500);
  }
});
