"use strict";
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const {spawnSync}=require("node:child_process");
if(Number(process.versions.node.split(".")[0])<22)throw Error("Node.js 22+ required");
const read=name=>fs.readFileSync(path.join(__dirname,name));
const seen=new Set();
for(const line of read("SHA256SUMS").toString("utf8").trim().split("\n")){
  const hash=line.slice(0,64),file=line.slice(66);
  if(!/^[.a-zA-Z0-9_/-]+$/.test(file)||file.includes("..")||file.startsWith("/")||seen.has(file)||
    createHash("sha256").update(read(file)).digest("hex")!==hash)throw Error("Invalid manifest entry: "+file);
  seen.add(file);
}
const scripts=["test.cjs","test-beta2.cjs","test-beta3.cjs","test-public.cjs","test-onboarding.cjs"];
for(const file of ["lint.cjs","trial.cjs","profile.cjs","plugins/project-lint/lint.cjs","plugins/project-lint/hooks/hooks.json",...scripts])
  if(!seen.has(file))throw Error("Missing entry: "+file);
console.log(seen.size+" files matched SHA256SUMS");
for(const file of scripts){
  const r=spawnSync(process.execPath,[path.join(__dirname,file)],{stdio:"inherit",timeout:60000});
  if(r.status!==0)throw Error("Check failed: "+file);
}
console.log("Offline checks passed. Codex delivery still needs a live test. / 离线通过，宿主送达需另验。");
