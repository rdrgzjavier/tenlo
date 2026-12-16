# Aceptación aislada del flujo de contacto

Con Node 24, desde el repositorio:

```sh
QA_TMP="$(mktemp -d)"
npm install --prefix "$QA_TMP" --cache "$QA_TMP/cache" --no-audit --no-fund @electric-sql/pglite@0.6.3
TENLO_QA_PGLITE="$QA_TMP/node_modules/@electric-sql/pglite" node scripts/qa/verify-connection-flow.mjs
```

Ejecuta los cuatro manejadores POST del repositorio y las migraciones sobre PostgreSQL en memoria. Una identidad sintética sustituye al login de Supabase; las consultas se ejecutan con el rol PostgreSQL `authenticated` y la selección de identidad de la prueba, por lo que las políticas RLS, los triggers y las funciones de la base son reales. El acceso a PostgREST y el catálogo son adaptadores de prueba. El adaptador de correo captura el HTML producido por el código real y no permite peticiones externas ni destinatarios fuera de `tenlo-test.invalid`.

Cubre alta, asignación, aviso de administrador, rechazo por roles, fallo de transporte, bandeja privada, respuesta y valoración. Reproduce una respuesta HTTP perdida tras guardar: no hay reintento automático, y reenviar el mismo intento devuelve el identificador original, sin correo adicional ni una nueva solicitud. También comprueba dos envíos concurrentes con la misma clave, y permite solicitudes independientes con otra clave o familia. Esto no sustituye un recorrido con navegador, Supabase Auth/PostgREST y correo de prueba integrados en un entorno desechable.
