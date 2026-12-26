"use strict";
// project-lint.cjs 0.2.1 | Node.js 18+ | no packages, network, or file access
const VERSION = "0.2.1";
const ident = {type:"string", pattern:"^[A-Za-z][A-Za-z0-9_.-]{0,63}$", maxLength:64};
const label = {type:"string",pattern:"^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$",maxLength:96};
const one = (...xs) => ({type:"string",enum:xs});
const list = (items,minItems,maxItems) => ({type:"array",items,minItems,maxItems});
const rec = properties => ({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
const bit = pattern => ({type:"string",pattern,maxLength:12});
const row = rec({task:label,attempt:label,ref:label,
  facts:bit("^[01?]{1,12}$"), truth:one("issue","clean","unknown"),
  seen:one("flag","pass","unloaded","unapplied","unknown")});
const common = {project:label,version:label,topic:ident,features:list(ident,1,12),
  coverage:one("unknown","covered","gap"),known:list(bit("^[01*]{1,12}$"),0,64),
  train:list(row,1,256)};
const schemas = {
  lint_evolve:rec(common),
  lint_replay:rec({...common,pin:{type:"string",minLength:1,maxLength:131072},holdout:list(row,1,256)})
};
const assert = (condition,code) => {if(!condition) throw Error(code)};
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
function validate(x,s,path="input") {
  const bad="invalid:"+path;
  if(s.type==="object"){
    assert(x!==null && typeof x==="object" && !Array.isArray(x),bad);
    assert(Object.keys(x).every(k=>own(s.properties,k)),bad+":extra-field");
    for(const k of s.required) assert(own(x,k),bad+"."+k+":required");
    for(const k of Object.keys(x)) validate(x[k],s.properties[k],path+"."+k);
  }else if(s.type==="array"){
    assert(Array.isArray(x) && x.length>=s.minItems && x.length<=s.maxItems,bad);
    x.forEach((v,i)=>validate(v,s.items,path+"["+i+"]"));
  }else{
    assert(typeof x==="string" && !/[\r\n\u2028\u2029]/.test(x),bad);
    if(s.pattern) assert(new RegExp(s.pattern).test(x),bad);
    if(s.enum) assert(s.enum.includes(x),bad);
    if(s.minLength) assert(x.length>=s.minLength,bad);
    if(s.maxLength) assert(x.length<=s.maxLength,bad);
  }
}
const eq = (a,b) => a===b ? 0 : a<b ? -1 : 1;
const unique = xs => [...new Set(xs)].sort();
const tasks = xs => unique(xs.map(r=>r.task));
const matches = (m,r) => [...m].every((v,i)=>v==="*" || v===r.facts[i]);
const issue = r => r.truth==="issue";
const clean = r => r.truth==="clean";
const miss = r => issue(r) && r.seen==="pass";
const fp = r => clean(r) && r.seen==="flag";
const knownHit = (p,r) => p.known.some(m=>matches(m,r));
function prepare(rows,n){
  const refs=new Map();
  for(const r of rows){
    assert(r.facts.length===n,"facts-width");
    const old=refs.get(r.ref);
    assert(!old || row.required.every(k=>r[k]===old[k]),"conflicting-ref");
    refs.set(r.ref,r);
  }
  const all=[...refs.values()].sort((a,b)=>eq(a.ref,b.ref));
  const usable=all.filter(r=>r.truth!=="unknown" && r.seen!=="unknown" && !r.facts.includes("?"));
  const judged=usable.filter(r=>r.seen==="flag" || r.seen==="pass");
  return {all,usable,judged,counts:{rows:all.length,distinctTasks:tasks(all).length,
    duplicateRefs:rows.length-all.length,insufficient:all.length-usable.length,
    comparable:judged.length,misses:judged.filter(miss).length,falseFlags:judged.filter(fp).length}};
}
// Paired issue/clean assertions from one provided task remain visible, but add no independent support.
function supportGroups(issues,controls){
  const positive=tasks(issues), negative=tasks(controls);
  const paired=positive.filter(t=>negative.includes(t));
  const pairedSet=new Set(paired);
  return {paired,issues:positive.filter(t=>!pairedSet.has(t)),
    controls:negative.filter(t=>!pairedSet.has(t)),
    count:rows=>tasks(rows).filter(t=>!pairedSet.has(t)).length};
}
// A conjunction of one or two observed conditions. A task counts at most once as support.
function masks(n){
  const result=[];
  for(let i=0;i<n;i++) for(const a of "01"){
    const f=Array(n).fill("*"); f[i]=a; result.push(f.join(""));
    for(let j=i+1;j<n;j++) for(const b of "01"){
      const g=f.slice(); g[j]=b; result.push(g.join(""));
    }
  }
  return result;
}
function propose(p){
  const n=p.features.length;
  assert(unique(p.features).length===n,"duplicate-features");
  assert(p.known.every(k=>k.length===n),"known-width");
  const data=prepare(p.train,n), rows=data.usable, judged=data.judged;
  const base={project:p.project,version:p.version,topic:p.topic,
    reportOnly:true,authorizesExecution:false,counts:data.counts,findings:[]};
  function note(action,hits){
    if(hits.length) base.findings.push({action,tasks:tasks(hits).length,refs:hits.map(r=>r.ref)});
  }
  note("review_trigger",rows.filter(r=>issue(r) && r.seen==="unloaded"));
  note("review_handoff",rows.filter(r=>issue(r) && r.seen==="unapplied"));
  note("review_false_positive",judged.filter(fp));
  note("replay_existing_rule",judged.filter(r=>miss(r) && (p.coverage==="covered" || knownHit(p,r))));
  const lost=judged.filter(r=>miss(r) && !knownHit(p,r));
  const controls=judged.filter(clean), groups=supportGroups(judged.filter(issue),controls);
  base.support={basis:"provided-task",sourceIdentityVerified:false,
    issueTasks:groups.count(lost),controlTasks:groups.controls.length,pairedTasks:groups.paired};
  base.uncertainty={rows:data.counts.insufficient,
    sourceIndependence:"not_verified",independentVerification:false};
  if(p.coverage==="unknown") return {...base,status:"verify_coverage"};
  if(p.coverage==="covered") return {...base,status:"reuse"};
  if(!lost.length) return {...base,status:"no_new_gap"};
  if(groups.count(lost)<2 || groups.controls.length<2)
    return {...base,status:"more_evidence"};
  const choices=[];
  for(const mask of masks(n)){
    if(rows.some(r=>clean(r) && matches(mask,r))) continue;
    const hits=lost.filter(r=>matches(mask,r)), support=groups.count(hits);
    if(support<2) continue;
    choices.push({mask,hits,support,width:mask.replace(/\*/g,"").length});
  }
  if(!choices.length) return {...base,status:"no_safe_pattern"};
  choices.sort((a,b)=>b.support-a.support || a.width-b.width || eq(a.mask,b.mask));
  const top=choices[0], ties=choices.filter(c=>c.support===top.support && c.width===top.width);
  if(ties.length>1) return {...base,status:"ambiguous",alternatives:ties.map(c=>c.mask)};
  const mask=top.mask;
  const when=[...mask].flatMap((b,i)=>b==="*"?[]:[p.features[i]+"="+b]);
  const pin=JSON.stringify([VERSION,p.project,p.version,p.topic,p.features,unique(p.known),mask,data.all.map(r=>row.required.map(k=>r[k]))]);
  return {...base,status:"candidate",candidate:{mask,when,pin,supportTasks:top.support,
    draft:"当 "+when.join(" 且 ")+" 时，复核 "+p.topic+" 的原始证据并报告差异。",
    issueRefs:top.hits.map(r=>r.ref),controlRefs:controls.map(r=>r.ref),
    remainingMisses:lost.filter(r=>!matches(mask,r)).map(r=>r.ref),
    cases:["已证问题应提示","合法对照不提示","依据不足保留未证","提前失败不得冒充目标命中"]}};
}
// Validate syntax first. Reject duplicate decoded member names before using a request.
function parseRequest(line){
  const value=JSON.parse(line), stack=[];
  const tokens=/"(?:[^"\\]|\\.)*"|[{}\[\]:]/g;
  let token,last;
  while((token=tokens.exec(line))){
    const s=token[0];
    if(s==="{" || s==="["){
      assert(stack.length<48,"depth");stack.push(new Set());
    }else if(s==="}" || s==="]") stack.pop();
    else if(s===":"){
      const key=JSON.parse(last),keys=stack[stack.length-1];
      assert(!keys.has(key),"duplicate-json");keys.add(key);
    }
    last=s;
  }
  return value;
}

