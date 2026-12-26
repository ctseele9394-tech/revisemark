"use strict";
// Offline, single-writer maintenance only. No hook invokes this file.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {createHash,randomUUID}=require("node:crypto");
const sha=x=>createHash("sha256").update(x).digest("hex");
const check=ok=>{if(!ok)throw Error("Profile or config mismatch")};
function cleanBase(s){
  check(!/project-lint|\\[ux]|"""|'''|\uFEFF|\0|\r(?!\n)/i.test(s));
  return s;
}
function trusts(lines,strict){
  const seen=new Map();
  let key;
  for(const s of lines){
    if(/^[ \t]*$/.test(s))continue;
    const h=/^\[hooks\.state\."project-lint@project-lint-preview:hooks\/hooks\.json:(post_tool_use|post_compact|session_start|user_prompt_submit|stop):0:0"\]$/.exec(s);
    if(h){
      key=h[1];check(!seen.has(key));seen.set(key,{});continue;
    }
    if(!strict&&s.startsWith("["))key=null;
    if(!strict&&!key)continue;
    const k=/^(trusted_hash|trusted_content_hash)[ \t]*=[ \t]*"([A-Za-z0-9_+.\/=:~-]{1,256})"$/.exec(s);
    const item=seen.get(key);
    check(item&&k&&!item[k[1]]);item[k[1]]=k[2];
  }
  const hashes=[],pairs=[];let contents=0;
  for(const [name,item] of seen){
    check(item.trusted_hash);
    if(item.trusted_content_hash)contents++;
    pairs.push(sha(JSON.stringify([name,item.trusted_hash,item.trusted_content_hash])));
    hashes.push(sha(name+":cmd:"+item.trusted_hash));
    if(item.trusted_content_hash)hashes.push(sha(name+":body:"+item.trusted_content_hash));
  }
  return {pairs,hashes:hashes.sort(),commands:seen.size,contents};
}
function recover(current,{size,hash,record}){
  check(Number.isSafeInteger(size)&&size>=0&&size<=current.length+2);
  for(const end of ["","\n","\r\n"]){
    const n=size-end.length;
    if(n<0||n>current.length)continue;
    const original=current.slice(0,n)+end;
    if(sha(original)!==hash)continue;
    cleanBase(original);
    if(current===original)return original;
    const tail=current.slice(n);
    check(!n||current[n-1]==="\n"||/^\r?\n/.test(tail));
    const lines=tail.split(/\r?\n/).filter(s=>!/^[ \t]*$/.test(s));
    if(lines[0]==="[hooks.state]"){
      check(!/^\s*\[\s*hooks\s*\.\s*state\s*\]/m.test(original));
      lines.shift();
    }
    const t=trusts(lines,true);
    check(t.commands&&record&&t.pairs.every(x=>record.includes(x)));
    return original;
  }
  throw Error("Unexpected config change");
}
// Enforce the original recovery contract first. A new, complete [tui]
// table may be retained, never interpreted as authority to delete anything.
function cleanup(s,base){
  try{return recover(s,base)}catch(first){
    if(!base.installed||base.uncertain)throw first;
    const headers=[...s.matchAll(/^\[tui\][ \t]*\r?$/gm)];
    check(headers.length===1);
    const at=headers[0].index, left=s.slice(0,at);
    check(!/^\s*(?:\[\s*["']?tui\b|["']?tui["']?\s*[.=])/m.test(left));
    const rest=s.slice(at),next=rest.slice(1).search(/^[ \t]*\[/m);
    const block=next<0?rest:rest.slice(0,next+1);
    const right=rest.slice(block.length);
    check(block.length<=16384);
    cleanBase(block);
    const keys=new Set();
    for(const line of block.split(/\r?\n/).slice(1)){
      if(/^[ \t]*$/.test(line))continue;
      const m=/^[ \t]*([a-zA-Z0-9_-]+)[ \t]*=[ \t]*(?:true|false|-?(?:0|[1-9][0-9]*)|"[^"\\\x00-\x1f]*")[ \t]*$/.exec(line);
      check(m&&!keys.has(m[1]));keys.add(m[1]);
    }
    check(keys.size>0);
    // Remove only the added table in memory. Prove the rest against the
    // original digest and the recorded grant pairs. No general TOML rewrite.
    for(const pad of ["","\n","\r\n","\n\n","\r\n\r\n"]){
      if(!left.endsWith(pad))continue;
      const pos=left.length-pad.length, stripped=left.slice(0,pos)+right;
      let original;
      try{original=recover(stripped,base)}catch{continue}
      check(!/^[ \t]*(?:\[\s*["']?tui\b|["']?tui["']?\s*[.=])/m.test(original));
      const offset=Math.min(pos,original.length);
      if(pos>original.length&&right.trim())continue;
      const keep=pad+block;
      const before=original.slice(0,offset);
      if(before&&!before.endsWith("\n")&&!/^\r?\n/.test(keep))continue;
      if(offset<original.length&&!keep.endsWith("\n"))continue;
      const target=before+keep+original.slice(offset);
      cleanBase(target);
      if(stripped===original)check(target===s);
      return target;
    }
    throw first;
  }
}
function read(file){
  const info=fs.lstatSync(file);
  check(info.isFile()&&info.nlink===1&&info.uid===process.getuid()&&info.size<=1048576);
  const b=fs.readFileSync(file),s=b.toString("utf8");
  check(sha(b)===sha(s));
  return s;
}
function installation(root,home){
  check(path.isAbsolute(root)&&!root.split("/").includes(".."));
  root=path.resolve(root);
  const alias=path.resolve(process.env.CODEX_HOME);
  if(root.startsWith(alias+"/"))root=home+root.slice(alias.length);
  const prefix="plugins/project-lint/",src=fs.realpathSync(path.join(__dirname,prefix));
  check(root.startsWith(home+"/")&&root!==src&&!root.startsWith(src+"/")&&!src.startsWith(root+"/"));
  let dir=home;
  for(const name of root.slice(home.length+1).split("/")){
    dir=path.join(dir,name);
    check(fs.lstatSync(dir).isDirectory());
  }
  const files=new Map();
  for(const line of fs.readFileSync(path.join(__dirname,"SHA256SUMS"),"utf8").split("\n")){
    if(!line.slice(66).startsWith(prefix))continue;
    const rel=line.slice(66+prefix.length);
    check(/^[a-f0-9]{64}  /.test(line)&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(rel)&&
      !rel.split("/").some(x=>x==="."||x==="..")&&!files.has(rel));
    files.set(rel,line.slice(0,64));
  }
  const names=[...files.keys()].sort();
  check(names.length===8&&files.has("plugin.json")&&files.has("lint.cjs")&&files.has("hooks/hooks.json"));
  function verify(base){
    const expected=new Set(names.filter(x=>x.startsWith(base)).map(x=>x.slice(base.length).split("/")[0]));
    const entries=fs.readdirSync(path.join(root,base));
    check(entries.length===expected.size&&entries.every(x=>expected.has(x)));
    for(const name of entries){
      const rel=base+name,p=path.join(root,rel),s=fs.lstatSync(p);
      if(files.has(rel))check(s.isFile()&&s.nlink===1&&s.size<=1048576&&sha(fs.readFileSync(p))===files.get(rel));
      else{check(s.isDirectory());verify(rel+"/")}
    }
  }
  verify("");
  return {root,digest:sha(names.map(x=>files.get(x)+"  "+x+"\n").join(""))};
}
function profile(cmd,pin){
  const env=process.env.CODEX_HOME;
  check(env&&path.isAbsolute(env));
  const dir=fs.realpathSync(env),daily=path.join(os.homedir(),".codex");
  check(dir!=="/"&&dir!==fs.realpathSync(os.homedir())&&dir!==daily&&
    (!fs.existsSync(daily)||dir!==fs.realpathSync(daily)));
  const config=path.join(dir,"config.toml"),mark=path.join(dir,".project-lint-pb3.json");
  const s=read(config),hash=sha(s);
  const write=(f,x)=>fs.writeFileSync(f,x,{mode:0o600,flag:"wx",flush:true});
  const mode=fs.lstatSync(config).mode&0o7777;
  const replace=(file,value,permissions)=>{
    const tmp=file+"."+randomUUID();
    const fd=fs.openSync(tmp,"wx",0o600);
    let renamed=false;
    try{
      try{fs.writeFileSync(fd,value);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
      check(read(tmp)===value);
      fs.chmodSync(tmp,permissions);
      check(read(mark)===raw&&read(config)===s);
      fs.renameSync(tmp,file);renamed=true;
    }finally{if(!renamed)fs.unlinkSync(tmp)}
  };
  if(cmd==="prepare"){
    check([0o600,0o640,0o644].includes(mode));
    check(!fs.existsSync(path.join(dir,".project-lint-pb2.json")));
    cleanBase(s);
    write(mark,JSON.stringify({dir,size:s.length,hash,mode,src:fs.realpathSync(__dirname)}));
    return {dir,baseline:hash};
  }
  const raw=read(mark),base=JSON.parse(raw);
  check([0o600,0o640,0o644].includes(base.mode)&&dir===base.dir&&/^[a-f0-9]{64}$/.test(base.hash));
  check(base.src===fs.realpathSync(__dirname));
  if(cmd==="probe"||cmd==="inspect"){
    // Stop on explicit contradictions. Missing/unfamiliar fields do not grant trust.
    const section=h=>s.split(/\r?\n(?=\s*\[)/).find(x=>x.trimStart().startsWith(h))||"";
    const plugin=section('[plugins."project-lint@project-lint-preview"]');
    const market=section("[marketplaces.project-lint-preview]");
    check(!/^\s*enabled\s*=\s*false\b/m.test(plugin));
    const src=/^\s*source\s*=\s*("(?:[^"\\]|\\.)*")\s*$/m.exec(market);
    if(src)check(fs.realpathSync(JSON.parse(src[1]))===base.src);
  }
  if(cmd==="probe"){
    const current=installation(base.installed.root,dir);
    check(current.digest===base.installed.digest);
    return {...current,home:dir};
  }
  if(cmd==="inspect"){
    const installed=installation(pin,dir);
    check(!base.installed||(base.installed.root===installed.root&&base.installed.digest===installed.digest));
    // Config layouts are used solely for conservative uninstall bookkeeping.
    let t;
    try{
      const lines=s.split(/\r?\n/);
      function entry(header,line){
        const i=lines.indexOf(header);
        check(i>=0&&i===lines.lastIndexOf(header));
        const end=lines.findIndex((v,j)=>j>i&&/^\s*\[/.test(v));
        check(lines.slice(i+1,end<0?undefined:end).includes(line));
      }
      entry("[marketplaces.project-lint-preview]",'source_type = "local"');
      entry("[marketplaces.project-lint-preview]","source = "+JSON.stringify(fs.realpathSync(__dirname)));
      entry('[plugins."project-lint@project-lint-preview"]',"enabled = true");
      t=trusts(s.split(/\r?\n/),false);
      check(!/"""|'''/.test(s)&&t.commands>0);
    }catch{t=null}
    // Never reassign changed grants. Unknown ownership disables automatic config edits.
    const uncertain=base.uncertain||!!(base.pins&&!base.pins.every(x=>t?.hashes.includes(x)));
    if(uncertain)t=null;
    const saved=uncertain?{uncertain:true,record:[]}:t?{record:t.pairs,pins:t.hashes}:{};
    replace(mark,JSON.stringify({...base,...saved,installed}),0o600);
    return {installationMatched:true,...installed,cleanup:t?"recorded":"manual_if_changed",
      trust:"Check /hooks in this profile / 在此隔离配置中核对 /hooks",deliveryVerified:false};
  }
  check(cmd==="plan"||cmd==="restore");
  const target=cleanup(s,base),digest=sha(target),exact=digest===base.hash;
  check(mode===base.mode||mode===0o600);
  const permissions=exact?base.mode:mode;
  const confirm=sha(JSON.stringify([hash,sha(raw),mode,digest,permissions]));
  const result={dir,removeTrustBlocks:s!==target,expected:base.hash,
    configBefore:hash,target:digest,uiPreserved:!exact};
  if(cmd==="plan")return {...result,confirm};
  check(pin===confirm);
  if(s!==target||mode!==permissions)replace(config,target,permissions);
  check((fs.lstatSync(config).mode&0o7777)===permissions&&sha(read(config))===digest&&read(mark)===raw);
  fs.unlinkSync(mark);
  return {...result,configCleanupVerified:true,configBytesRestored:exact,sha256:digest};
}
module.exports={profile};
if(require.main===module){
  try{
    const [cmd,pin,...extra]=process.argv.slice(2);
    check(!extra.length&&["prepare","inspect","plan","restore"].includes(cmd)&&(["inspect","restore"].includes(cmd)===!!pin));
    const out=profile(cmd,pin);
    console.log(JSON.stringify(out,null,2));
  }catch{
    console.error("Unverified. Check isolated CODEX_HOME, checkpoint, changes and /hooks. Do not reset config. / 未验证，核对隔离目录、基线、差异与逐项授权，勿覆盖配置。");
    process.exitCode=2;
  }
}
