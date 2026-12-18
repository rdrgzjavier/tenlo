import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile, readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

// Run using Node 24, with PGlite installed out of tree. No remote database or mail.
if (!process.env.TENLO_QA_PGLITE) throw new Error("Indica TENLO_QA_PGLITE según scripts/qa/README.md.");
const packageRoot = pathToFileURL(`${process.env.TENLO_QA_PGLITE}/`);
const { PGlite } = await import(new URL("dist/index.js", packageRoot));
const { pgcrypto } = await import(new URL("dist/contrib/pgcrypto.js", packageRoot));
const db = new PGlite({ extensions: { pgcrypto } });
const mail = [];
let deliveryFails = false;
let invalidRecipient;
let loseMailResponse = false;
let pauseProviderMail;
const contexts = new AsyncLocalStorage();
let lostResponse = false;
const callerIds = Object.fromEntries(["family", "otherFamily", "admin", "anotherAdmin", "inactiveAdmin", "provider", "otherProvider"].map((key) => [key, randomUUID()]));
const address = (role) => `${role.toLowerCase()}@tenlo-test.invalid`;
const business = randomUUID();
const listing = { id: "qa-activity", slug: "qa-activity", title: "Actividad ficticia", categoryId: "campamentos", municipality: "Las Rozas" };
const q = (name) => {
  assert.match(name, /^[a-z_][a-z_0-9]*$/);
  return `"${name}"`;
};

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    grant usage on schema auth to authenticated, anon, service_role;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text,raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
  `);
  const directory = new URL("../../supabase/migrations/", import.meta.url);
  const migrations = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
  for (const migration of migrations) await db.exec(await readFile(new URL(migration, directory), "utf8"));

  for (const [key, id] of Object.entries(callerIds)) {
    await db.query("insert into auth.users(id,email) values ($1,$2)", [id, address(key)]);
    const role = /admin/i.test(key) ? "tenlo_admin" : /provider/i.test(key) ? "activity_provider" : "family";
    await db.query(`insert into public.profiles(id,role,status,display_name,contact_email,is_test)
      values ($1,$2,$3,$4,$5,true) on conflict(id) do update set
      role=excluded.role,status=excluded.status,contact_email=excluded.contact_email,is_test=true`,
    [id, role, key === "inactiveAdmin" ? "pending_review" : "approved", key, address(key)]);
  }
  await db.query(`insert into public.business_profiles(id,owner_id,business_name,category,contact_email,status,accepts_requests,is_test)
    values ($1,$2,'Proveedor ficticio','campamentos',$3,'approved',true,true)`, [business, callerIds.provider, address("provider")]);
  await db.query(`insert into public.services(business_profile_id,external_key,slug,title,category_id,municipality,description,status)
    values ($1,$2,$2,'Actividad ficticia','campamentos','Las Rozas','Sin proveedor real','approved')`, [business, listing.id]);

  // Keep the real RLS grants and DB functions: the adapter replaces only PostgREST and Auth transport.
  let actor;
  const query = async (sql, args) => db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [callerIds[contexts.getStore() ? contexts.getStore().user : actor] || ""]);
    return tx.query(sql, args);
  });

  function from(table) {
    const filters = [];
    let mode = "select", columns = "*", row, conflict;
    const run = async (single) => {
      const args = [];
      const value = (v) => { args.push(v); return `$${args.length}`; };
      const cols = columns === "*" ? "*" : columns.split(",").map(q).join(",");
      let sql;
      if (mode === "insert" || mode === "upsert") {
        const keys = Object.keys(row);
        sql = `insert into public.${q(table)}(${keys.map(q)}) values (${Object.values(row).map(value)})`;
        if (mode === "upsert") {
          sql += ` on conflict (${q(conflict)}) do update set ${keys.map(k => `${q(k)}=excluded.${q(k)}`).join(",")}`;
        }
      } else {
        sql = mode === "update"
          ? `update public.${q(table)} set ${Object.entries(row).map(([k,v]) => `${q(k)}=${value(v)}`)}`
          : `select ${cols} from public.${q(table)}`;
        if (filters.length) sql += " where " + filters.map(([c,op,v]) => `${q(c)}${op === "is" ? " is null" : `=${value(v)}`}`).join(" and ");
        if (mode === "update") sql += ` returning ${cols}`;
      }
      try {
        const r = await query(sql, args);
        return { data: single ? (r.rows[0] ?? null) : r.rows, error: null };
      } catch (error) {
        return { data: null, error };
      }
    };
    const f = {
      select(c) { columns = c; return f; },
      eq(c,v) { filters.push([c,"eq",v]); return f; },
      is(c,v) { assert.equal(v,null); filters.push([c,"is",v]); return f; },
      insert(v) { mode = "insert"; row = v; return f; },
      upsert(v, opts) { mode = "upsert"; row = v; conflict = opts.onConflict; return f; },
      update(v) { mode = "update"; row = v; return f; },
      maybeSingle() { return run(true); },
      then(resolve,reject) { return run(false).then(resolve,reject); }
    };
    return f;
  }

  globalThis.__tenloLocalQa = {
    listings: [listing],
    client: {
      auth: { getUser: async () => { const user = contexts.getStore()?.user; const active = contexts.getStore() ? user : actor; return { data: { user: active ? { id: callerIds[active], email: address(active) } : null } }; } },
      from,
      rpc: async (name, args) => {
        try {
          const names = Object.keys(args);
          const r = await query(`select public.${q(name)}(${names.map((key,i) => `${q(key)}=>$${i+1}`)}) as result`, Object.values(args));
          return { data: r.rows[0].result, error: null };
        } catch (error) {
          return { data: null, error };
        }
      }
    }
  };

  const stub = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
  const hook = registerHooks({
    resolve(specifier, context, next) {
      switch (specifier) {
        case "next/server": return stub("export const NextResponse=Response;");
        case "@/lib/directory-repository": return stub("export const loadDirectorySnapshot = async () => globalThis.__tenloLocalQa;");
        case "@/lib/supabase/server": return stub("export const createSupabaseServerClient = async () => globalThis.__tenloLocalQa.client;");
        case "./display-labels": return { url: new URL("../../src/lib/display-labels.ts", import.meta.url).href, shortCircuit: true };
        case "@/lib/mock-data": return { url: new URL("../../src/lib/mock-data.ts", import.meta.url).href, shortCircuit: true };
        case "@/lib/mail": return { url: new URL("../../src/lib/mail.ts", import.meta.url).href, shortCircuit: true };
        default: return next(specifier,context);
      }
    }
  });

  process.env.RESEND_API_KEY = "local-non-secret";
  process.env.ADMIN_EMAIL = address("admin");
  process.env.NEXT_PUBLIC_SITE_URL = "https://preview.tenlo-test.invalid/";
  process.env.MAIL_FROM = `Tenlo QA <${address("sender")}>`;
  globalThis.fetch = async (url, opts) => {
    assert.equal(String(url), "https://api.resend.com/emails", "No external fetch is allowed");
    assert.equal(opts.method, "POST");
    const values = JSON.parse(opts.body);
    assert.match(values.to, /@tenlo-test\.invalid$/);
    if (values.to === invalidRecipient) return new Response("fallo simulado", {status:422});
    if (deliveryFails && values.to === address("provider")) return new Response("fallo simulado", {status:422});
    mail.push(values);
    if (values.to === address("provider")) {
      if (pauseProviderMail) await pauseProviderMail();
      if (loseMailResponse) throw new TypeError("Respuesta perdida tras aceptar");
    }
    return Response.json({ id: "qa-mail-captured" });
  };

  const paths = ["connection-request", "admin/connection-notify", "provider/connection-response", "connection-feedback", "admin/connection-remind"];
  const [intake, notify, reply, feedback, remind] = await Promise.all(paths.map((path) => import(new URL(`../../src/app/api/${path}/route.ts`,import.meta.url))));
  const call = async (route, user, json, expected) => {
    const response = await contexts.run({ user }, () => route.POST(new Request("http://local.invalid/api/test", {
      method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify(json)
    })));
    const result = await response.json();
    assert.equal(response.status, expected, JSON.stringify(result));
    return result;
  };

  const form = { targetId: listing.id, adultConfirmation: true, message: "Preferimos horario de tarde, consulta ficticia.", contactPreference: "tenlo" };
  const getRequests = () => db.query("select id,status,provider_id,provider_notified_at,first_response_at from public.connection_requests order by created_at").then(r => r.rows);
  const getFeedback = () => db.query("select request_id,family_id,useful,outcome from public.connection_feedback").then(r => r.rows);
  await call(intake, null, form, 401);
  assert.equal((await getRequests()).length, 0);
  await call(intake, "family", form, 200);
  let rows = await getRequests();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "submitted");
  assert.equal(rows[0].provider_id, business);
  assert.deepEqual(mail.map(m=>m.to), [address("admin"), address("family")]);
  const [adminCopy, familyCopy] = mail;
  assert.equal(adminCopy.reply_to, undefined);
  for (const [copy, path, subject] of [
    [adminCopy, "/admin#solicitudes", "Nueva solicitud protegida en Tenlo"],
    [familyCopy, "/solicitudes", "Hemos recibido tu solicitud en Tenlo"],
  ]) {
    assert.equal(copy.subject, subject);
    for (const body of [copy.html, copy.text]) {
      assert.ok(body.includes(`https://preview.tenlo-test.invalid${path}`));
      assert.ok(!body.includes(address("family")) && !body.includes(form.message));
    }
    assert.ok(copy.html.includes("/brand/tenlo-isotipo-192.png"));
  }
  assert.match(familyCopy.text, /no significa que el proveedor ya la haya visto/);
  const id = rows[0].id;

  for (const role of ["family","provider","inactiveAdmin"]) await call(notify, role, { recordId:id }, 403);
  deliveryFails = true;
  await call(notify, "admin", {recordId:id}, 502);
  rows = await getRequests();
  assert.equal(rows[0].status, "submitted");
  assert.equal(rows[0].provider_notified_at, null);
  assert.equal(mail.length, 2);
  deliveryFails = false;
  const enteredMail = Promise.withResolvers();
  const allowMail = Promise.withResolvers();
  pauseProviderMail = () => { enteredMail.resolve(); return allowMail.promise; };
  const winner = call(notify, "admin", {recordId:id}, 200);
  await Promise.race([enteredMail.promise, winner.then(() => assert.fail("Mail never entered"))]);
  try {
    await call(notify, "anotherAdmin", {recordId:id}, 409);
    assert.equal(mail.length, 3, "The second admin did not call the mail provider");
  } finally {
    allowMail.resolve();
  }
  await winner;
  pauseProviderMail = undefined;
  rows = await getRequests();
  assert.equal(rows[0].status, "delivered");
  assert.ok(rows[0].provider_notified_at);
  assert.equal(mail[2].to, address("provider"));
  for (const body of [mail[2].html, mail[2].text]) {
    assert.ok(body.includes("https://preview.tenlo-test.invalid/solicitudes-profesionales"));
    assert.ok(body.includes("Campamentos y días sin cole"));
    assert.ok(!body.includes(address("family")) && !body.includes(form.message));
  }
  assert.ok(!mail[2].html.includes(address("family")) && !mail[2].html.includes(form.message));
  await call(notify, "admin", {recordId:id}, 409);
  assert.equal(mail.length, 3);

  actor = "otherProvider";
  assert.deepEqual((await query("select * from public.get_provider_connection_requests()", [])).rows, []);
  actor = "provider";
  const providerInbox = (await query("select * from public.get_provider_connection_requests()", [])).rows;
  assert.equal(providerInbox.length, 1);
  assert.equal(providerInbox[0].id, id);
  assert.equal(providerInbox[0].message, form.message);
  for (const field of ["family_id","contact_email","phone"]) assert.ok(!(field in providerInbox[0]));
  actor = "otherFamily";
  assert.deepEqual((await query("select id from public.connection_requests", [])).rows, []);

  const answer = {recordId:id,status:"responded",responseSummary:"Hay una plaza ficticia el martes por la tarde.",relevance:"relevant"};
  await call(reply, "otherProvider", answer, 403);
  assert.equal((await getRequests())[0].status, "delivered");
  await call(reply, "provider", answer, 200);
  assert.equal((await getRequests())[0].status, "responded");
  assert.ok((await getRequests())[0].first_response_at);
  const outcome = { requestId:id, useful:true, outcome:"information" };
  for (const role of ["otherFamily","provider"]) await call(feedback, role, outcome, 403);
  await call(feedback, "family", outcome, 200);
  await call(feedback, "family", { ...outcome, useful: false, outcome: "not_progressed" }, 200);
  assert.deepEqual(await getFeedback(), [{ request_id: id, family_id: callerIds.family, useful: false, outcome: "not_progressed" }]);
  await call(feedback, "family", outcome, 200);
  assert.deepEqual(await getFeedback(), [{ request_id:id,family_id:callerIds.family,useful:true,outcome:"information" }]);
  console.log(`PASS: ${migrations.length} migrations, intake->assigned->delivered->responded->useful, role negatives, failed mail and duplicate sequential notify.`);

  // Simulate the HTTP response disappearing after the real route has persisted a second request.
  actor = "family";
  const { submitContactRequest } = await import("../../src/lib/submit-contact-request.ts");
  const originalDraft = { ...form, idempotencyKey: randomUUID() };
  let savedEventId;
  const postSaveDisconnect = async (url, options) => {
    assert.equal(url, "/api/connection-request");
    const response = await intake.POST(new Request("http://local.invalid/api/test", options));
    assert.equal(response.status, 200);
    savedEventId = (await response.json()).eventId;
    lostResponse = true;
    throw new TypeError("disconnected after save");
  };
  assert.equal((await submitContactRequest(originalDraft, postSaveDisconnect)).status, "error");
  assert.equal(lostResponse, true);
  assert.equal((await getRequests()).length, 2, "The client sends exactly once and never retries automatically");
  const previousMailCount = mail.length;
  const replay = await call(intake, "family", originalDraft, 200);
  assert.equal(replay.eventId, savedEventId);
  assert.equal(replay.replayed, true);
  assert.equal((await getRequests()).length, 2);
  assert.equal(mail.length, previousMailCount);
  await call(intake, "family", { ...originalDraft, message: "Otro mensaje que no debe reutilizar la clave." }, 409);
  await call(intake, "family", { ...originalDraft, idempotencyKey: "bad-key" }, 400);
  assert.equal((await getRequests()).length, 2);
  const independent = await call(intake, "family", { ...originalDraft, idempotencyKey: randomUUID() }, 200);
  const anotherFamily = await call(intake, "otherFamily", originalDraft, 200);
  assert.notEqual(independent.eventId, savedEventId);
  assert.notEqual(anotherFamily.eventId, savedEventId);
  assert.equal((await getRequests()).length, 4);

  const concurrentDraft = { ...form, idempotencyKey: randomUUID() };
  const concurrentMailCount = mail.length;
  const concurrent = await Promise.all([call(intake, "family", concurrentDraft, 200), call(intake, "family", concurrentDraft, 200)]);
  assert.equal(concurrent[0].eventId, concurrent[1].eventId);
  assert.equal(concurrent.filter(value => value.replayed).length, 1);
  assert.equal((await getRequests()).length, 5);
  assert.equal(mail.length, concurrentMailCount + 2);
  console.log("PASS: lost-response retry and concurrent same-intent POST deduplicate; different draft and different family remain independent.");
  // A transport error after acceptance must never trigger a repeat notification.
  const ambiguousId = (await db.query("select id from public.connection_requests where event_id=$1", [anotherFamily.eventId])).rows[0].id;
  const beforeUncertain = mail.length;
  loseMailResponse = true;
  await call(notify, "admin", { recordId: ambiguousId }, 502);
  loseMailResponse = false;
  await call(notify, "anotherAdmin", { recordId: ambiguousId }, 409);
  assert.equal(mail.length, beforeUncertain + 1);
  const uncertain = (await db.query("select provider_notification_claim, provider_notified_at, status from public.connection_requests where id=$1", [ambiguousId])).rows[0];
  assert.ok(uncertain.provider_notification_claim);
  assert.equal(uncertain.provider_notified_at, null);
  assert.equal(uncertain.status, "submitted");
  console.log("PASS: concurrent admins generated one email; an accepted but unconfirmed email cannot be sent again.");
  for (const failedRole of ["family", "admin"]) {
    const before = mail.length;
    invalidRecipient = address(failedRole);
    const received = await call(intake, "family", { ...form, idempotencyKey: randomUUID() }, 200);
    assert.ok(received.eventId);
    assert.equal(received.emailSent, failedRole !== "admin");
    assert.equal(mail.length, before + 1);
    assert.equal(mail[before].to, address(failedRole === "family" ? "admin" : "family"));
  }
  assert.equal((await getRequests()).length, 7);
  console.log("PASS: text and HTML have isolated CTAs and no family contact data; either notification can fail independently without losing the request.");
  const remindRequest = await call(intake, "family", { ...form, idempotencyKey: randomUUID() }, 200);
  const reminderId = (await db.query("select id from public.connection_requests where event_id=$1", [remindRequest.eventId])).rows[0].id;
  await call(notify, "admin", { recordId: reminderId }, 200);
  await call(remind, "provider", { recordId: reminderId }, 403);
  await call(remind, "admin", { recordId: reminderId }, 409);
  await db.query("update public.connection_requests set provider_notified_at=now()-interval '49 hours' where id=$1", [reminderId]);
  let reminderStart = mail.length;
  deliveryFails = true;
  await call(remind, "admin", { recordId: reminderId }, 502);
  deliveryFails = false;
  await call(remind, "admin", { recordId: reminderId }, 200);
  await call(remind, "anotherAdmin", { recordId: reminderId }, 409);
  assert.equal(mail.length, reminderStart + 1);
  assert.match(mail[reminderStart].html, /Responder solicitud/);
  assert.match(mail[reminderStart].text, /Responder solicitud/);
  assert.ok((await db.query("select provider_reminded_at from public.connection_requests where id=$1", [reminderId])).rows[0].provider_reminded_at);
  console.log("PASS: reminder requires an authorized admin and 48 hours, recovers from explicit rejection, and records one branded result.");
  hook.deregister();
} finally {
  await db.close();
}
