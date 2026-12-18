import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Render the actual Server Component against synthetic Supabase responses.
const require = createRequire(import.meta.url);
const source = await readFile(new URL("../../src/app/solicitudes/page.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true
}});
const fixture = { id: "qa-request", target_id: "qa-listing", municipality: "Las Rozas",
  status: "responded", provider_response_summary: "Respuesta ficticia del proveedor.",
  created_at: "2026-12-18T10:00:00Z" };
const backendDetails = "QA_BACKEND_DETAILS_DO_NOT_RENDER";
const dbError = { data: null, error: { message: backendDetails } };
const redirect = (url) => { throw new Error(`Redirect: ${url}`); };

async function render(requests, feedback, signedIn = true) {
  function from(table) {
    const data = table === "connection_requests" ? requests : feedback;
    const chain = { select: () => chain, eq: () => chain, order: () => chain,
      then: (resolve) => Promise.resolve(data).then(resolve) };
    return chain;
  }
  const modules = {
    "next/link": ({ children, href, ...props }) => h("a", { href, ...props }, children),
    "next/navigation": { redirect },
    "@/components/PrivateAreaUnavailable": () => h("p", null, "Temporalmente no disponible"),
    "@/components/RequestOutcomeFeedback": () => h("span", null, "Control de valoración"),
    "@/components/ResponseViewedTracker": () => null,
    "@/lib/mock-data": { listings: [] },
    "@/lib/supabase/server": {
      hasSupabaseServerConfig: () => true,
      createSupabaseServerClient: async () => ({ from, auth: { getUser: async () => ({
        data: { user: signedIn ? { id: "qa-family" } : null }
      }) } })
    }
  };
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: (id) => modules[id] ?? require(id), Intl, Date });
  return renderToStaticMarkup(await exports.default());
}

const none = { data: [], error: null };
const one = { data: [fixture], error: null };

const empty = await render(none, none);
assert.match(empty, /Todavía no tienes solicitudes/);
assert.doesNotMatch(empty, /role="alert"/);

const available = await render(one, none);
assert.match(available, /Respuesta ficticia del proveedor/);
assert.match(available, /Control de valoración/);

const unavailable = await render(dbError, none);
assert.doesNotMatch(unavailable, /Todavía no tienes solicitudes/, "Un error de lectura no es una bandeja vacía");
assert.match(unavailable, /role="alert"/);
assert.match(unavailable, /No hemos podido cargar tus solicitudes/);
assert.doesNotMatch(unavailable, new RegExp(backendDetails));

const partial = await render(one, dbError);
assert.match(partial, /Respuesta ficticia del proveedor/);
assert.match(partial, /role="alert"/);
assert.doesNotMatch(partial, /Control de valoración/);
assert.doesNotMatch(partial, new RegExp(backendDetails));

await assert.rejects(() => render(none, none, false), /Redirect: \/login\?next=\/solicitudes/);
console.log("PASS: empty, response, request read failure, feedback read failure, guest redirect");
