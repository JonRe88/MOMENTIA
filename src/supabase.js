import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && key ? createClient(url, key) : null;

function requireSupabase() {
  if (!supabase) {
    throw new Error('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para activar cuentas, guardado y publicación.');
  }
  return supabase;
}

export async function currentUser() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error && error.name !== 'AuthSessionMissingError') throw error;
  return data.user ?? null;
}

export async function signInWithEmail(email) {
  const client = requireSupabase();
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin }
  });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await requireSupabase().auth.signOut();
  if (error) throw error;
}

export async function listDesigns() {
  const { data, error } = await requireSupabase()
    .from('designs')
    .select('id, name, template_id, payload, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function saveDesign(name, design) {
  const { data, error } = await requireSupabase()
    .from('designs')
    .insert({ name, template_id: design.tid, payload: { data: design.data, style: design.style } })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function updateDesign(id, name, design) {
  const { data, error } = await requireSupabase()
    .from('designs')
    .update({
      name,
      template_id: design.tid,
      payload: { data: design.data, style: design.style },
      updated_at: new Date().toISOString()
    })
    .eq('id', id)
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function deleteDesign(id) {
  const { error } = await requireSupabase().from('designs').delete().eq('id', id);
  if (error) throw error;
}

export async function publishedInvitation(slug) {
  const { data, error } = await requireSupabase()
    .from('momentia_invitations')
    .select('template_id, payload')
    .eq('slug', slug)
    .eq('published', true)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function createPaymentPreference(designId, slug) {
  const { data, error } = await requireSupabase().functions.invoke('create-payment-preference', {
    body: { designId, slug }
  });
  if (error) {
    if (error.context instanceof Response) {
      const body = await error.context.clone().json().catch(() => null);
      if (typeof body?.error === 'string') throw new Error(body.error);
      throw new Error(`La función de pago respondió HTTP ${error.context.status}.`);
    }
    throw error;
  }
  if (!data?.init_point) throw new Error('Mercado Pago no devolvió el enlace de pago.');
  return data.init_point;
}

export async function paymentReturn(reference) {
  const { data, error } = await requireSupabase()
    .from('payments')
    .select('status, slug')
    .eq('id', reference)
    .maybeSingle();
  if (error) throw error;
  return data;
}
