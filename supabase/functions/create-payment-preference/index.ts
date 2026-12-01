import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function validatePayload(templateId: string, value: unknown) {
  const templatePattern = /^(BOD|XVA|CUM|BBY|BAU|GRA|ANI|COR|COM)-(00[1-9]|0[1-4][0-9]|050)$/;
  if (!templatePattern.test(templateId)) throw new HttpError(400, "La plantilla no es válida.");
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "El diseño no tiene datos válidos.");
  }

  const payload = value as Record<string, unknown>;
  const data = payload.data;
  const style = payload.style;
  if (!data || typeof data !== "object" || Array.isArray(data) ||
    !style || typeof style !== "object" || Array.isArray(style)) {
    throw new HttpError(400, "El diseño no tiene datos válidos.");
  }

  const sourceData = data as Record<string, unknown>;
  const dataKeys = ["lab", "n1", "n2", "conn", "date", "time", "v1n", "v1a", "v2n", "v2a", "t2", "dl", "phrase", "wa", "msg", "pases"];
  const cleanData: Record<string, string> = {};
  for (const key of dataKeys) {
    const item = sourceData[key];
    if (typeof item !== "string" || item.length > 2500) {
      throw new HttpError(400, "Los datos del diseño no tienen un formato válido.");
    }
    cleanData[key] = item;
  }
  const eventDate = new Date(`${cleanData.date}T00:00:00.000Z`);
  if (!cleanData.n1.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(cleanData.date) ||
    !Number.isFinite(eventDate.getTime()) || eventDate.toISOString().slice(0, 10) !== cleanData.date) {
    throw new HttpError(400, "Agrega un nombre y una fecha válida antes de publicar.");
  }

  const sourceStyle = style as Record<string, unknown>;
  const colors = ["bg", "fg", "ac", "ac2", "g1", "g2"];
  const colorPattern = /^#[0-9a-f]{6}$/i;
  if (colors.some((key) => typeof sourceStyle[key] !== "string" || !colorPattern.test(sourceStyle[key] as string))) {
    throw new HttpError(400, "El diseño contiene colores no válidos.");
  }
  const fonts = new Set([
    "Cormorant Garamond", "Playfair Display", "Bodoni Moda", "Italiana", "Fraunces",
    "Syne", "Caveat", "Poiret One", "Space Grotesk", "Jost", "DM Sans", "Manrope", "Lora", "Outfit",
  ]);
  const effects = new Set(["aurora", "blobs", "particles", "stars", "squares", "beams", "blurtext", "shiny", "gradienttext", "splittext"]);
  if (!fonts.has(String(sourceStyle.fd)) || !fonts.has(String(sourceStyle.fb)) ||
    !effects.has(String(sourceStyle.fx)) ||
    !["solid", "gradient", "dots"].includes(String(sourceStyle.mode)) ||
    !Number.isInteger(sourceStyle.comp) || Number(sourceStyle.comp) < 1 || Number(sourceStyle.comp) > 5 ||
    typeof sourceStyle.ang !== "number" || !Number.isFinite(sourceStyle.ang) ||
    sourceStyle.ang < 0 || sourceStyle.ang > 360 ||
    typeof sourceStyle.pre !== "boolean" || typeof sourceStyle.cd !== "boolean") {
    throw new HttpError(400, "El diseño contiene opciones de estilo no válidas.");
  }

  return {
    data: cleanData,
    style: Object.fromEntries([
      ...colors.map((key) => [key, sourceStyle[key]]),
      ...["mode", "ang", "fd", "fb", "fx", "comp", "pre", "cd"].map((key) => [key, sourceStyle[key]]),
    ]),
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return response({ error: "Método no permitido." }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const accessToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
    const siteUrl = Deno.env.get("PUBLIC_SITE_URL")?.replace(/\/+$/, "");
    const authorization = request.headers.get("Authorization");
    if (!supabaseUrl || !anonKey || !serviceRoleKey || !accessToken || !siteUrl) {
      throw new HttpError(503, "Falta configurar Supabase, Mercado Pago o el dominio público.");
    }
    if (!authorization) throw new HttpError(401, "Inicia sesión antes de publicar.");

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) throw new HttpError(401, "La sesión no es válida.");

    const body = await request.json();
    const designId = String(body.designId ?? "");
    const slug = String(body.slug ?? "").trim().toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(designId)) {
      throw new HttpError(400, "El diseño indicado no es válido.");
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 60) {
      throw new HttpError(400, "El enlace solo puede contener letras, números y guiones.");
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: design, error: designError } = await admin
      .from("designs")
      .select("id, owner_id, template_id, payload")
      .eq("id", designId)
      .eq("owner_id", userData.user.id)
      .maybeSingle();
    if (designError) throw new Error("No se pudo leer el diseño.");
    if (!design) throw new HttpError(404, "No encontramos ese diseño en tu cuenta.");
    const payload = validatePayload(design.template_id, design.payload);

    const { data: usedInvitation, error: inviteError } = await admin
      .from("momentia_invitations")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    if (inviteError) throw new Error("No se pudo comprobar la disponibilidad del enlace.");
    if (usedInvitation) throw new HttpError(409, "Ese enlace ya está publicado. Elige otro.");

    const { data: existingPayment, error: existingError } = await admin
      .from("payments")
      .select("id, owner_id, status, checkout_url")
      .eq("slug", slug)
      .maybeSingle();
    if (existingError) throw new Error("No se pudo comprobar la disponibilidad del enlace.");
    if (existingPayment?.owner_id !== undefined && existingPayment.owner_id !== userData.user.id) {
      throw new HttpError(409, "Ese enlace ya está reservado. Elige otro.");
    }
    if (existingPayment?.checkout_url && existingPayment.status === "pending") {
      return response({ init_point: existingPayment.checkout_url });
    }
    if (existingPayment && !["pending", "preference_failed"].includes(existingPayment.status)) {
      throw new HttpError(409, "Ese enlace ya está reservado. Elige otro.");
    }

    const paymentValues = {
        owner_id: userData.user.id,
        design_id: design.id,
        slug,
        template_id: design.template_id,
        payload,
        amount: 199,
        currency: "MXN",
        status: "pending",
        checkout_url: null,
      };
    const { data: payment, error: paymentError } = existingPayment
      ? await admin.from("payments").update(paymentValues).eq("id", existingPayment.id).select("id").single()
      : await admin.from("payments").insert(paymentValues).select("id").single();
    if (paymentError?.code === "23505") throw new HttpError(409, "Ese enlace ya está reservado. Elige otro.");
    if (paymentError || !payment) throw new Error("No se pudo iniciar el registro del pago.");

    const preferenceResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": payment.id,
      },
      body: JSON.stringify({
        items: [{
          id: "momentia-invitation",
          title: "Publicación de invitación MOMENTIA",
          quantity: 1,
          currency_id: "MXN",
          unit_price: 199,
        }],
        external_reference: payment.id,
        notification_url: `${supabaseUrl}/functions/v1/mercadopago-webhook`,
        back_urls: {
          success: `${siteUrl}/?payment=success&reference=${payment.id}`,
          pending: `${siteUrl}/?payment=pending&reference=${payment.id}`,
          failure: `${siteUrl}/?payment=failure&reference=${payment.id}`,
        },
        auto_return: "approved",
        metadata: { payment_id: payment.id },
      }),
    });
    const preference = await preferenceResponse.json();
    if (!preferenceResponse.ok || !preference.init_point || !preference.id) {
      const { error: failedUpdate } = await admin.from("payments").update({ status: "preference_failed" }).eq("id", payment.id);
      if (failedUpdate) console.error("Could not mark payment preference as failed", failedUpdate);
      console.error("Mercado Pago preference request failed", preferenceResponse.status);
      throw new HttpError(502, "Mercado Pago no pudo crear el enlace de pago. Inténtalo de nuevo.");
    }

    const { error: updateError } = await admin
      .from("payments")
      .update({ preference_id: preference.id, checkout_url: preference.init_point })
      .eq("id", payment.id);
    if (updateError) throw new Error("No se pudo registrar la preferencia de pago.");

    return response({ init_point: preference.init_point });
  } catch (error) {
    if (error instanceof HttpError) return response({ error: error.message }, error.status);
    console.error("Could not create Mercado Pago preference", error);
    return response({ error: "No se pudo iniciar el pago. Revisa la configuración del servidor e inténtalo de nuevo." }, 500);
  }
});
