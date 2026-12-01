# MOMENTIA

Catálogo de 450 invitaciones digitales para nueve tipos de evento. La aplicación conserva el catálogo/estudio y compila con Vite; los efectos oficiales de React Bits se montan en React solo al abrir una invitación.

## Desarrollo local

```sh
npm install
cp .env.example .env.local
npm run dev
```

Completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en `.env.local` para habilitar autenticación, guardado en la nube y publicación. No pongas claves de servicio ni el token de Mercado Pago en variables `VITE_*`.

## Supabase

1. Aplica `supabase/migrations/202611300001_momentia.sql` desde el SQL Editor o con `supabase db push`.
2. En Auth → URL Configuration, configura como URL del sitio `https://momentia-c9306.web.app` y permite `https://momentia-c9306.web.app/**`, `http://localhost:5173/**` y `http://127.0.0.1:5189/**` como URLs de redirección. El acceso es con enlace mágico por correo; agrega el origen local que uses si es distinto.
3. Despliega `create-payment-preference` y `mercadopago-webhook` con Supabase CLI.
4. En Edge Function Secrets configura `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` y `PUBLIC_SITE_URL=https://momentia-c9306.web.app`. Supabase proporciona `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` a las funciones.
5. En Mercado Pago configura las notificaciones de pagos a `https://<PROJECT_REF>.supabase.co/functions/v1/mercadopago-webhook` y usa el secreto de firma generado por Mercado Pago como `MERCADOPAGO_WEBHOOK_SECRET`.

El servidor fija el importe en $199 MXN, verifica la firma y consulta el pago directamente con Mercado Pago. Solo una notificación firmada y un pago aprobado publican la invitación.

La integración nueva guarda publicaciones en `momentia_invitations` para conservar intacta la tabla `invitations` que ya existía en el proyecto.

## Firebase Hosting

`firebase.json` publica `dist/` en el sitio `momentia-c9306` y reescribe `/i/<slug>` al catálogo para renderizar invitaciones publicadas.

```sh
npm run build
firebase deploy --only hosting
```

Inicia sesión y selecciona el proyecto Firebase que contiene el sitio antes de desplegar.

## Incluye

- 450 plantillas: 9 eventos × 10 temas × 5 composiciones.
- Componentes fuente oficiales de React Bits para seis fondos y cuatro animaciones de texto; Vite los divide en módulos y se cargan al abrir la invitación.
- La página principal muestra un preloader MOMENTIA a pantalla completa al entrar o recargar, no al navegar entre secciones. Las invitaciones conservan su preloader personalizado original, con el emblema y los nombres del evento; respeta movimiento reducido.
- Invitaciones publicadas con Google Calendar, descarga `.ics`, Google Maps, Waze y RSVP por WhatsApp.
- Guardado de diseños por cuenta Supabase; los borradores de edición automática siguen siendo locales al navegador.
- Checkout Mercado Pago y publicación por webhook verificado.

La integración está preparada en el código, pero requiere configurar las credenciales de Supabase/Mercado Pago y desplegar las migraciones, funciones y sitio. Sin esa configuración, no se cobran pagos ni se publican enlaces.
