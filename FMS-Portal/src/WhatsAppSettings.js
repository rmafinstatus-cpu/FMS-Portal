// ============================================================
// WhatsAppSettings.jsx — FMS Portal WhatsApp Integration
// Tumhare exact RMA templates ke saath — fully editable
// Deduplication — ek baar sent, dobara nahi
// Client Name + Number — project-level individually set karo
// AdminPanel ke "whatsapp" tab mein use karo
// ============================================================

import { useState, useEffect, useCallback } from "react";

import { fmsL } from "./fmsNames";
const C = {
  primary:"#1557A0",accent:"#2196F3",success:"#16A34A",
  warning:"#F59E0B",danger:"#DC2626",bg:"#F4F7FB",
  white:"#FFFFFF",border:"#DDE3EE",text:"#1A2B45",muted:"#6B7A99",
};
const inp = {
  width:"100%",padding:"9px 12px",border:"1.5px solid "+C.border,
  borderRadius:7,fontSize:13,color:C.text,background:"#FAFBFF",
  outline:"none",boxSizing:"border-box",fontFamily:"inherit",
};
const sel  = {...inp,cursor:"pointer"};
const lbl  = {fontSize:12,fontWeight:700,color:C.muted,display:"block",marginBottom:5,textTransform:"uppercase",letterSpacing:"0.4px"};
const btn  = (v="primary")=>({display:"inline-flex",alignItems:"center",gap:7,padding:"9px 20px",borderRadius:8,border:"none",fontWeight:700,fontSize:13,cursor:"pointer",transition:"all 0.15s",fontFamily:"inherit",
  ...(v==="primary"   ?{background:`linear-gradient(135deg,${C.primary},${C.accent})`,color:"#fff",boxShadow:"0 3px 10px rgba(21,87,160,0.3)"}
    :v==="success"    ?{background:"linear-gradient(135deg,#15803D,#22C55E)",color:"#fff"}
    :v==="warning"    ?{background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff"}
    :v==="outline"    ?{background:"#fff",color:C.text,border:"1.5px solid "+C.border}
    :v==="ghost"      ?{background:"transparent",color:C.muted}
    :v==="danger"     ?{background:"#FEE2E2",color:"#B91C1C",border:"1.5px solid #FECACA"}
    :{}),
});

function Ic({n,s=16,c="currentColor"}){
  if(n==="back")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>;
  if(n==="save")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>;
  if(n==="check")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>;
  if(n==="info")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>;
  if(n==="alert")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>;
  if(n==="trash")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>;
  if(n==="refresh") return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>;
  if(n==="send")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>;
  if(n==="eye")     return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>;
  if(n==="copy")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>;
  if(n==="phone")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.56 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>;
  if(n==="edit")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>;
  if(n==="filter")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>;
  if(n==="wa")      return <svg width={s} height={s} viewBox="0 0 24 24" fill={c}><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/></svg>;
  return null;
}

const TEAM_LEADERS = ["CA Danesh Sahu","CA Mohd. Mustaqueem","CA Anubhuti Chopda","CA Pulkit Pagaria"];

const DEFAULT_FMS1 = [
  {id:1,name:"Primary Doc Checklist Issue & Document Collection"},
  {id:2,name:"Secondary Specific Checklist & Document Collection"},
  {id:3,name:"Further Checklist & Document Collection - 1 (if required)"},
  {id:4,name:"Further Checklist & Document Collection - 2 (if required)"},
  {id:5,name:"Further Checklist & Document Collection - 3 (if required)"},
  {id:6,name:"Further Checklist & Document Collection - 4 (if required)"},
  {id:7,name:"Preparation of Set (Soft copy & Hard copy)"},
  {id:8,name:"Project Report Preparation"},
];
const DEFAULT_FMS2 = [
  {id:9, name:"Board Note / Process Note / Loan Application Form"},
  {id:10,name:"Legal Search of Primary & Collateral Property"},
  {id:11,name:"Valuation of Primary & Collateral Property"},
  {id:12,name:"TEV Report (if Applicable)"},
  {id:13,name:"DDR Report"},
  {id:14,name:"Query"},
  {id:15,name:"Obtain Sanction Letter"},
  {id:16,name:"Complete Documentation as per Sanction Letter"},
  {id:17,name:"Pre Disbursement Condition"},
  {id:18,name:"Disbursement of Term Loan"},
];

// ── BANK_LIST default formats ──
const DEFAULT_BANK_FMT_T2 =
`🏦 *$(BANK_NAME)*
   📍 Branch: $(BRANCH)
   👤 RM: $(RM_NAME)
   💰 Loan: ₹$(LOAN_AMOUNT) Cr`;

const DEFAULT_BANK_FMT_T4 =
`🏦 *$(BANK_NAME)*
   📁 Project: $(PROJECT)
   💰 Loan: ₹$(LOAN_AMT) Cr
   📊 Stage: $(STAGE_LIST)`;

// ── TRIGGER labels ──
const TRIGGER_LABELS = {
  form1:           "Form 1 Submit",
  bankAdd:         "Bank Add (Form 2)",
  fms1StepComplete:"FMS1 Step Complete",
  fms2StepComplete:"FMS2 Step Complete",
  manual:          "Manual / Admin",
};

// ══════════════════════════════════════
// INITIAL TEMPLATES — exact RMA format
// ══════════════════════════════════════
const INIT_TEMPLATES = [
  {
    id:"T1", name:"Project Proposal Intake",
    metaTemplateName:"rma_project_intake",
    trigger:"form1", color:"#22C55E", enabled:true,
    sendToClient:true, sendToLeader:false, sendToBoss:true,
    consolidate:false, stepSelection:[],
    description:"On Form 1 submit — to client + boss",
    variables:["Client Name","Project Name","Proposal Type","Concerned Person","Team Leader","Contact","Total Loan Amount"],
    body:
`Dear $(Client Name),

Thank you for meeting us regarding $(Project Name). We appreciate the opportunity to assist you.
━━━━━━━━━━━━━━━━━━
📋 Proposal Details
✅ Proposal Type: $(Proposal Type)
✅ Concerned Person: $(Concerned Person)
✅ Team Leader: $(Team Leader)
✅ Contact Person: $(Contact)
━━━━━━━━━━━━━━━━━━
💰 Total Loan Amount:
✅ $(Total Loan Amount) Cr

Our team has initiated the internal evaluation and documentation process and will keep you informed of further progress.

Warm Regards,
*Rahul Mishra & Associates*
Chartered Accountants`,
  },
  {
    id:"T2", name:"Submit Set to Bank",
    metaTemplateName:"rma_bank_submit",
    trigger:"bankAdd", color:"#2196F3", enabled:true,
    sendToClient:true, sendToLeader:true, sendToBoss:true,
    consolidate:true, stepSelection:[],
    description:"On bank add — all banks of a day in one message (consolidate)",
    variables:["Client Name","Date of Submit","Team Head","BANK_LIST"],
    body:
`Dear *$(Client Name)*,

🏦 This is to confirm that your proposals have been submitted to the following banks on *$(Date of Submit)*:

$(BANK_LIST)

🤝 Our team, *$(Team Head)* is coordinating with the Bank.

We will keep you informed regarding further progress and updates.

Warm Regards,
*Rahul Mishra & Associates*
Chartered Accountants`,
  },
  {
    id:"T3", name:"FMS1 Stage Update",
    metaTemplateName:"rma_stage_update",
    trigger:"fms1StepComplete", color:"#F59E0B", enabled:true,
    sendToClient:true, sendToLeader:true, sendToBoss:true,
    consolidate:true, stepSelection:[1,2,7,8],
    description:"On completion of selected FMS1 steps — STAGE_LIST auto-build",
    variables:["CLIENT NAME","PROJECT NAME","TOTAL LOAN AMOUNT","STAGE_LIST"],
    body:
`Dear *$(CLIENT NAME),*

This is to inform you that your loan file is progressing as per the details below.

📁 Project: *$(PROJECT NAME)*
💰 Loan Amount: *₹$(TOTAL LOAN AMOUNT) Cr*
📊 *Updated Stage :-*

$(STAGE_LIST)

Our team is actively coordinating to ensure smooth and timely completion of the remaining process. We will keep you updated on further developments.

For any clarification, please feel free to contact us.

Regards,
*Rahul Mishra & Associates*
*Chartered Accountants*`,
  },
  {
    id:"T4", name:"FMS2 Bank Stage Update",
    metaTemplateName:"rma_bank_stage_update",
    trigger:"fms2StepComplete", color:"#8B5CF6", enabled:true,
    sendToClient:true, sendToLeader:true, sendToBoss:true,
    consolidate:true, stepSelection:[9,14,15,16,17,18],
    description:"On completion of selected FMS2 steps — BANK_LIST = bank + project + loan + stage",
    variables:["CLIENT NAME","BANK_LIST"],
    body:
`Dear *$(CLIENT NAME),*

This is to inform you that your loan proposal is progressing as per the details below:

$(BANK_LIST)

Our team is actively coordinating to ensure smooth and timely completion of the remaining process. We will keep you updated on further developments.

For any clarification, please feel free to contact us.

Regards,
*Rahul Mishra & Associates*
*Chartered Accountants*`,
  },
  {
    id:"T5", name:"Custom Notification",
    metaTemplateName:"rma_custom_notify",
    trigger:"manual", color:"#EC4899", enabled:false,
    sendToClient:true, sendToLeader:true, sendToBoss:true,
    consolidate:false, stepSelection:[],
    description:"Manual / Admin trigger — free message",
    variables:["Client Name","Message"],
    body:
`Dear *$(Client Name)*,

$(Message)

Warm Regards,
*Rahul Mishra & Associates*
Chartered Accountants`,
  },
];

// ── Demo logs ──
const DEMO_LOGS = [
  {id:"l1",caseId:"C-2024-101",toName:"Rajesh Industries",toNum:"919876543210",tplId:"T1",tplName:"Project Proposal Intake",trigger:"Form 1 Submit",status:"sent",sentAt:"2024-04-10 09:23",dedup:"C-2024-101__T1__create__2024-04-10"},
  {id:"l2",caseId:"C-2024-101",toName:"Boss / Owner",toNum:"919999999999",tplId:"T1",tplName:"Project Proposal Intake",trigger:"Form 1 Submit",status:"sent",sentAt:"2024-04-10 09:23",dedup:"C-2024-101__T1__create__2024-04-10"},
  {id:"l3",caseId:"C-2024-102",toName:"Sunita Agro Foods",toNum:"919876543212",tplId:"T2",tplName:"Submit Set to Bank",trigger:"3 Banks Added",status:"sent",sentAt:"2024-04-10 11:45",dedup:"C-2024-102__T2__banks0-2__2024-04-10"},
  {id:"l4",caseId:"C-2024-102",toName:"CA Mohd. Mustaqueem",toNum:"919876543213",tplId:"T2",tplName:"Submit Set to Bank",trigger:"3 Banks Added",status:"sent",sentAt:"2024-04-10 11:45",dedup:"C-2024-102__T2__banks0-2__2024-04-10"},
  {id:"l5",caseId:"C-2024-102",toName:"Sunita Agro Foods",toNum:"919876543212",tplId:"T3",tplName:"FMS1 Stage Update",trigger:"Step 7,8 Done",status:"sent",sentAt:"2024-04-10 14:10",dedup:"C-2024-102__T3__s7-8__2024-04-10"},
  {id:"l6",caseId:"C-2024-102",toName:"Sunita Agro Foods",toNum:"919876543212",tplId:"T4",tplName:"FMS2 Bank Stage Update",trigger:"Step 15",status:"failed",sentAt:"2024-04-10 16:30",dedup:"C-2024-102__T4__s15-b0__2024-04-10"},
  {id:"l7",caseId:"C-2024-101",toName:"Rajesh Industries",toNum:"919876543210",tplId:"T3",tplName:"FMS1 Stage Update",trigger:"Step 1 Done",status:"skipped",sentAt:"2024-04-09 19:00",dedup:"C-2024-101__T3__s1__2024-04-09",skipReason:"Already sent today"},
];

// ══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ══════════════════════════════════════════════════════════════
export default function WhatsAppSettings({
  onBack, fms1Steps:pF1=[], fms2Steps:pF2=[], cases=[], isAdmin=true,
}){
  const f1 = pF1.length ? pF1 : DEFAULT_FMS1;
  const f2 = pF2.length ? pF2 : DEFAULT_FMS2;

  const [tab,      setTab]      = useState("templates");
  const [tmpls,    setTmpls]    = useState(INIT_TEMPLATES);
  const [apiCfg,   setApiCfg]   = useState({
    enabled:false, accessToken:"", phoneNumberId:"", language:"en",
    bossNumber:"", bossName:"Boss / Owner",
    leaderPhones:Object.fromEntries(TEAM_LEADERS.map(t=>[t,""])),
    bankFmtT2:DEFAULT_BANK_FMT_T2,
    bankFmtT4:DEFAULT_BANK_FMT_T4,
  });
  const [contacts, setContacts] = useState(
    Object.fromEntries(cases.map(c=>[c.id,{name:c.clientName||"",num:c.clientPhone||""}]))
  );
  const [logs,     setLogs]     = useState(DEMO_LOGS);
  const [saved,    setSaved]    = useState(false);
  const [saving,   setSaving]   = useState(false);
  const [editId,   setEditId]   = useState(null);
  const [prevId,   setPrevId]   = useState(null);
  const [showTok,  setShowTok]  = useState(false);
  const [copyMsg,  setCopyMsg]  = useState("");
  const [tstSt,    setTstSt]    = useState("");
  const [tstNum,   setTstNum]   = useState("");
  const [logFilt,  setLogFilt]  = useState("all");
  const [logSrch,  setLogSrch]  = useState("");
  const [msCaseId, setMsCaseId] = useState("");
  const [msTplId,  setMsTplId]  = useState("T5");
  const [msSending,setMsSending]= useState(false);
  const [msResult, setMsResult] = useState("");

  // Sync cases → contacts
  useEffect(()=>{
    setContacts(prev=>{
      const next={...prev};
      cases.forEach(c=>{
        if(!next[c.id]) next[c.id]={name:c.clientName||"",num:c.clientPhone||""};
        else {
          if(!next[c.id].name && c.clientName) next[c.id].name=c.clientName;
          if(!next[c.id].num  && c.clientPhone) next[c.id].num=c.clientPhone;
        }
      });
      return next;
    });
  },[cases]);

  const updT  = (id,patch) => setTmpls(p=>p.map(t=>t.id===id?{...t,...patch}:t));
  const togStep = (tId,sId) => {
    const t=tmpls.find(x=>x.id===tId); if(!t) return;
    const c=t.stepSelection||[];
    updT(tId,{stepSelection:c.includes(sId)?c.filter(x=>x!==sId):[...c,sId].sort((a,b)=>a-b)});
  };

  const doSave = async()=>{
    setSaving(true); await new Promise(r=>setTimeout(r,700));
    // TODO: Firestore setDoc(doc(db,"whatsapp_config","settings"),{tmpls,apiCfg,contacts})
    setSaving(false); setSaved(true); setTimeout(()=>setSaved(false),2500);
  };

  const copy = (txt,lbl)=>{ navigator.clipboard?.writeText(txt); setCopyMsg(lbl+" copied!"); setTimeout(()=>setCopyMsg(""),2000); };

  // ── Build preview message ──
  const buildPreview=(tpl,c)=>{
    const cc=c||cases[0]||{};
    const banks=(cc.form2Data?.banks)||[];
    let msg=tpl.body;

    if(tpl.trigger==="bankAdd"){
      const lines=banks.length
        ?banks.map(b=>{let f=apiCfg.bankFmtT2;f=f.replace("$(BANK_NAME)",b.bank||"SBI");f=f.replace("$(BRANCH)",b.branch||"Main");f=f.replace("$(RM_NAME)",b.rm||"RM Name");f=f.replace("$(LOAN_AMOUNT)",b.amount||"1.00");return f;}).join("\n\n")
        :"🏦 *State Bank of India*\n   📍 Branch: Raipur Main\n   👤 RM: Mr. Sharma\n   💰 Loan: ₹2.50 Cr";
      msg=msg.replace("$(BANK_LIST)",lines);
    }
    if(tpl.trigger==="fms1StepComplete"){
      const sel=f1.filter(s=>tpl.stepSelection.includes(s.id));
      const stgTxt=sel.length===1?"✅ "+sel[0].name:sel.map((s,i)=>(i+1)+". "+s.name).join("\n")||"✅ Preparation of Set";
      msg=msg.replace("$(STAGE_LIST)",stgTxt);
    }
    if(tpl.trigger==="fms2StepComplete"){
      const selNames=f2.filter(s=>tpl.stepSelection.includes(s.id)).map(s=>s.name).join(", ")||"Obtain Sanction Letter";
      const blist=(banks.length?banks:[{bank:"State Bank of India",branch:"Main",amount:"2.50"}]).map(b=>{
        let f=apiCfg.bankFmtT4;
        f=f.replace("$(BANK_NAME)",b.bank||"SBI");
        f=f.replace("$(PROJECT)",cc.projectName||"Sample Project");
        f=f.replace("$(LOAN_AMT)",b.amount||"2.50");
        f=f.replace("$(STAGE_LIST)",selNames);
        return f;
      }).join("\n\n");
      msg=msg.replace("$(BANK_LIST)",blist);
    }

    const vm={
      "Client Name":cc.clientName||"Rajesh Industries","CLIENT NAME":cc.clientName||"Rajesh Industries",
      "Project Name":cc.projectName||"Term Loan Expansion","PROJECT NAME":cc.projectName||"Term Loan Expansion",
      "Proposal Type":cc.proposalType||"Fresh","Concerned Person":cc.concernedPerson||"Mr. Mehta",
      "Team Leader":cc.teamLeader||"CA Danesh Sahu","Team Head":cc.teamLeader||"CA Danesh Sahu",
      "Contact":cc.concernedPerson||"Mr. Mehta",
      "Total Loan Amount":"3.75","TOTAL LOAN AMOUNT":"3.75",
      "Date of Submit":new Date().toLocaleDateString("en-IN"),
      "Message":"Please review the attached documents.",
    };
    Object.entries(vm).forEach(([k,v])=>{ msg=msg.replace(new RegExp(`\\$\\(${k}\\)`,"g"),v); });
    return msg;
  };

  const doManualSend=async()=>{
    if(!msCaseId||!msTplId) return;
    setMsSending(true); setMsResult("");
    await new Promise(r=>setTimeout(r,1200));
    const tpl=tmpls.find(t=>t.id===msTplId);
    const cc=cases.find(c=>c.id===msCaseId);
    if(!tpl||!cc){setMsResult("error:Case or template not found");setMsSending(false);return;}
    setMsResult("success:Message queued — Cloud Function bhejega");
    setMsSending(false);
  };

  const filtLogs=logs.filter(l=>{
    if(logFilt==="sent"    && l.status!=="sent")    return false;
    if(logFilt==="failed"  && l.status!=="failed")  return false;
    if(logFilt==="skipped" && l.status!=="skipped") return false;
    if(logSrch && ![l.toName,l.caseId,l.tplName].some(x=>x.toLowerCase().includes(logSrch.toLowerCase()))) return false;
    return true;
  });
  const lSt={total:logs.length,sent:logs.filter(l=>l.status==="sent").length,failed:logs.filter(l=>l.status==="failed").length,skipped:logs.filter(l=>l.status==="skipped").length};

  const TABS=[
    {k:"templates", l:"Templates",      ic:"edit",   d:tmpls.filter(t=>t.enabled).length+"/"+tmpls.length+" active"},
    {k:"steps",     l:"Step Selection", ic:"check",  d:"T3 & T4 step config"},
    {k:"clients",   l:"Client Contacts",ic:"phone",  d:Object.values(contacts).filter(c=>c.num).length+"/"+cases.length+" set"},
    {k:"api",       l:"API & Numbers",  ic:"wa",     d:"Meta + CA phones"},
    {k:"send",      l:"Manual Send",    ic:"send",   d:"Admin trigger"},
    {k:"logs",      l:"Message Log",    ic:"eye",    d:lSt.total+" records"},
  ];

  const caCol=(tl)=>({
    "CA Danesh Sahu":{dot:"#6366F1",light:"#EEF2FF"},
    "CA Mohd. Mustaqueem":{dot:"#F59E0B",light:"#FFFBEB"},
    "CA Anubhuti Chopda":{dot:"#EC4899",light:"#FDF2F8"},
    "CA Pulkit Pagaria":{dot:"#10B981",light:"#ECFDF5"},
  }[tl]||{dot:C.primary,light:"#EFF6FF"});

  // ── Shared sub-components ──
  const SecCard=({children,style={}})=><div style={{background:C.white,borderRadius:14,border:"1px solid "+C.border,boxShadow:"0 2px 12px rgba(21,87,160,0.06)",overflow:"hidden",...style}}>{children}</div>;
  const SecHead=({title,sub,right})=>(
    <div style={{padding:"13px 20px",borderBottom:"1px solid "+C.border,background:"linear-gradient(135deg,#F8FAFC,#F1F5F9)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
      <div><div style={{fontWeight:800,fontSize:14,color:C.text}}>{title}</div>{sub&&<div style={{fontSize:11,color:C.muted,marginTop:2}}>{sub}</div>}</div>
      {right}
    </div>
  );

  return(
    <div style={{fontFamily:"'DM Sans','Segoe UI',sans-serif"}}>

      {/* Toast */}
      {copyMsg&&<div style={{position:"fixed",bottom:24,right:24,background:"#0D2137",color:"#fff",padding:"10px 18px",borderRadius:10,fontSize:13,fontWeight:700,zIndex:9999,boxShadow:"0 8px 24px rgba(0,0,0,0.2)"}}>✓ {copyMsg}</div>}

      {/* Header */}
      <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:20}}>
        {onBack&&<button style={{...btn("ghost"),padding:"8px 14px"}} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>}
        <div style={{flex:1}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:3}}>
            <div style={{width:36,height:36,background:"linear-gradient(135deg,#25D366,#128C7E)",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="wa" s={20} c="#fff"/></div>
            <div style={{fontSize:22,fontWeight:900,color:C.text,letterSpacing:"-0.3px"}}>WhatsApp Integration</div>
            <span style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 12px",borderRadius:20,background:apiCfg.enabled?"#F0FDF4":"#F1F5F9",border:"1px solid "+(apiCfg.enabled?"#86EFAC":"#CBD5E1"),fontSize:11,fontWeight:700,color:apiCfg.enabled?"#166534":"#64748B"}}>
              <span style={{width:7,height:7,borderRadius:"50%",background:apiCfg.enabled?"#22C55E":"#94A3B8"}}/>{apiCfg.enabled?"Active":"Inactive"}
            </span>
          </div>
          <div style={{fontSize:13,color:C.muted}}>RMA templates editable · step selection · dedup · client contacts · send log</div>
        </div>
        {/* Global on/off */}
        <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 16px",background:apiCfg.enabled?"#F0FDF4":"#F8FAFC",border:`1.5px solid ${apiCfg.enabled?"#86EFAC":C.border}`,borderRadius:12,cursor:"pointer"}}
          onClick={()=>setApiCfg(p=>({...p,enabled:!p.enabled}))}>
          <div style={{position:"relative",width:44,height:24,background:apiCfg.enabled?"#22C55E":"#D1D5DB",borderRadius:12,transition:"background 0.2s"}}>
            <div style={{position:"absolute",top:3,left:apiCfg.enabled?22:3,width:18,height:18,borderRadius:"50%",background:"#fff",transition:"left 0.2s",boxShadow:"0 1px 4px rgba(0,0,0,0.2)"}}/>
          </div>
          <span style={{fontSize:13,fontWeight:800,color:apiCfg.enabled?"#166534":C.muted}}>{apiCfg.enabled?"WhatsApp ON":"WhatsApp OFF"}</span>
        </div>
        <button style={{...btn(saved?"success":"primary"),padding:"10px 22px"}} onClick={doSave} disabled={saving}>
          <Ic n={saved?"check":"save"} s={15} c="#fff"/>
          {saving?"Saving...":saved?"Saved!":"Save All"}
        </button>
      </div>

      {/* Stat pills */}
      <div style={{display:"flex",gap:10,marginBottom:18,flexWrap:"wrap"}}>
        {[
          {l:"Active Templates",v:tmpls.filter(t=>t.enabled).length+"/"+tmpls.length,c:C.primary,bg:"#EFF6FF",b:"#BFDBFE"},
          {l:"Sent",v:lSt.sent,c:"#166534",bg:"#F0FDF4",b:"#86EFAC"},
          {l:"Failed",v:lSt.failed,c:"#B91C1C",bg:"#FEF2F2",b:"#FECACA"},
          {l:"Skipped (Dedup)",v:lSt.skipped,c:"#92650A",bg:"#FFF8E7",b:"#FCD34D"},
          {l:"Clients Set",v:Object.values(contacts).filter(c=>c.num).length+"/"+cases.length,c:"#8B5CF6",bg:"#F5F3FF",b:"#DDD6FE"},
        ].map(s=>(
          <div key={s.l} style={{background:s.bg,border:`1px solid ${s.b}`,borderRadius:10,padding:"8px 16px",display:"flex",alignItems:"center",gap:10}}>
            <div style={{fontSize:18,fontWeight:900,color:s.c}}>{s.v}</div>
            <div style={{fontSize:11,fontWeight:700,color:s.c,opacity:0.8,lineHeight:1.3}}>{s.l}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{display:"flex",gap:4,marginBottom:20,background:"#F1F5F9",borderRadius:14,padding:5,flexWrap:"wrap"}}>
        {TABS.map(t=>(
          <button key={t.k} onClick={()=>setTab(t.k)} style={{padding:"8px 16px",borderRadius:10,border:"none",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit",transition:"all 0.2s",display:"flex",flexDirection:"column",alignItems:"center",gap:1,background:tab===t.k?"#fff":"transparent",color:tab===t.k?C.primary:C.muted,boxShadow:tab===t.k?"0 2px 8px rgba(0,0,0,0.1)":"none",minWidth:100}}>
            <span style={{display:"flex",alignItems:"center",gap:5}}><Ic n={t.ic} s={13} c={tab===t.k?C.primary:C.muted}/>{t.l}</span>
            <span style={{fontSize:10,fontWeight:500,color:tab===t.k?C.accent:C.muted,opacity:0.8}}>{t.d}</span>
          </button>
        ))}
      </div>

      {/* ════════════ TAB: TEMPLATES ════════════ */}
      {tab==="templates"&&(
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <div style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:10,padding:"11px 16px",fontSize:12,color:"#1E40AF",display:"flex",gap:10}}>
            <Ic n="info" s={15} c="#2196F3"/>
            <div><strong>Variables:</strong> <code>$(Variable Name)</code> format. Special: <code style={{background:"#DBEAFE",padding:"1px 5px",borderRadius:4}}>$(STAGE_LIST)</code> for T3, <code style={{background:"#DBEAFE",padding:"1px 5px",borderRadius:4}}>$(BANK_LIST)</code> for T2 & T4 — auto-built from Step Selection.</div>
          </div>

          {tmpls.map(tpl=>{
            const isEdit=editId===tpl.id;
            const isPrev=prevId===tpl.id;
            return(
              <div key={tpl.id} style={{background:C.white,borderRadius:14,border:`1.5px solid ${isEdit?tpl.color:C.border}`,boxShadow:"0 2px 12px rgba(21,87,160,0.06)",overflow:"hidden",transition:"border-color 0.2s"}}>

                {/* Template row */}
                <div style={{padding:"14px 20px",display:"flex",alignItems:"center",gap:12,background:isEdit?tpl.color+"0A":"#FAFBFF",borderBottom:`1px solid ${isEdit?tpl.color+"33":C.border}`}}>
                  {/* Enable dot */}
                  <div style={{width:12,height:12,borderRadius:"50%",background:tpl.enabled?tpl.color:"#D1D5DB",flexShrink:0,cursor:"pointer",border:`2px solid ${tpl.enabled?tpl.color:"#D1D5DB"}`}}
                    onClick={()=>updT(tpl.id,{enabled:!tpl.enabled})} title="Click to enable/disable"/>
                  <div style={{flex:1,minWidth:0}}>
                    {isEdit
                      ? <input style={{...inp,fontSize:14,fontWeight:700,borderColor:tpl.color+"88",padding:"4px 10px"}} value={tpl.name} onChange={e=>updT(tpl.id,{name:e.target.value})}/>
                      : <div style={{fontWeight:800,fontSize:14,color:tpl.enabled?C.text:C.muted}}>{tpl.name}</div>
                    }
                    <div style={{display:"flex",gap:6,marginTop:4,flexWrap:"wrap",alignItems:"center"}}>
                      <span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,background:tpl.color+"15",color:tpl.color,border:`1px solid ${tpl.color}33`}}>{fmsL(TRIGGER_LABELS[tpl.trigger])}</span>
                      <code style={{fontSize:10,background:"#F1F5F9",color:"#374151",padding:"2px 7px",borderRadius:4}}>{tpl.metaTemplateName}</code>
                      {!tpl.enabled&&<span style={{fontSize:10,fontWeight:700,color:C.muted,background:"#F1F5F9",padding:"2px 7px",borderRadius:20}}>Disabled</span>}
                      <span style={{fontSize:10,color:C.muted}}>{tpl.description}</span>
                    </div>
                  </div>

                  {/* Recipient toggles */}
                  <div style={{display:"flex",gap:5,alignItems:"center",flexShrink:0}}>
                    {[{k:"sendToClient",l:"Client",c:"#22C55E"},{k:"sendToLeader",l:"Leader",c:"#2196F3"},{k:"sendToBoss",l:"Boss",c:"#8B5CF6"}].map(r=>(
                      <div key={r.k} onClick={()=>updT(tpl.id,{[r.k]:!tpl[r.k]})}
                        style={{fontSize:10,fontWeight:700,padding:"3px 9px",borderRadius:20,cursor:"pointer",
                          background:tpl[r.k]?r.c+"15":"#F1F5F9",color:tpl[r.k]?r.c:C.muted,
                          border:`1px solid ${tpl[r.k]?r.c+"44":C.border}`,transition:"all 0.15s"}}>
                        {tpl[r.k]?"✓":"○"} {r.l}
                      </div>
                    ))}
                    {/* Consolidate — only for relevant triggers */}
                    {["bankAdd","fms1StepComplete","fms2StepComplete"].includes(tpl.trigger)&&(
                      <div onClick={()=>updT(tpl.id,{consolidate:!tpl.consolidate})}
                        title="Consolidate: all events of a day in one message"
                        style={{fontSize:10,fontWeight:700,padding:"3px 9px",borderRadius:20,cursor:"pointer",
                          background:tpl.consolidate?"#FFF8E7":"#F1F5F9",color:tpl.consolidate?"#92650A":C.muted,
                          border:`1px solid ${tpl.consolidate?"#FCD34D":C.border}`,transition:"all 0.15s"}}>
                        {tpl.consolidate?"⚡ Consolidate ON":"⚡ OFF"}
                      </div>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div style={{display:"flex",gap:5,flexShrink:0}}>
                    <button style={{...btn("outline"),padding:"5px 11px",fontSize:11,borderColor:isPrev?"#25D366":C.border,color:isPrev?"#25D366":C.muted}}
                      onClick={()=>setPrevId(isPrev?null:tpl.id)}>
                      <Ic n="wa" s={12} c={isPrev?"#25D366":C.muted}/>{isPrev?"Hide":"Preview"}
                    </button>
                    <button style={{...btn(isEdit?"success":"outline"),padding:"5px 11px",fontSize:11,borderColor:isEdit?tpl.color:C.border,color:isEdit?tpl.color:C.muted}}
                      onClick={()=>setEditId(isEdit?null:tpl.id)}>
                      <Ic n={isEdit?"check":"edit"} s={12} c={isEdit?tpl.color:C.muted}/>{isEdit?"Done":"Edit"}
                    </button>
                  </div>
                </div>

                {/* Edit panel */}
                {isEdit&&(
                  <div style={{padding:"16px 20px",background:"#FAFBFF",borderBottom:"1px solid "+C.border}}>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 240px",gap:16,alignItems:"start"}}>
                      <div>
                        <label style={lbl}>Message Body — variables: $(Variable Name)</label>
                        <textarea style={{...inp,minHeight:200,resize:"vertical",lineHeight:1.7,fontFamily:"'Courier New',monospace",fontSize:12,borderColor:tpl.color+"66"}}
                          value={tpl.body} onChange={e=>updT(tpl.id,{body:e.target.value})}/>
                        <div style={{fontSize:11,color:C.muted,marginTop:5,display:"flex",gap:6,flexWrap:"wrap"}}>
                          <span style={{fontWeight:600}}>Variables:</span>
                          {tpl.variables.map(v=>(
                            <code key={v} style={{background:"#F1F5F9",padding:"1px 6px",borderRadius:4,cursor:"pointer"}} onClick={()=>copy("$("+v+")",v)}>$(${v})</code>
                          ))}
                        </div>
                      </div>
                      <div style={{display:"flex",flexDirection:"column",gap:12}}>
                        <div>
                          <label style={lbl}>Trigger</label>
                          <select style={sel} value={tpl.trigger} onChange={e=>updT(tpl.id,{trigger:e.target.value})}>
                            {Object.entries(TRIGGER_LABELS).map(([k,v])=><option key={k} value={k}>{fmsL(v)}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={lbl}>Meta Template Name *</label>
                          <input style={{...inp,fontFamily:"monospace",fontSize:12,borderColor:tpl.color+"66"}}
                            value={tpl.metaTemplateName} onChange={e=>updT(tpl.id,{metaTemplateName:e.target.value})} placeholder="rma_template_name"/>
                          <div style={{fontSize:10,color:C.muted,marginTop:3}}>Must be approved on Meta exactly like this</div>
                        </div>
                        <div>
                          <label style={lbl}>Description</label>
                          <input style={{...inp,fontSize:12,borderColor:tpl.color+"44"}}
                            value={tpl.description} onChange={e=>updT(tpl.id,{description:e.target.value})}/>
                        </div>
                        {/* Color picker */}
                        <div>
                          <label style={lbl}>Color</label>
                          <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                            {["#22C55E","#2196F3","#F59E0B","#8B5CF6","#EC4899","#EF4444","#F97316","#0EA5E9"].map(c=>(
                              <div key={c} onClick={()=>updT(tpl.id,{color:c})}
                                style={{width:22,height:22,borderRadius:"50%",background:c,cursor:"pointer",border:tpl.color===c?"3px solid #111":"2px solid transparent",boxSizing:"border-box"}}/>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* WhatsApp preview */}
                {isPrev&&(
                  <div style={{padding:"14px 20px",background:"#ECE5DD",borderTop:"1px solid #D1C4B0"}}>
                    <div style={{fontSize:11,fontWeight:700,color:"#5D4037",marginBottom:8,display:"flex",alignItems:"center",gap:5}}>
                      <Ic n="wa" s={13} c="#25D366"/> WhatsApp Preview
                    </div>
                    <div style={{background:"#fff",borderRadius:"0 12px 12px 12px",padding:"12px 16px",boxShadow:"0 1px 3px rgba(0,0,0,0.12)",maxWidth:"80%",display:"inline-block"}}>
                      <pre style={{fontSize:12,color:"#111827",lineHeight:1.7,margin:0,fontFamily:"inherit",whiteSpace:"pre-wrap"}}>{buildPreview(tpl,cases[0])}</pre>
                      <div style={{fontSize:10,color:"#9CA3AF",textAlign:"right",marginTop:5}}>✓✓ {new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})}</div>
                    </div>
                    <button style={{...btn("ghost"),marginTop:8,fontSize:11,padding:"4px 10px",display:"flex",alignItems:"center",gap:5,color:C.accent}}
                      onClick={()=>copy(buildPreview(tpl,cases[0]),"Message text")}>
                      <Ic n="copy" s={12} c={C.accent}/> Copy message text
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {/* BANK_LIST format editors */}
          <SecCard>
            <SecHead title="BANK_LIST Format — Editable" sub="This is injected into the $(BANK_LIST) placeholder"/>
            <div style={{padding:"18px 22px",display:"grid",gridTemplateColumns:"1fr 1fr",gap:18}}>
              <div>
                <label style={{...lbl,color:"#2196F3"}}>T2 — Bank List Format</label>
                <textarea style={{...inp,minHeight:90,resize:"vertical",fontFamily:"monospace",fontSize:12,borderColor:"#BFDBFE"}}
                  value={apiCfg.bankFmtT2} onChange={e=>setApiCfg(p=>({...p,bankFmtT2:e.target.value}))}/>
                <div style={{fontSize:10,color:C.muted,marginTop:3}}>Variables: $(BANK_NAME) $(BRANCH) $(RM_NAME) $(LOAN_AMOUNT)</div>
              </div>
              <div>
                <label style={{...lbl,color:"#8B5CF6"}}>T4 — Bank + Stage Format</label>
                <textarea style={{...inp,minHeight:90,resize:"vertical",fontFamily:"monospace",fontSize:12,borderColor:"#DDD6FE"}}
                  value={apiCfg.bankFmtT4} onChange={e=>setApiCfg(p=>({...p,bankFmtT4:e.target.value}))}/>
                <div style={{fontSize:10,color:C.muted,marginTop:3}}>Variables: $(BANK_NAME) $(PROJECT) $(LOAN_AMT) $(STAGE_LIST)</div>
              </div>
            </div>
          </SecCard>
        </div>
      )}

      {/* ════════════ TAB: STEP SELECTION ════════════ */}
      {tab==="steps"&&(
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <div style={{background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:10,padding:"11px 16px",fontSize:12,color:"#92650A",display:"flex",gap:10}}>
            <Ic n="info" s={15} c="#F59E0B"/>
            <div>
              <strong>Step Selection:</strong> Choose steps individually for T3 ({fmsL("FMS1")}) and T4 ({fmsL("FMS2")}).
              The message triggers only when selected steps are completed.
              <strong> Consolidate ON:</strong> all selected steps completed in a day → a single message.
              <strong> Dedup:</strong> only one message per step per day — no duplicates.
            </div>
          </div>

          {tmpls.filter(t=>t.trigger==="fms1StepComplete"||t.trigger==="fms2StepComplete").map(tpl=>{
            const isFms1=tpl.trigger==="fms1StepComplete";
            const steps=isFms1?f1:f2;
            const col=tpl.color;
            return(
              <SecCard key={tpl.id}>
                <div style={{padding:"14px 20px",borderBottom:`1px solid ${col}22`,background:col+"08",display:"flex",alignItems:"center",gap:12}}>
                  <div style={{width:10,height:10,borderRadius:"50%",background:col}}/>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:800,fontSize:14,color:C.text}}>{tpl.name}</div>
                    <div style={{fontSize:11,color:C.muted,marginTop:2}}>
                      {tpl.stepSelection.length} steps selected ·
                      <code style={{marginLeft:5,background:col+"15",color:col,padding:"1px 6px",borderRadius:4,fontSize:10}}>{tpl.metaTemplateName}</code>
                    </div>
                  </div>
                  {/* Consolidate toggle */}
                  <div onClick={()=>updT(tpl.id,{consolidate:!tpl.consolidate})}
                    style={{fontSize:11,fontWeight:700,padding:"5px 12px",borderRadius:20,cursor:"pointer",
                      background:tpl.consolidate?"#FFF8E7":"#F1F5F9",color:tpl.consolidate?"#92650A":C.muted,
                      border:`1.5px solid ${tpl.consolidate?"#FCD34D":C.border}`,transition:"all 0.15s"}}>
                    ⚡ {tpl.consolidate?"Consolidate ON — ek message per day":"Consolidate OFF — har step alag"}
                  </div>
                  <div style={{display:"flex",gap:6}}>
                    <button style={{...btn("outline"),padding:"4px 10px",fontSize:11}} onClick={()=>updT(tpl.id,{stepSelection:steps.map(s=>s.id)})}>All</button>
                    <button style={{...btn("outline"),padding:"4px 10px",fontSize:11}} onClick={()=>updT(tpl.id,{stepSelection:[]})}>None</button>
                  </div>
                </div>
                <div style={{padding:"14px 18px",display:"flex",flexDirection:"column",gap:6}}>
                  {steps.map(step=>{
                    const isSel=(tpl.stepSelection||[]).includes(step.id);
                    return(
                      <div key={step.id} onClick={()=>togStep(tpl.id,step.id)}
                        style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",borderRadius:9,border:`1.5px solid ${isSel?col:"#E5E7EB"}`,background:isSel?col+"0A":"#F8FAFC",cursor:"pointer",transition:"all 0.15s"}}>
                        <div style={{width:18,height:18,borderRadius:4,border:`2px solid ${isSel?col:C.border}`,background:isSel?col:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                          {isSel&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                        </div>
                        <span style={{fontSize:10,fontWeight:800,color:isSel?col:C.muted,background:isSel?col+"18":"#F1F5F9",padding:"2px 7px",borderRadius:4,minWidth:26,textAlign:"center",flexShrink:0}}>S{step.id}</span>
                        <span style={{fontSize:13,color:isSel?C.text:C.muted,fontWeight:isSel?600:400,flex:1}}>{step.name}</span>
                        {isSel&&<span style={{fontSize:10,fontWeight:700,color:col,background:col+"15",padding:"2px 8px",borderRadius:20,border:`1px solid ${col}33`,flexShrink:0}}>✓ Selected</span>}
                      </div>
                    );
                  })}
                </div>
                {/* Selected summary bar */}
                <div style={{padding:"10px 18px",borderTop:`1px solid ${col}22`,background:col+"06",display:"flex",gap:7,alignItems:"center",flexWrap:"wrap"}}>
                  <span style={{fontSize:11,fontWeight:700,color:col}}>Selected ({tpl.stepSelection.length}):</span>
                  {tpl.stepSelection.length===0
                    ?<span style={{fontSize:11,color:C.muted,fontStyle:"italic"}}>None — no message will be sent</span>
                    :steps.filter(s=>tpl.stepSelection.includes(s.id)).map(s=>(
                      <span key={s.id} style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,background:"#fff",border:`1px solid ${col}44`,color:col}}>S{s.id}</span>
                    ))
                  }
                </div>
              </SecCard>
            );
          })}

          {/* Dedup explanation */}
          <SecCard>
            <SecHead title="Deduplication Logic — Never Sent Twice" sub="Sent keys are saved in Firestore"/>
            <div style={{padding:"18px 22px",display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
              <div>
                <div style={{fontSize:13,fontWeight:700,color:C.text,marginBottom:10}}>Dedup Key Format</div>
                <div style={{background:"#1A2B45",borderRadius:10,padding:"12px 16px"}}>
                  <code style={{fontSize:11,color:"#86EFAC",fontFamily:"monospace",display:"block",lineHeight:2}}>
                    caseId + "__" + templateId<br/>
                    + "__" + stepId/bankIdx<br/>
                    + "__" + YYYY-MM-DD
                  </code>
                </div>
                <div style={{fontSize:12,color:C.muted,marginTop:8,lineHeight:1.7}}>
                  Key <code style={{background:"#F1F5F9",padding:"1px 5px",borderRadius:4}}>whatsapp_sent_keys</code> collection.
                  Checked before sending — if it exists, skip + log.
                </div>
              </div>
              <div>
                <div style={{fontSize:13,fontWeight:700,color:C.text,marginBottom:10}}>Example Keys (already sent)</div>
                {[
                  {k:"C-2024-102__T2__banks0-2__2024-04-10",l:"3 banks ek din, T2"},
                  {k:"C-2024-102__T3__s7-8__2024-04-10",l:"step 7,8 ek din, T3"},
                  {k:"C-2024-102__T4__s15-b0__2024-04-10",l:"step 15 bank 0, T4"},
                ].map(ex=>(
                  <div key={ex.k} style={{display:"flex",alignItems:"center",gap:8,marginBottom:7,padding:"7px 10px",background:"#F8FAFC",borderRadius:7,border:"1px solid "+C.border}}>
                    <span style={{fontSize:9,fontWeight:800,color:"#22C55E",background:"#F0FDF4",padding:"2px 6px",borderRadius:20,flexShrink:0}}>SENT</span>
                    <code style={{fontSize:9,color:C.primary,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{ex.k}</code>
                    <span style={{fontSize:9,color:C.muted,flexShrink:0}}>{ex.l}</span>
                  </div>
                ))}
                <div style={{marginTop:8,fontSize:11,color:"#166534",padding:"6px 10px",background:"#F0FDF4",borderRadius:7,borderLeft:"3px solid #22C55E"}}>
                  Consolidate ON → one key per day → single message.
                </div>
              </div>
            </div>
          </SecCard>
        </div>
      )}

      {/* ════════════ TAB: CLIENT CONTACTS ════════════ */}
      {tab==="clients"&&(
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <div style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:10,padding:"11px 16px",fontSize:12,color:"#1E40AF",display:"flex",gap:10}}>
            <Ic n="info" s={15} c="#2196F3"/>
            <div>Set a WhatsApp number for each project. Format: country code without +. India: <code style={{background:"#DBEAFE",padding:"1px 5px",borderRadius:4}}>919876543210</code>. Name field = name shown on WhatsApp (for your records). Auto-fills once the <code>clientPhone</code> field is added to Form 1.</div>
          </div>
          <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
            {[
              {l:"Total Projects",v:cases.length,c:C.primary,bg:"#EFF6FF",b:"#BFDBFE"},
              {l:"Number Set",v:Object.values(contacts).filter(c=>c.num).length,c:"#166534",bg:"#F0FDF4",b:"#86EFAC"},
              {l:"Missing",v:cases.length-Object.values(contacts).filter(c=>c.num).length,c:"#B91C1C",bg:"#FEF2F2",b:"#FECACA"},
            ].map(s=>(
              <div key={s.l} style={{background:s.bg,border:`1px solid ${s.b}`,borderRadius:10,padding:"8px 16px",display:"flex",alignItems:"center",gap:10}}>
                <div style={{fontSize:20,fontWeight:900,color:s.c}}>{s.v}</div>
                <div style={{fontSize:11,fontWeight:700,color:s.c,opacity:0.8}}>{s.l}</div>
              </div>
            ))}
          </div>
          <SecCard>
            <SecHead title="All Projects — Client WhatsApp Contact" sub="Edit directly here — Firestore updates on save"/>
            <div style={{overflowX:"auto"}}>
              <table style={{width:"100%",borderCollapse:"collapse",minWidth:700}}>
                <thead>
                  <tr>
                    {["Project ID","Client Name","Team Leader","WA Display Name","WA Number","Status"].map(h=>(
                      <th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px",background:"#F8FAFC",borderBottom:"1px solid "+C.border,whiteSpace:"nowrap"}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(cases.length===0?[
                    {id:"C-2024-101",clientName:"Rajesh Industries",teamLeader:"CA Danesh Sahu"},
                    {id:"C-2024-102",clientName:"Sunita Agro Foods",teamLeader:"CA Mohd. Mustaqueem"},
                    {id:"C-2024-103",clientName:"Anubhuti Textiles",teamLeader:"CA Anubhuti Chopda"},
                  ]:cases).map((c,i)=>{
                    const ct=contacts[c.id]||{name:"",num:""};
                    const hasN=!!ct.num;
                    const cc=caCol(c.teamLeader);
                    return(
                      <tr key={c.id} style={{background:i%2===0?"#fff":"#FAFBFE"}}>
                        <td style={{padding:"9px 14px",borderBottom:"1px solid "+C.border}}><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:11}}>{c.id}</span></td>
                        <td style={{padding:"9px 14px",borderBottom:"1px solid "+C.border,fontWeight:600,fontSize:13,color:C.text}}>{c.clientName}</td>
                        <td style={{padding:"9px 14px",borderBottom:"1px solid "+C.border}}>
                          <div style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 9px",borderRadius:20,background:cc.light,border:`1px solid ${cc.dot}33`}}>
                            <div style={{width:6,height:6,borderRadius:"50%",background:cc.dot}}/>
                            <span style={{fontSize:11,fontWeight:700,color:cc.dot}}>{c.teamLeader?.replace("CA ","")}</span>
                          </div>
                        </td>
                        <td style={{padding:"7px 14px",borderBottom:"1px solid "+C.border}}>
                          <input style={{...inp,padding:"6px 10px",fontSize:12,width:180,borderColor:hasN?"#86EFAC44":C.border}}
                            value={ct.name} placeholder={c.clientName}
                            onChange={e=>setContacts(p=>({...p,[c.id]:{...p[c.id]||{},name:e.target.value}}))}/>
                        </td>
                        <td style={{padding:"7px 14px",borderBottom:"1px solid "+C.border}}>
                          <div style={{position:"relative",width:190}}>
                            <span style={{position:"absolute",left:8,top:"50%",transform:"translateY(-50%)"}}><Ic n="phone" s={13} c={hasN?"#22C55E":C.muted}/></span>
                            <input style={{...inp,paddingLeft:28,padding:"6px 10px 6px 28px",fontSize:12,width:"100%",borderColor:hasN?"#86EFAC":C.border,background:hasN?"#F0FDF4":"#FAFBFF"}}
                              value={ct.num} placeholder="919876543210"
                              onChange={e=>setContacts(p=>({...p,[c.id]:{...p[c.id]||{},num:e.target.value}}))}/>
                          </div>
                        </td>
                        <td style={{padding:"9px 14px",borderBottom:"1px solid "+C.border}}>
                          {hasN
                            ?<span style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 10px",borderRadius:20,background:"#F0FDF4",border:"1px solid #86EFAC",fontSize:11,fontWeight:700,color:"#166534"}}><span style={{width:6,height:6,borderRadius:"50%",background:"#22C55E"}}/>Set</span>
                            :<span style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 10px",borderRadius:20,background:"#FEF2F2",border:"1px solid #FECACA",fontSize:11,fontWeight:700,color:"#B91C1C"}}><span style={{width:6,height:6,borderRadius:"50%",background:"#EF4444"}}/>Missing</span>
                          }
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SecCard>
        </div>
      )}

      {/* ════════════ TAB: API & NUMBERS ════════════ */}
      {tab==="api"&&(
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <SecCard>
            <SecHead title="Meta WhatsApp Business API" sub="Meta Business Manager → WhatsApp → API Setup"/>
            <div style={{padding:"20px 22px",display:"flex",flexDirection:"column",gap:15}}>
              <div>
                <label style={lbl}>Access Token (Permanent System User Token) *</label>
                <div style={{position:"relative"}}>
                  <input style={{...inp,paddingRight:90,fontFamily:showTok?"monospace":"inherit",fontSize:showTok?11:13}}
                    type={showTok?"text":"password"} value={apiCfg.accessToken}
                    onChange={e=>setApiCfg(p=>({...p,accessToken:e.target.value}))} placeholder="EAAB..."/>
                  <div style={{position:"absolute",right:8,top:"50%",transform:"translateY(-50%)",display:"flex",gap:4}}>
                    <button style={{...btn("ghost"),padding:"4px 8px",fontSize:11}} onClick={()=>setShowTok(p=>!p)}><Ic n="eye" s={12} c={C.muted}/></button>
                    {apiCfg.accessToken&&<button style={{...btn("ghost"),padding:"4px 8px",fontSize:11}} onClick={()=>copy(apiCfg.accessToken,"Token")}><Ic n="copy" s={12} c={C.muted}/></button>}
                  </div>
                </div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
                <div>
                  <label style={lbl}>Phone Number ID *</label>
                  <input style={inp} value={apiCfg.phoneNumberId} onChange={e=>setApiCfg(p=>({...p,phoneNumberId:e.target.value}))} placeholder="123456789012345"/>
                </div>
                <div>
                  <label style={lbl}>Template Language</label>
                  <select style={sel} value={apiCfg.language} onChange={e=>setApiCfg(p=>({...p,language:e.target.value}))}>
                    <option value="en">English (en)</option>
                    <option value="hi">Hindi (hi)</option>
                    <option value="en_US">English US (en_US)</option>
                  </select>
                </div>
              </div>
              {/* Test send */}
              <div style={{display:"flex",gap:12,alignItems:"flex-end",paddingTop:8,borderTop:"1px solid "+C.border}}>
                <div style={{flex:1}}><label style={lbl}>Test Number</label><input style={inp} value={tstNum} onChange={e=>setTstNum(e.target.value)} placeholder="+91 98765 43210"/></div>
                <button style={{...btn("primary"),padding:"10px 20px",opacity:(!apiCfg.accessToken||!apiCfg.phoneNumberId)?0.5:1}}
                  disabled={!apiCfg.accessToken||!apiCfg.phoneNumberId||tstSt==="sending"}
                  onClick={async()=>{setTstSt("sending");await new Promise(r=>setTimeout(r,1500));setTstSt(Math.random()>0.2?"success":"failed");setTimeout(()=>setTstSt(""),4000);}}>
                  <Ic n="send" s={14} c="#fff"/>{tstSt==="sending"?"Sending...":"Send Test"}
                </button>
              </div>
              {tstSt==="success"&&<div style={{padding:"9px 14px",background:"#F0FDF4",border:"1px solid #86EFAC",borderRadius:8,fontSize:12,fontWeight:700,color:"#166534",display:"flex",gap:8,alignItems:"center"}}><Ic n="check" s={14} c="#166534"/> Test sent! Check WhatsApp.</div>}
              {tstSt==="failed" &&<div style={{padding:"9px 14px",background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:8,fontSize:12,fontWeight:700,color:"#B91C1C",display:"flex",gap:8,alignItems:"center"}}><Ic n="alert" s={14} c="#B91C1C"/> Failed — check Token/Phone ID.</div>}
            </div>
          </SecCard>

          <SecCard>
            <SecHead title="Boss & Team Leader Numbers" sub="With country code, without +. India: 91XXXXXXXXXX"/>
            <div style={{padding:"18px 22px"}}>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:14,padding:"14px 16px",background:"#F5F3FF",borderRadius:10,border:"1px solid #DDD6FE"}}>
                <div>
                  <label style={{...lbl,color:"#7C3AED"}}>Boss WhatsApp Number *</label>
                  <div style={{position:"relative"}}><span style={{position:"absolute",left:9,top:"50%",transform:"translateY(-50%)"}}><Ic n="phone" s={13} c="#8B5CF6"/></span>
                  <input style={{...inp,paddingLeft:28,borderColor:"#DDD6FE"}} value={apiCfg.bossNumber} onChange={e=>setApiCfg(p=>({...p,bossNumber:e.target.value}))} placeholder="919999999999"/></div>
                </div>
                <div>
                  <label style={{...lbl,color:"#7C3AED"}}>Boss Display Name</label>
                  <input style={{...inp,borderColor:"#DDD6FE"}} value={apiCfg.bossName} onChange={e=>setApiCfg(p=>({...p,bossName:e.target.value}))}/>
                </div>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                {TEAM_LEADERS.map(tl=>{
                  const cc=caCol(tl); const ph=apiCfg.leaderPhones[tl]||"";
                  return(
                    <div key={tl} style={{display:"flex",gap:12,alignItems:"center",padding:"11px 14px",background:ph?cc.light:"#F8FAFC",borderRadius:10,border:`1.5px solid ${ph?cc.dot+"44":C.border}`}}>
                      <div style={{width:32,height:32,borderRadius:"50%",background:cc.dot,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        <span style={{fontSize:10,fontWeight:800,color:"#fff"}}>{tl.split(" ").filter(w=>w!=="CA").map(w=>w[0]).join("").slice(0,2)}</span>
                      </div>
                      <div style={{flex:1}}>
                        <div style={{fontSize:12,fontWeight:700,color:C.text,marginBottom:5}}>{tl}</div>
                        <div style={{position:"relative"}}>
                          <span style={{position:"absolute",left:9,top:"50%",transform:"translateY(-50%)"}}><Ic n="phone" s={13} c={ph?cc.dot:C.muted}/></span>
                          <input style={{...inp,paddingLeft:28,fontSize:12,borderColor:ph?cc.dot+"66":C.border}}
                            value={ph} onChange={e=>setApiCfg(p=>({...p,leaderPhones:{...p.leaderPhones,[tl]:e.target.value}}))} placeholder="919876543210"/>
                        </div>
                      </div>
                      {ph?<span style={{fontSize:10,fontWeight:700,color:cc.dot,background:cc.light,padding:"3px 9px",borderRadius:20,border:`1px solid ${cc.dot}44`,flexShrink:0}}>✓ Set</span>
                         :<span style={{fontSize:10,color:C.muted,flexShrink:0}}>Not set</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </SecCard>
        </div>
      )}

      {/* ════════════ TAB: MANUAL SEND ════════════ */}
      {tab==="send"&&(
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          <SecCard>
            <SecHead title="Manual Message Send — Admin Only" sub="Trigger manually for a specific project (dedup is checked)"/>
            <div style={{padding:"22px 24px"}}>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16,marginBottom:16}}>
                <div>
                  <label style={lbl}>Project Select *</label>
                  <select style={sel} value={msCaseId} onChange={e=>setMsCaseId(e.target.value)}>
                    <option value="">-- Select Project</option>
                    {(cases.length?cases:[{id:"C-2024-101",clientName:"Rajesh Industries"},{id:"C-2024-102",clientName:"Sunita Agro Foods"}]).map(c=>(
                      <option key={c.id} value={c.id}>{c.id} — {c.clientName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={lbl}>Template *</label>
                  <select style={sel} value={msTplId} onChange={e=>setMsTplId(e.target.value)}>
                    {tmpls.map(t=><option key={t.id} value={t.id}>{t.id}: {t.name} ({fmsL(TRIGGER_LABELS[t.trigger])})</option>)}
                  </select>
                </div>
              </div>

              {/* Preview */}
              {msCaseId&&msTplId&&(()=>{
                const tpl=tmpls.find(t=>t.id===msTplId);
                const c=cases.find(c=>c.id===msCaseId)||{id:msCaseId,clientName:"Sample"};
                if(!tpl) return null;
                const ct=contacts[c.id]||{};
                return(
                  <div style={{marginBottom:16}}>
                    <label style={lbl}>Preview + Recipients</label>
                    <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:10}}>
                      {tpl.sendToClient&&<div style={{padding:"5px 12px",borderRadius:10,background:"#F0FDF4",border:"1px solid #86EFAC",fontSize:11,fontWeight:700,color:"#166534"}}>Client: {ct.name||c.clientName} ({ct.num||"⚠ No number"})</div>}
                      {tpl.sendToLeader&&<div style={{padding:"5px 12px",borderRadius:10,background:"#EFF6FF",border:"1px solid #BFDBFE",fontSize:11,fontWeight:700,color:"#1E40AF"}}>Leader: {c.teamLeader||"—"} ({apiCfg.leaderPhones[c.teamLeader||""]||"⚠ No number"})</div>}
                      {tpl.sendToBoss&&<div style={{padding:"5px 12px",borderRadius:10,background:"#F5F3FF",border:"1px solid #DDD6FE",fontSize:11,fontWeight:700,color:"#7C3AED"}}>Boss: {apiCfg.bossName} ({apiCfg.bossNumber||"⚠ No number"})</div>}
                    </div>
                    <div style={{background:"#ECE5DD",borderRadius:12,padding:"14px"}}>
                      <div style={{background:"#fff",borderRadius:"0 12px 12px 12px",padding:"11px 14px",boxShadow:"0 1px 3px rgba(0,0,0,0.1)",maxWidth:420,display:"inline-block"}}>
                        <pre style={{fontSize:12,color:"#111827",lineHeight:1.7,margin:0,fontFamily:"inherit",whiteSpace:"pre-wrap"}}>{buildPreview(tpl,c)}</pre>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <button style={{...btn("primary"),padding:"11px 28px",opacity:(!msCaseId||!msTplId)?0.5:1}}
                disabled={!msCaseId||!msTplId||msSending} onClick={doManualSend}>
                <Ic n="send" s={15} c="#fff"/>{msSending?"Sending...":"Send Now (with dedup check)"}
              </button>
              {msResult&&(
                <div style={{marginTop:12,padding:"10px 14px",borderRadius:8,fontSize:12,fontWeight:700,
                  background:msResult.startsWith("success")?"#F0FDF4":msResult.startsWith("skipped")?"#FFF8E7":"#FEF2F2",
                  border:`1px solid ${msResult.startsWith("success")?"#86EFAC":msResult.startsWith("skipped")?"#FCD34D":"#FECACA"}`,
                  color:msResult.startsWith("success")?"#166534":msResult.startsWith("skipped")?"#92650A":"#B91C1C",
                  display:"flex",gap:8,alignItems:"center"}}>
                  {msResult.startsWith("success")&&<Ic n="check" s={14} c="#166534"/>}
                  {!msResult.startsWith("success")&&<Ic n="alert" s={14} c="#B45309"/>}
                  {msResult.split(":").slice(1).join(":")}
                </div>
              )}
            </div>
          </SecCard>
        </div>
      )}

      {/* ════════════ TAB: MESSAGE LOG ════════════ */}
      {tab==="logs"&&(
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
            {[
              {l:"Total",v:lSt.total,c:C.primary,bg:"#EFF6FF",b:"#BFDBFE"},
              {l:"Sent",v:lSt.sent,c:"#166534",bg:"#F0FDF4",b:"#86EFAC"},
              {l:"Failed",v:lSt.failed,c:"#B91C1C",bg:"#FEF2F2",b:"#FECACA"},
              {l:"Skipped",v:lSt.skipped,c:"#92650A",bg:"#FFF8E7",b:"#FCD34D"},
              {l:"Success%",v:lSt.total?Math.round((lSt.sent/lSt.total)*100)+"%":"N/A",c:"#7C3AED",bg:"#F5F3FF",b:"#DDD6FE"},
            ].map(s=>(
              <div key={s.l} style={{background:s.bg,border:`1px solid ${s.b}`,borderRadius:10,padding:"8px 16px",display:"flex",alignItems:"center",gap:10,flex:"0 0 auto"}}>
                <div style={{fontSize:20,fontWeight:900,color:s.c}}>{s.v}</div>
                <div style={{fontSize:11,fontWeight:700,color:s.c,opacity:0.8}}>{s.l}</div>
              </div>
            ))}
          </div>
          <SecCard>
            <div style={{padding:"11px 16px",borderBottom:"1px solid "+C.border,display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
              <span style={{fontSize:12,fontWeight:700,color:C.muted}}><Ic n="filter" s={13} c={C.muted}/></span>
              {[{v:"all",l:"All",n:lSt.total},{v:"sent",l:"Sent",n:lSt.sent},{v:"failed",l:"Failed",n:lSt.failed},{v:"skipped",l:"Skipped",n:lSt.skipped}].map(f=>(
                <button key={f.v} onClick={()=>setLogFilt(f.v)} style={{padding:"4px 12px",borderRadius:7,border:`1.5px solid ${logFilt===f.v?C.primary:C.border}`,background:logFilt===f.v?"#EFF6FF":"#fff",color:logFilt===f.v?C.primary:C.muted,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
                  {f.l} ({f.n})
                </button>
              ))}
              <div style={{flex:1,minWidth:180}}><input style={{...inp,fontSize:12,padding:"6px 12px"}} placeholder="Search name, project, template..." value={logSrch} onChange={e=>setLogSrch(e.target.value)}/></div>
              <button style={{...btn("outline"),padding:"6px 12px",fontSize:11}} onClick={()=>setLogs(DEMO_LOGS)}><Ic n="refresh" s={12} c={C.muted}/> Refresh</button>
            </div>
            <div style={{overflowX:"auto"}}>
              <table style={{width:"100%",borderCollapse:"collapse",minWidth:800}}>
                <thead><tr>{["Project","Recipient","Template","Trigger","Dedup Key","Time","Status"].map(h=>(
                  <th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px",background:"#F8FAFC",borderBottom:"1px solid "+C.border,whiteSpace:"nowrap"}}>{h}</th>
                ))}</tr></thead>
                <tbody>
                  {filtLogs.length===0&&<tr><td colSpan={7} style={{textAlign:"center",padding:"32px",color:C.muted}}>No records</td></tr>}
                  {filtLogs.map((log,i)=>{
                    const sc={sent:{bg:"#F0FDF4",tc:"#166534",dot:"#22C55E",lb:"Sent"},failed:{bg:"#FEF2F2",tc:"#B91C1C",dot:"#EF4444",lb:"Failed"},skipped:{bg:"#FFF8E7",tc:"#92650A",dot:"#F59E0B",lb:"Skipped"}}[log.status]||{bg:"#F1F5F9",tc:"#64748B",dot:"#94A3B8",lb:log.status};
                    return(
                      <tr key={log.id} style={{background:i%2===0?"#fff":"#FAFBFE"}}>
                        <td style={{padding:"10px 14px",borderBottom:"1px solid "+C.border}}><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:11}}>{log.caseId}</span></td>
                        <td style={{padding:"10px 14px",borderBottom:"1px solid "+C.border}}>
                          <div style={{fontWeight:600,fontSize:12,color:C.text}}>{log.toName}</div>
                          <div style={{fontFamily:"monospace",fontSize:10,color:C.muted,marginTop:1}}>{log.toNum}</div>
                        </td>
                        <td style={{padding:"10px 14px",borderBottom:"1px solid "+C.border}}><code style={{fontSize:10,background:"#F1F5F9",color:"#374151",padding:"2px 7px",borderRadius:4}}>{log.tplName}</code></td>
                        <td style={{padding:"10px 14px",borderBottom:"1px solid "+C.border,fontSize:11,color:C.muted}}>{log.trigger}</td>
                        <td style={{padding:"10px 14px",borderBottom:"1px solid "+C.border}}>
                          <code style={{fontSize:9,background:"#F1F5F9",color:"#374151",padding:"2px 6px",borderRadius:4,display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",maxWidth:190}}>{log.dedup}</code>
                          {log.skipReason&&<div style={{fontSize:9,color:"#92650A",marginTop:2}}>↳ {log.skipReason}</div>}
                        </td>
                        <td style={{padding:"10px 14px",borderBottom:"1px solid "+C.border,fontSize:11,color:C.muted,whiteSpace:"nowrap"}}>{log.sentAt}</td>
                        <td style={{padding:"10px 14px",borderBottom:"1px solid "+C.border}}>
                          <span style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 10px",borderRadius:20,fontSize:11,fontWeight:700,background:sc.bg,color:sc.tc}}>
                            <span style={{width:6,height:6,borderRadius:"50%",background:sc.dot}}/>{sc.lb}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{padding:"9px 16px",borderTop:"1px solid "+C.border,background:"#F8FAFC",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span style={{fontSize:11,color:C.muted}}>{filtLogs.length} records · Firestore: <code style={{background:"#F1F5F9",padding:"1px 5px",borderRadius:4}}>whatsapp_logs</code></span>
              <span style={{fontSize:11,color:C.muted}}>Dedup: <code style={{background:"#F1F5F9",padding:"1px 5px",borderRadius:4}}>whatsapp_sent_keys</code></span>
            </div>
          </SecCard>
        </div>
      )}

      {/* Bottom save */}
      <div style={{marginTop:24,padding:"15px 22px",background:"#fff",borderRadius:14,border:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div style={{fontSize:12,color:C.muted}}>Config → Firestore: <code style={{background:"#F1F5F9",padding:"1px 6px",borderRadius:4}}>whatsapp_config/settings</code></div>
        <div style={{display:"flex",gap:10}}>
          <button style={{...btn("outline"),padding:"9px 20px"}} onClick={()=>{setTmpls(INIT_TEMPLATES);setApiCfg({enabled:false,accessToken:"",phoneNumberId:"",language:"en",bossNumber:"",bossName:"Boss / Owner",leaderPhones:Object.fromEntries(TEAM_LEADERS.map(t=>[t,""])),bankFmtT2:DEFAULT_BANK_FMT_T2,bankFmtT4:DEFAULT_BANK_FMT_T4});}}>
            Reset
          </button>
          <button style={{...btn(saved?"success":"primary"),padding:"10px 24px"}} onClick={doSave} disabled={saving}>
            <Ic n={saved?"check":"save"} s={15} c="#fff"/>
            {saving?"Saving...":saved?"Saved!":"Save All Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