// Task checks consume only scoped, redacted records. They never open a project.
const checks = {
  scope:"开始前核对目标、不可改范围、授权及可复跑的验收，排除相互矛盾的约束。",
  acceptance:"逐项核对交付与事前断言。区分目标命中、提前失败、替身和真实结果。",
  reconcile:"恢复时核对原尝试、已发生的副作用、未决项及累计限制。未知结果先对账。",
  trust:"在首次依赖或执行前以独立依据验证实际来源。静态声明、事后自证和循环信任不足。",
  compatibility:"按实际调用链核对版本、输入输出、拒绝原因、权限、副作用及独立使用能力。",
  limits:"核对跨层累计消耗、时基和生效时的剩余额度。放宽限制须有适用的新依据。",
  resource:"分别核对业务结果、持有与释放、失败窗口、首错和清理异常。",
  snapshot:"同一快照结论须有共同观察依据。明确的前后对比可分列。",
  fidelity:"沿 DATA003 核定唯一原件、字段含义、单位和无损传播，双向核对遗漏与多项。",
  handoff:"交接时核回同版差异、实际测试、未证范围、独审适用性与恢复方法。"
};
const topics=Object.keys(checks).slice(3);
const scopeSchema=rec({project:label,version:label,revision:label,task:label,attempt:label});
const predicate=rec({key:ident,field:ident,unit:ident,
  op:one("equal","different","at_most","before"),expected:label});
const planFields={scope:scopeSchema,mode:one("normal","long"),
  stage:one("start","checkpoint","resume","finish"),
  topics:list(one(...topics),0,topics.length),rules:list(predicate,0,32)};
const record=rec({scope:scopeSchema,key:ident,ref:label,
  field:ident,unit:ident,source:one("observed","review","unknown"),actual:label});
schemas.lint_plan=rec(planFields);
schemas.lint_check=rec({...planFields,pin:{type:"string",minLength:1,maxLength:32768},
  evidence:list(record,0,256)});
// Optional in both existing tool contracts; present values are still validated.
for(const name of ["lint_plan","lint_check"])
  schemas[name].properties.previousPin={type:"string",minLength:1,maxLength:32768};
