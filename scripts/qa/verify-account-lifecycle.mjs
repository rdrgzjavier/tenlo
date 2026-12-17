import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";

const owner = "fixture-family-a", other = "fixture-family-b";
const mailbox = "family-a@tenlo-test.invalid";
const session = {id:owner,email:mailbox,created_at:"2026-01-01"};
const sizes = new Map([
 ["profiles",[{id:owner,public_name:"Familia A",contact_email:mailbox},{id:other,public_name:"Familia B"}]],
 ["favorites",[{user_id:owner,target_id:"fixture-a"},{user_id:other,target_id:"fixture-b"}]],
 ["connection_requests",[{family_id:owner,id:"request-a"},{family_id:other,id:"request-b"}]]
]);
const calls=[],audits=[],messages=[],deletions=[];
let loggedIn = true, failTable = null, failAudit = false, failMail = null;
function query(table) {
  let checks=[], selected=null;
  const results=()=>table==="submissions"?deletions:sizes.get(table)??[];
  const result=()=>{
    if(table===failTable)return {data:null,error:{code:"fixture_error"}};
    const picked=results().filter(row=>checks.every(check=>check(row))).map(row=>selected&&selected!=="*"?Object.fromEntries(selected.split(",").filter(k=>k in row).map(k=>[k,row[k]])):row);
    return {data:picked,error:null};
  };
  return {
    select(s){selected=s;return this;},
    eq(k,v){calls.push([table,k,v]);checks.push(row=>row[k]===v);return this;},
    in(k,v){checks.push(row=>v.includes(row[k]));return this;},
    order(){return this;},limit(){return this;},
    then(resolve){resolve(result());},
    async maybeSingle(){const r=result();return {...r,data:r.data?.[0]??null};},
    insert(row){
      if(table==="data_export_audit"){if(failAudit)return Promise.resolve({error:{code:"fixture_error"}});audits.push(row);return Promise.resolve({error:null});}
      assert.equal(table,"submissions");
      const item={id:"deletion-test-"+(deletions.length+1),status:"pending_review",...row};
      deletions.push(item);
      return {select:()=>({single:async()=>({data:{id:item.id},error:null})})};
    }
  };
}
globalThis.accountQa={
  client:()=>({auth:{getUser:async()=>({data:{user:loggedIn?session:null}})},from:query}),
  send:async(m)=>{assert.match(m.to,/@tenlo-test\.invalid$/); if(m.to===failMail) throw Error("fixture delivery unavailable"); messages.push(m);return {sent:true};}
};
const stub=source=>({url:"data:text/javascript,"+encodeURIComponent(source),shortCircuit:true});
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier==="next/server")return stub("export class NextResponse extends Response { static json(body,opts) { return Response.json(body,opts); } }");
  if(specifier==="@/lib/supabase/server") return stub("export const createSupabaseServerClient=async()=>globalThis.accountQa.client();");
  if(specifier==="@/lib/mail") return stub("export const ADMIN_EMAIL='support@tenlo-test.invalid'; export const rows=(v)=>JSON.stringify(v); export const tenloEmailShell=(t,b)=>t+b; export const sendMail=(m)=>globalThis.accountQa.send(m);");
  return next(specifier,ctx);
}});
const dir=await mkdtemp(join(tmpdir(),"tenlo-portability-"));
try {
  const {GET}=await import("../../src/app/api/account/export/route.ts");
  const {POST}=await import("../../src/app/api/account/deletion-request/route.ts");
  const callDelete=(confirmation,contentType="application/json")=>POST(new Request("https://tenlo-test.invalid/api/account/deletion-request",{method:"POST",headers:{"Content-Type":contentType},body:JSON.stringify({confirmation})}));
  loggedIn=false;
  assert.equal((await GET()).status,401);
  assert.equal((await callDelete("BORRAR")).status,401);
  loggedIn=true;
  const exp=await GET();
  assert.equal(exp.status,200);assert.equal(exp.headers.get("cache-control"),"private, no-store, max-age=0");
  assert.match(exp.headers.get("content-disposition"),/^attachment; filename="tenlo-datos-/);
  const output=await exp.json();
  assert.equal(output.account.id,owner);
  assert.deepEqual(output.favorites.map(x=>x.target_id),["fixture-a"]);
  assert.deepEqual(output.connection_requests.map(x=>x.id),["request-a"]);
  assert.equal(calls.filter(([t,,v])=>v===owner&&t!=="data_export_audit").length,10);
  assert.deepEqual(audits,[{actor_id:owner,export_scope:"account_portability",record_count:3}]);
  const out=join(dir,"export.json");await writeFile(out,JSON.stringify(output));
  process.stdout.write(execFileSync(process.execPath,["scripts/verify-account-export.mjs",out]));
  failTable="favorites";assert.equal((await GET()).status,500);failTable=null;
  failAudit=true;assert.equal((await GET()).status,500);failAudit=false;
  assert.equal((await callDelete("no")).status,400);
  assert.equal((await callDelete("BORRAR","text/plain")).status,415);
  assert.deepEqual(await (await callDelete("BORRAR")).json(),{ok:true,alreadyRequested:false});
  assert.equal(deletions.length,1);assert.equal(deletions[0].user_id,owner);
  assert.equal(messages.length,2);
  assert.deepEqual(await (await callDelete(" borrar ")).json(),{ok:true,alreadyRequested:true});
  assert.equal(deletions.length,1);assert.equal(messages.length,2);
  deletions.length=0;failMail="support@tenlo-test.invalid";
  assert.deepEqual(await (await callDelete("BORRAR")).json(),{ok:true,alreadyRequested:false});
  assert.equal(deletions.length,1);assert.equal(messages.length,3);assert.equal(messages.at(-1).to,mailbox);
  deletions.length=0;failMail=mailbox;
  assert.deepEqual(await (await callDelete("BORRAR")).json(),{ok:true,alreadyRequested:false});
  assert.equal(deletions.length,1);assert.equal(messages.length,4);assert.equal(messages.at(-1).to,"support@tenlo-test.invalid");
  console.log("PASS exportación propia y auditable; baja solicitada, reintento secuencial y persistencia ante fallo de correo. Datos de prueba, sin red ni borrado efectivo.");
} finally {
  hooks.deregister();delete globalThis.accountQa;await rm(dir,{recursive:true,force:true});
}
