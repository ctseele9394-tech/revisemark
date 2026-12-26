"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const assert=require("node:assert/strict");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"lint-public-"));
try{
  process.env.PROJECT_LINT_HOME=path.join(tmp,"state");
  const {cli,hook}=require("./plugins/project-lint/lint.cjs");
  const dir=path.join(tmp,"first use"),name="guide.txt",file=path.join(dir,name);
  const run=(cmd,...args)=>cli([cmd,dir,...args]);
  const write=s=>fs.writeFileSync(file,s);
  const event=(type,id="a",turn="t",source="startup")=>hook({
    cwd:dir,session_id:id,turn_id:turn,hook_event_name:type,source,tool_name:"Bash"
  });
  const context=x=>!!x.hookSpecificOutput?.additionalContext;
  const edit=()=>event("PostToolUse");
  let n=0;
  function eq(a,b){assert.equal(a,b);n++}
  function reject(x){assert.throws(()=>run("init",x));n++}
  function denied(...pins){
    const [g,rc]=run("gate",...pins);
    eq(g.accepted,false);eq(rc,1);
  }
  fs.mkdirSync(dir);
  reject(name);
  fs.writeFileSync(path.join(tmp,name),"outside");
  reject("../"+name);
  fs.symlinkSync(path.join(tmp,name),file);
  reject(name);
  fs.unlinkSync(file);
  write("original");
  const policy=path.join(dir,"policy.json");
  fs.writeFileSync(policy,"{}");
  reject(name);
  fs.unlinkSync(policy);
  eq(run("init",name)[1],0);
  reject(name);
  eq(run("check")[0].status,"unchanged");
  eq(run("check")[1],0);
  denied();denied("0".repeat(64),"1".repeat(64));
  eq(context(event("SessionStart")),false);
  eq(context(edit()),false);
  write("first");
  eq(context(edit()),true);
  const [result,rc]=run("check");
  eq(rc,1);eq(result.status,"changed");
  eq(result.disposition,"review_pending");
  write("second");
  eq(context(edit()),false);
  eq(context(event("SessionStart","b")),true);
  eq(context(event("SessionStart","a","t","resume")),true);
  write("original");edit();
  write("third");
  eq(context(edit()),false);
  eq(context(event("UserPromptSubmit","a","next")),true);
  denied();
  eq(fs.readFileSync(file,"utf8"),"third");
  write("original");
  eq(run("check")[0].status,"unchanged");
  eq(run("disable")[1],0);
  eq(JSON.stringify(edit()),"{}");
  eq(fs.readdirSync(dir).join(","),name);
  const [demo,rc2]=cli(["demo"]);
  eq(rc2,0);eq(demo.accepted,false);
  eq(cli(["doctor",demo.directory])[0].events.length,0);
  cli(["disable",demo.directory]);
  fs.unlinkSync(path.join(demo.directory,"guide.txt"));
  fs.rmdirSync(demo.directory);
  eq(run("init",name)[1],0);
  fs.writeFileSync(path.join(dir,"facts.json"),"{}");
  eq(run("check")[0].disposition,"blocked");
  denied();
  run("disable");
  fs.unlinkSync(path.join(dir,"facts.json"));
  // Reproduce two adjacent starts after one host compression.
  const raw=x=>fs.readFileSync(path.join(__dirname,"sample",x),"utf8");
  for(const x of ["guide.txt","policy.json","receipt.json"])fs.writeFileSync(path.join(dir,x),raw(x));
  const sha=s=>require("node:crypto").createHash("sha256").update(s).digest("hex");
  const card=JSON.stringify({scope:JSON.parse(raw("policy.json")).scope,subject:"Manual-v2",
    event:"isolated",cases:5,outcome:"pass",sourceSha256:sha("fixture")});
  fs.writeFileSync(path.join(dir,"facts.json"),card);
  run("enable","assist",sha(raw("receipt.json")),sha(card));
  const h=(type,turn_id,source)=>hook({cwd:dir,session_id:"long",turn_id,hook_event_name:type,source});
  eq(context(h("SessionStart",undefined,"startup")),true);
  h("UserPromptSubmit","plan");
  eq(context(h("SessionStart",undefined,"resume")),true);
  h("UserPromptSubmit","edit");write("new draft");
  eq(context(h("PostToolUse","edit")),true);
  h("Stop","edit");h("PostCompact","compact");
  const wake=[h("SessionStart",undefined,"resume"),h("SessionStart",undefined,"compact"),h("UserPromptSubmit","last")];
  eq(wake.filter(context).length,1);
  fs.writeFileSync(policy,raw("policy.json")+" ");
  eq(context(h("PostToolUse","last")),true);
  eq(run("check")[0].causes.includes("policy:changed"),true);
  run("disable");
  console.log("Public Beta 1 OK · "+n+" checks · simulated events");
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
