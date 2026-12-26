"use strict";
const {cli}=require("./plugins/project-lint/lint.cjs");
try{
  const [out,code]=cli(process.argv.slice(2));
  console.log(typeof out==="string"?out:JSON.stringify(out,null,2));process.exitCode=code;
}catch(e){
  console.error(e.hint?e.message:e.code==="EEXIST"?"Already bound. Run status DIR / 已绑定，请先查状态":
    "Unverified. Check arguments, inputs and paths. Run node lint.cjs help / 未验证，请检查参数、输入及目录");
  process.exitCode=2;
}
