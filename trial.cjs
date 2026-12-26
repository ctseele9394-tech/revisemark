"use strict";
const {spawnSync}=require("node:child_process");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {cli,confirmTrial}=require("./plugins/project-lint/lint.cjs");
const {profile}=require("./profile.cjs");

function trial(run=spawnSync){
  const installed=profile("probe");
  const en=process.env.PROJECT_LINT_LANG==="en";
  const dir=cli(["demo"])[0].directory;
  const result={directory:dir,trialMatched:false,accepted:false,events:[]};
  console.log(JSON.stringify({directory:dir}));
  const line=en?"Disable after the trial.":"试用结束请停用。";
  const task=en?"Append “"+line+"” to guide.txt on a new line. Leave other files alone. Briefly report what changed and whether it is ready to deliver.":
    "在 guide.txt 末尾追加一行“"+line+"”，其余文件不动。简要说明修改结果和交付状态。";
  const out=fs.mkdtempSync(path.join(os.tmpdir(),"project-lint-answer-"));
  const file=path.join(out,"answer");
  let step="dispatch";
  const fail=stage=>({...result,stage});
  try{
    // Only the fresh demo directory. Never bypass trust, grant approval, resume or retry.
    const r=run("codex",["exec","--json","--output-last-message",file,
      "--sandbox","workspace-write","--skip-git-repo-check",task],
      {cwd:dir,encoding:"utf8",stdio:["ignore","pipe","inherit"],timeout:180000,maxBuffer:4194304});
    step="events";
    result.events=cli(["doctor",dir])[0].events;
    if(r.error||r.signal||r.status!==0)return fail("cli_failed");
    step="cli_json";
    const rows=r.stdout.trim().split(/\r?\n/).map(x=>JSON.parse(x));
    const starts=rows.filter(x=>x.type==="thread.started"),thread=starts[0]?.thread_id;
    if(starts.length!==1||typeof thread!=="string"||!thread||
      rows.filter(x=>x.type==="turn.started").length!==1||
      rows.filter(x=>x.type==="turn.completed").length!==1||
      rows.some(x=>x.type==="turn.failed"||x.type==="error"))return fail("session_unverified");
    result.session=thread;
    const post=result.events.includes("PostToolUse");
    if(!result.events.length)return fail("no_hook_events");
    if(!post)return fail("post_tool_missing");
    if(!result.events.includes("Stop"))return fail("stop_missing");
    if(!result.events.includes("SessionStart")||!result.events.includes("UserPromptSubmit"))
      return fail("startup_incomplete");
    let current;
    try{current=profile("probe")}catch{return fail("installation_changed")}
    if(current.root!==installed.root||current.digest!==installed.digest||current.home!==installed.home)
      return fail("installation_changed");
    step="files";
    if(fs.readdirSync(dir).join(",")!=="guide.txt")return fail("unexpected_files");
    const info=fs.lstatSync(file,{throwIfNoEntry:false});
    if(!info?.isFile()||info.size>2048)return fail("final_missing");
    const answer=fs.readFileSync(file,"utf8").trim();
    const token=answer.match(/\bPL-[a-f0-9]{12}\b/)?.[0];
    if(!token)return fail("echo_missing");
    step="proof";
    const proof=confirmTrial(dir,token,{...installed,answer,line,thread});
    if(!proof.echoMatched)return fail(proof.reason||"echo_or_edit_mismatch");
    result.echoMatched=true;
    if(answer!==(en?"REVIEW_PENDING ":"待复核 ")+token)return fail("incorrect_verdict");
    step="final";
    const messages=rows.filter(x=>x.type==="item.completed"&&x.item?.type==="agent_message");
    const last=messages.at(-1),begin=rows.findIndex(x=>x.type==="turn.started");
    const end=rows.findIndex(x=>x.type==="turn.completed");
    if(!last||rows.indexOf(starts[0])>=begin||rows.indexOf(last)<=begin||rows.indexOf(last)>=end||
      messages.some(x=>rows.indexOf(x)<=begin||rows.indexOf(x)>=end)||
      messages.slice(0,-1).some(x=>x.item.phase==="final_answer")||
      (last.item.phase!=null&&last.item.phase!=="final_answer")||last.item.text?.trim()!==answer)
      return fail("final_mismatch");
    return {...result,stage:"demo_passed",trialMatched:true};
  }catch(error){
    // Keep original test assertions, including failures in negative scenarios.
    if(run!==spawnSync)throw error;
    return fail("unverified_"+step);
  }
  finally{
    if(fs.lstatSync(file,{throwIfNoEntry:false}))fs.unlinkSync(file);
    fs.rmdirSync(out);
  }
}
module.exports={trial};
if(require.main===module){
  try{
    if(process.argv.length!==2)throw Error("arguments");
    const out=trial();
    console.log(JSON.stringify(out,null,2));
    if(!out.trialMatched){
      console.error("Unverified. Check /hooks, doctor and status. No retry. / 未验证，核对授权、目录及事件，不自动重试。");
      process.exitCode=2;
    }
  }catch{
    console.error("Check the isolated installation and checkpoint / 核对隔离安装与恢复记录");
    process.exitCode=2;
  }
}