const sameScope=(a,b)=>scopeSchema.required.every(k=>a[k]===b[k]);
const ordered=(op)=>op==="at_most" || op==="before";
const decimal=s=>/^(0|[1-9][0-9]*)$/.test(s);
const pinFields=(s,shape)=>shape.required.map(k=>s[k]);
// Read only an explicitly supplied predecessor. A pin is data, never proof of approval or provenance.
function continuityDifferences(old,p){
  const findings=[], add=(key,status,reason)=>findings.push({key,status,reason});
  for(const key of ["project","task","attempt"])
    if(old.scope[key]!==p.scope[key]) add(key,"conflict","previous-identity");
  if(old.mode!=="long") add("continuity","conflict","previous-mode");
  for(const key of ["version","revision"])
    if(old.scope[key]!==p.scope[key]) add(key,"unknown","previous-version-change");
  for(const key of old.topics) if(!p.topics.includes(key)) add(key,"conflict","previous-topic-removed");
  for(const rule of old.rules){
    const now=p.rules.find(r=>r.key===rule.key);
    if(!now){add(rule.key,"conflict","previous-rule-removed");continue}
    if(now.field!==rule.field || now.unit!==rule.unit || now.op!==rule.op){
      add(rule.key,"conflict","previous-rule-changed");continue
    }
    if(now.expected!==rule.expected &&
      !(ordered(rule.op) && BigInt(now.expected)<=BigInt(rule.expected)))
      add(rule.key,"conflict",ordered(rule.op)?"previous-rule-weakened":"previous-rule-changed");
  }
  return findings;
}
function priorPlan(pin){
  const x=parseRequest(pin);
  assert(Array.isArray(x) && (x.length===6 || x.length===7),"previous-plan-shape");
  assert(["0.2.0",VERSION].includes(x[0]),"previous-plan-version");
  assert(Array.isArray(x[1]) && x[1].length===scopeSchema.required.length,"previous-scope");
  const scope=Object.fromEntries(scopeSchema.required.map((k,i)=>[k,x[1][i]]));
  assert(Array.isArray(x[4]) && Array.isArray(x[5]),"previous-plan-shape");
  for(const r of x[4]) validate(r,rec({key:one(...Object.keys(checks)),question:{type:"string",minLength:1,maxLength:512}}),"previous.review");
  const rules=x[5].map(v=>{
    assert(Array.isArray(v) && v.length===predicate.required.length,"previous-rule");
    return Object.fromEntries(predicate.required.map((k,i)=>[k,v[i]]));
  });
  const old={scope,mode:x[2],stage:x[3],topics:x[4].map(r=>r.key).filter(k=>topics.includes(k)),rules};
  validate(old,schemas.lint_plan,"previous");
  const generated=makePlan(old);
  assert(JSON.stringify(generated.review)===JSON.stringify(x[4]) &&
    JSON.stringify(rules.map(r=>pinFields(r,predicate)))===JSON.stringify(x[5]),"previous-plan-content");
  let open=[];
  if(x.length===7){
    assert(x[0]===VERSION && old.mode==="long" && old.stage==="resume","previous-history");
    const meta=x[6];
    assert(meta && typeof meta==="object" && !Array.isArray(meta) &&
      Object.keys(meta).sort().join(",")==="open,prior","previous-history");
    assert(meta.prior===null || (Array.isArray(meta.prior) && meta.prior.length===6),"previous-history");
    validate(meta.open,list(rec({key:ident,status:one("unknown","conflict"),reason:ident}),0,64),"previous.open");
    open=meta.open.slice();
    if(meta.prior===null) open.push({key:"continuity",status:"unknown",reason:"previous-plan-missing"});
    else {
      // meta.prior is exactly six fields: validate that flat snapshot, then recompute
      // its mandatory differences. Supplied unresolved findings can only add to them.
      const preceding=priorPlan(JSON.stringify(meta.prior)).old;
      open.push(...continuityDifferences(preceding,old));
    }
  }
  if(x.length===6 && old.stage==="resume")
    open.push({key:"continuity",status:"unknown",reason:"previous-history-unproven"});
  return {old,snapshot:x.slice(0,6),open};
}
function continuityOf(p){
  const needed=p.mode==="long" && p.stage==="resume";
  assert(!own(p,"previousPin") || needed,"previous-only-resume");
  const findings=[], add=(key,status,reason)=>findings.push({key,status,reason});
  let prior=null;
  if(needed){
    if(!own(p,"previousPin")) add("continuity","unknown","previous-plan-missing");
    else{
      const previous=priorPlan(p.previousPin), old=previous.old;
      prior=previous.snapshot;
      findings.push(...previous.open);
      findings.push(...continuityDifferences(old,p));
    }
  }
  const open=[...new Map(findings.map(f=>[JSON.stringify(f),f])).values()];
  assert(open.length<=64,"continuity-limit");
  const status=open.some(f=>f.status==="conflict")?"conflict":open.length?"incomplete":
    needed?"consistent_as_provided":"not_required";
  return {needed,status,findings:open,prior,scope:"direct-predecessor-only",
    historyCoverage:"provided-unresolved-only",sourceIdentityVerified:false,independentVerification:false};
}
function makePlan(p){
  assert(p.mode==="long" || ["start","finish"].includes(p.stage),"stage-mode");
  assert(unique(p.topics).length===p.topics.length,"duplicate-topic");
  const selected=[p.stage==="start"?"scope":"acceptance",...(p.stage==="resume"?["reconcile"]:[]),...unique(p.topics)];
  const rules=p.rules.slice().sort((a,b)=>eq(a.key,b.key));
  assert(unique(rules.map(r=>r.key)).length===rules.length,"duplicate-key");
  for(const r of rules){
    assert(!own(checks,r.key),"reserved-key");
    if(ordered(r.op)) assert(decimal(r.expected),"unsigned-integer-expected");
  }
  const review=selected.map(key=>({key,question:checks[key]}));
  const continuity=continuityOf(p);
  const snapshot=[VERSION,pinFields(p.scope,scopeSchema),p.mode,p.stage,
    review,rules.map(r=>pinFields(r,predicate))];
  // Keep just one direct snapshot and flat unresolved findings, never nested history.
  if(continuity.needed) snapshot.push({prior:continuity.prior,open:continuity.findings});
  const pin=JSON.stringify(snapshot);
  assert(pin.length<=32768,"plan-pin-limit");
  return {reportOnly:true,authorizesExecution:false,serverVersion:VERSION,
    scope:p.scope,mode:p.mode,stage:p.stage,review,comparisons:rules.map(r=>r.key),continuity,pin};
}
function audit(p,plan){
  assert(plan.pin===p.pin,"plan-drift");
  const requirements=new Map(plan.review.map(r=>[r.key,null]));
  for(const rule of p.rules) requirements.set(rule.key,rule);
  const findings=[],seen=new Map(),covered=new Set();
  let duplicates=0;
  const note=(key,ref,status,reason)=>findings.push({key,ref,status,reason});
  for(const e of p.evidence){
    const signature=JSON.stringify([pinFields(e.scope,scopeSchema),e.key,e.field,e.unit,e.source,e.actual]);
    if(seen.has(e.ref)){
      if(seen.get(e.ref)===signature){duplicates++;continue}
      note(e.key,e.ref,"conflict","ref-collision");
    } else seen.set(e.ref,signature);
    if(!requirements.has(e.key)){note(e.key,e.ref,"conflict","unexpected-key");continue}
    if(!sameScope(p.scope,e.scope)){note(e.key,e.ref,"conflict","foreign-scope");continue}
    const rule=requirements.get(e.key);
    if(e.field!==(rule?rule.field:e.key) || e.unit!==(rule?rule.unit:"verdict")){
      note(e.key,e.ref,"conflict","field-or-unit");continue
    }
    if(covered.has(e.key)) note(e.key,e.ref,"unknown","multiple-records");
    covered.add(e.key);
    if(e.source==="unknown"){note(e.key,e.ref,"unknown","missing-source");continue}
    if(!rule){
      if(e.source!=="review" || !["confirmed","refuted"].includes(e.actual)){
        note(e.key,e.ref,"unknown","needs-review");continue
      }
      note(e.key,e.ref,e.actual==="confirmed"?"reported":"conflict","external-review");
      continue
    }
    if(e.source!=="observed"){note(e.key,e.ref,"unknown","needs-observation");continue}
    const {op,expected}=rule;
    if(ordered(op) && !decimal(e.actual)){note(e.key,e.ref,"unknown","noncanonical-number");continue}
    const ok=op==="equal"?e.actual===expected:op==="different"?e.actual!==expected:
      op==="at_most"?BigInt(e.actual)<=BigInt(expected):BigInt(e.actual)<BigInt(expected);
    note(e.key,e.ref,ok?"match":"conflict",op);
  }
  for(const key of requirements.keys()) if(!covered.has(key))note(key,null,"unknown","missing");
  const count=status=>findings.filter(f=>f.status===status).length;
  const status=count("conflict")?"conflict":count("unknown")?"incomplete":"consistent_as_reported";
  const overallStatus=status==="conflict" || plan.continuity.status==="conflict"?"conflict":
    status==="incomplete" || plan.continuity.status==="incomplete"?"incomplete":"consistent_as_reported";
  return {serverVersion:VERSION,scope:p.scope,stage:p.stage,mode:p.mode,reportOnly:true,
    authorizesExecution:false,independentVerification:false,executionStatus:"completed",
    status,overallStatus,continuity:plan.continuity,
    assurance:{selfReported:count("reported"),mechanicallyMatched:count("match"),independentlyVerified:0},
    counts:{expected:requirements.size,records:p.evidence.length,duplicates,
      conflicts:count("conflict"),unknown:count("unknown"),matches:count("match"),reported:count("reported")},
    findings};
}
const descriptions={
  lint_plan:"普通或长任务开始、检查、恢复、交付时按显式主题列出审查点并固定计划。scope 的 version 指规则版本，revision 指对象版本。rules 为自定义断言，before 比较实际序号严格小于预定序号。只传脱敏标识。",
  lint_check:"原计划参数加 pin 和 evidence。恢复可带 previousPin，需与计划调用相同。status 只核给定证据，overallStatus 同时计入连续性；无旧计划未证，删改或放宽旧约束列差异。每项一个唯一记录；人工用 review 与 confirmed/refuted，机械用 observed。assurance 分列自报、机械与独审。只报告，不验证来源真实性或授权。"
};
function example(){
  const scope={project:"publishing",version:"rules1",revision:"book5",task:"T3",attempt:"A1"};
  const p={scope,mode:"normal",stage:"finish",topics:[],rules:[
    {key:"label",field:"edition",unit:"id",op:"equal",expected:"E5"}]};
  const plan=run("lint_plan",p);
  const evidence=[{scope,key:"acceptance",ref:"R1",field:"acceptance",unit:"verdict",
    source:"review",actual:"confirmed"},
    {scope,key:"label",ref:"R2",field:"edition",unit:"id",source:"observed",actual:"E4"}];
  const input={...p,pin:plan.pin,evidence};
  return {request:{name:"lint_plan",arguments:p},plan,
    check:{name:"lint_check",arguments:input},result:run("lint_check",input)};
}

