# Estado del MVP de Tenlo

Fecha de corte: 22 de noviembre de 2026.

## Progreso global

```text
MVP construido  [██████████████████░░░] 88 %
```

El porcentaje mide la capacidad necesaria para ejecutar un piloto pequeño en Madrid noroeste. No incluye monetización, comunidad, expansión geográfica, recomendaciones avanzadas ni automatizaciones propias de fases posteriores.

Una tarea solo puntúa como terminada cuando existe implementación o procedimiento verificable. El trabajo diseñado pero no probado recibe una fracción de su peso; una idea del backlog no suma progreso.

## Cálculo ponderado

| Bloque del MVP | Peso | Avance | Puntos | Evidencia actual | Principal brecha |
|---|---:|---:|---:|---|---|
| Segmento, valor y reglas del piloto | 10 % | 100 % | 10,0 | Ámbito, oferta, confianza, conexión útil, SLA y gratuidad inicial decididos | Validar los mensajes con la primera cohorte |
| Infraestructura, dominio y seguridad | 15 % | 99 % | 14,9 | Dominio, DNS, Vercel, CI sobre Node 24, Auth, SMTP, migraciones `0024`–`0042` y Turnstile verificados; el CI bloquea regresiones de API, confianza, medición, contenido y UI; los 19 endpoints POST exigen JSON y `npm audit --omit=dev` confirmó 0 vulnerabilidades el 17/11/2026 | Resolver el riesgo de contraseñas filtradas y definir la política de previews |
| Directorio real y calidad de oferta | 15 % | 90 % | 13,5 | Lote real auditado, Supabase activo, 22 centros, 14 proveedores y 16 servicios servidos mediante RPC públicos acotados; inventario editorial sin entidades pendientes de fuente y propuestas nuevas sujetas a revisión administrativa explícita | Normalizar cobertura y confirmar individualmente las zonas atendidas por cada proveedor |
| Reclamación y activación de proveedores | 15 % | 84 % | 12,6 | Reclamación, onboarding progresivo, ficha privada persistente, cola, moderación, petición de información y reenvío disponibles; cuenta proveedora controlada invitada y aislada; activación de invitaciones con contraseña, feedback y recordatorio de frescura a 90 días implementados | Revalidar un enlace de invitación nuevo y probar publicación, aviso y respuesta de extremo a extremo |
| Búsqueda, comparación y conexión familiar | 15 % | 84 % | 12,6 | Buscar, filtrar, proponer, ver ficha, mapa, guardar favoritos y búsquedas, recuperar criterios y comparar; el 12/11 se validaron persistencia, recuperación y limpieza con una cuenta familiar real sin enviar solicitudes a terceros | Completar solicitud, respuesta y valoración de utilidad con cuentas controladas y automatizar recordatorio y alternativa |
| Cuentas, consentimiento y privacidad | 15 % | 76 % | 11,4 | Registro por email y Google, confirmación, perfil persistente, recuperación, cierre de sesión visible, historial de consentimiento, exportación y solicitud de baja; la portabilidad `1.2` se validó el 17/11 con una cuenta familiar y sin campos secretos ni identidades ajenas | Probar un alta Google completamente nueva, política legal completa, supresión efectiva y preferencias de comunicación |
| Medición e informes | 10 % | 97 % | 9,7 | Consentimiento propio sin coste, GTM v6 y GA4 verificados en producción; rechazo sin Google y flujo completo `search_started` → resultados recibido con parámetros; búsquedas y eventos persistentes, embudos privados, North Star e informe privado del proveedor con resultados familiares agregados y recomendaciones acotadas | Validar los informes con actividad real del piloto y construir sus vistas definitivas en Looker Studio |
| Operación y recuperación del piloto | 5 % | 75 % | 3,8 | Responsable, SLA, playbook, backoffice, exportación, incidencias accionables, runbook, herramientas instaladas y primera copia lógica verificada mediante SHA-256 y sin credenciales visibles | Cifrar y duplicar la copia, ejecutar una restauración aislada, preparar CRM/contactos y probar recorridos completos |
| **Total** | **100 %** |  | **88,4** |  |  |

El valor mostrado se redondea a **88 %**. Debe actualizarse solo cuando cambie la evidencia de alguno de los ocho bloques, no al añadir tareas futuras al backlog.

## Qué falta para considerar el MVP listo para el piloto

### Imprescindible

1. Probar con cuentas de prueba el recorrido completo de proveedor: reclamar, pedir información, aprobar, publicar, recibir solicitud y responder.
2. Probar el recorrido completo de familia: registro, confirmación, búsqueda, favorito, comparación, solicitud, respuesta y valoración de utilidad.
3. Completar la identidad del responsable y alinear privacidad, condiciones, consentimientos, retención y canal de derechos.
4. Contrastar con datos reales del piloto los informes de GA4, Supabase y Looker Studio.
5. Cifrar y duplicar la primera copia lógica ya verificada, y demostrar una restauración en un destino aislado.
6. Preparar la base operativa de proveedores contactables con fuente, finalidad, estado y exclusiones.

### Puede seguir siendo manual durante el piloto

- Moderación y aprobación por Javier.
- Envío de alternativas cuando no responde el primer proveedor.
- Seguimiento de proveedores y registro de motivos de rechazo.
- Informes individuales antes de automatizar dashboards por proveedor.
- Supresión de cuentas con checklist y doble revisión.

### Fuera del MVP actual

- Suscripciones, pagos y posiciones patrocinadas.
- Opiniones públicas y rankings.
- Canguros particulares sin identidad profesional verificable.
- Recomendaciones entre familias, comunidad avanzada y expansión a nuevas zonas.
- MCP, API pública o superficies avanzadas para LLMs.

## Regla de cierre

El MVP no alcanza el 100 % por tener todas las pantallas, sino cuando Tenlo demuestra sin datos ficticios este recorrido completo:

`necesidad -> opción adecuada -> solicitud -> respuesta -> conexión útil -> aprendizaje operativo`

La primera cohorte real puede comenzar de forma controlada antes del 100 % únicamente cuando estén resueltos los seis puntos imprescindibles anteriores y no existan bloqueos de privacidad, seguridad o recuperación.
