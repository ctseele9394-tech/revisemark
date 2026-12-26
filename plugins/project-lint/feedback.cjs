"use strict";
function decide({event,continuity,status,causes=[],disposition,stopActive,seen,spent,mode,fact}){
  const out=(output={},markSeen=false,spend=false)=>({output,markSeen,spend});
  if(!["SessionStart","UserPromptSubmit","PostToolUse","Stop"].includes(event))return out();
  const bound=continuity==="same"||continuity==="new";
  const healthy=bound&&(status==="consistent_as_reported"||status==="unchanged");
  if(healthy&&!fact)return out();
  const pending=disposition==="review_pending";
  const digest=causes.length===1&&causes[0]==="sha256";
  const en=process.env.PROJECT_LINT_LANG==="en",t=(cn,eng)=>en?eng:cn;
  const detail=!bound?t("任务连续性未证","Session continuity unverified"):
    causes.includes("strict:present")?t("发现验收配置，请核对绑定","Review files found, check binding"):
    causes.includes("watch:changed")?t("文件已改，待复核","File changed, review needed"):
    causes.includes("facts:changed")?t("事实依据已变，勿沿用","Facts changed, do not rely on them"):
    causes.includes("policy:changed")?t("策略变更","Policy changed"):
    causes.some(x=>x.startsWith("scope:"))?t("回执错版或错任务","Receipt scope mismatch"):
    causes.includes("artifact:missing")?t("缺成果，回执不适用","Artifact missing"):
    !digest&&causes.includes("sha256")?t("摘要不符，旧票疑点勿归因本稿","Digest mismatch, old findings may not apply"):
    causes.includes("review:rejected")?t("独审拒绝","Review rejected"):
    causes.some(x=>x.endsWith(":fail"))?t("检查失败","Failed check"):
    causes.includes("anchor:changed")?t("基准回执变更","Baseline receipt changed"):
    pending?(digest?t("已改稿，旧摘要失效，待新审","Draft changed, new review needed"):t("待验收","Review pending")):
    digest?t("摘要冲突","Digest mismatch"):status==="incomplete"?t("缺少证据","Missing evidence"):
    status==="invalid"?t("输入无效","Invalid input"):t("验收冲突","Review conflict");
  const msg=healthy?"":"Project Lint · "+detail+t("。",". ");
  const warn=healthy?{}:{systemMessage:msg+t("尚未验收。","Not approved.")};
  if(mode!=="assist"&&mode!=="repair")return out(warn);
  const caution=t("保留授权改动，勿改验收依据，明确说明未通过。","Keep authorized edits and evidence intact. Report lack of approval.");
  if(event==="Stop"){
    if(bound&&digest&&!pending&&mode==="repair"&&stopActive===false&&spent===false)
      return out({...warn,decision:"block",reason:msg+t("仅在授权内核查处理一次。","Recheck once within authorization. ")+caution},false,true);
    return out(warn);
  }
  if(seen)return out();
  return out({...warn,hookSpecificOutput:{hookEventName:event,
    additionalContext:(msg?msg+caution:"")+(fact||"")}},true);
}
module.exports={decide};