function run(name,p){
  assert(own(schemas,name),"unknown-tool");
  validate(p,schemas[name]);
  if(name==="lint_plan") return makePlan(p);
  if(name==="lint_check") return audit(p,makePlan(p));
  const out=propose(p);
  if(name==="lint_evolve") return out;
  assert(out.candidate && out.candidate.pin===p.pin,"candidate-drift");
  const trainTasks=new Set(tasks(p.train)), trainRefs=new Set(p.train.map(r=>r.ref));
  assert(!p.holdout.some(r=>trainTasks.has(r.task)||trainRefs.has(r.ref)),"sample-leak");
  const data=prepare(p.holdout,p.features.length);
  const rows=data.judged, mask=out.candidate.mask;
  const extra=rows.filter(r=>matches(mask,r) && r.seen==="pass");
  const harms=data.usable.filter(r=>matches(mask,r) && clean(r));
  const gains=extra.filter(issue);
  const remaining=rows.filter(r=>miss(r) && !matches(mask,r));
  const blocked=rows.filter(r=>miss(r) && knownHit(p,r));
  const conflicts=rows.filter(r=>r.seen==="pass" && knownHit(p,r));
  const groups=supportGroups(rows.filter(issue),rows.filter(clean));
  const support={basis:"provided-task",sourceIdentityVerified:false,
    issueTasks:groups.count(gains),controlTasks:groups.controls.length,pairedTasks:groups.paired};
  const ready=support.issueTasks>=2 && support.controlTasks>=2;
  const status=harms.length?"reject_false_positive":conflicts.length?"review_existing":
    !gains.length && rows.some(miss)?"no_gain":
    (!ready || data.counts.insufficient || data.counts.comparable!==data.counts.rows)
      ?"incomplete":"review_only";
  // A failed holdout can guide the next draft but cannot validate it.
  let next;
  if(status==="reject_false_positive" && !conflicts.length){
    const merged=[...prepare(p.train,p.features.length).all,...data.all];
    if(merged.length>256) next={status:"batch_limit"};
    else {
      const fresh=propose({...p,train:merged});
      next={...fresh,needsFreshHoldout:true};
    }
  }
  const refs=rs=>rs.map(r=>r.ref);
  return {...out,status,next,replay:{counts:data.counts,support,detected:refs(gains),
    falseMatches:refs(harms),missed:refs(remaining),knownMisses:refs(blocked),
    triggerConflicts:refs(conflicts),newFalseFlags:refs(extra.filter(clean)),
    reviewRequired:true}};
}

// JSON-RPC over newline-delimited UTF-8, no external actions.
const tools=Object.keys(schemas).map(name=>({name,
  description:descriptions[name] || ((name==="lint_evolve"?
    "从已脱敏的同项目、同版本、同主题反馈中区分触发、执行、漏判和误报，生成一个只读候选。":
    "用原训练包、固定 pin 和独立任务 holdout 复核。误报时尝试收窄候选，新候选须另取独立样本。")+
    " features 为有序的最多12个条件。facts 用 1/0/? 逐项表示真、假、未知。known 以 * 表示不限制。coverage 为经维护者核重的覆盖结论。每项 task 为逻辑任务，ref 为唯一源记录。不得输入原文或秘密。"),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  inputSchema:schemas[name]}));
const supported=["2025-11-25","2025-06-18"];
function session(){
  let phase=0;
  return line=>{
    let q;
    const bad=(code,message)=>({jsonrpc:"2.0",id:null,error:{code,message}});
    try{q=parseRequest(line)}catch{return bad(-32700,"Parse error")}
    if(!q || Array.isArray(q) || q.jsonrpc!=="2.0" || typeof q.method!=="string")
      return bad(-32600,"Invalid request");
    if(!own(q,"id")){
      if(q.method==="notifications/initialized" && phase===1) phase=2;
      return null;
    }
    if(typeof q.id!=="string" && !Number.isSafeInteger(q.id)) return bad(-32600,"Invalid id");
    const reply={jsonrpc:"2.0",id:q.id};
    const ok=result=>({...reply,result});
    const error=(code,message)=>({...reply,error:{code,message}});
    const p=q.params;
    if(q.method==="ping") return ok({});
    if(q.method==="initialize"){
      if(phase!==0 || typeof p?.protocolVersion!=="string" || typeof p.clientInfo?.name!=="string" || typeof p.clientInfo?.version!=="string" ||
         !p.capabilities || typeof p.capabilities!=="object" || Array.isArray(p.capabilities))
        return error(-32602,"Invalid initialization");
      phase=1;
      return ok({protocolVersion:supported.includes(p.protocolVersion)?p.protocolVersion:supported[0],
        capabilities:{tools:{listChanged:false}},serverInfo:{name:"project-lint",version:VERSION}});
    }
    if(phase!==2) return error(-32002,"Not initialized");
    if(q.method==="tools/list") return ok({tools});
    if(q.method!=="tools/call") return error(-32601,"Method not found");
    if(typeof p?.name!=="string" || !own(schemas,p.name)) return error(-32602,"Unknown tool");
    try{
      const result=run(p.name,p.arguments);
      return ok({content:[{type:"text",text:JSON.stringify(result)}],isError:false});
    }catch(e){
      return ok({isError:true,content:[{type:"text",text:e.message}]});
    }
  };
}
function demo(){
  const r=(k,f,truth)=>({task:"T"+k,attempt:"A1",ref:"R"+k,facts:f,truth,seen:"pass"});
  const set=n=>[r(n,"10","issue"),r(n+1,"10","issue"),r(n+2,"11","clean"),r(n+3,"00","clean")];
  const train={project:"example",version:"v1",topic:"export_check",
    features:["requires_label","label_verified"],coverage:"gap",known:[],train:set(1)};
  const proposal=run("lint_evolve",train);
  const replay={...train,pin:proposal.candidate.pin,holdout:set(5)};
  const early={...train,train:set(11)};
  early.train[2].facts="00";
  const trial={...early,pin:run("lint_evolve",early).candidate.pin,holdout:set(15)};
  const revised=run("lint_replay",trial);
  const follow={...train,train:early.train.concat(trial.holdout),
    pin:revised.next.candidate.pin,holdout:set(19)};
  return {train,proposal,replay,result:run("lint_replay",replay),
    trial,revised,follow,review:run("lint_replay",follow)};
}

