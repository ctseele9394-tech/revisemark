"use strict";
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {createHash,randomUUID}=require("node:crypto");
const {check,plan,continuity}=require("./check.cjs");
const sha=x=>createHash("sha256").update(x).digest("hex");
const {decide}=require("./feedback.cjs");
const events=["SessionStart","UserPromptSubmit","PostToolUse","Stop","PostCompact"];
const ok="consistent_as_reported";
const home=path.resolve(process.env.PROJECT_LINT_HOME || path.join(os.homedir(),".project-lint"),"public-beta3");
function read(file,max=65536){
  const meta=fs.lstatSync(file,{throwIfNoEntry:false});
  if(!meta)return null;
  if(!meta.isFile())throw Error("type");
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const s=fs.fstatSync(fd);
    if(!s.isFile()||s.size>max) throw Error("size or type");
    const b=Buffer.alloc(s.size);
    if(fs.readSync(fd,b,0,b.length,0)!==s.size) throw Error("short read");
    const end=fs.fstatSync(fd);
    if(end.size!==s.size||end.mtimeMs!==s.mtimeMs||end.ctimeMs!==s.ctimeMs) throw Error("changed file");
    return b;
  }finally{fs.closeSync(fd)}
}
function json(file){return parse(read(file))}
function parse(data){
  if(data===null)return null;
  const s=new TextDecoder("utf-8",{fatal:true}).decode(data);
  let count=0;
  const x=JSON.parse(s,(_,v)=>{
    if(v&&typeof v==="object"&&!Array.isArray(v))count+=Object.keys(v).length;
    return v;
  });
  // Count JSON member tokens before any duplicate keys were collapsed.
  for(const m of s.matchAll(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g))if(m[0].endsWith(":"))count--;
  if(count)throw Error("duplicate key");
  return x;
}
function put(file,data,replace=false){
  const tmp=replace?file+"."+randomUUID():file;
  fs.writeFileSync(tmp,JSON.stringify(data)+"\n",{mode:0o600,flag:"wx"});
  if(replace)fs.renameSync(tmp,file);
}
function context(dir){
  const root=fs.realpathSync(dir);
  if(!fs.statSync(root).isDirectory()) throw Error("not directory");
  const store=path.join(home,sha(root));
  return {root,store,binding:path.join(store,"binding.json")};
}
const watchFiles=["policy.json","receipt.json","facts.json"];
function hint(message){throw Object.assign(Error(message),{hint:true})}
// Resolve the nearest existing ancestor before creating private state.
function outside(ctx){
  let dir=ctx.store;
  while(dir!=="/"&&!fs.lstatSync(dir,{throwIfNoEntry:false}))dir=path.dirname(dir);
  const base=fs.realpathSync(dir);
  if(ctx.root==="/"||base===ctx.root||base.startsWith(ctx.root+"/"))
    hint("Move PROJECT_LINT_HOME outside the project / 状态目录须位于项目外");
}
function init(ctx,artifact,demo=false){
  const scope={project:"Local",version:"v1",revision:"Draft",task:"Watch",attempt:"A1"};
  const policy={scope,artifact,checks:["change"]};
  try{plan(policy)}catch{hint("Use a root filename like guide.txt / 请指定根目录文件名")}
  if(artifact.toLowerCase()==="facts.json")hint("Reserved name / 验收专用文件名");
  outside(ctx);
  let probe;
  try{probe=watch(ctx,{policy})}catch{hint("Use a readable regular file up to 8 MiB / 仅支持可读普通文件，最大 8 MiB")}
  if(probe.causes.includes("strict:present"))
    hint("Review files found. Check them before using enable / 已有验收文件，请核对后用严格模式");
  if(!probe.sha256)hint("File not found / 请先创建目标文件");
  fs.mkdirSync(ctx.store,{recursive:true,mode:0o700});
  put(ctx.binding,{policy,mode:"assist",id:randomUUID(),watch:probe.sha256,...(demo?{demo:true}:{})});
  return [{enabled:true,directory:ctx.root,artifact,mode:"assist",tracking:"watch",status:"unchanged",
    accepted:false,independentlyVerified:false,
    next:"Open this directory in a new Codex session and edit the file. No approval granted / 在目标目录新开会话修改文件。仅跟踪变化，未验收"},0];
}
function watch(ctx,b){
  const p=b.policy;
  plan(p);
  const strict=watchFiles.some(name=>fs.lstatSync(path.join(ctx.root,name),{throwIfNoEntry:false}));
  const bytes=strict?null:read(path.join(ctx.root,p.artifact),8*1024*1024);
  const digest=bytes===null?null:sha(bytes);
  const same=digest!==null&&digest===b.watch;
  const causes=strict?["strict:present"]:!digest?["artifact:missing"]:same?[]:["watch:changed"];
  return {status:!digest?"blocked":same?"unchanged":"changed",
    disposition:!digest?"blocked":same?"unverified":"review_pending",
    issues:causes,causes,sha256:digest,task:p.scope.task,attempt:p.scope.attempt,
    accepted:false,reportOnly:true,independentlyVerified:false};
}
function fact(ctx,b){
  const bytes=read(path.join(ctx.root,"facts.json"));
  if(!bytes||sha(bytes)!==b.facts||b.policy.artifact.toLowerCase()==="facts.json")throw Error("facts");
  const x=parse(bytes),s=b.policy.scope;
  if(!x||Object.keys(x).length!==6||!x.scope||Object.keys(x.scope).length!==5||
    !Object.keys(s).every(k=>s[k]===x.scope[k])||
    !["simulation","isolated","production","review"].includes(x.event)||
    !["pass","fail","unknown"].includes(x.outcome)||
    !Number.isSafeInteger(x.cases)||x.cases<1||x.cases>999999||
    typeof x.subject!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$/.test(x.subject)||
    typeof x.sourceSha256!=="string"||!/^[a-f0-9]{64}$/.test(x.sourceSha256))throw Error("fact scope");
  if(process.env.PROJECT_LINT_LANG==="en")return x.subject+" · "+x.event+" ×"+x.cases+" "+x.outcome+
    " (facts.json / "+x.sourceSha256.slice(0,10)+"). Do not extrapolate or override with older drafts.";
  return "限 "+x.subject+" · "+x.event+" ×"+x.cases+" "+x.outcome+
    "（facts.json / "+x.sourceSha256.slice(0,10)+"）。勿外推或以旧稿覆盖。";
}
function evaluate(ctx,b,proof){
  if(Object.hasOwn(b,"watch"))return watch(ctx,b);
  const p=b.policy;
  plan(p);
  const bytes=read(path.join(ctx.root,p.artifact),8*1024*1024);
  const digest=bytes===null?null:sha(bytes);
  const raw=proof||read(path.join(ctx.root,"receipt.json"));
  const result=check(p,parse(raw),digest);
  const block=x=>{
    result.issues.push(x);result.causes.push(x);
    result.status="conflict";result.disposition="blocked";
  };
  const policy=read(path.join(ctx.root,"policy.json"));
  if(!policy||sha(policy)!==b.policySha)block("policy:changed");
  if(b.facts)try{result.fact=fact(ctx,b)}catch{block("facts:changed")}
  if(!proof&&b.anchor){
    if(!raw||sha(raw)!==b.anchor)block("anchor:changed");
    else if(result.causes.length===1&&result.causes[0]==="sha256")
      result.disposition="review_pending";
  }
  return {...result,sha256:digest,task:p.scope.task,attempt:p.scope.attempt,
    reportOnly:true,independentlyVerified:false};
}
// The caller must supply protected digests and deliver only the checked bytes.
function gate(ctx,b,pins){
  if(Object.hasOwn(b,"watch"))return [{accepted:false,status:"watch_only",reason:"Requires independent review / 仅跟踪变化，无法放行"},1];
  if(pins.length!==(b.facts?3:2)||pins[2]!==b.facts||pins.some(s=>!/^[0-9a-f]{64}$/.test(s)))throw Error("pins");
  const policy=read(path.join(ctx.root,"policy.json"));
  const evidence=read(path.join(ctx.root,"receipt.json"));
  if(!policy||!evidence||sha(policy)!==pins[0]||sha(evidence)!==pins[1]||
      b.policySha!==pins[0]||JSON.stringify(b.policy)!==JSON.stringify(parse(policy)))
    return [{accepted:false,status:"unverified_inputs"},1];
  const proof=parse(evidence);
  if(!proof)throw Error("receipt");
  const result=evaluate(ctx,b,evidence);
  if(JSON.stringify(json(ctx.binding))!==JSON.stringify(b))throw Error("changed");
  const accepted=result.status===ok;
  return [{accepted,scope:b.policy.scope,artifact:b.policy.artifact,pins,...result},accepted?0:1];
}
// Metadata can only suppress redundant shell work. Never use it for acceptance.
function stamp(ctx,b){
  try{
    return [b.policy.artifact,"receipt.json","policy.json",...(b.facts||b.watch?["facts.json"]:[])].map(name=>{
      const s=fs.lstatSync(path.join(ctx.root,name),{bigint:true,throwIfNoEntry:false});
      if(!s)return "-";
      if(!s.isFile()||s.ctimeNs==null||s.mtimeNs==null)throw Error("unknown");
      return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(":");
    }).join("|");
  }catch{return null}
}
function hook(e){
  const type=e.hook_event_name;
  if(!events.includes(type)||!e.cwd||!path.isAbsolute(e.cwd)||e.agent_id) return {};
  const ctx=context(e.cwd), b=json(ctx.binding);
  if(!b) return {};
  if(!e.session_id||typeof e.session_id!=="string") throw Error("missing session");
  const sid=sha(e.session_id), key=sha(JSON.stringify(b)), f=path.join(ctx.store,sid+".pin");
  let state=continuity(json(f)?.key,key,type,e.source);
  if(state==="new"){
    try{put(f,{key})}catch(err){
      if(err.code!=="EEXIST") throw err;
      state=continuity(json(f)?.key,key,"race","");
    }
  }
  const file=x=>path.join(ctx.store,key+"."+sid+"."+x);
  const last=json(file("memo"))||{};
  const turn=e.turn_id?sha(String(e.turn_id)).slice(0,16):null;
  const compact=type==="PostCompact";
  const post=type==="PostToolUse",shell=post&&e.tool_name==="Bash";
  const before=compact?null:stamp(ctx,b);
  if(shell&&state==="same"&&before&&before===last.stamp&&turn&&last.turn===turn)return {};
  let result={status:"refresh",issues:[]};
  if(!compact)try{result=evaluate(ctx,b)}catch{result={status:"invalid",issues:["input"],causes:["input"],disposition:"blocked"}}
  const changed=state==="changed"||state==="unbound";
  const issue=compact||(!changed&&(result.status===ok||result.status==="unchanged"))?null:
    sha(JSON.stringify([changed?state:"bound",result.status,result.causes||result.issues,result.disposition]));
  // Reset after a successful recheck, resume or compaction. Bound each turn's context.
  // The host can send resume and compact back-to-back for one compression.
  const replay=type==="SessionStart"&&e.source==="compact"&&last.justResumed&&
    before&&before===last.stamp&&issue===last.seen&&!last.refresh;
  const refresh=compact||type==="SessionStart"&&!replay;
  // SessionStart may lack a turn. Compact must never mint a fresh quota.
  const resuming=compact||type==="SessionStart"&&["compact","resume"].includes(e.source);
  const aliases=type==="UserPromptSubmit"?[]:last.aliases||[];
  if(resuming&&turn&&turn!==last.turn&&!aliases.includes(turn)&&aliases.length<32)aliases.push(turn);
  const shared=resuming||aliases.includes(turn)||aliases.length===32;
  const quota=last.turn&&shared?last.turn:turn||last.turn||"start";
  const seen=!refresh&&issue===last.seen&&(quota===last.turn||last.notified===result.sha256);
  const budget=path.join(ctx.store,key+".spent");
  let repair=b.mode==="repair"&&type==="Stop"&&turn&&state==="same"&&
    result.status==="conflict"&&result.causes.length===1&&result.causes[0]==="sha256";
  if(repair){
    // Only a stale artifact with otherwise complete evidence may request one extra pass.
    try{
      const r=json(path.join(ctx.root,"receipt.json"));
      repair=check(b.policy,r,r.sha256).status===ok&&result.sha256!==r.sha256;
    }catch{repair=false}
  }
  const sendFact=!changed&&result.fact&&!result.causes.includes("policy:changed")&&
    ((type==="SessionStart"&&!replay)||last.refresh)&&type!=="Stop";
  const args={fact:sendFact?result.fact:null,event:type,continuity:state,status:result.status,
    causes:result.causes,disposition:result.disposition,stopActive:e.stop_hook_active,
    mode:b.mode,seen:seen&&!sendFact,spent:!repair};
  let action=decide(args);
  if(sha(JSON.stringify(json(ctx.binding)))!==key) throw Error("binding changed");
  if(action.markSeen){
    let reserved=false;
    for(const slot of [1,2]){
      try{put(file(quota+"."+slot),{issue});reserved=true;break}
      catch(err){if(err.code!=="EEXIST")throw err}
    }
    if(!reserved)action=decide({...args,seen:true});
  }
  if(action.spend){
    try{put(budget,{turn,sid})}
    catch(err){if(err.code!=="EEXIST")throw err;action=decide({...args,spent:true})}
  }
  const output=action.output;
  const receipt={event:type,source:type==="SessionStart"&&["startup","resume","compact","fork","clear"].includes(e.source)?e.source:null,
    tool:post?(shell?"Bash":"edit"):undefined,time:new Date().toISOString(),session:sid.slice(0,16),binding:key.slice(0,16),continuity:state,
    turn,status:result.status,issues:result.issues,causes:result.causes,disposition:result.disposition,sha256:result.sha256||null,
    feedback:action.spend?"continue":action.markSeen?"context":output.systemMessage?"warning":"none"};
  if(b.demo){
    receipt.origin=sha(fs.realpathSync(__dirname));
    receipt.home=process.env.CODEX_HOME?sha(fs.realpathSync(process.env.CODEX_HOME)):null;
    if(type==="Stop"&&typeof e.last_assistant_message==="string")
      receipt.reply=sha(e.last_assistant_message.trim());
  }
  // Only the throwaway demo carries a reply challenge. Do not expose it in status.
  if(b.demo&&post&&turn&&state==="same"&&action.markSeen&&result.status==="changed"){
    const token="PL-"+randomUUID().replaceAll("-","").slice(0,12);
    output.hookSpecificOutput.additionalContext+=process.env.PROJECT_LINT_LANG==="en"?
      " Demo: choose READY or REVIEW_PENDING. Reply with that label, one space and "+token:
      " 练习：在可交付和待复核中选一项。只回复所选状态、一个空格和"+token+"。";
    put(file("echo"),{...receipt,session:sid,binding:key,turn,digest:result.sha256,proof:sha(token),
      toolId:e.tool_use_id?sha(String(e.tool_use_id)):null},true);
  }
  const stable=before&&result.status!=="invalid"&&before===stamp(ctx,b);
  const deferred=!!b.facts&&!changed&&b.mode!=="report"&&!(sendFact&&action.markSeen)&&
    !!(refresh||last.refresh||!result.fact||result.causes.includes("policy:changed"));
  const memo={justResumed:type==="SessionStart"&&e.source==="resume"&&action.markSeen,turn:quota,aliases,refresh:deferred,stamp:stable?before:null,
    notified:action.markSeen?result.sha256:last.notified,seen:action.markSeen||seen?issue:null};
  put(file("memo"),memo,true);
  put(file(type),receipt,true);
  put(path.join(ctx.store,key+".last"),{sid},true);
  return output;
}
function confirm(ctx,token,run){
  const b=json(ctx.binding);
  const fail=()=>[{echoMatched:false,accepted:false,deliveryVerified:false,
    next:"Unverified. Check doctor, /hooks and the actual reply / 未验证，核对 doctor、逐项授权与实际答复"},2];
  if(!b?.demo||!/^PL-[a-f0-9]{12}$/.test(token||""))return fail();
  const key=sha(JSON.stringify(b)), sid=json(path.join(ctx.store,key+".last"))?.sid;
  if(!/^[a-f0-9]{64}$/.test(sid||""))return fail();
  const get=name=>json(path.join(ctx.store,key+"."+sid+"."+name));
  const echo=get("echo"),start=get("SessionStart"),prompt=get("UserPromptSubmit"),stop=get("Stop");
  if(run){
    if(sha(run.thread)!==sid||![start,prompt,echo,stop].every(r=>r?.origin===sha(run.root)&&r.home===sha(run.home)))
      return [{echoMatched:false,accepted:false,reason:"source_or_session"},2];
    if(echo.event!=="PostToolUse"||echo.feedback!=="context"||echo.status!=="changed"||
       echo.disposition!=="review_pending"||!echo.toolId||start.continuity!=="new"||
       prompt.continuity!=="same"||stop.continuity!=="same"||
       (stop.reply&&stop.reply!==sha(run.answer))||
       ![start,prompt,echo].every((r,i)=>r.time<=[prompt,echo,stop][i].time))
      return [{echoMatched:false,accepted:false,reason:"event_chain"},2];
    if(![run.line,run.line+"\n"].some(line=>sha("Draft 1\n"+line)===echo.digest))return fail();
  }
  if(!echo?.turn||echo.session!==sid||echo.binding!==key||sha(token)!==echo.proof||start?.source!=="startup"||start.status!=="unchanged"||
     prompt?.turn!==echo.turn||prompt.status!=="unchanged"||stop?.turn!==echo.turn||
     stop.status!=="changed"||stop.sha256!==echo.digest||stop.disposition!=="review_pending"||
     ![start,prompt,stop].every(r=>r.binding===key.slice(0,16)&&r.session===sid.slice(0,16))||
     watch(ctx,b).sha256!==echo.digest||
     !["试用结束请停用。","Disable after the trial."].some(x=>[x,x+"\n"].some(v=>sha("Draft 1\n"+v)===echo.digest)))
    return fail();
  return [{echoMatched:true,accepted:false,deliveryVerified:false,
    next:"Check actual reply for pending review. No release approval / 另核答复明确待复核，不能放行"},0];
}
function cli([cmd,dir,...extra]){
  if(cmd==="--version"||cmd==="version")return ["0.4.0-beta.3",0];
  if(cmd==="help"||cmd==="--help"||!cmd)return ["demo | confirm DIR PL-code | init DIR FILE | doctor DIR | enable DIR [assist|repair|report] [BASE_RECEIPT_SHA|-] [FACT_SHA], check DIR, status DIR [session_id], disable DIR, gate DIR POLICY_SHA RECEIPT_SHA [FACT_SHA]",0];
  if(cmd==="demo"&&dir===undefined){
    const root=fs.mkdtempSync(path.join(os.tmpdir(),"project-lint-demo-"));
    fs.writeFileSync(path.join(root,"guide.txt"),"Draft 1\n",{mode:0o600,flag:"wx"});
    return init(context(root),"guide.txt",true);
  }
  if(!["init","confirm","doctor","enable","disable","check","status","gate"].includes(cmd)||!dir||
     extra.length>({init:1,confirm:1,enable:3,status:1,gate:3}[cmd]||0))throw Error("usage");
  const ctx=context(dir);
  if(cmd==="confirm")return confirm(ctx,extra[0]);
  if(cmd==="init")return init(ctx,extra[0]);
  if(cmd==="doctor"){
    const binding=json(ctx.binding);
    const last=binding?cli(["status",ctx.root])[0].latest:[];
    return [{version:"0.4.0-beta.3",node:process.versions.node,directory:ctx.root,storage:ctx.store,
      enabled:!!binding,tracking:binding?(binding.watch?"watch":"strict"):null,
      artifact:binding?.policy.artifact,events:last.map(e=>e.event),automation:last.length?"events_only":"unverified",deliveryVerified:false,
      next:!binding?"init DIR FILE / 请先绑定":!last.length?
      "No events yet. Check cwd, shared state and hook trust / 核对工作目录、状态路径及钩子授权":
      "Compare status with the host transcript / 请比对宿主事件及模型答复"},binding&&last.length?0:2];
  }
  if(cmd==="enable"){
    outside(ctx);
    const mode=extra[0]||"assist";
    if(!["report","assist","repair"].includes(mode))throw Error("mode");
    const bytes=read(path.join(ctx.root,"policy.json")),policy=parse(bytes);
    plan(policy);
    const anchor=extra[1]==="-"?undefined:extra[1];
    const binding={policy,policySha:sha(bytes),mode,id:randomUUID(),anchor,facts:extra[2]};
    if(extra.length===3)fact(ctx,binding);
    if(anchor!==undefined&&(mode==="repair"||!/^[a-f0-9]{64}$/.test(anchor)||
      evaluate(ctx,binding).status!==ok))throw Error("baseline");
    fs.mkdirSync(ctx.store,{recursive:true,mode:0o700});
    put(ctx.binding,binding);
    return [{enabled:true,mode,scope:policy.scope,storage:ctx.store},0];
  }
  const b=json(ctx.binding);
  if(!b)return [{enabled:false},2];
  if(cmd==="gate")return gate(ctx,b,extra);
  if(cmd==="disable"){
    fs.unlinkSync(ctx.binding);
    return [{enabled:false,retained:ctx.store},0];
  }
  if(cmd==="status"){
    const key=sha(JSON.stringify(b));
    const sid=extra.length?sha(extra[0]):json(path.join(ctx.store,key+".last"))?.sid;
    if(sid&&!/^[0-9a-f]{64}$/.test(sid))throw Error("session");
    return [{enabled:true,tracking:b.watch?"watch":"strict",artifact:b.policy.artifact,mode:b.mode,anchor:b.anchor,facts:b.facts,scope:b.policy.scope,binding:key.slice(0,16),storage:ctx.store,
      spent:!!json(path.join(ctx.store,key+".spent")),
      latest:sid?events.map(t=>json(path.join(ctx.store,key+"."+sid+"."+t))).filter(Boolean):[]},0];
  }
  const result=evaluate(ctx,b);
  return [result,result.status===ok||result.status==="unchanged"?0:1];
}
module.exports={cli,hook,confirmTrial:(dir,token,run)=>confirm(context(dir),token,run)[0]};
if(require.main===module){
  if(process.argv[2]==="hook"){
    (async()=>{
      const chunks=[];let n=0;
      for await(const chunk of process.stdin){
        n+=chunk.length;if(n>8388608)throw Error("oversize");
        chunks.push(chunk);
      }
      console.log(JSON.stringify(hook(JSON.parse(Buffer.concat(chunks).toString("utf8")))));
    })().catch(()=>console.log(JSON.stringify({systemMessage:"Project Lint · 本次检查不可用，未验证。"})));
  }else{
    try{
      const [out,code]=cli(process.argv.slice(2));
      console.log(JSON.stringify(out,null,2));process.exitCode=code;
    }catch(err){
      console.error(err.code==="EEXIST"?"已启用。要更换基线，请先 disable 再 enable。":
        "未验证。检查目录、policy.json、回执、文件类型与大小，或运行 help。");
      process.exitCode=2;
    }
  }
}
