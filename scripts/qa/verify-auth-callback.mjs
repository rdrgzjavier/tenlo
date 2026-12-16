import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
const origin = "https://tenlo.test";
let seen = [];
globalThis.authQa = {
  verifyOtp: async (params) => { seen.push(params); return { error: params.token_hash === "synthetic-caducado" }; },
  exchangeCodeForSession: async (code) => { seen.push({code}); return { error: code === "synthetic-expired-oauth" }; }
};
const stub = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
const hook = registerHooks({ resolve(specifier, context, next) {
  switch (specifier) {
    case "next/server": return stub("export const NextResponse={redirect:(url,status=307)=>Response.redirect(url,status)};");
    case "@/lib/supabase/server": return stub("export const createSupabaseServerClient=async()=>({auth:globalThis.authQa});");
    case "@/lib/safe-auth-next": return {url:new URL("../../src/lib/safe-auth-next.ts",import.meta.url).href,shortCircuit:true};
    default: return next(specifier,context);
  }
}});
try {
  const page = await readFile(new URL("../../src/app/auth/confirmar/page.tsx",import.meta.url),"utf8");
  assert.match(page, /<form action="\/auth\/callback" method="post"/);
  assert.match(page, /referrer: "no-referrer"/);
  assert.doesNotMatch(page, /verifyOtp\(|exchangeCodeForSession\(/);
  const {GET,POST}=await import("../../src/app/auth/callback/route.ts");
  const post=async(fields)=>POST(new Request(origin+"/auth/callback",{method:"POST",body:new URLSearchParams(fields)}));
  for (const [type,next] of [["email","/area-personal"],["invite","/completar-invitacion"],["magiclink","/area-personal"],["email_change","/area-personal"],["recovery","/restablecer-contrasena"]]) {
    const response=await post({type,next,token_hash:"synthetic-fresh"});
    assert.equal(response.status,303);
    assert.equal(response.headers.get("location"),origin+next);
    assert.deepEqual(seen.at(-1),{token_hash:"synthetic-fresh",type});
  }
  const expired=await post({type:"recovery",next:"/restablecer-contrasena",token_hash:"synthetic-caducado"});
  assert.equal(expired.headers.get("location"),origin+"/auth/confirmar?error=invalid_link&type=recovery");
  const reused=await post({type:"email",next:"/area-personal",token_hash:"synthetic-caducado"});
  assert.equal(reused.headers.get("location"),origin+"/auth/confirmar?error=invalid_link&type=email");
  const legacy=await GET(new Request(origin+"/auth/callback?token_hash=synthetic-caducado&type=invite&next=/completar-invitacion"));
  assert.equal(legacy.headers.get("location"),origin+"/auth/confirmar?error=invalid_link&type=invite");
  assert.doesNotMatch(reused.headers.get("location"),/token_hash/);
  assert.match(page,/El enlace no es válido, ha caducado o ya se ha utilizado/);
  assert.match(page,/type === "recovery" \? "\/recuperar-contrasena" : type === "invite" \? "\/contacto" : "\/login"/);
  const before=seen.length;
  const invalid=await post({next:"/area-personal",type:"unknown",token_hash:"synthetic-fresh"});
  assert.equal(invalid.headers.get("location"),origin+"/auth/confirmar?error=invalid_link");
  assert.equal(seen.length,before);
  const oauth=await GET(new Request(origin+"/auth/callback?code=synthetic-code&next=/area-personal"));
  assert.equal(oauth.headers.get("location"),origin+"/area-personal");
  assert.deepEqual(seen.at(-1),{code:"synthetic-code"});
  for (const search of [
    "code=synthetic-expired-oauth&next=%2Fmis-solicitudes",
    "error=access_denied&error_description=not-for-display&next=%2Fmis-solicitudes"
  ]) {
    const response = await GET(new Request(origin + "/auth/callback?" + search));
    assert.equal(response.status, 307);
    const redirect = new URL(response.headers.get("location"));
    assert.equal(redirect.pathname, "/login");
    assert.deepEqual([...redirect.searchParams], [["next", "/mis-solicitudes"], ["error", "oauth_failed"]]);
  }
  const login = await readFile(new URL("../../src/components/LoginRegistration.tsx", import.meta.url), "utf8");
  assert.match(login, /role="alert">No se ha completado el acceso con Google/);
  const {safeAuthNext}=await import("../../src/lib/safe-auth-next.ts");
  assert.equal(safeAuthNext("https://elsewhere.invalid"),"/area-personal");
  assert.equal(safeAuthNext("/mis-solicitudes?tab=abiertas"),"/mis-solicitudes?tab=abiertas");
  console.log("PASS: confirmación manual, cinco acciones Auth, enlace caducado/inválido y callback OAuth");
} finally {
  hook.deregister();
  delete globalThis.authQa;
}