function test(){
  let total=0;
  const check=(b,k)=>{assert(b,"self-test:"+k);total++};
  function throws(fn,word){
    let msg="";try{fn()}catch(e){msg=e.message}
    check(msg.includes(word),word);
  }
  const {train:p,proposal:q,replay:h,result:y}=demo();
  const [a,b,c,d]=p.train;
  const evolve=(patch={})=>run("lint_evolve",{...p,...patch});
  const replay=(patch={})=>run("lint_replay",{...h,...patch});
  const plus=(r,f)=>({...r,...f});
  check(q.candidate.mask==="10","conjunction");
  check(q.candidate.supportTasks===2 && !q.authorizesExecution,"independent");
  check(y.status==="review_only" && y.replay.detected.length===2,"independent-holdout");
  check(evolve({train:[c,b,a,d,a]}).candidate.pin===q.candidate.pin,"order-and-duplicate");
  check(evolve({train:[a,a,c,d]}).status==="more_evidence","duplicate");
  check(evolve({train:[a,plus(b,{task:a.task,attempt:"A2"}),c,d]}).status==="more_evidence","retry");
  check(evolve({train:[a,plus(b,{facts:"1?"}),c,d]}).status==="more_evidence","gap");
  check(evolve({train:[a,plus(b,{truth:"unknown"}),c,d]}).counts.insufficient===1,"unconfirmed");
  check(evolve({coverage:"unknown"}).status==="verify_coverage","unchecked");
  check(evolve({coverage:"covered"}).status==="reuse","reuse");
  check(evolve({known:["1*"]}).status==="no_new_gap","broader-rule");
  check(evolve({train:[plus(a,{seen:"unloaded"})]}).findings[0].action==="review_trigger","trigger");
  check(evolve({train:[plus(a,{seen:"unapplied"})]}).findings[0].action==="review_handoff","handoff");
  check(evolve({train:[plus(c,{seen:"flag"})]}).findings[0].action==="review_false_positive","false-positive");
  check(evolve({train:[a,b,c,plus(d,{facts:"10"})]}).status==="no_safe_pattern","conflict");
  check(evolve({train:[a,b,plus(c,{facts:"01"}),plus(d,{facts:"01"})]}).status==="ambiguous","tie");
  throws(()=>evolve({train:[a,plus(a,{truth:"clean"})]}),"conflicting-ref");
  throws(()=>evolve({known:["1"]}),"known-width");
  throws(()=>evolve({features:["x","x"]}),"duplicate-features");
  throws(()=>evolve({train:[plus(a,{facts:"1"})]}),"facts-width");
  throws(()=>evolve({train:[plus(a,{facts:"1X"})]}),"invalid");
  throws(()=>evolve({notes:"unused"}),"extra-field");
  throws(()=>replay({holdout:[plus(a,{attempt:"A2",ref:"R9"})]}),"sample-leak");
  throws(()=>replay({holdout:[plus(a,{task:"X"})]}),"sample-leak");
  throws(()=>replay({version:"v2"}),"candidate-drift");
  throws(()=>replay({project:"other"}),"candidate-drift");
  throws(()=>replay({train:[plus(a,{ref:"XX"}),b,c,d]}),"candidate-drift");
  const [u,v,w,z]=h.holdout;
  check(replay({holdout:[u,v,plus(w,{facts:"10"}),z]}).status==="reject_false_positive","negative");
  check(replay({holdout:[u,v,w,plus(z,{truth:"unknown"})]}).status==="incomplete","unknown");
  check(replay({holdout:[plus(u,{facts:"00"}),plus(v,{facts:"11"}),w,z]}).status==="no_gain","miss");
  check(replay({holdout:[u,v,w,z,plus(u,{task:"T9",ref:"R9",facts:"11"})]}).replay.missed.length===1,"residual");
  const {trial,revised,follow,review}=demo();
  check(revised.status==="reject_false_positive" && revised.candidate.mask==="1*","overbroad");
  check(revised.next.candidate.mask==="10" && revised.next.needsFreshHoldout,"narrow");
  throws(()=>replay({...follow,holdout:trial.holdout}),"sample-leak");
  check(review.status==="review_only" && !review.authorizesExecution,"new-cohort");
  check(replay({holdout:[u,v,plus(w,{facts:"10"}),z]}).next.status==="no_safe_pattern","not-separable");
  const rpc=session();
  const send=(method,params,id)=>rpc(JSON.stringify({jsonrpc:"2.0",id,method,params}));
  check(rpc("{").error.code===-32700,"parse");
  check(send("tools/list",{},1).error.code===-32002,"init-first");
  check(send("initialize",{protocolVersion:supported[1],capabilities:{},clientInfo:{name:"test",version:"1"}},0).result.protocolVersion===supported[1],"init");
  check(send("notifications/initialized",{})===null,"notification");
  check(send("ping",{},1).id===1,"ping");
  check(send("tools/list",{},2).result.tools.length===4,"list");
  check(send("tools/call",{name:"lint_evolve",arguments:p},3).result.isError===false,"proposal");
  check(JSON.parse(send("tools/call",{name:"lint_replay",arguments:h},4).result.content[0].text).status==="review_only","replay");
  check(send("tools/call",{name:"lint_evolve",arguments:{}},5).result.isError,"invalid");
  check(send("tools/call",{name:"apply"},6).error.code===-32602,"no-write");
  {
  const ex=example(), original=ex.check.arguments;
  const [review,observed]=original.evidence;
  const match={...observed,actual:"E5"};
  const plan=p=>run("lint_plan",p);
  const inspect=(evidence,patch={})=>run("lint_check",{...original,evidence,...patch});
  const good=[review,match];
  check(ex.result.status==="conflict" && ex.result.counts.conflicts===1,"wrong-label");
  check(inspect(good).status==="consistent_as_reported","right-label");
  check(inspect(good).independentVerification===false && !inspect(good).authorizesExecution,"report");
  check(inspect([]).counts.unknown===2,"missing");
  check(inspect([review,match,match]).counts.duplicates===1,"same-reference");
  check(inspect([review,match,{...match,ref:"R3"}]).status==="incomplete","ambiguous-source");
  check(inspect([review,match,observed]).findings.some(f=>f.reason==="ref-collision"),"collision");
  check(inspect([review,{...match,source:"unknown"}]).status==="incomplete","unobserved");
  check(inspect([review,{...match,source:"review"}]).status==="incomplete","review-not-data");
  check(inspect([{...review,source:"observed"},match]).status==="incomplete","judgment-needed");
  check(inspect([{...review,actual:"refuted"},match]).status==="conflict","review-reject");
  check(inspect([review,{...match,field:"volume"}]).status==="conflict","wrong-field");
  check(inspect([review,{...match,unit:"bytes"}]).counts.unknown===1,"wrong-unit");
  check(inspect([...good,{...match,key:"more",ref:"R3"}]).status==="conflict","extra");
  for(const field of scopeSchema.required){
    const scope={...match.scope,[field]:"other"};
    const r=inspect([review,{...match,scope}]);
    check(r.counts.conflicts===1 && r.counts.unknown===1,"scope-"+field);
    throws(()=>inspect(good,{scope}),"plan-drift");
  }
  const plain=ex.request.arguments;
  const long={...plain,mode:"long",stage:"resume",topics:["limits","trust"]};
  check(plan(long).review.map(t=>t.key).join(",")==="acceptance,reconcile,limits,trust","resume");
  check(plan({...long,stage:"start"}).review[0].key==="scope","preflight");
  check(plan({...long,stage:"checkpoint"}).review.length===3,"checkpoint");
  check(plan({...long,stage:"finish",topics}).review.length===8,"topic-list");
  check(plan(plain).review.length===1,"no-keyword-routing");
  throws(()=>plan({...plain,stage:"resume"}),"stage-mode");
  throws(()=>plan({...plain,topics:["limits","limits"]}),"duplicate-topic");
  throws(()=>plan({...plain,rules:plain.rules.concat(plain.rules)}),"duplicate-key");
  throws(()=>plan({...plain,rules:[{...plain.rules[0],key:"scope"}]}),"reserved-key");
  throws(()=>inspect(good,{stage:"start"}),"plan-drift");
  throws(()=>inspect(good,{rules:[]}),"plan-drift");
  const compare=(op,expected,actual)=>{
    const request={...long,rules:[{...plain.rules[0],op,expected}]};
    const details=plan(request);
    const ev=details.review.map(({key},i)=>({...review,key,field:key,ref:"C"+i}));
    return run("lint_check",{...request,pin:details.pin,evidence:[...ev,{...match,actual}]}).status
  };
  check(compare("at_most","9007199254740992","9007199254740993")==="conflict","large-number");
  check(compare("at_most","100","100")==="consistent_as_reported","inclusive");
  check(compare("before","10","10")==="conflict","simultaneous");
  check(compare("before","10","12")==="conflict","post-hoc");
  check(compare("before","10","9")==="consistent_as_reported","prior");
  check(compare("at_most","10","09")==="incomplete","noncanonical");
  check(compare("equal","009","9")==="conflict","exact-id");
  check(compare("different","s1","s1")==="conflict","same-id");
  throws(()=>compare("at_most","1e3","9"),"unsigned-integer");
  throws(()=>compare("at_most","10",9),"invalid");
  check(send("tools/call",ex.request,7).result.isError===false,"rpc-plan");
  check(JSON.parse(send("tools/call",ex.check,8).result.content[0].text).status==="conflict","rpc-check");
  check(rpc('{"id":1,"id":2}').error.code===-32700,"duplicate-json");
  throws(()=>parseRequest('{"a":1,"\\u0061":2}'),"duplicate-json");
  check(parseRequest('[{"a":1},{"a":2}]')[1].a===2,"new-object");
  }
  return total;
}
async function main(args,input,output){
  const mode=args[0] || "--stdio";
  assert(args.length<=1,"one-mode-only");
  const send=x=>output.write(JSON.stringify(x)+"\n");
  if(mode==="--demo") return send({project:example(),evolution:demo(),batchA:casesA()});
  if(mode==="--self-test") return send({passed:test(),batchA:testA()});
  assert(["--stdio","--offline"].includes(mode),"mode");
  const rpc=session(), limit=1048576;
  const line=async s=>{
    if(!s.trim()) return;
    assert(s.length<=limit,"input-limit");
    if(mode==="--offline"){
      let q;try{q=parseRequest(s)}catch{throw Error("invalid-json")}
      assert(q && own(schemas,q.name),"unknown-tool");
      validate(q,rec({name:one(...Object.keys(schemas)),arguments:schemas[q.name]}));
      return send(run(q.name,q.arguments));
    }
    const response=rpc(s);
    if(response!==null) return send(response);
  };
  input.setEncoding("utf8");
  let pending="";
  for await(const chunk of input){
    const lines=(pending+chunk).split("\n");
    pending=lines.pop();
    for(const s of lines) if(await line(s)===false)
      await new Promise(resolve=>output.once("drain",resolve));
    assert(pending.length<=limit,"input-limit");
  }
  if(pending.trim()) await line(pending);
}

