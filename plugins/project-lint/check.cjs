"use strict";
const core={run:(...args)=>require("./engine/project-lint.cjs").run(...args)};
const fields=["project","version","revision","task","attempt"];
function exact(x,names){
  return !!x && typeof x==="object" && !Array.isArray(x) &&
    Object.keys(x).length===names.length && names.every(k=>Object.hasOwn(x,k));
}
function plan(policy){
  if(!exact(policy,["scope","artifact","checks"]) || !exact(policy.scope,fields) ||
     typeof policy.artifact!=="string" || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}$/.test(policy.artifact) ||
     ["receipt.json","policy.json"].includes(policy.artifact.toLowerCase()) ||
     !Array.isArray(policy.checks) || !policy.checks.length || policy.checks.length>31 ||
     policy.checks.some(k=>typeof k!=="string" || !/^[A-Za-z][A-Za-z0-9_.-]{0,55}$/.test(k)) ||
     new Set(policy.checks).size!==policy.checks.length) throw Error("policy");
  const rules=policy.checks.map((name,i)=>({key:"check"+i,field:name,unit:"verdict",op:"equal",expected:"pass"}));
  const input={scope:policy.scope,stage:"finish",mode:"normal",topics:[],rules};
  return {...input,pin:core.run("lint_plan",input).pin};
}
function check(p,r,digest){
  const base=plan(p), scope=p.scope, issues=[], causes=[], evidence=[];
  const add=(label,code)=>{issues.push(label);causes.push(code)};
  const done=(status,disposition,engine)=>({status,issues,causes,disposition,...(engine?{engine}:{})});
  if(r==null) add("receipt.json","receipt:missing");
  else if(!exact(r,["scope","sha256","checks","review"])||!exact(r.scope,fields)||
    !r.checks||typeof r.checks!=="object"||Array.isArray(r.checks)||
    typeof r.sha256!=="string"||!/^[0-9a-f]{64}$/.test(r.sha256)||
    !["confirmed","pending","rejected"].includes(r.review))
    add("receipt format","receipt:invalid");
  if(!digest) add("artifact","artifact:missing");
  if(causes[0]==="receipt:invalid") return done("invalid","blocked");
  if(r==null) return done("incomplete","unverified");
  const start=causes.length;
  for(const k of fields) if(scope[k]!==r.scope[k]) add(k,"scope:"+k);
  if(digest&&digest!==r.sha256) add("sha256","sha256");
  if(r.review==="rejected") add("review","review:rejected");
  if(Object.keys(r.checks).some(k=>!p.checks.includes(k))) add("unexpected check","check:unexpected");
  const conflict=causes.length>start;
  let invalid=false, failed=false;
  for(const [i,key] of p.checks.entries()){
    const value=Object.hasOwn(r.checks,key)?r.checks[key]:undefined;
    const code=value===undefined?"missing":["pass","fail","pending"].includes(value)?value:"invalid";
    if(code!=="pass") add(key,"check:"+i+":"+code);
    if(code==="invalid") invalid=true;
    if(code==="fail") failed=true;
    if(!conflict&&digest&&(code==="pass"||code==="fail")) evidence.push({scope,key:"check"+i,
      ref:"r"+i,field:key,unit:"verdict",source:"observed",actual:value});
  }
  if(r.review==="pending") add("review","review:pending");
  if(conflict) return done("conflict","blocked");
  if(invalid) return done("invalid","blocked");
  if(!digest) return failed?done("conflict","blocked"):done("incomplete","unverified");
  if(r.review==="confirmed") evidence.unshift({scope,key:"acceptance",ref:"review",field:"acceptance",
    unit:"verdict",source:"review",actual:"confirmed"});
  const engine=core.run("lint_check",{...base,evidence}).overallStatus;
  const status=failed?"conflict":issues.length?"incomplete":engine;
  return done(status,status==="consistent_as_reported"?"consistent":status==="incomplete"?"review_pending":"blocked",engine);
}
function continuity(previous,current,event,source){
  if(previous) return previous===current?"same":"changed";
  return event==="SessionStart" && source==="startup"?"new":"unbound";
}
module.exports={check,plan,continuity};
