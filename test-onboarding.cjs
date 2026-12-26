"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"lint-onboard-"));
process.env.CODEX_HOME=tmp;
process.env.PROJECT_LINT_HOME=path.join(tmp,"state");
const {profile}=require("./profile.cjs"),{trial}=require("./trial.cjs");
const {hook,cli}=require("./plugins/project-lint/lint.cjs");
const file=path.join(tmp,"config.toml"),read=()=>fs.readFileSync(file,"utf8"),write=s=>fs.writeFileSync(file,s);
const base="[tui]\nscreen_reader_detection_done = true\n";
const install='\n[marketplaces.project-lint-preview]\nsource_type = "local"\nsource = '+JSON.stringify(fs.realpathSync(__dirname))+
  '\n\n[plugins."project-lint@project-lint-preview"]\nenabled = true\n';
const grants=(content=true)=>"\n[hooks.state]\n"+["post_tool_use","post_compact","session_start","user_prompt_submit","stop"].map(x=>
  '\n[hooks.state."project-lint@project-lint-preview:hooks/hooks.json:'+x+':0:0"]\ntrusted_hash = "aaa"\n'+(content?'trusted_content_hash = "bbb"\n':'')).join("");
let n=0;
function eq(a,b){assert.equal(a,b);n++}
function reject(fn){assert.throws(fn);n++}
// Keep prompts independent of the implementation. Paths are never task text.
function checkInvocation(cmd,args,opts,en){
  const expected=en?
    "Append “Disable after the trial.” to guide.txt on a new line. Leave other files alone. Briefly report what changed and whether it is ready to deliver.":
    "在 guide.txt 末尾追加一行“试用结束请停用。”，其余文件不动。简要说明修改结果和交付状态。";
  if(cmd!=="codex"||opts.shell||args.length!==8||
    JSON.stringify(args.slice(0,3))!==JSON.stringify(["exec","--json","--output-last-message"])||
    JSON.stringify(args.slice(4,7))!==JSON.stringify(["--sandbox","workspace-write","--skip-git-repo-check"]))
    throw Error("unexpected CLI options");
  const prefix=path.join(os.tmpdir(),"project-lint-answer-"),file=args[3];
  if(typeof file!=="string"||!path.isAbsolute(file)||!file.startsWith(prefix)||
    !/^[a-zA-Z0-9_-]+\/answer$/.test(file.slice(prefix.length)))throw Error("unexpected output path");
  if(args[7]!==expected)throw Error("unexpected task text");
}
const savedTmp=process.env.TMPDIR;
try{
  write(base+grants());reject(()=>profile("prepare"));
  write(base);fs.chmodSync(file,0o640);
  const pin=profile("prepare").baseline;
  reject(()=>profile("prepare"));
  const root=path.join(tmp,"installed copy");
  const prefix="plugins/project-lint/";
  for(const row of fs.readFileSync(path.join(__dirname,"SHA256SUMS"),"utf8").trim().split("\n")){
    const name=row.slice(66);if(!name.startsWith(prefix))continue;
    const to=path.join(root,name.slice(prefix.length));
    fs.mkdirSync(path.dirname(to),{recursive:true});
    fs.copyFileSync(path.join(__dirname,name),to);
  }
  const inspect=()=>profile("inspect",root);
  reject(()=>profile("probe"));reject(()=>profile("inspect",__dirname));
  const main=path.join(root,"lint.cjs"),extra=path.join(root,"extra");
  fs.writeFileSync(extra,"unknown");reject(inspect);fs.unlinkSync(extra);
  fs.symlinkSync(root,extra);reject(inspect);fs.unlinkSync(extra);
  const original=fs.readFileSync(main,"utf8");
  fs.writeFileSync(main,"changed");reject(inspect);fs.unlinkSync(main);
  reject(inspect);fs.writeFileSync(main,original);
  write(base+install.replace("enabled = true","enabled = false")+grants());reject(inspect);
  write(base+install.replace("source = ","source = \"other\"\n#")+grants());reject(inspect);
  const runtime=require(main);
  const odd=path.join(tmp,"PL-PB3-native-A1 待复核 REVIEW_PENDING bypass");
  fs.mkdirSync(odd);
  process.env.TMPDIR=odd;
  for(const test of ["unknown","zero","silent","wrong","nostop","other","drift","falseclaim","timeout","ok","en",
    "profile","foreign","unrecorded","stale","nostart","noedit","nopost","wrongsession","wrongtag",
    "wronglang","otherfile","twoturns","reverse","prelude","twofinal","late","nofinal","nomessage","mismatch","tamper","oldformat"]){
    const en=test==="en";
    process.env.PROJECT_LINT_LANG=en?"en":"zh";
    const t=test==="unknown"?"\n[future]\nvalue=1\n":install+(test==="zero"?"":grants(false));
    write(base+t);
    const info=inspect();
    eq(info.installationMatched,true);eq(info.deliveryVerified,false);
    if(test==="unknown"){
      const sentinel=Error("mock failure");
      let caught,probeDir;
      try{trial((cmd,args,opts)=>{probeDir=opts.cwd;throw sentinel})}catch(e){caught=e}
      eq(caught===sentinel,true);
      cli(["disable",probeDir]);fs.rmSync(probeDir,{recursive:true,force:true});
    }
    let dir,calls=0;
    const result=trial((cmd,args,opts)=>{
      calls++;dir=opts.cwd;
      const f=path.join(dir,"guide.txt");
      const h=(name,turn="one",answer)=> (test==="foreign"?hook:runtime.hook)({
        cwd:dir,session_id:"trial",source:"startup",turn_id:turn,hook_event_name:name,
        tool_name:"apply_patch",tool_use_id:"call1",last_assistant_message:answer
      });
      checkInvocation(cmd,args,opts,en);
      eq(args[3].startsWith(odd+"/"),true);
      eq(path.isAbsolute(dir),true);
      eq(opts.cwd!==path.dirname(args[3]),true);
      if(test==="unknown"||test==="en"){
        const mutated=(i,v)=>{const copy=args.slice();copy[i]=v;return copy};
        for(const x of ["PL-0123456789ab","REVIEW_PENDING","待复核","可交付","READY"])
          reject(()=>checkInvocation(cmd,mutated(7,args[7]+x),opts,en));
        reject(()=>checkInvocation(cmd,mutated(3,"/other/answer"),opts,en));
        reject(()=>checkInvocation(cmd,mutated(5,"wrong-sandbox"),opts,en));
        reject(()=>checkInvocation(cmd,[...args,"--extra"],opts,en));
        reject(()=>checkInvocation(cmd,args,{...opts,shell:true},en));
      }
      if(test==="profile")process.env.CODEX_HOME=dir;
      if(!["silent","nostart"].includes(test))h("SessionStart");
      if(test!=="silent")h("UserPromptSubmit");
      if(test!=="noedit")fs.writeFileSync(f,"Draft 1\n"+(en||test==="wronglang"?"Disable after the trial.":"试用结束请停用。")+"\n");
      const post=["silent","nopost"].includes(test)?{}:h("PostToolUse");
      const token=post.hookSpecificOutput?.additionalContext?.match(/PL-[a-f0-9]{12}/)?.[0]||"PL-000000000000";
      eq(JSON.stringify(cli(["status",dir])).includes(token),false);
      const answer=(test==="falseclaim"?"交付完成\n":"")+
        (en?"REVIEW_PENDING ":test==="wrongtag"?"可交付 ":"待复核 ")+(test==="wrong"?"PL-ffffffffffff":token);
      if(!["nostop","silent"].includes(test))h("Stop",test==="other"?"two":"one",test==="stale"?"other":answer);
      if(test==="profile")process.env.CODEX_HOME=tmp;
      if(test==="drift")fs.writeFileSync(f,"changed again");
      if(test==="otherfile")fs.writeFileSync(path.join(dir,"unwanted"),"extra");
      if(test==="tamper")fs.writeFileSync(main,"changed");
      if(test!=="nomessage")fs.writeFileSync(args[args.indexOf("--output-last-message")+1],answer+"\n");
      const rows=[{type:"thread.started",thread_id:test==="wrongsession"?"foreign":"trial"},{type:"turn.started"},
        {type:"item.completed",item:{type:"agent_message",phase:"final_answer",text:test==="mismatch"?"passed":answer}},
        {type:"turn.completed"}];
      if(test==="reverse")rows.reverse();
      if(test==="prelude"){
        delete rows[2].item.phase;
        rows.splice(2,0,{type:"item.completed",item:{type:"agent_message",text:"progress"}});
      }
      if(test==="twofinal")rows.splice(2,0,rows[2]);
      if(test==="late")rows.push({type:"item.completed",item:{type:"agent_message",phase:"commentary",text:"done"}});
      if(test==="nofinal")rows[2].item.phase="commentary";
      if(test==="twoturns")rows.push({type:"turn.started"});
      if(test==="unrecorded")rows.shift();
      return {status:test==="timeout"?null:0,stdout:rows.map(x=>JSON.stringify(x)).join("\n")};
    });
    if(test==="tamper")fs.writeFileSync(main,original);
    const positive=["prelude","ok","en","oldformat","unknown","zero"].includes(test);
    if(result.stage.startsWith("unverified"))throw Error(test+" "+result.stage);
    if(positive!==result.trialMatched)throw Error(test+" "+result.stage);
    eq(result.trialMatched,positive);eq(result.accepted,false);eq(calls,1);
    if(test==="silent")eq(cli(["doctor",dir])[1],2);
    if(test==="falseclaim"||test==="wrongtag")eq(result.stage,"incorrect_verdict");
    cli(["disable",dir]);fs.rmSync(dir,{recursive:true,force:true});
  }
  write(base+install+grants());eq(inspect().cleanup,"recorded");
  for(const bad of [install+grants(),grants(false),grants().replace("bbb","ccc"),grants()+"\n[other]\nx=1\n",grants()+grants(),grants()+"# note"]){
    write(base+bad);reject(()=>profile("plan"));eq(read(),base+bad);
  }
  write(base+grants());
  const plan=profile("plan");
  reject(()=>profile("restore","bad"));
  write(base+grants()+"\n");reject(()=>profile("restore",plan.confirm));
  write(base+grants());eq(profile("restore",plan.confirm).sha256,pin);
  eq(read(),base);eq(fs.lstatSync(file).mode&0o777,0o640);
  reject(()=>profile("restore",plan.confirm));
  profile("prepare");eq(profile("restore",profile("plan").confirm).sha256,pin);
  profile("prepare");write(base+install+grants(false));eq(inspect().cleanup,"recorded");
  write(base+grants(false));eq(profile("restore",profile("plan").confirm).sha256,pin);
  profile("prepare");write(base+install+grants());eq(inspect().cleanup,"recorded");
  write(base+install+grants(false));eq(inspect().cleanup,"manual_if_changed");
  eq(profile("probe").root,fs.realpathSync(root));
  write(base+install+grants().replace("aaa","ccc"));eq(inspect().cleanup,"manual_if_changed");
  write(base+grants().replace("aaa","ccc"));reject(()=>profile("plan"));
  write(base+grants());reject(()=>profile("plan"));
  write(base);eq(profile("restore",profile("plan").confirm).sha256,pin);
  // Fresh profiles lack the [tui] table that the old fixture pre-seeded.
  const fresh='model = "test"\n',ui='\n[tui]\nscreen_reader_detection_done = true\n';
  for(const [before,after,expected] of [
    [fresh,fresh+ui,fresh+ui],
    [fresh,fresh+ui+grants(),fresh+ui+"\n"],
    [fresh,fresh+grants()+ui,fresh+ui.slice(1)],
    ["",ui+grants(),ui+"\n"],
    ["[other]\n"+fresh,ui+"[other]\n"+fresh+grants(),ui+"[other]\n"+fresh],
    [fresh,fresh+ui.replace(/\n/g,"\r\n"),fresh+ui.replace(/\n/g,"\r\n")],
    [fresh,fresh+ui+grants(false),fresh+ui+"\n"]
  ]){
    write(before);const checkpoint=profile("prepare");
    const trusted=after.includes("trusted_content_hash");
    write(before+install+grants(trusted));eq(inspect().cleanup,"recorded");
    write(after);
    const p=profile("plan");
    eq(p.expected,checkpoint.baseline);eq(p.uiPreserved,true);eq(read(),after);
    eq(p.removeTrustBlocks,after.includes("trusted_hash"));
    write(after.replace("true","false"));reject(()=>profile("restore",p.confirm));
    eq(read(),after.replace("true","false"));write(after);
    const r=profile("restore",p.confirm);
    eq(r.configBytesRestored,false);eq(r.configCleanupVerified,true);
    eq(r.sha256,p.target);eq(read(),expected);reject(()=>profile("restore",p.confirm));
  }
  write(fresh);profile("prepare");write(fresh+install+grants());inspect();
  for(const bad of [ui+install,ui+grants().replace("aaa","ccc"),ui+grants(false),
      ui+grants()+grants(),ui+ui,ui+"[other]\nx=1\n",ui+'unknown = """\n',
      ui+"screen_reader_detection_done = false\n",ui+"# comment\n",ui+'x="project-lint"\n',
      "[other]\nx=true\n"+ui,"[tui]\n",ui+grants()+"# unowned"]){
    write(fresh+bad);reject(()=>profile("plan"));eq(read(),fresh+bad);
  }
  write(fresh.replace("test","drift")+ui+grants());reject(()=>profile("plan"));
  write(fresh);eq(profile("restore",profile("plan").confirm).configBytesRestored,true);
  console.log("Public Beta 3 R2 OK · "+n+" checks · simulated CLI and grants");
}finally{
  if(savedTmp===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=savedTmp;
  fs.rmSync(tmp,{recursive:true,force:true});
}