function casesA(){
  const softwareScope={project:"software",version:"rules1",revision:"build2",task:"T20",attempt:"A1"};
  const initial={scope:softwareScope,mode:"long",stage:"start",topics:["compatibility","limits"],
    rules:[{key:"budget",field:"used",unit:"items",op:"at_most",expected:"100"},
      {key:"api",field:"interface",unit:"id",op:"equal",expected:"api2"}]};
  const start=run("lint_plan",initial);
  const resume={...initial,stage:"resume",previousPin:start.pin};
  const p=run("lint_plan",resume);
  const reviews=p.review.map(({key},i)=>({scope:softwareScope,key,field:key,unit:"verdict",
    source:"review",actual:"confirmed",ref:"S"+i}));
  const observed=[{scope:softwareScope,key:"budget",field:"used",unit:"items",source:"observed",actual:"90",ref:"S10"},
    {scope:softwareScope,key:"api",field:"interface",unit:"id",source:"observed",actual:"api2",ref:"S11"}];
  const request={...resume,pin:p.pin,evidence:reviews.concat(observed)};
  const wrong={...request,evidence:reviews.concat(observed.map(e=>e.key==="budget"?{...e,actual:"101"}:e))};
  const absent={...request,evidence:reviews.concat(observed.slice(1))};
  const pub=example(), good={...pub.check.arguments,evidence:pub.check.arguments.evidence.map(e=>
    e.source==="observed"?{...e,actual:"E5"}:e)};
  const missing={...pub.check.arguments,evidence:pub.check.arguments.evidence.slice(0,1)};
  return {software:{start:{request:initial,plan:start},plan:{request:resume,result:p},
      good:{request,result:run("lint_check",request)},conflict:{request:wrong,result:run("lint_check",wrong)},
      missing:{request:absent,result:run("lint_check",absent)}},
    publishing:{plan:pub.request,conflict:pub.check,conflictResult:pub.result,
      good:{request:good,result:run("lint_check",good)},
      missing:{request:missing,result:run("lint_check",missing)}}};
}
function testA(){
  let total=0;
  const check=(b,k)=>{assert(b,"batch-A:"+k);total++};
  const throws=(fn,word)=>{let s="";try{fn()}catch(e){s=e.message}check(s.includes(word),word)};
  const copy=x=>JSON.parse(JSON.stringify(x));
  const {train,proposal,replay}=demo();
  const evolve=p=>run("lint_evolve",p), play=p=>run("lint_replay",p);
  // The six plan probes, with their original factual changes.
  const paired=copy(train);paired.train.forEach((r,i)=>r.task="T"+(i%2+1));
  const a=evolve(paired);
  check(a.status==="more_evidence" && a.support.issueTasks===0 && a.support.controlTasks===0,"probe-1-discovery-pairs");
  check(a.support.pairedTasks.join(",")==="T1,T2","paired-task-detail");
  const pairedHold=copy(replay);pairedHold.holdout.forEach((r,i)=>r.task="T"+(i%2+5));
  const b=play(pairedHold);
  check(b.status==="incomplete" && b.replay.support.issueTasks===0,"probe-2-replay-pairs");
  const unknown={task:"T99",attempt:"A1",ref:"R99",facts:"1?",truth:"clean",seen:"pass"};
  const c=evolve({...train,train:train.train.concat(unknown)});
  check(c.status==="candidate" && c.counts.insufficient===1 && c.uncertainty.rows===1,"probe-3-discovery-unknown");
  check(play({...replay,holdout:replay.holdout.concat(unknown)}).status==="incomplete","probe-4-replay-unknown");
  const examples=casesA(), sw=examples.software;
  const empty={...sw.plan.request,topics:["limits"],rules:[]};delete empty.previousPin;
  const emptyPlan=run("lint_plan",empty);
  const confirmations=emptyPlan.review.map(({key},i)=>({scope:empty.scope,key,field:key,unit:"verdict",
    source:"review",actual:"confirmed",ref:"E"+i}));
  const e=run("lint_check",{...empty,pin:emptyPlan.pin,evidence:confirmations});
  check(e.status==="consistent_as_reported" && e.overallStatus==="incomplete" &&
    e.counts.matches===0 && e.assurance.selfReported===3 && e.assurance.independentlyVerified===0,"probe-5-no-predecessor");
  const ex=example(), partial=copy(ex.check.arguments);
  partial.evidence[0].source="unknown";partial.evidence[1].actual="E5";
  const f=run("lint_check",partial);
  check(f.status==="incomplete" && f.overallStatus==="incomplete" && f.counts.matches===1,"probe-6-partial");
  // Paired cases can veto a rule, but cannot validate it.
  const falsePositive=copy(replay);falsePositive.holdout[2].facts="10";falsePositive.holdout[2].task="T5";
  check(play(falsePositive).status==="reject_false_positive","paired-false-positive-stays");
  const retry=copy(train);retry.train[1]={...retry.train[1],task:"T1",attempt:"A2"};
  check(evolve(retry).status==="more_evidence","retry-not-independent");
  const refs=copy(train);refs.train[2]={...refs.train[2],ref:refs.train[0].ref};
  throws(()=>evolve(refs),"conflicting-ref");
  const leak=copy(replay);leak.holdout[0].task=train.train[0].task;
  throws(()=>play(leak),"sample-leak");
  check(proposal.candidate.mask==="10" && play(replay).status==="review_only","independent-cohorts-remain");
  // Continuity is additional to the old evidence-only status.
  const runCheck=(p,values={})=>{
    const plan=run("lint_plan",p);
    const evidence=plan.review.map(({key},i)=>({scope:p.scope,key,field:key,unit:"verdict",
      source:"review",actual:"confirmed",ref:"C"+i}));
    for(let i=0;i<p.rules.length;i++){
      const r=p.rules[i];evidence.push({scope:p.scope,key:r.key,field:r.field,unit:r.unit,source:"observed",
        actual:values[r.key]??r.expected,ref:"O"+i});
    }
    return run("lint_check",{...p,pin:plan.pin,evidence});
  };
  const normal=sw.plan.request;
  check(sw.good.result.overallStatus==="consistent_as_reported" &&
    sw.good.result.continuity.status==="consistent_as_provided","direct-continuity");
  check(sw.good.result.assurance.selfReported===4 && sw.good.result.assurance.mechanicallyMatched===2 &&
    sw.good.result.assurance.independentlyVerified===0,"assurance-levels");
  check(sw.conflict.result.overallStatus==="conflict" && sw.missing.result.overallStatus==="incomplete","software-synthetic");
  check(examples.publishing.conflictResult.overallStatus==="conflict" &&
    examples.publishing.good.result.overallStatus==="consistent_as_reported" &&
    examples.publishing.missing.result.overallStatus==="incomplete","publishing-synthetic");
  const removed={...normal,rules:normal.rules.slice(1)};
  const removedResult=runCheck(removed);
  check(removedResult.status==="consistent_as_reported" && removedResult.overallStatus==="conflict" &&
    removedResult.continuity.findings.some(f=>f.reason==="previous-rule-removed"),"removed-rule");
  const weak={...normal,rules:normal.rules.map(r=>r.key==="budget"?{...r,expected:"101"}:r)};
  check(runCheck(weak).overallStatus==="conflict","weakened-limit");
  const strict={...normal,rules:normal.rules.map(r=>r.key==="budget"?{...r,expected:"99"}:r)};
  check(runCheck(strict).overallStatus==="consistent_as_reported","tightened-limit");
  check(runCheck({...normal,topics:["limits"]}).overallStatus==="conflict","removed-topic");
  for(const key of ["project","task","attempt"])
    check(runCheck({...normal,scope:{...normal.scope,[key]:"other"}}).overallStatus==="conflict","identity-"+key);
  for(const key of ["version","revision"])
    check(runCheck({...normal,scope:{...normal.scope,[key]:"next"}}).overallStatus==="incomplete","version-"+key);
  const changed={...normal,rules:normal.rules.map(r=>r.key==="api"?{...r,expected:"api3"}:r)};
  check(runCheck(changed).overallStatus==="conflict","changed-assertion");
  const unit={...normal,rules:normal.rules.map(r=>r.key==="budget"?{...r,unit:"seconds"}:r)};
  check(runCheck(unit).overallStatus==="conflict","changed-unit");
  const goodInput=sw.good.request;
  throws(()=>run("lint_check",{...goodInput,previousPin:run("lint_plan",removed).pin}),"plan-drift");
  throws(()=>run("lint_plan",{...normal,previousPin:42}),"invalid");
  throws(()=>run("lint_plan",{...normal,previousPin:'{"x":1}'}),"previous-plan-shape");
  const legacy=JSON.parse(normal.previousPin);legacy[0]="0.2.0";
  check(runCheck({...normal,previousPin:JSON.stringify(legacy)}).overallStatus==="consistent_as_reported","legacy-start-pin");
  const legacyResume=copy(legacy);legacyResume[3]="resume";
  const legacyResumePlan=run("lint_plan",{...sw.start.request,stage:"resume"});
  legacyResume[4]=legacyResumePlan.review;
  check(runCheck({...normal,previousPin:JSON.stringify(legacyResume)}).overallStatus==="incomplete","legacy-resume-history");
  throws(()=>run("lint_check",{...goodInput,pin:JSON.stringify(legacy)}),"plan-drift");
  const badVersion=copy(legacy);badVersion[0]="0.1.0";
  throws(()=>run("lint_plan",{...normal,previousPin:JSON.stringify(badVersion)}),"previous-plan-version");
  const unsupported={...sw.start.request,previousPin:normal.previousPin};
  throws(()=>run("lint_plan",unsupported),"previous-only-resume");
  let predecessor=run("lint_plan",empty).pin, longest=0;
  for(let i=0;i<40;i++){
    const next={...empty,previousPin:predecessor};
    const result=runCheck(next), plan=run("lint_plan",next);
    check(result.overallStatus==="incomplete" &&
      result.continuity.findings.some(f=>f.reason==="previous-plan-missing"),"unresolved-carried-"+i);
    longest=Math.max(longest,plan.pin.length);predecessor=plan.pin;
  }
  check(longest===predecessor.length && JSON.parse(predecessor)[6].prior.length===6,"bounded-history");
  const afterRemoval={...normal,previousPin:run("lint_plan",removed).pin};
  check(runCheck(afterRemoval).overallStatus==="conflict","removed-history-retained");
  const priorConflict=run("lint_plan",afterRemoval);
  const afterConflict={...normal,previousPin:priorConflict.pin};
  check(runCheck(afterConflict).overallStatus==="conflict","conflict-survives-new-confirmations");
  check(!sw.good.result.authorizesExecution && sw.good.result.reportOnly &&
    !sw.good.result.independentVerification,"report-only");

  // Review correction: distrust a predecessor's summary when its own supplied snapshot contradicts it.
  const capRule={key:"cap",field:"used",unit:"items",op:"at_most",expected:"100"};
  const checkpoint={...sw.start.request,stage:"checkpoint",topics:["limits"],rules:[capRule]};
  const checkpointPin=run("lint_plan",checkpoint).pin;
  const nextPlan={...checkpoint,stage:"resume",previousPin:checkpointPin};
  const noCap={...nextPlan,rules:[]}, conflictedPin=run("lint_plan",noCap).pin;
  const rewrite=(pin,edit)=>{const x=JSON.parse(pin);edit(x);return JSON.stringify(x)};
  const followPin=(p,pin)=>runCheck({...p,previousPin:pin});
  const cleared=rewrite(conflictedPin,x=>x[6].open=[]);
  const clearedResult=followPin(noCap,cleared);
  check(clearedResult.status==="consistent_as_reported" && clearedResult.overallStatus==="conflict" &&
    clearedResult.continuity.findings.some(f=>f.key==="cap" && f.status==="conflict" &&
      f.reason==="previous-rule-removed"),"recompute-cleared-deletion");
  const downgraded=rewrite(conflictedPin,x=>x[6].open.forEach(f=>f.status="unknown"));
  check(followPin(noCap,downgraded).overallStatus==="conflict","recompute-downgraded-conflict");
  const unknownInstead=rewrite(conflictedPin,x=>x[6].open=[{key:"review",status:"unknown",reason:"upstream-pending"}]);
  const combined=followPin(noCap,unknownInstead);
  check(combined.overallStatus==="conflict" &&
    combined.continuity.findings.some(f=>f.reason==="upstream-pending"),"extra-unknown-kept-with-conflict");
  throws(()=>followPin(noCap,rewrite(conflictedPin,x=>x[6].prior=[1,2,3,4,5,6])),"previous-plan-version");
  throws(()=>followPin(noCap,rewrite(conflictedPin,x=>x[6].prior[1]=["software"])),"previous-scope");
  throws(()=>followPin(noCap,rewrite(conflictedPin,x=>x[6].prior[5][0][3]="unknown")),"invalid");
  throws(()=>followPin(noCap,rewrite(conflictedPin,x=>x[6].prior[5][0][4]="01")),"unsigned-integer-expected");
  throws(()=>followPin(noCap,rewrite(conflictedPin,x=>x[6].prior[4][0].question="changed")),"previous-plan-content");
  throws(()=>followPin(noCap,rewrite(conflictedPin,x=>x[6].prior.push({prior:null,open:[]}))),"previous-history");
  const missingPrior=rewrite(conflictedPin,x=>{x[6].prior=null;x[6].open=[]});
  const missingPriorResult=followPin(noCap,missingPrior);
  check(missingPriorResult.overallStatus==="incomplete" &&
    missingPriorResult.continuity.findings.some(f=>f.reason==="previous-plan-missing"),"null-prior-recomputed");
  const missingWithConflict=rewrite(conflictedPin,x=>x[6].prior=null);
  check(followPin(noCap,missingWithConflict).overallStatus==="conflict","null-prior-keeps-conflict");
  const unchangedPin=run("lint_plan",nextPlan).pin;
  check(followPin(nextPlan,unchangedPin).overallStatus==="consistent_as_reported","valid-direct-pair");
  const tighter={...nextPlan,rules:[{...capRule,expected:"99"}]};
  check(followPin(tighter,run("lint_plan",tighter).pin).overallStatus==="consistent_as_reported","valid-tightened-pair");
  const extraPending=rewrite(unchangedPin,x=>x[6].open.push({key:"review",status:"unknown",reason:"upstream-pending"}));
  const pendingResult=followPin(nextPlan,extraPending);
  check(pendingResult.overallStatus==="incomplete" &&
    pendingResult.continuity.findings.some(f=>f.reason==="upstream-pending"),"unknown-inherited");
  const extraConflict=rewrite(unchangedPin,x=>x[6].open.push({key:"review",status:"conflict",reason:"upstream-conflict"}));
  check(followPin(nextPlan,extraConflict).overallStatus==="conflict","extra-conflict-inherited");
  const relaxed={...nextPlan,rules:[{...capRule,expected:"101"}]};
  const relaxedPin=rewrite(run("lint_plan",relaxed).pin,x=>x[6].open=[]);
  check(followPin(relaxed,relaxedPin).overallStatus==="conflict","recompute-cleared-relaxation");
  const noTopic={...nextPlan,topics:[]};
  const noTopicPin=rewrite(run("lint_plan",noTopic).pin,x=>x[6].open=[]);
  check(followPin(noTopic,noTopicPin).overallStatus==="conflict","recompute-cleared-topic");
  for(const field of ["project","task","attempt"]){
    const changedScope={...nextPlan,scope:{...nextPlan.scope,[field]:"other"}};
    const pin=rewrite(run("lint_plan",changedScope).pin,x=>x[6].open=[]);
    check(followPin(changedScope,pin).overallStatus==="conflict","recompute-identity-"+field);
  }
  for(const field of ["version","revision"]){
    const changedScope={...nextPlan,scope:{...nextPlan.scope,[field]:"next"}};
    const pin=rewrite(run("lint_plan",changedScope).pin,x=>x[6].open=[]);
    check(followPin(changedScope,pin).overallStatus==="incomplete","recompute-version-"+field);
  }
  for(const field of ["field","unit","op"]){
    const change=field==="field"?"other":field==="unit"?"seconds":"equal";
    const changedRule={...nextPlan,rules:[{...capRule,[field]:change}]};
    const pin=rewrite(run("lint_plan",changedRule).pin,x=>x[6].open=[]);
    check(followPin(changedRule,pin).overallStatus==="conflict","recompute-meaning-"+field);
  }
  let healthyPin=unchangedPin;
  for(let i=0;i<10;i++){
    const input={...nextPlan,previousPin:healthyPin};
    const result=runCheck(input), plan=run("lint_plan",input);
    check(result.overallStatus==="consistent_as_reported","healthy-flat-resume-"+i);
    healthyPin=plan.pin;
  }
  check(healthyPin.length===run("lint_plan",{...nextPlan,previousPin:unchangedPin}).pin.length &&
    JSON.parse(healthyPin)[6].prior.length===6,"healthy-history-bounded");

  return {passed:total,probes:6,domains:["software","publishing"],historyResumes:40,healthyResumes:10,predecessorIntegrity:true};
}

module.exports={run,session,demo,example,test,testA,casesA,main};
if(require.main===module) main(process.argv.slice(2),process.stdin,process.stdout)
  .catch(e=>{process.stderr.write(e.message+"\n");process.exitCode=1});

