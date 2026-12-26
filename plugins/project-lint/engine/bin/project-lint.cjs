#!/usr/bin/env node
"use strict";
const core=require("../project-lint.cjs");
const VERSION="0.2.1";
const LIMIT=1048576;
const BOUNDARY="Provided records only. Review confirmations are self-reports; mechanical matches do not verify provenance or independence. Reports grant no execution, merge, or publishing authority.";
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const bad=(code,message)=>Object.assign(Error(message),{cliCode:code});
async function write(stream,text){
  if(stream.write(text)===false)await new Promise(resolve=>stream.once("drain",resolve));
}
const help=()=>[
  "project-lint "+VERSION+" - local, report only",
  "Usage: project-lint <help|demo|check|stdio>",
  "  demo             Show synthetic publishing and software results.",
  "  demo --json      Emit one publishing lint_check request.",
  "  check            Read one JSON object from stdin; emit one JSON report.",
  "                   Accept lint_check arguments or {name,arguments}.",
  "  stdio            Run the unchanged four-tool MCP stream.",
  "Legacy: --demo, --offline, --stdio, --self-test; help: --help or -h.",
  "Try: project-lint demo --json | project-lint check",
  "Check overallStatus for the combined evidence and continuity conclusion.",
  "Valid reports (including conflict/incomplete) exit 0; invalid input exits 2.",
  BOUNDARY
].join("\n")+"\n";
async function checkInput(input){
  input.setEncoding("utf8");
  let text="";
  for await(const chunk of input){
    if(typeof chunk!=="string")throw bad("invalid_input","Expected UTF-8 input.");
    if(text.length+chunk.length>LIMIT)throw bad("input_limit","Input exceeds 1048576 characters.");
    text+=chunk;
  }
  const raw=text.trim();
  if(!raw)throw bad("invalid_json","Expected one JSON object on stdin.");
  let value;
  try{value=JSON.parse(raw)}catch{throw bad("invalid_json","Expected one complete JSON object.");}
  if(!value || typeof value!=="object" || Array.isArray(value))
    throw bad("invalid_input","Expected a JSON object.");
  const envelope=own(value,"name") || own(value,"arguments");
  if(envelope && (Object.keys(value).sort().join(",")!=="arguments,name" || value.name!=="lint_check"))
    throw bad("invalid_input","Expected a lint_check {name,arguments} request.");
  // JSON.parse above only selects the shape. Preserve ALL original text below:
  // the A core rejects duplicate decoded keys, nesting, and schema errors.
  const params=envelope?raw:'{"name":"lint_check","arguments":'+raw+'}';
  const rpc=core.session();
  rpc('{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"local-cli","version":"0.2.1"}}}');
  rpc('{"jsonrpc":"2.0","method":"notifications/initialized"}');
  const response=rpc('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":'+params+'}');
  if(response.error)throw bad("invalid_json","Core JSON validation failed (duplicate keys or nesting).");
  if(response.result.isError)throw bad("invalid_input",response.result.content[0].text);
  return {...JSON.parse(response.result.content[0].text),evidenceBoundary:BOUNDARY};
}
function demo(){
  const examples=core.casesA(), pub=examples.publishing, sw=examples.software;
  const observed=pub.conflict.arguments.evidence.find(e=>e.key==="label").actual;
  const expected=pub.plan.arguments.rules.find(r=>r.key==="label").expected;
  const used=sw.conflict.request.evidence.find(e=>e.key==="budget").actual;
  const limit=sw.conflict.request.rules.find(r=>r.key==="budget").expected;
  return [
    "Synthetic demo - no project is opened",
    "Publishing: edition "+observed+", required "+expected+" -> overallStatus="+pub.conflictResult.overallStatus,
    "Software: used "+used+", cap "+limit+" -> overallStatus="+sw.conflict.result.overallStatus,
    "Software: missing budget observation -> overallStatus="+sw.missing.result.overallStatus,
    "Software: supplied records agree -> overallStatus="+sw.good.result.overallStatus,
    "  selfReported="+sw.good.result.assurance.selfReported+
      ", mechanicallyMatched="+sw.good.result.assurance.mechanicallyMatched+", independentlyVerified=0",
    BOUNDARY,
    "Try: project-lint demo --json | project-lint check"
  ].join("\n")+"\n";
}
async function cli(args,input,output,error){
  try{
    const command=args[0] || "help";
    if(["help","--help","-h"].includes(command) && args.length<=1){
      await write(output,help());return 0;
    }
    if(command==="demo" && (args.length===1 || (args.length===2 && args[1]==="--json"))){
      await write(output,args.length===2?JSON.stringify(core.example().check)+"\n":demo());return 0;
    }
    if(command==="check" && args.length===1){
      await write(output,JSON.stringify(await checkInput(input))+"\n");return 0;
    }
    const mode=command==="stdio"?"--stdio":command;
    if(["--stdio","--offline","--demo","--self-test"].includes(mode) && args.length===1){
      await core.main([mode],input,output);return 0;
    }
    throw bad("usage","Unknown command or extra arguments. Run project-lint help.");
  }catch(e){
    await write(error,JSON.stringify({executionStatus:"failed",reportOnly:true,authorizesExecution:false,
      error:{code:e.cliCode || "runtime_error",message:e.cliCode?e.message:"Local input or output failed."}})+"\n");
    return 2;
  }
}
module.exports={cli};
if(require.main===module)cli(process.argv.slice(2),process.stdin,process.stdout,process.stderr)
  .then(code=>{process.exitCode=code})
  .catch(()=>{process.exitCode=2});
