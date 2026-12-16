import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import ts from "typescript";

const scripts = new Map(), intervals = new Map(), timers = [], updates = [], dataLayer = [], readySignals = [];
const jar = new Map([["_ga", "fictional"], ["_ga_STUB", "fictional"], ["necessary_session", "fictional"]]);
let id = 0, cleanup;
globalThis.document = {
  head: { appendChild(script) { scripts.set(script.id, script); } },
  createElement: () => ({ dataset: {} }),
  getElementById: (name) => scripts.get(name) ?? null,
  get cookie() { return [...jar].map(([k, v]) => k + "=" + v).join("; "); },
  set cookie(line) {
    const [pair, ...attrs] = line.split(";").map((x) => x.trim());
    const [name, value] = pair.split("=");
    if (attrs.includes("Max-Age=0")) jar.delete(name);
    else jar.set(name, value);
  }
};
globalThis.window = Object.assign(new EventTarget(), {
  dataLayer,
  gtag: (...args) => updates.push(args),
  setInterval: (f) => { const key = ++id; intervals.set(key, f); return key; },
  clearInterval: (key) => intervals.delete(key),
  setTimeout: (f) => timers.push(f)
});
window.addEventListener("tenlo:analytics-ready", () => readySignals.push(true));
globalThis.startConsentEffect = (f) => { cleanup = f(); };
const mock = (source) => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
const consentFile = new URL("../../src/lib/consent.ts", import.meta.url);
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "react") return mock("export const useEffect=(f)=>globalThis.startConsentEffect(f);");
  if (specifier === "@/lib/consent") return { url: consentFile.href, shortCircuit: true };
  return next(specifier, context);
}});
const flush = () => { while (timers.length) timers.shift()(); };
try {
  const component = await readFile(new URL("../../src/components/ConsentMode.tsx", import.meta.url), "utf8");
  const source = ts.transpileModule(component, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const { default: ConsentMode } = await import(mock(source).url);
  const { storeAnalyticsConsent, readAnalyticsConsent } = await import(consentFile.href);
  ConsentMode({gtmId:"GTM-TEST"});
  assert.equal(readAnalyticsConsent(),null);
  assert.equal(scripts.size,0);
  assert.equal(updates.at(-1)[2].analytics_storage,"denied");
  storeAnalyticsConsent("accepted");
  assert.equal(scripts.size,1);
  assert.equal(updates.at(-1)[2].analytics_storage,"granted");
  storeAnalyticsConsent("rejected");
  assert.equal(readAnalyticsConsent(),"rejected");
  assert.equal(jar.has("_ga"),false);
  assert.equal(jar.has("_ga_STUB"),false);
  assert.equal(jar.has("necessary_session"),true);
  window.google_tag_manager = {"GTM-TEST":{}};
  for (const tick of intervals.values()) tick();
  flush();
  assert.equal(window.__tenloAnalyticsReady,false);
  assert.equal(dataLayer.filter((x) => x.event==="analytics_consent_granted").length,0);
  storeAnalyticsConsent("accepted");flush();
  assert.equal(window.__tenloAnalyticsReady,true);
  assert.equal(readySignals.length,1);
  storeAnalyticsConsent("rejected");storeAnalyticsConsent("accepted");flush();
  assert.equal(window.__tenloAnalyticsReady,true);
  assert.equal(readySignals.length,2);
  assert.equal(scripts.size,1);
  assert.equal(dataLayer.filter((x) => x.event==="analytics_consent_granted").length,1);
  assert.equal(updates.every((x) => x[2].ad_storage==="denied" && x[2].ad_user_data==="denied"),true);
  console.log("PASS consentimiento antes de cargar, retirada durante la carga, reactivación sin recarga y publicidad denegada; sin red.");
} finally {
  cleanup?.();
  hooks.deregister();
  delete globalThis.startConsentEffect;
  delete globalThis.window;
  delete globalThis.document;
}
