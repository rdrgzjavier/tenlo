# Plantillas de autenticación de Tenlo

Estas seis plantillas no sustituyen por sí mismas lo guardado en Supabase Cloud. No cambian los servicios SMTP, registran cuentas, activan notificaciones de seguridad ni alteran la duración de los enlaces. No se debe ejecutar `supabase config push` para este cambio.

| Tipo | Plantilla | Asunto |
|---|---|---|
| confirmation | [confirmation.html](../supabase/templates/confirmation.html) | Confirma tu cuenta de Tenlo |
| invite | [invite.html](../supabase/templates/invite.html) | Tu invitación a Tenlo |
| magic_link | [magic_link.html](../supabase/templates/magic_link.html) | Tu acceso seguro a Tenlo |
| email_change | [email_change.html](../supabase/templates/email_change.html) | Confirma tu nuevo email de Tenlo |
| recovery | [recovery.html](../supabase/templates/recovery.html) | Crea una nueva contraseña de Tenlo |
| reauthentication | [reauthentication.html](../supabase/templates/reauthentication.html) | Tu código de seguridad de Tenlo |

### Verificar sin enviar correo real

1. Ejecuta `go run scripts/qa/verify-auth-emails.go` y `node scripts/qa/verify-auth-callback.mjs` desde la raíz. El primero renderiza con datos sintéticos usando `html/template` y comprueba la URL y el código; el segundo ejecuta el callback real con un cliente Auth local sustituido, nunca con el proyecto alojado.
2. En un checkout aislado, inicializa la configuración local de Supabase si no existe; añade las secciones de `supabase/auth-templates.example.toml` sin duplicar secciones. Configura `auth.site_url` con el origen exacto de la app de pruebas (sin barra final), habilita la confirmación de alta **solo localmente** si quieres probarla y utiliza el buzón capturador del stack local, nunca el SMTP de producción.
3. En una instancia local o staging aislada, con cuentas desechables, comprueba los seis resultados aplicables: alta, invitación, acceso sin contraseña, cambio de email (dos confirmaciones si está habilitado el modo seguro), recuperación y código de seguridad. Prueba recepción, logo, lectura móvil, CTA y enlace alternativo, rechazo del enlace caducado o ya utilizado, y destino final. Abrir la página intermedia sin pulsar el botón no debe consumir el enlace. Comprueba que no hay tracking de clics en los enlaces de autenticación.

### Activación aprobada y reversión

1. En el proyecto **Tenlo**, guarda una copia privada de los **seis asuntos y cuerpos actuales** en Auth → Emails. Verifica que Site URL es el origen oficial, que se conserva el SMTP propio y el remitente verificado de Tenlo que ya estén configurados, y que el seguimiento de clics sigue desactivado. No copies credenciales, correos, hashes ni códigos a Git, incidencias o capturas.
2. Tras verificar la versión web, sustituye solo asunto y HTML de cada plantilla; no cambies las URL permitidas, SMTP, caducidad, opciones de registro, doble confirmación, MFA ni los avisos de seguridad. Envía únicamente pruebas aprobadas, a cuentas y buzones de prueba autorizados, antes de probar con personas reales.
3. Si falla algo, restaura en Auth → Emails los asuntos y cuerpos exactos de la copia previa. Si el fallo está en la web, revierte ese despliegue. Los enlaces ya enviados conservan su contenido original; si uno deja de funcionar, solicita uno nuevo desde Tenlo.

Referencias: [Supabase Email templates](https://supabase.com/docs/guides/auth/auth-email-templates) y [configuración de la CLI](https://supabase.com/docs/guides/local-development/cli/config).
