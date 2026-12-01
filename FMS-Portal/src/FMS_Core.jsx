import { useState, useMemo, useEffect } from "react";

// Firebase callbacks injected from App.jsx
// These are passed as window.__FMS_FIREBASE__ object
const _FB = () => window.__FMS_FIREBASE__ || {};

// CONSTANTS
const PROPOSAL_TYPES = ["Fresh","Enhancement","Term Loan","Cash Credit (CC)","Bank Guarantee (BG)","Letter of Credit (LC)","Overdraft (OD)","Loan Against Property (LAP)","MSME Loan","Project Finance","Working Capital"];
const TEAM_LEADERS   = ["CA Danesh Sahu","CA Mohd. Mustaqueem","CA Anubhuti Chopda","CA Pulkit Pagaria"];
const ASSISTANTS     = ["I - Danesh Sir","II - Danesh Sir","III - Mustaqueem Sir","IV - Anubhuti Ma'am","V - Pulkit Sir"];
const BANKS          = ["State Bank of India","Punjab National Bank","Bank of Baroda","Canara Bank","Union Bank of India","HDFC Bank","ICICI Bank","Axis Bank","IDBI Bank","Indian Bank","Bank of India","Central Bank of India","UCO Bank","Indian Overseas Bank"];
const ALL_MEMBERS    = [...TEAM_LEADERS, ...ASSISTANTS, "External Consultant", "Legal Team", "Valuation Team"];

// ── STEPS STORE (mutable — Settings panel updates these) ──────────────
// subSteps: [{id, name}] optional sub-checklist items inside a step
let _fms1Steps = [
  {id:1,name:"Primary Doc Checklist Issue & Document Collection",subSteps:[],nextLink:2},
  {id:2,name:"Secondary Specific Checklist & Document Collection",subSteps:[],nextLink:3},
  {id:3,name:"Further Checklist & Document Collection - 1 (if required)",subSteps:[],nextLink:4},
  {id:4,name:"Further Checklist & Document Collection - 2 (if required)",subSteps:[],nextLink:5},
  {id:5,name:"Further Checklist & Document Collection - 3 (if required)",subSteps:[],nextLink:6},
  {id:6,name:"Further Checklist & Document Collection - 4 (if required)",subSteps:[],nextLink:7},
  {id:7,name:"Preparation of Set (Soft copy & Hard copy)",subSteps:[],nextLink:8},
  {id:8,name:"Project Report Preparation",subSteps:[],nextLink:null},
];
let _fms2Steps = [
  {id:9, name:"Board Note / Process Note / Loan Application Form",subSteps:[],nextLink:10},
  {id:10,name:"Legal Search of Primary & Collateral Property",subSteps:[],nextLink:11},
  {id:11,name:"Valuation of Primary & Collateral Property",subSteps:[],nextLink:12},
  {id:12,name:"TEV Report (if Applicable)",subSteps:[],nextLink:13},
  {id:13,name:"DDR Report",subSteps:[],nextLink:14},
  {id:14,name:"Query",subSteps:[],nextLink:15},
  {id:15,name:"Obtain Sanction Letter",subSteps:[],nextLink:16},
  {id:16,name:"Complete Documentation as per Sanction Letter",subSteps:[],nextLink:17},
  {id:17,name:"Pre Disbursement Condition",subSteps:[],nextLink:18},
  {id:18,name:"Disbursement of Term Loan",subSteps:[],nextLink:null},
];
// Accessors — always use these
const getFms1Steps = () => _fms1Steps;
const getFms2Steps = () => _fms2Steps;
const setFms1Steps = (fn) => { _fms1Steps = fn(_fms1Steps); };
const setFms2Steps = (fn) => { _fms2Steps = fn(_fms2Steps); };
// These are kept as references but ALL code should use getFms1Steps()/getFms2Steps() for live data
// Static snapshot for helpers that run at module level only
const FMS1_STEPS = _fms1Steps;
const FMS2_STEPS = _fms2Steps;
const STATUS_LIST= ["Pending","In Progress","Completed","N/A"];
const STATUS_CFG = {
  "Pending":    {bg:"#FFF8E7",text:"#92650A",dot:"#F59E0B"},
  "In Progress":{bg:"#EFF6FF",text:"#1E40AF",dot:"#3B82F6"},
  "Completed":  {bg:"#F0FDF4",text:"#166534",dot:"#22C55E"},
  "N/A":        {bg:"#F3F4F6",text:"#6B7280",dot:"#9CA3AF"},
};
const TL_COLORS = ["#6366F1","#F59E0B","#EC4899","#10B981"];
const MONTHS    = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// ── USER DATABASE ──────────────────────────────────────────────
// canEdit: true = user can edit steps/fields | false = view only
const DEFAULT_USERS=[
  {id:"u1",username:"admin",password:"admin123",role:"admin",name:"Administrator",avatar:"AD",color:"#6366F1",canEdit:true},
  {id:"u2",username:"danesh",password:"danesh123",role:"user",name:"CA Danesh Sahu",avatar:"DS",color:"#F59E0B",canEdit:true},
  {id:"u3",username:"mustaqueem",password:"mq123",role:"user",name:"CA Mohd. Mustaqueem",avatar:"MM",color:"#EC4899",canEdit:true},
  {id:"u4",username:"anubhuti",password:"ac123",role:"user",name:"CA Anubhuti Chopda",avatar:"AC",color:"#10B981",canEdit:false},
  {id:"u5",username:"pulkit",password:"pp123",role:"user",name:"CA Pulkit Pagaria",avatar:"PP",color:"#8B5CF6",canEdit:false},
];
// We store users in a module-level ref so AdminPanel can mutate it across renders
let _usersStore=[...DEFAULT_USERS];
const getUsersStore=()=>_usersStore;
const setUsersStore=(fn)=>{_usersStore=fn(_usersStore);};

// ── HELPERS
const initSteps     = (steps) => steps.reduce((a,s)=>({...a,[s.id]:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:"",subStepsDone:{}}}),{});
const initBankFms2  = (banks, fms2Steps) => banks.reduce((a,_,i)=>({...a,[i]:initSteps(fms2Steps||getFms2Steps())}),{});
// % = Completed / (Total - N/A) — N/A steps percent me count nahi hote
const calcPct       = (data,steps) => { if(!steps||!steps.length) return 0; const app=steps.filter(s=>((data&&data[s.id]&&data[s.id].status)||"")!=="N/A"); if(!app.length) return 0; const d=app.filter(s=>(data[s.id]&&data[s.id].status)==="Completed").length; return Math.round((d/app.length)*100); };
const calcBankFms2Pct = (bankFms2,banks,fms2Steps) => {
  if(!bankFms2||!banks||banks.length===0) return 0;
  const steps=fms2Steps||getFms2Steps();
  let total=0,done=0;
  banks.forEach((_,i)=>{
    const bd=bankFms2[i]||{};
    steps.forEach(s=>{ const st=(bd[s.id]&&bd[s.id].status)||""; if(st==="N/A") return; total++; if(st==="Completed") done++; });
  });
  return total>0?Math.round((done/total)*100):0;
};
const genId     = () => "C-"+new Date().getFullYear()+"-"+String(Math.floor(Math.random()*900)+100);
const todayStr  = () => new Date().toISOString().split("T")[0];
const daysDiff  = (dateStr) => { if(!dateStr) return null; const d=Math.floor((new Date()-new Date(dateStr))/(1000*60*60*24)); return d; };
const isOverdue = (planned,status) => { if(!planned||status==="Completed"||status==="N/A") return false; return daysDiff(planned)>0; };
const totalLoan = (la={}) => Object.values(la).reduce((s,v)=>s+(parseFloat(v)||0),0);
const fmtAmt    = (n) => n.toFixed(2);
const LOAN_LABELS={termLoan:"TL",cashCredit:"CC",bankGuarantee:"BG",letterOfCredit:"LC",overdraft:"OD",lap:"LAP",sublimitCC:"Sub CC"};

// COLORS & STYLES
const C={primary:"#1557A0",accent:"#2196F3",success:"#16A34A",warning:"#F59E0B",danger:"#DC2626",bg:"#F4F7FB",white:"#FFFFFF",border:"#DDE3EE",text:"#1A2B45",muted:"#6B7A99",sidebar:"#0D2137"};
const inp={width:"100%",padding:"9px 12px",border:"1.5px solid "+C.border,borderRadius:7,fontSize:13,color:C.text,background:"#FAFBFF",outline:"none",boxSizing:"border-box",fontFamily:"inherit"};
const sel={...inp,cursor:"pointer"};
const lbl={fontSize:12,fontWeight:600,color:C.muted,display:"block",marginBottom:5,textTransform:"uppercase",letterSpacing:"0.4px"};
const btn=(v="primary")=>({display:"inline-flex",alignItems:"center",gap:7,padding:"9px 20px",borderRadius:8,border:"none",fontWeight:700,fontSize:13,cursor:"pointer",transition:"all 0.15s",fontFamily:"inherit",
  ...(v==="primary"?{background:"linear-gradient(135deg,"+C.primary+","+C.accent+")",color:"#fff",boxShadow:"0 3px 10px rgba(21,87,160,0.3)"}:
      v==="success"?{background:"linear-gradient(135deg,#15803D,#22C55E)",color:"#fff"}:
      v==="warning"?{background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff"}:
      v==="outline"?{background:"#fff",color:C.text,border:"1.5px solid "+C.border}:
      v==="ghost"  ?{background:"transparent",color:C.muted}:
      v==="danger" ?{background:"#FEE2E2",color:"#B91C1C",border:"1.5px solid #FECACA"}:{})});

// ICONS
function Ic({n,s=16,c="currentColor"}){
  if(n==="home")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>;
  if(n==="folder")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>;
  if(n==="plus")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
  if(n==="edit")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>;
  if(n==="check")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>;
  if(n==="back")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>;
  if(n==="save")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>;
  if(n==="bank")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>;
  if(n==="chart")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>;
  if(n==="search")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>;
  if(n==="trash")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>;
  if(n==="upload")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/></svg>;
  if(n==="info")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>;
  if(n==="print")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>;
  if(n==="bell")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>;
  if(n==="lock")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>;
  if(n==="settings")return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>;
  if(n==="move")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/></svg>;
  if(n==="grip")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><circle cx="9" cy="5" r="1" fill={c}/><circle cx="9" cy="12" r="1" fill={c}/><circle cx="9" cy="19" r="1" fill={c}/><circle cx="15" cy="5" r="1" fill={c}/><circle cx="15" cy="12" r="1" fill={c}/><circle cx="15" cy="19" r="1" fill={c}/></svg>;
  if(n==="sub")     return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/></svg>;
  if(n==="shield")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>;
  if(n==="logout")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>;
  if(n==="eye")     return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>;
  if(n==="clock")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>;
  if(n==="user")    return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
  if(n==="filter")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>;
  if(n==="timeline")return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>;
  if(n==="alert")   return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>;
  return null;
}

// SHARED UI
const Badge=({status})=>{const cfg=STATUS_CFG[status]||STATUS_CFG["Pending"];return(<span style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 10px",borderRadius:20,fontSize:11,fontWeight:700,background:cfg.bg,color:cfg.text}}><span style={{width:6,height:6,borderRadius:"50%",background:cfg.dot}}/>{status}</span>);};
const Ring=({val,size=56,color=C.primary})=>{const r=(size-8)/2,circ=2*Math.PI*r,off=circ-(val/100)*circ;return(<svg width={size} height={size}><circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#E8EDF5" strokeWidth={5}/><circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={5} strokeDasharray={circ} strokeDashoffset={off} strokeLinecap="round" transform={"rotate(-90 "+(size/2)+" "+(size/2)+")"} style={{transition:"stroke-dashoffset 0.5s"}}/><text x={size/2} y={size/2+5} textAnchor="middle" fontSize={11} fontWeight="800" fill={color}>{val}%</text></svg>);};
const Bar=({val,color})=>(<div style={{height:7,background:"#EDF0F7",borderRadius:4,overflow:"hidden"}}><div style={{width:val+"%",height:"100%",background:color,borderRadius:4,transition:"width 0.5s"}}/></div>);
const Card=({children,style={}})=>(<div style={{background:C.white,borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",overflow:"hidden",...style}}>{children}</div>);
const CardHead=({title,sub,right})=>(<div style={{padding:"16px 22px",borderBottom:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center"}}><div><div style={{fontWeight:800,fontSize:15,color:C.text}}>{title}</div>{sub&&<div style={{fontSize:12,color:C.muted,marginTop:2}}>{sub}</div>}</div>{right}</div>);
const Th=({children,style={}})=>(<th style={{padding:"11px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px",background:"#F8FAFC",borderBottom:"1px solid "+C.border,whiteSpace:"nowrap",...style}}>{children}</th>);
const Td=({children,style={}})=>(<td style={{padding:"11px 16px",borderBottom:"1px solid "+C.border,fontSize:13,color:C.text,verticalAlign:"middle",...style}}>{children}</td>);

function DaysBadge({planned,status}){
  if(!planned||status==="Completed"||status==="N/A") return null;
  const d=daysDiff(planned);
  if(d===null) return null;
  if(d>0) return <span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:700,background:"#FEE2E2",color:"#B91C1C",border:"1px solid #FECACA"}}><Ic n="alert" s={10} c="#B91C1C"/> {d}d overdue</span>;
  if(d===0) return <span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:700,background:"#FFF8E7",color:"#92650A"}}>Due today</span>;
  return <span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:600,background:"#F0FDF4",color:"#166534"}}>{Math.abs(d)}d left</span>;
}

// FORM 1
function Form1({onSubmit,onCancel}){
  const [f,setF]=useState({clientName:"",projectName:"",proposalType:"",concernedPerson:"",teamLeader:"",assistant:"",termLoan:"",cashCredit:"",bankGuarantee:"",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:"",attachment:null});
  const [errors,setErrors]=useState({});
  const [busy,setBusy]=useState(false);
  const set=(k,v)=>{setF(p=>({...p,[k]:v}));setErrors(p=>({...p,[k]:""}));};
  const validate=()=>{const e={};if(!f.clientName.trim())e.clientName="Required";if(!f.projectName.trim())e.projectName="Required";if(!f.proposalType)e.proposalType="Select type";if(!f.concernedPerson.trim())e.concernedPerson="Required";if(!f.teamLeader)e.teamLeader="Select leader";if(!f.assistant)e.assistant="Select assistant";return e;};
  const handleSubmit=()=>{const e=validate();if(Object.keys(e).length){setErrors(e);return;}setBusy(true);setTimeout(()=>onSubmit({clientName:f.clientName,projectName:f.projectName,proposalType:f.proposalType,concernedPerson:f.concernedPerson,teamLeader:f.teamLeader,assistant:f.assistant,loanAmounts:{termLoan:f.termLoan,cashCredit:f.cashCredit,bankGuarantee:f.bankGuarantee,letterOfCredit:f.letterOfCredit,overdraft:f.overdraft,lap:f.lap,sublimitCC:f.sublimitCC}}),500);};
  const reset=()=>{setF({clientName:"",projectName:"",proposalType:"",concernedPerson:"",teamLeader:"",assistant:"",termLoan:"",cashCredit:"",bankGuarantee:"",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:"",attachment:null});setErrors({});};

  const inpStyle=(k)=>({width:"100%",padding:"9px 12px",border:"1.5px solid "+(errors[k]?"#EF4444":"#D1D5DB"),borderRadius:6,fontSize:13,color:C.text,background:"#fff",outline:"none",boxSizing:"border-box",fontFamily:"inherit",transition:"border-color 0.15s"});
  const selStyle=(k)=>({...inpStyle(k),cursor:"pointer",appearance:"auto"});
  const lblStyle={fontSize:11,fontWeight:700,color:"#374151",display:"block",marginBottom:5,textTransform:"uppercase",letterSpacing:"0.5px"};

  return(
    <div style={{maxWidth:560,margin:"0 auto"}}>
      {/* Header card */}
      <div style={{background:"linear-gradient(135deg,#1557A0,#2196F3)",borderRadius:"12px 12px 0 0",padding:"18px 24px",display:"flex",alignItems:"center",gap:10}}>
        <div style={{width:10,height:10,borderRadius:"50%",background:"#fff",opacity:0.9}}/>
        <div>
          <div style={{fontSize:16,fontWeight:800,color:"#fff"}}>Project Proposal Intake</div>
          <div style={{fontSize:11,color:"rgba(255,255,255,0.75)",marginTop:2}}>Fill client &amp; project details. Attach supporting file if any.</div>
        </div>
      </div>

      {/* Form body */}
      <div style={{background:"#fff",borderRadius:"0 0 12px 12px",border:"1px solid #E5E7EB",borderTop:"none",padding:"24px"}}>

        {/* Row 1: Client Name + Project Name */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16,marginBottom:16}}>
          <div>
            <label style={lblStyle}>Client Name</label>
            <input style={inpStyle("clientName")} value={f.clientName} onChange={e=>set("clientName",e.target.value)} placeholder="e.g., ABC Pvt Ltd"/>
            {errors.clientName&&<div style={{fontSize:11,color:C.danger,marginTop:3}}>{errors.clientName}</div>}
          </div>
          <div>
            <label style={lblStyle}>Project Name</label>
            <input style={inpStyle("projectName")} value={f.projectName} onChange={e=>set("projectName",e.target.value)} placeholder="e.g., Term Loan Expansion"/>
            {errors.projectName&&<div style={{fontSize:11,color:C.danger,marginTop:3}}>{errors.projectName}</div>}
          </div>
        </div>

        {/* Row 2: Proposal Type + Concerned Person */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16,marginBottom:16}}>
          <div>
            <label style={lblStyle}>Proposal Type</label>
            <select style={selStyle("proposalType")} value={f.proposalType} onChange={e=>set("proposalType",e.target.value)}>
              <option value="">-- Select</option>
              {PROPOSAL_TYPES.map(o=><option key={o} value={o}>{o}</option>)}
            </select>
            {errors.proposalType&&<div style={{fontSize:11,color:C.danger,marginTop:3}}>{errors.proposalType}</div>}
          </div>
          <div>
            <label style={lblStyle}>Concerned Person</label>
            <input style={inpStyle("concernedPerson")} value={f.concernedPerson} onChange={e=>set("concernedPerson",e.target.value)} placeholder="e.g., Mr. Sharma"/>
            {errors.concernedPerson&&<div style={{fontSize:11,color:C.danger,marginTop:3}}>{errors.concernedPerson}</div>}
          </div>
        </div>

        {/* Row 3: Team Leader + Assistant */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16,marginBottom:4}}>
          <div>
            <label style={lblStyle}>Team Leader</label>
            <select style={selStyle("teamLeader")} value={f.teamLeader} onChange={e=>set("teamLeader",e.target.value)}>
              <option value="">-- Select</option>
              {TEAM_LEADERS.map(o=><option key={o} value={o}>{o}</option>)}
            </select>
            {errors.teamLeader&&<div style={{fontSize:11,color:C.danger,marginTop:3}}>{errors.teamLeader}</div>}
            <div style={{fontSize:10,color:"#9CA3AF",marginTop:3}}>Loaded from your configured sheet</div>
          </div>
          <div>
            <label style={lblStyle}>Assistant</label>
            <select style={selStyle("assistant")} value={f.assistant} onChange={e=>set("assistant",e.target.value)}>
              <option value="">-- Select</option>
              {ASSISTANTS.map(o=><option key={o} value={o}>{o}</option>)}
            </select>
            {errors.assistant&&<div style={{fontSize:11,color:C.danger,marginTop:3}}>{errors.assistant}</div>}
            <div style={{fontSize:10,color:"#9CA3AF",marginTop:3}}>Loaded from your configured sheet</div>
          </div>
        </div>

        {/* Loan Amounts section */}
        <div style={{border:"1.5px dashed #D1D5DB",borderRadius:8,padding:"16px",marginTop:20,marginBottom:20}}>
          <div style={{fontSize:11,fontWeight:700,color:"#374151",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:14}}>Loan Amounts (&#8377; Crores) — Leave Blank if N/A</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <div>
              <label style={lblStyle}>Term Loan (TL)</label>
              <input style={inpStyle("termLoan")} type="number" step="0.01" value={f.termLoan} onChange={e=>set("termLoan",e.target.value)} placeholder="e.g., 1.25"/>
            </div>
            <div>
              <label style={lblStyle}>Cash Credit (CC)</label>
              <input style={inpStyle("cashCredit")} type="number" step="0.01" value={f.cashCredit} onChange={e=>set("cashCredit",e.target.value)} placeholder="e.g., 2.00"/>
            </div>
            <div>
              <label style={lblStyle}>Bank Guarantee (BG)</label>
              <input style={inpStyle("bankGuarantee")} type="number" step="0.01" value={f.bankGuarantee} onChange={e=>set("bankGuarantee",e.target.value)} placeholder="e.g., 0.50"/>
            </div>
            <div>
              <label style={lblStyle}>Letter of Credit (LC)</label>
              <input style={inpStyle("letterOfCredit")} type="number" step="0.01" value={f.letterOfCredit} onChange={e=>set("letterOfCredit",e.target.value)} placeholder="e.g., 0.75"/>
            </div>
            <div>
              <label style={lblStyle}>Overdraft (OD)</label>
              <input style={inpStyle("overdraft")} type="number" step="0.01" value={f.overdraft} onChange={e=>set("overdraft",e.target.value)} placeholder="e.g., 0.30"/>
            </div>
            <div>
              <label style={lblStyle}>Loan Against Property (LAP)</label>
              <input style={inpStyle("lap")} type="number" step="0.01" value={f.lap} onChange={e=>set("lap",e.target.value)} placeholder="e.g., 1.00"/>
            </div>
            <div>
              <label style={lblStyle}>Sublimit of CC (LC/BG/WCDL)</label>
              <input style={inpStyle("sublimitCC")} type="number" step="0.01" value={f.sublimitCC} onChange={e=>set("sublimitCC",e.target.value)} placeholder="0.01"/>
            </div>
          </div>
          <div style={{fontSize:10,color:"#9CA3AF",marginTop:10}}>Numbers only. Use up to 2 decimals.</div>
        </div>

        {/* Upload Attachment */}
        <div style={{marginBottom:24}}>
          <div style={{fontSize:11,fontWeight:700,color:"#374151",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>Upload Attachment (Optional)</div>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <label style={{display:"inline-flex",alignItems:"center",gap:6,padding:"7px 14px",borderRadius:6,border:"1px solid #D1D5DB",background:"#F9FAFB",cursor:"pointer",fontSize:12,fontWeight:600,color:C.text}}>
              <Ic n="upload" s={13} c={C.muted}/> Choose File
              <input type="file" style={{display:"none"}} onChange={e=>set("attachment",e.target.files[0]?e.target.files[0].name:null)}/>
            </label>
            <span style={{fontSize:12,color:"#9CA3AF"}}>{f.attachment||"No file chosen"}</span>
          </div>
          <div style={{fontSize:10,color:"#9CA3AF",marginTop:5}}>Max ~10-15 MB recommended</div>
        </div>

        {/* Action buttons */}
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <button style={{...btn("primary"),padding:"10px 28px",fontSize:14,minWidth:90}} onClick={handleSubmit} disabled={busy}>{busy?"Saving...":"Submit"}</button>
          <button style={{...btn("outline"),padding:"10px 20px",fontSize:14}} onClick={reset}>Reset</button>
          <button style={{...btn("ghost"),padding:"10px 20px",fontSize:14,color:"#6B7280"}} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// FORM 2
function Form2({jobCode,existingBanks,onSubmit,onCancel}){
  const [banks,setBanks]=useState([{enabled:true,bank:"",branch:"",rm:"",amount:""}]);
  const [errors,setErrors]=useState([]);
  const [attachment,setAttachment]=useState(null);
  const addBank=()=>setBanks(p=>[...p,{enabled:true,bank:"",branch:"",rm:"",amount:""}]);
  const removeBank=(i)=>setBanks(p=>p.filter((_,j)=>j!==i));
  const setBank=(i,k,v)=>setBanks(p=>p.map((b,j)=>j===i?{...b,[k]:v}:b));
  const reset=()=>{setBanks([{enabled:true,bank:"",branch:"",rm:"",amount:""}]);setErrors([]);setAttachment(null);};
  const validate=()=>{
    const e=banks.map(b=>{
      if(!b.enabled) return {bank:"",branch:"",rm:"",amount:""};
      return {bank:!b.bank?"Required":"",branch:!b.branch?"Required":"",rm:!b.rm?"Required":"",amount:!b.amount?"Required":""};
    });
    setErrors(e);
    return e.every(r=>!r.bank&&!r.branch&&!r.rm&&!r.amount);
  };
  const handleSubmit=()=>{
    if(validate()){
      const activeBanks=banks.filter(b=>b.enabled).map(b=>({bank:b.bank,branch:b.branch,rm:b.rm,amount:b.amount}));
      onSubmit({banks:activeBanks});
    }
  };

  const inpF={width:"100%",padding:"8px 10px",border:"1.5px solid #D1D5DB",borderRadius:6,fontSize:12,color:C.text,background:"#fff",outline:"none",boxSizing:"border-box",fontFamily:"inherit"};
  const selF={...inpF,cursor:"pointer",appearance:"auto"};

  return(
    <div style={{maxWidth:620,margin:"0 auto"}}>
      {/* Header */}
      <div style={{background:"linear-gradient(135deg,#1557A0,#2196F3)",borderRadius:"12px 12px 0 0",padding:"18px 24px",display:"flex",alignItems:"center",gap:10}}>
        <div style={{width:10,height:10,borderRadius:"50%",background:"#fff",opacity:0.9}}/>
        <div>
          <div style={{fontSize:16,fontWeight:800,color:"#fff"}}>Add More Banks</div>
          <div style={{fontSize:11,color:"rgba(255,255,255,0.75)",marginTop:2}}>Already submitted: {existingBanks.length} bank(s). Add new banks below.</div>
        </div>
      </div>

      <div style={{background:"#fff",borderRadius:"0 0 12px 12px",border:"1px solid #E5E7EB",borderTop:"none",padding:"24px"}}>

        {/* Client Job Code */}
        <div style={{marginBottom:20}}>
          <div style={{fontSize:11,fontWeight:700,color:"#374151",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:6}}>Client Job Code</div>
          <div style={{padding:"9px 12px",border:"1.5px solid #D1D5DB",borderRadius:6,fontSize:13,fontWeight:700,color:C.primary,background:"#F8FAFC"}}>{jobCode}</div>
        </div>

        {/* Already Submitted Banks */}
        {existingBanks.length>0&&(
          <div style={{border:"1.5px solid #86EFAC",borderRadius:10,padding:"14px 16px",marginBottom:20,background:"#F0FDF4"}}>
            <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:10}}>
              <div style={{width:18,height:18,borderRadius:"50%",background:"#22C55E",display:"flex",alignItems:"center",justifyContent:"center"}}><Ic n="check" s={10} c="#fff"/></div>
              <span style={{fontWeight:700,fontSize:13,color:"#166534"}}>Already Submitted Banks ({existingBanks.length})</span>
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:8}}>
              {existingBanks.map((b,i)=>(
                <span key={i} style={{display:"inline-flex",alignItems:"center",gap:4,background:"#fff",border:"1px solid #BBF7D0",borderRadius:20,padding:"4px 12px",fontSize:11,fontWeight:600,color:"#166534"}}>
                  {b.bank} <span style={{color:"#9CA3AF",fontWeight:400}}>— {b.branch}</span> <span style={{color:"#7C3AED",fontWeight:700}}> &#8377;{b.amount} Cr</span>
                </span>
              ))}
            </div>
            <div style={{fontSize:10,color:"#4ADE80"}}>New banks added below will be added to the above list.</div>
          </div>
        )}

        {/* Bank Details */}
        <div style={{marginBottom:16}}>
          <div style={{fontSize:11,fontWeight:700,color:"#374151",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:12}}>Bank Details (Multiple Banks Can Be Added)</div>
          {banks.map((b,i)=>(
            <div key={i} style={{display:"grid",gridTemplateColumns:"auto 1fr 1fr 1fr 1fr auto",gap:8,alignItems:"center",marginBottom:8}}>
              {/* Checkbox */}
              <input type="checkbox" checked={b.enabled} onChange={e=>setBank(i,"enabled",e.target.checked)} style={{width:16,height:16,cursor:"pointer",accentColor:C.accent}}/>
              {/* Bank dropdown */}
              <div>
                <select style={{...selF,borderColor:(errors[i]&&errors[i].bank)?"#EF4444":"#D1D5DB",opacity:b.enabled?1:0.45}} value={b.bank} onChange={e=>setBank(i,"bank",e.target.value)} disabled={!b.enabled}>
                  <option value="">Select Bank</option>
                  {BANKS.map(o=><option key={o} value={o}>{o}</option>)}
                </select>
                {errors[i]&&errors[i].bank&&<div style={{fontSize:10,color:C.danger,marginTop:2}}>{errors[i].bank}</div>}
              </div>
              {/* Branch */}
              <div>
                <input style={{...inpF,borderColor:(errors[i]&&errors[i].branch)?"#EF4444":"#D1D5DB",opacity:b.enabled?1:0.45}} value={b.branch} onChange={e=>setBank(i,"branch",e.target.value)} placeholder="Branch Name" disabled={!b.enabled}/>
                {errors[i]&&errors[i].branch&&<div style={{fontSize:10,color:C.danger,marginTop:2}}>{errors[i].branch}</div>}
              </div>
              {/* RM */}
              <div>
                <input style={{...inpF,borderColor:(errors[i]&&errors[i].rm)?"#EF4444":"#D1D5DB",opacity:b.enabled?1:0.45}} value={b.rm} onChange={e=>setBank(i,"rm",e.target.value)} placeholder="RM Name" disabled={!b.enabled}/>
                {errors[i]&&errors[i].rm&&<div style={{fontSize:10,color:C.danger,marginTop:2}}>{errors[i].rm}</div>}
              </div>
              {/* Amount */}
              <div>
                <input style={{...inpF,borderColor:(errors[i]&&errors[i].amount)?"#EF4444":"#D1D5DB",opacity:b.enabled?1:0.45}} type="number" step="0.01" value={b.amount} onChange={e=>setBank(i,"amount",e.target.value)} placeholder="Loan Amt (₹ Cr)" disabled={!b.enabled}/>
                {errors[i]&&errors[i].amount&&<div style={{fontSize:10,color:C.danger,marginTop:2}}>{errors[i].amount}</div>}
              </div>
              {/* Remove */}
              {banks.length>1?(<button onClick={()=>removeBank(i)} style={{background:"none",border:"none",cursor:"pointer",color:"#EF4444",padding:"4px",fontSize:16,lineHeight:1,fontFamily:"inherit"}}>x</button>):(<div style={{width:20}}/>)}
            </div>
          ))}
        </div>

        {/* Add another bank button */}
        <button onClick={addBank} style={{width:"100%",padding:"10px",border:"1.5px dashed #93C5FD",borderRadius:8,background:"#F8FAFC",color:C.accent,fontWeight:700,fontSize:13,cursor:"pointer",fontFamily:"inherit",marginBottom:20,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
          <Ic n="plus" s={14} c={C.accent}/> Add another bank
        </button>

        {/* Upload Attachment */}
        <div style={{border:"1.5px dashed #D1D5DB",borderRadius:8,padding:"14px 16px",marginBottom:24}}>
          <div style={{fontSize:11,fontWeight:700,color:"#374151",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>Upload Attachment (Optional)</div>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <label style={{display:"inline-flex",alignItems:"center",gap:6,padding:"7px 14px",borderRadius:6,border:"1px solid #D1D5DB",background:"#F9FAFB",cursor:"pointer",fontSize:12,fontWeight:600,color:C.text}}>
              <Ic n="upload" s={13} c={C.muted}/> Choose File
              <input type="file" style={{display:"none"}} onChange={e=>setAttachment(e.target.files[0]?e.target.files[0].name:null)}/>
            </label>
            <span style={{fontSize:12,color:"#9CA3AF"}}>{attachment||"No File chosen"}</span>
          </div>
          <div style={{fontSize:10,color:"#9CA3AF",marginTop:6}}>Max ~ 10-15 MB recommended</div>
        </div>

        {/* Action Buttons */}
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <button style={{...btn("primary"),padding:"10px 28px",fontSize:14,minWidth:90}} onClick={handleSubmit}>Submit</button>
          <button style={{...btn("outline"),padding:"10px 20px",fontSize:14}} onClick={reset}>Reset</button>
          <button style={{...btn("ghost"),padding:"10px 20px",fontSize:14,color:"#6B7280"}} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// STEP TRACKER (FMS1 — same as before, no bank)
function StepTracker({stepDef,stepData,color,onChange,canEdit=true}){
  const [exp,setExp]=useState(null);
  return(
    <div style={{padding:"20px"}}>
      {stepDef.map((step,idx)=>{
        const d=stepData[step.id]||{};
        const over=isOverdue(d.planned,d.status);
        const isExp=exp===step.id;
        return(
          <div key={step.id} style={{borderRadius:10,border:"1.5px solid "+(over?"#FCA5A5":isExp?color:C.border),marginBottom:10,overflow:"hidden",background:over?"#FFFBFB":"#fff",transition:"all 0.2s"}}>
            <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 18px",cursor:"pointer",background:isExp?"linear-gradient(135deg,"+color+"11,"+color+"06)":"transparent"}} onClick={()=>setExp(isExp?null:step.id)}>
              <div style={{width:28,height:28,borderRadius:"50%",background:d.status==="Completed"?"#DCFCE7":d.status==="N/A"?"#F3F4F6":over?"#FEE2E2":"#EFF6FF",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <span style={{fontWeight:800,fontSize:12,color:d.status==="Completed"?"#166534":d.status==="N/A"?"#6B7280":over?"#B91C1C":color}}>{step.id}</span>
              </div>
              <div style={{flex:1}}>
                <div style={{fontWeight:700,fontSize:13,color:C.text}}>{step.name}</div>
                <div style={{display:"flex",gap:8,marginTop:4,flexWrap:"wrap",alignItems:"center"}}>
                  <Badge status={d.status||"Pending"}/>
                  {d.assignedTo&&<span style={{fontSize:11,color:C.muted}}>{d.assignedTo}</span>}
                  {d.planned&&<span style={{fontSize:11,color:C.muted}}>Plan: {d.planned}</span>}
                  {d.actual&&<span style={{fontSize:11,color:C.success}}>Done: {d.actual}</span>}
                  <DaysBadge planned={d.planned} status={d.status||"Pending"}/>
                  {(step.subSteps||[]).length>0&&(()=>{const sd=d.subStepsDone||{};const tot=(step.subSteps||[]).length;const dc=Object.values(sd).filter(Boolean).length;return(<span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:10,background:dc===tot?"#DCFCE7":"#F1F5F9",color:dc===tot?"#166534":C.muted,border:"1px solid "+(dc===tot?"#86EFAC":C.border)}}>{dc}/{tot} ✓</span>);})()}
                </div>
              </div>
              <span style={{fontSize:13,color:C.muted}}>{isExp?"v":">"}</span>
            </div>
            {isExp&&(
              <div style={{padding:"16px 20px",borderTop:"1px solid "+C.border,background:"#FAFBFF"}}>
                {!canEdit&&<div style={{display:"flex",alignItems:"center",gap:6,padding:"8px 12px",background:"#F8FAFC",border:"1px solid #CBD5E1",borderRadius:8,marginBottom:12,fontSize:12,color:"#64748B"}}><Ic n="lock" s={13} c="#94A3B8"/> View Only — Contact Admin to edit this step</div>}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:12,marginBottom:12}}>
                  <div><label style={lbl}>Status</label><select style={{...sel,opacity:canEdit?1:0.7}} disabled={!canEdit} value={d.status||"Pending"} onChange={e=>canEdit&&onChange(step.id,"status",e.target.value)}>{STATUS_LIST.map(s=><option key={s}>{s}</option>)}</select></div>
                  <div><label style={lbl}>Assigned To</label><select style={{...sel,opacity:canEdit?1:0.7}} disabled={!canEdit} value={d.assignedTo||""} onChange={e=>canEdit&&onChange(step.id,"assignedTo",e.target.value)}><option value="">Select...</option>{ALL_MEMBERS.map(m=><option key={m}>{m}</option>)}</select></div>
                  <div>
                    <label style={lbl}>Planned Date {idx===0&&!d.planned?<span style={{fontSize:9,background:"#EFF6FF",color:"#1E40AF",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Response</span>:null}</label>
                    <input type="date" readOnly={!canEdit} style={{...inp,borderColor:d.planned?"#86EFAC":inp.borderColor,opacity:canEdit?1:0.7,cursor:canEdit?"text":"default"}} value={d.planned||""} onChange={e=>canEdit&&onChange(step.id,"planned",e.target.value)}/>
                  </div>
                  <div>
                    <label style={lbl}>Actual Date <span style={{fontSize:9,background:"#F0FDF4",color:"#166534",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Complete</span></label>
                    <input type="date" readOnly={!canEdit} style={{...inp,borderColor:d.actual?"#86EFAC":inp.borderColor,opacity:canEdit?1:0.7,cursor:canEdit?"text":"default"}} value={d.actual||""} onChange={e=>canEdit&&onChange(step.id,"actual",e.target.value)}/>
                  </div>
                </div>
                <div><label style={lbl}>Remarks</label><input style={{...inp,opacity:canEdit?1:0.7}} readOnly={!canEdit} value={d.remarks||""} onChange={e=>canEdit&&onChange(step.id,"remarks",e.target.value)} placeholder={canEdit?"Add remarks...":"(View Only)"}/></div>
                {/* Sub-steps checklist — interactive */}
                {(step.subSteps||[]).length>0&&(()=>{
                  const done=d.subStepsDone||{};
                  const total=(step.subSteps||[]).length;
                  const doneCount=Object.values(done).filter(Boolean).length;
                  const allDone=doneCount===total;
                  return(
                    <div style={{marginTop:12,padding:"12px 14px",background:"#F8FAFC",borderRadius:8,border:"1px solid "+(allDone?"#86EFAC":C.border)}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
                        <div style={{fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px"}}>Sub-steps Checklist</div>
                        <span style={{fontSize:11,fontWeight:700,color:allDone?"#166534":C.muted,background:allDone?"#DCFCE7":"#F1F5F9",padding:"2px 8px",borderRadius:10}}>{doneCount}/{total} done</span>
                      </div>
                      {(step.subSteps||[]).map((ss)=>{
                        const isChecked=!!done[ss.id];
                        return(
                          <div key={ss.id} onClick={()=>{
                            if(!canEdit) return;
                            const newDone={...done,[ss.id]:!isChecked};
                            const newDoneCount=Object.values(newDone).filter(Boolean).length;
                            onChange(step.id,"subStepsDone",newDone);
                            // If all sub-steps checked → auto set status to In Progress (or Completed if user confirms)
                            if(newDoneCount===total && d.status!=="Completed"){
                              onChange(step.id,"subStepsDone",newDone);
                            }
                          }} style={{display:"flex",alignItems:"center",gap:10,marginBottom:7,cursor:canEdit?"pointer":"default",padding:"6px 8px",borderRadius:6,background:isChecked?"#F0FDF4":"#fff",border:"1px solid "+(isChecked?"#86EFAC":"#E5E7EB"),transition:"all 0.15s"}}>
                            <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(isChecked?"#22C55E":C.border),background:isChecked?"#22C55E":"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                              {isChecked&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            <span style={{fontSize:12,color:isChecked?"#166534":C.text,textDecoration:isChecked?"line-through":"none",fontWeight:isChecked?600:400,transition:"all 0.15s"}}>{ss.name}</span>
                          </div>
                        );
                      })}
                      {allDone&&d.status!=="Completed"&&canEdit&&(
                        <div style={{marginTop:8,padding:"6px 10px",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:6,fontSize:11,color:"#92650A",display:"flex",alignItems:"center",gap:6}}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                          All sub-steps done! Mark this step as <strong style={{cursor:"pointer",textDecoration:"underline"}} onClick={()=>onChange(step.id,"status","Completed")}>Completed</strong>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// BANK-WISE FMS2 STEP TRACKER (new — per bank)
function BankWiseFms2Tracker({banks,bankFms2,onChange,canEdit=true,fms2Steps:f2s}){
  const fms2Steps=f2s||getFms2Steps();
  const [selBank,setSelBank]=useState(0);
  const [exp,setExp]=useState(null);
  const bankData=bankFms2[selBank]||initSteps(fms2Steps);
  const bankPct=banks.map((_,i)=>calcPct(bankFms2[i]||initSteps(fms2Steps),fms2Steps));

  return(
    <div style={{padding:"20px"}}>
      {/* Bank selector tabs */}
      <div style={{display:"flex",gap:8,marginBottom:20,flexWrap:"wrap"}}>
        {banks.map((b,i)=>(
          <button key={i} onClick={()=>{setSelBank(i);setExp(null);}} style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"10px 16px",borderRadius:10,border:"2px solid "+(selBank===i?C.accent:C.border),background:selBank===i?"#EFF6FF":"#fff",cursor:"pointer",fontFamily:"inherit",minWidth:130,transition:"all 0.15s"}}>
            <span style={{fontWeight:800,fontSize:12,color:selBank===i?C.accent:C.text}}>{b.bank}</span>
            <span style={{fontSize:10,color:C.muted,marginTop:2}}>{b.branch}</span>
            <div style={{marginTop:6,display:"flex",alignItems:"center",gap:6}}>
              <div style={{width:50,height:5,background:"#E5E7EB",borderRadius:3,overflow:"hidden"}}><div style={{width:bankPct[i]+"%",height:"100%",background:bankPct[i]>=75?"#22C55E":bankPct[i]>=40?"#3B82F6":"#F59E0B",borderRadius:3}}/></div>
              <span style={{fontSize:10,fontWeight:700,color:bankPct[i]>=75?"#166534":bankPct[i]>=40?C.accent:C.warning}}>{bankPct[i]}%</span>
            </div>
          </button>
        ))}
      </div>

      {/* Selected bank header */}
      <div style={{background:"linear-gradient(135deg,#EFF6FF,#DBEAFE)",border:"1px solid #BFDBFE",borderRadius:10,padding:"12px 16px",marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div>
          <div style={{fontWeight:800,fontSize:14,color:C.primary}}><Ic n="bank" s={14} c={C.primary}/> {banks[selBank].bank}</div>
          <div style={{fontSize:12,color:C.muted,marginTop:2}}>Branch: {banks[selBank].branch} | RM: {banks[selBank].rm} | Rs.{banks[selBank].amount} Cr</div>
        </div>
        <div style={{textAlign:"right"}}>
          <div style={{fontSize:20,fontWeight:900,color:bankPct[selBank]>=75?"#166534":bankPct[selBank]>=40?C.accent:C.warning}}>{bankPct[selBank]}%</div>
          <div style={{fontSize:10,color:C.muted}}>FMS2 Complete</div>
        </div>
      </div>

      {/* Steps for selected bank */}
      {fms2Steps.map((step)=>{
        const d=bankData[step.id]||{};
        const over=isOverdue(d.planned,d.status);
        const isExp=exp===step.id;
        return(
          <div key={step.id} style={{borderRadius:10,border:"1.5px solid "+(over?"#FCA5A5":isExp?C.accent:C.border),marginBottom:10,overflow:"hidden",background:over?"#FFFBFB":"#fff",transition:"all 0.2s"}}>
            <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 18px",cursor:"pointer",background:isExp?"linear-gradient(135deg,"+C.accent+"11,"+C.accent+"06)":"transparent"}} onClick={()=>setExp(isExp?null:step.id)}>
              <div style={{width:28,height:28,borderRadius:"50%",background:d.status==="Completed"?"#DCFCE7":d.status==="N/A"?"#F3F4F6":over?"#FEE2E2":"#EFF6FF",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <span style={{fontWeight:800,fontSize:12,color:d.status==="Completed"?"#166534":d.status==="N/A"?"#6B7280":over?"#B91C1C":C.accent}}>{step.id}</span>
              </div>
              <div style={{flex:1}}>
                <div style={{fontWeight:700,fontSize:13,color:C.text}}>{step.name}</div>
                <div style={{display:"flex",gap:8,marginTop:4,flexWrap:"wrap",alignItems:"center"}}>
                  <Badge status={d.status||"Pending"}/>
                  {d.assignedTo&&<span style={{fontSize:11,color:C.muted}}>{d.assignedTo}</span>}
                  {d.planned&&<span style={{fontSize:11,color:C.muted}}>Plan: {d.planned}</span>}
                  {d.actual&&<span style={{fontSize:11,color:C.success}}>Done: {d.actual}</span>}
                  <DaysBadge planned={d.planned} status={d.status||"Pending"}/>
                  {(step.subSteps||[]).length>0&&(()=>{const sd=d.subStepsDone||{};const tot=(step.subSteps||[]).length;const dc=Object.values(sd).filter(Boolean).length;return(<span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:10,background:dc===tot?"#DCFCE7":"#F1F5F9",color:dc===tot?"#166534":C.muted,border:"1px solid "+(dc===tot?"#86EFAC":C.border)}}>{dc}/{tot} ✓</span>);})()}
                </div>
              </div>
              <span style={{fontSize:13,color:C.muted}}>{isExp?"v":">"}</span>
            </div>
            {isExp&&(
              <div style={{padding:"16px 20px",borderTop:"1px solid "+C.border,background:"#FAFBFF"}}>
                {!canEdit&&<div style={{display:"flex",alignItems:"center",gap:6,padding:"8px 12px",background:"#F8FAFC",border:"1px solid #CBD5E1",borderRadius:8,marginBottom:12,fontSize:12,color:"#64748B"}}><Ic n="lock" s={13} c="#94A3B8"/> View Only — Contact Admin to edit this step</div>}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:12,marginBottom:12}}>
                  <div><label style={lbl}>Status</label><select style={{...sel,opacity:canEdit?1:0.7}} disabled={!canEdit} value={d.status||"Pending"} onChange={e=>canEdit&&onChange(selBank,step.id,"status",e.target.value)}>{STATUS_LIST.map(s=><option key={s}>{s}</option>)}</select></div>
                  <div><label style={lbl}>Assigned To</label><select style={{...sel,opacity:canEdit?1:0.7}} disabled={!canEdit} value={d.assignedTo||""} onChange={e=>canEdit&&onChange(selBank,step.id,"assignedTo",e.target.value)}><option value="">Select...</option>{ALL_MEMBERS.map(m=><option key={m}>{m}</option>)}</select></div>
                  <div>
                    <label style={lbl}>Planned Date {step.id===9&&!d.planned?<span style={{fontSize:9,background:"#EFF6FF",color:"#1E40AF",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Response</span>:null}</label>
                    <input type="date" readOnly={!canEdit} style={{...inp,borderColor:d.planned?"#86EFAC":inp.borderColor,opacity:canEdit?1:0.7,cursor:canEdit?"text":"default"}} value={d.planned||""} onChange={e=>canEdit&&onChange(selBank,step.id,"planned",e.target.value)}/>
                  </div>
                  <div>
                    <label style={lbl}>Actual Date <span style={{fontSize:9,background:"#F0FDF4",color:"#166534",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Complete</span></label>
                    <input type="date" readOnly={!canEdit} style={{...inp,borderColor:d.actual?"#86EFAC":inp.borderColor,opacity:canEdit?1:0.7,cursor:canEdit?"text":"default"}} value={d.actual||""} onChange={e=>canEdit&&onChange(selBank,step.id,"actual",e.target.value)}/>
                  </div>
                </div>
                <div><label style={lbl}>Remarks</label><input style={{...inp,opacity:canEdit?1:0.7}} readOnly={!canEdit} value={d.remarks||""} onChange={e=>canEdit&&onChange(selBank,step.id,"remarks",e.target.value)} placeholder={canEdit?"Add remarks...":"(View Only)"}/></div>
                {/* Sub-steps checklist — interactive */}
                {(step.subSteps||[]).length>0&&(()=>{
                  const done=d.subStepsDone||{};
                  const total=(step.subSteps||[]).length;
                  const doneCount=Object.values(done).filter(Boolean).length;
                  const allDone=doneCount===total;
                  return(
                    <div style={{marginTop:12,padding:"12px 14px",background:"#F8FAFC",borderRadius:8,border:"1px solid "+(allDone?"#86EFAC":C.border)}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
                        <div style={{fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px"}}>Sub-steps Checklist</div>
                        <span style={{fontSize:11,fontWeight:700,color:allDone?"#166534":C.muted,background:allDone?"#DCFCE7":"#F1F5F9",padding:"2px 8px",borderRadius:10}}>{doneCount}/{total} done</span>
                      </div>
                      {(step.subSteps||[]).map((ss)=>{
                        const isChecked=!!done[ss.id];
                        return(
                          <div key={ss.id} onClick={()=>{
                            if(!canEdit) return;
                            const newDone={...done,[ss.id]:!isChecked};
                            onChange(selBank,step.id,"subStepsDone",newDone);
                          }} style={{display:"flex",alignItems:"center",gap:10,marginBottom:7,cursor:canEdit?"pointer":"default",padding:"6px 8px",borderRadius:6,background:isChecked?"#F0FDF4":"#fff",border:"1px solid "+(isChecked?"#86EFAC":"#E5E7EB"),transition:"all 0.15s"}}>
                            <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(isChecked?"#22C55E":C.border),background:isChecked?"#22C55E":"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                              {isChecked&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            <span style={{fontSize:12,color:isChecked?"#166534":C.text,textDecoration:isChecked?"line-through":"none",fontWeight:isChecked?600:400,transition:"all 0.15s"}}>{ss.name}</span>
                          </div>
                        );
                      })}
                      {allDone&&d.status!=="Completed"&&canEdit&&(
                        <div style={{marginTop:8,padding:"6px 10px",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:6,fontSize:11,color:"#92650A",display:"flex",alignItems:"center",gap:6}}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                          All sub-steps done! Mark as <strong style={{cursor:"pointer",textDecoration:"underline"}} onClick={()=>onChange(selBank,step.id,"status","Completed")}>Completed</strong>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// STEP DASHBOARD (per-project, bank-wise FMS2)
function StepDashboard({data,fms1Steps:f1s,fms2Steps:f2s}){
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const banks=(data.form2Data&&data.form2Data.banks)||[];
  const fms2Active=data.form2Submitted&&banks.length>0;

  // Build dash columns dynamically from actual configured steps
  const FMS1_DASH=fms1Steps.map(s=>({id:s.id,short:s.name.split(" ").slice(0,2).join("").slice(0,4)}));
  const FMS2_DASH=fms2Steps.map(s=>({id:s.id,short:s.name.split(" ").slice(0,1).join("").slice(0,4)}));

  const CS={done:{bg:"#DCFCE7",tc:"#166534",fw:700},na:{bg:"#F1F5F9",tc:"#64748B",fw:700},inprog:{bg:"#FEF9C3",tc:"#92650A",fw:700},pending:{bg:"#EFF6FF",tc:"#1D4ED8",fw:500},overdue:{bg:"#FEE2E2",tc:"#B91C1C",fw:700},empty:{bg:"#FAFAFA",tc:"#D1D5DB",fw:400}};

  const getCell=(stepData,sid)=>{
    const d=(stepData&&stepData[sid])||{};
    const st=d.status||"Pending";
    if(st==="Completed") return {v:d.actual||"Done",type:"done"};
    if(st==="N/A") return {v:"NA",type:"na"};
    if(st==="In Progress") return {v:"Prog.",type:"inprog"};
    if(d.planned){const diff=daysDiff(d.planned);if(diff!==null&&diff>0)return {v:d.planned,type:"overdue"};}
    if(d.planned) return {v:d.planned,type:"pending"};
    return {v:"—",type:"empty"};
  };

  const tdS={padding:"7px 5px",textAlign:"center",fontSize:9,border:"1px solid #E5E7EB"};
  const thS={padding:"6px 4px",textAlign:"center",fontSize:9,fontWeight:800,border:"1px solid #E5E7EB",whiteSpace:"nowrap"};

  const fms2Rows=fms2Active?banks.length:1;

  return(
    <div style={{padding:"20px",overflowX:"auto"}}>
      <div style={{fontWeight:800,fontSize:15,color:C.text,marginBottom:12}}>Bank-wise Step Dashboard</div>
      <table style={{borderCollapse:"collapse",fontSize:11,minWidth:900}}>
        <thead>
          <tr>
            <th colSpan={2} style={{...thS,background:"#0D2137",color:"#fff",textAlign:"left",padding:"8px 10px"}}>Details</th>
            <th colSpan={FMS1_DASH.length+1} style={{...thS,background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff"}}>FMS1</th>
            <th colSpan={FMS2_DASH.length+1} style={{...thS,background:"linear-gradient(135deg,#1557A0,#2196F3)",color:"#fff"}}>FMS2 — Bank Wise</th>
          </tr>
          <tr style={{background:"#F8FAFC"}}>
            <th style={{...thS,background:"#F1F5F9",minWidth:80,textAlign:"left",padding:"6px 8px"}}>Bank</th>
            <th style={{...thS,background:"#F1F5F9",minWidth:60}}>Amt(Cr)</th>
            {FMS1_DASH.map(s=><th key={s.id} style={{...thS,background:"#FFFBEB",color:"#92650A",minWidth:46}}>{s.short}<div style={{fontSize:8,fontWeight:400,color:"#B45309"}}>S{s.id}</div></th>)}
            <th style={{...thS,background:"#FEF3C7",color:"#92650A",minWidth:46}}>FMS1%</th>
            {FMS2_DASH.map(s=><th key={s.id} style={{...thS,background:"#EFF6FF",color:"#1E40AF",minWidth:40}}>{s.short}<div style={{fontSize:8,fontWeight:400,color:"#3B82F6"}}>S{s.id}</div></th>)}
            <th style={{...thS,background:"#DBEAFE",color:"#1E40AF",minWidth:46}}>FMS2%</th>
          </tr>
        </thead>
        <tbody>
          {fms2Active?banks.map((bank,bi)=>{
            const bd=data.bankFms2[bi]||initSteps(fms2Steps);
            const bp=calcPct(bd,fms2Steps);
            const p1=calcPct(data.fms1,fms1Steps);
            return(
              <tr key={bi} style={{background:bi%2===0?"#fff":"#FAFBFE"}}>
                <td style={{...tdS,textAlign:"left",padding:"7px 8px",fontWeight:700,fontSize:11,color:C.text,borderRight:"1px solid "+C.border}}>{bank.bank}<div style={{fontSize:9,color:C.muted,fontWeight:400}}>{bank.branch}</div></td>
                <td style={{...tdS,fontWeight:700,color:"#7C3AED",fontSize:10}}>Rs.{bank.amount}</td>
                {FMS1_DASH.map(s=>{const cv=getCell(data.fms1,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cv.type==="done"?"✓":cv.type==="na"?"NA":cv.v==="—"?"—":cv.v.slice(-5)}</td>);})}
                <td style={{...tdS,background:"#FEF3C7",fontWeight:800,color:p1>=75?"#166534":p1>=40?"#92650A":"#B91C1C",fontSize:11}}>{p1}%</td>
                {FMS2_DASH.map(s=>{const cv=getCell(bd,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cv.type==="done"?"✓":cv.type==="na"?"NA":cv.v==="—"?"—":cv.v.slice(-5)}</td>);})}
                <td style={{...tdS,background:"#DBEAFE",fontWeight:800,color:bp>=75?"#166534":bp>=40?"#1D4ED8":"#B91C1C",fontSize:11}}>{bp}%</td>
              </tr>
            );
          }):(
            <tr>
              <td style={{...tdS,textAlign:"left",padding:"7px 8px"}}>—</td>
              <td style={tdS}>—</td>
              {FMS1_DASH.map(s=>{const cv=getCell(data.fms1,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cv.type==="done"?"✓":cv.type==="na"?"NA":cv.v==="—"?"—":cv.v.slice(-5)}</td>);})}
              <td style={{...tdS,background:"#FEF3C7",fontWeight:800,color:C.warning}}>{calcPct(data.fms1,fms1Steps)}%</td>
              {FMS2_DASH.map(s=><td key={s.id} style={{...tdS,background:"#F8FAFC",color:"#CBD5E1"}}>🔒</td>)}
              <td style={{...tdS,background:"#F8FAFC",color:"#CBD5E1",fontSize:10}}>N/A</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Summary */}
      {fms2Active&&(
        <div style={{marginTop:16,display:"flex",gap:12,flexWrap:"wrap"}}>
          {banks.map((bank,bi)=>{
            const bd=data.bankFms2[bi]||initSteps(fms2Steps);
            const bp=calcPct(bd,fms2Steps);
            const done=fms2Steps.filter(s=>(bd[s.id]&&bd[s.id].status)==="Completed").length;
            const ovd=fms2Steps.filter(s=>isOverdue((bd[s.id]&&bd[s.id].planned)||(bd[s.id]&&bd[s.id].status)||"")).length;
            return(
              <div key={bi} style={{background:"#fff",border:"1px solid "+C.border,borderRadius:10,padding:"12px 16px",minWidth:160}}>
                <div style={{fontWeight:800,fontSize:12,color:C.primary,marginBottom:4}}>{bank.bank}</div>
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}><Ring val={bp} size={44} color={bp>=75?"#22C55E":bp>=40?C.accent:C.warning}/><div><div style={{fontSize:12,fontWeight:700,color:C.text}}>{done}/{fms2Steps.length} done</div>{ovd>0&&<div style={{fontSize:10,color:C.danger}}>⚠ {ovd} overdue</div>}</div></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// CASE DETAIL
function CaseDetail({c,onBack,onSave,onDelete,canEdit=true,isAdmin=false,fms1Steps:f1s,fms2Steps:f2s}){
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const [tab,setTab]=useState("response");
  const [data,setData]=useState(()=>{
    const d={...c};
    // Ensure all current step IDs exist (handles newly added steps from Settings)
    const fms1Init=initSteps(fms1Steps);
    d.fms1={...fms1Init,...(d.fms1||{})};
    if(d.form2Submitted&&d.form2Data&&d.form2Data.banks){
      if(!d.bankFms2) d.bankFms2=initBankFms2(d.form2Data.banks,fms2Steps);
      else{
        const bankCount=(d.form2Data.banks||[]).length;
        for(let i=0;i<bankCount;i++){
          const bankInit=initSteps(fms2Steps);
          d.bankFms2[i]={...bankInit,...(d.bankFms2[i]||{})};
        }
      }
    }
    return d;
  });
  const [saved,setSaved]=useState(false);
  const [showForm2,setShowForm2]=useState(false);
  const [confirmDel,setConfirmDel]=useState(false);

  const banks=(data.form2Data&&data.form2Data.banks)||[];
  const p1=calcPct(data.fms1,fms1Steps);
  const p2=data.form2Submitted?calcBankFms2Pct(data.bankFms2,banks,fms2Steps):0;
  const fms1Done=p1===100;

  const updFms1=(stepId,field,val)=>setData(p=>{
    const updStep={...p.fms1[stepId],[field]:val};
    // Auto actual date when Completed
    if(field==="status"&&val==="Completed"&&!updStep.actual){updStep.actual=todayStr();}
    let newFms1={...p.fms1,[stepId]:updStep};
    // Auto-chain: only for status/actual changes, NOT subStepsDone
    if(field!=="subStepsDone"){
      const autoActual=field==="actual"?val:(field==="status"&&val==="Completed"?todayStr():null);
      if(autoActual){
        // Use step.nextLink if set, else fall back to next in array order
        const curStep=fms1Steps.find(s=>s.id===stepId);
        let nextId=null;
        if(curStep&&curStep.nextLink!=null){
          nextId=curStep.nextLink;
        } else {
          const allIds=fms1Steps.map(s=>s.id);
          const idx=allIds.indexOf(stepId);
          if(idx>=0&&idx<allIds.length-1) nextId=allIds[idx+1];
        }
        if(nextId!=null&&(!newFms1[nextId]||!newFms1[nextId].planned)){
          newFms1={...newFms1,[nextId]:{...(newFms1[nextId]||{}),planned:autoActual}};
        }
      }
    }
    return {...p,fms1:newFms1};
  });
  const updBankFms2=(bankIdx,stepId,field,val)=>setData(p=>{
    const prevBank=p.bankFms2[bankIdx]||{};
    const updStep={...(prevBank[stepId]||{}),[field]:val};
    if(field==="status"&&val==="Completed"&&!updStep.actual){updStep.actual=todayStr();}
    let newBank={...prevBank,[stepId]:updStep};
    // Auto-chain: only for status/actual, NOT subStepsDone
    if(field!=="subStepsDone"){
      const autoActual=field==="actual"?val:(field==="status"&&val==="Completed"?todayStr():null);
      if(autoActual){
        // Use step.nextLink if set, else fall back to next in array order
        const curStep=fms2Steps.find(s=>s.id===stepId);
        let nextId=null;
        if(curStep&&curStep.nextLink!=null){
          nextId=curStep.nextLink;
        } else {
          const allIds=fms2Steps.map(s=>s.id);
          const idx=allIds.indexOf(stepId);
          if(idx>=0&&idx<allIds.length-1) nextId=allIds[idx+1];
        }
        if(nextId!=null&&(!newBank[nextId]||!newBank[nextId].planned)){
          newBank={...newBank,[nextId]:{...(newBank[nextId]||{}),planned:autoActual}};
        }
      }
    }
    return {...p,bankFms2:{...p.bankFms2,[bankIdx]:newBank}};
  });
  const handleSave=()=>{onSave(data);setSaved(true);setTimeout(()=>setSaved(false),2000);};

  const overdueCount=[...fms1Steps].filter(step=>{const d=data.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length
    +(data.form2Submitted?banks.reduce((sum,_,bi)=>sum+fms2Steps.filter(step=>{const bd=(data.bankFms2&&data.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0);

  if(showForm2&&canEdit) return(
    <div>
      <button style={{...btn("ghost"),marginBottom:20}} onClick={()=>setShowForm2(false)}><Ic n="back" s={16} c={C.muted}/> Back to Project</button>
      <Form2 jobCode={data.id} existingBanks={banks} onSubmit={(form2Data)=>{
        const prevBanks=banks;
        const mergedBanks=[...prevBanks,...form2Data.banks];
        const prevBankFms2=data.bankFms2||{};
        const newBankFms2={...prevBankFms2};
        form2Data.banks.forEach((_,i)=>{
          const stepInit=initSteps(fms2Steps);
          // Auto-set Step 9 planned date = today on FMS2 response (bank submission)
          stepInit[9]={...stepInit[9],planned:todayStr()};
          newBankFms2[prevBanks.length+i]=stepInit;
        });
        const updated={...data,form2Submitted:true,form2Data:{banks:mergedBanks},bankFms2:newBankFms2};
        setData(updated);onSave(updated);setShowForm2(false);setTab("fms2");
      }} onCancel={()=>setShowForm2(false)}/>
    </div>
  );

  const tabs=[
    {key:"response",label:"Response"},
    {key:"fms1",label:"FMS1 — Steps 1-8"},
    {key:"fms2",label:"FMS2 — Steps 9-18",locked:!data.form2Submitted},
    {key:"timeline",label:"Timeline"},
    {key:"stepdash",label:"Step Dashboard"},
    {key:"info",label:"Project Info"},
  ];

  return(
    <div>
      {confirmDel&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center"}}>
          <div style={{background:"#fff",borderRadius:16,padding:"32px 36px",maxWidth:420,width:"90%",boxShadow:"0 20px 60px rgba(0,0,0,0.25)",textAlign:"center"}}>
            <div style={{width:56,height:56,background:"#FEE2E2",borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px"}}><Ic n="trash" s={26} c="#B91C1C"/></div>
            <div style={{fontSize:18,fontWeight:800,color:"#1A2B45",marginBottom:8}}>Delete Project?</div>
            <div style={{fontSize:13,color:"#6B7A99",marginBottom:24,lineHeight:1.5}}>Are you sure you want to permanently delete <strong>"{data.clientName}"</strong> ({data.id})?</div>
            <div style={{display:"flex",gap:12,justifyContent:"center"}}>
              <button style={{...btn("outline"),minWidth:100}} onClick={()=>setConfirmDel(false)}>Cancel</button>
              <button style={{...btn("danger"),minWidth:140}} onClick={()=>onDelete(data.id)}><Ic n="trash" s={14} c="#B91C1C"/> Yes, Delete</button>
            </div>
          </div>
        </div>
      )}
      <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:20}}>
        <button style={btn("ghost")} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>
        <div style={{flex:1}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <div style={{fontSize:22,fontWeight:800,color:C.text}}>{data.clientName}</div>
            {overdueCount>0&&<span style={{display:"inline-flex",alignItems:"center",gap:4,padding:"3px 10px",borderRadius:20,background:"#FEE2E2",color:"#B91C1C",fontSize:11,fontWeight:700}}><Ic n="alert" s={11} c="#B91C1C"/> {overdueCount} Overdue</span>}
          </div>
          <div style={{fontSize:13,color:C.muted,marginTop:2}}>{data.id} · {data.proposalType} · {data.teamLeader}</div>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"flex-end",alignItems:"center"}}>
          {!canEdit&&<span style={{display:"inline-flex",alignItems:"center",gap:5,padding:"6px 12px",borderRadius:20,background:"#F1F5F9",border:"1px solid #CBD5E1",fontSize:12,fontWeight:700,color:"#475569"}}><Ic n="eye" s={13} c="#64748B"/> View Only</span>}
          {isAdmin&&<button style={{...btn("danger"),padding:"8px 14px"}} onClick={()=>setConfirmDel(true)}><Ic n="trash" s={14} c="#B91C1C"/> Delete</button>}
          {canEdit&&!data.form2Submitted&&fms1Done&&<button style={btn("warning")} onClick={()=>setShowForm2(true)}><Ic n="bell" s={14} c="#fff"/> FMS1 Done! Submit to Bank</button>}
          {canEdit&&!data.form2Submitted&&!fms1Done&&<button style={btn("success")} onClick={()=>setShowForm2(true)}><Ic n="bank" s={14} c="#fff"/> Submit Set to Bank</button>}
          {canEdit&&data.form2Submitted&&<button style={{...btn("outline"),padding:"8px 14px",borderColor:C.accent,color:C.accent}} onClick={()=>setShowForm2(true)}><Ic n="plus" s={14} c={C.accent}/> Add More Banks</button>}
          {canEdit&&<button style={btn(saved?"success":"primary")} onClick={handleSave}><Ic n="save" s={14} c="#fff"/> {saved?"Saved!":"Save Changes"}</button>}
        </div>
      </div>

      {fms1Done&&!data.form2Submitted&&(
        <div style={{background:"linear-gradient(135deg,#FFF8E7,#FEF3C7)",border:"1.5px solid #FCD34D",borderRadius:12,padding:"14px 20px",marginBottom:18,display:"flex",alignItems:"center",gap:12}}>
          <Ic n="bell" s={20} c="#92650A"/>
          <div style={{flex:1}}><div style={{fontWeight:800,color:"#92650A",fontSize:14}}>FMS1 100% Complete! Time to Submit Set to Bank</div><div style={{fontSize:12,color:"#78350F",marginTop:2}}>All 8 steps completed. Submit Form 2 to activate FMS2 bank-wise processing.</div></div>
          {canEdit&&<button style={btn("warning")} onClick={()=>setShowForm2(true)}><Ic n="bank" s={14} c="#fff"/> Submit Now</button>}
        </div>
      )}

      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:20}}>
        {[{label:"FMS1 Progress",desc:"Steps 1-8 — Document Collection",pct:p1,color:C.warning,key:"fms1"},{label:"FMS2 Progress",desc:"Steps 9-18 — Bank-wise Processing ("+banks.length+" bank"+(banks.length===1?"":"s")+")",pct:p2,color:C.accent,key:"fms2"}].map(it=>(
          <Card key={it.label}>
            <div style={{padding:"16px 20px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div>
                  <div style={{fontWeight:800,fontSize:15,color:C.text}}>{it.label}</div>
                  <div style={{fontSize:12,color:C.muted,marginTop:2}}>{it.desc}</div>
                  {it.key==="fms2"&&!data.form2Submitted&&<div style={{fontSize:11,color:C.muted,marginTop:4,fontStyle:"italic"}}>Form 2 not yet submitted</div>}
                  {it.key==="fms2"&&data.form2Submitted&&banks.length>0&&(
                    <div style={{display:"flex",gap:8,marginTop:6,flexWrap:"wrap"}}>
                      {banks.map((_,i)=>{const bp=calcPct(data.bankFms2[i]||initSteps(fms2Steps),fms2Steps);return(<span key={i} style={{fontSize:10,fontWeight:700,background:"#EFF6FF",color:C.accent,padding:"2px 7px",borderRadius:10,border:"1px solid #BFDBFE"}}>{banks[i].bank.replace("Bank of ","BoB ").slice(0,10)}: {bp}%</span>);})}
                    </div>
                  )}
                </div>
                <Ring val={it.pct} size={64} color={it.color}/>
              </div>
              <div style={{marginTop:12}}><Bar val={it.pct} color={it.color}/></div>
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <div style={{display:"flex",borderBottom:"2px solid "+C.border,overflowX:"auto"}}>
          {tabs.map(t=>(<button key={t.key} onClick={()=>!t.locked&&setTab(t.key)} style={{padding:"12px 20px",fontWeight:700,fontSize:13,border:"none",background:"transparent",cursor:t.locked?"not-allowed":"pointer",color:tab===t.key?C.primary:t.locked?"#C0C8D8":C.muted,borderBottom:tab===t.key?"2px solid "+C.primary:"2px solid transparent",marginBottom:"-2px",transition:"all 0.15s",fontFamily:"inherit",whiteSpace:"nowrap"}}>{t.label}{t.locked?" 🔒":""}</button>))}
        </div>
        {tab==="response"&&(
          <div style={{padding:"20px",display:"flex",flexDirection:"column",gap:16}}>

            {/* FMS1 Card — Green */}
            <div style={{border:"1.5px solid #86EFAC",borderRadius:14,overflow:"hidden"}}>
              {/* FMS1 Header */}
              <div style={{background:"#F0FDF4",padding:"14px 20px",display:"flex",alignItems:"center",gap:10,borderBottom:"1px solid #BBF7D0"}}>
                <div style={{width:28,height:28,borderRadius:"50%",background:"#22C55E",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="check" s={14} c="#fff"/></div>
                <div>
                  <div style={{fontWeight:800,fontSize:14,color:"#166534"}}>FMS1 Activated — Project Proposal Submitted</div>
                  <div style={{fontSize:11,color:"#4ADE80",marginTop:1}}>Case ID: {data.id} · Submitted on {data.createdDate}</div>
                </div>
              </div>
              {/* FMS1 Body */}
              <div style={{background:"#fff",padding:"18px 20px"}}>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:"0",border:"1px solid #E5E7EB",borderRadius:8,overflow:"hidden",marginBottom:16}}>
                  {[{label:"CLIENT NAME",val:data.clientName},{label:"PROJECT NAME",val:data.projectName},{label:"PROPOSAL TYPE",val:data.proposalType},{label:"CONCERNED PERSON",val:data.concernedPerson},{label:"TEAM LEADER",val:data.teamLeader},{label:"ASSISTANT",val:data.assistant}].map((item,i)=>(
                    <div key={item.label} style={{padding:"12px 16px",borderRight:i%3!==2?"1px solid #E5E7EB":"none",borderBottom:i<3?"1px solid #E5E7EB":"none",background:"#fff"}}>
                      <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:4}}>{item.label}</div>
                      <div style={{fontSize:13,fontWeight:700,color:C.text}}>{item.val||"—"}</div>
                    </div>
                  ))}
                </div>
                {data.loanAmounts&&Object.values(data.loanAmounts).some(v=>v)&&(
                  <div>
                    <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>LOAN AMOUNTS (&#8377; CRORES)</div>
                    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                      {Object.entries(data.loanAmounts).filter(([,v])=>v).map(([k,v])=>(<span key={k} style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:20,padding:"4px 14px",fontSize:12,fontWeight:700,color:C.primary}}>{LOAN_LABELS[k]||k}: &#8377;{v} Cr</span>))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* FMS2 Card — Blue (if submitted) or locked notice */}
            {data.form2Submitted&&banks.length>0?(
              <div style={{border:"1.5px solid #93C5FD",borderRadius:14,overflow:"hidden"}}>
                {/* FMS2 Header */}
                <div style={{background:"#EFF6FF",padding:"14px 20px",display:"flex",alignItems:"center",gap:10,borderBottom:"1px solid #BFDBFE"}}>
                  <div style={{width:28,height:28,borderRadius:"50%",background:"#3B82F6",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="bank" s={14} c="#fff"/></div>
                  <div>
                    <div style={{fontWeight:800,fontSize:14,color:"#1E40AF"}}>FMS2 Activated — Set Submitted to Bank</div>
                    <div style={{fontSize:11,color:"#60A5FA",marginTop:1}}>Case ID: {data.id} · Client: {data.clientName} · {banks.length} Banks</div>
                  </div>
                </div>
                {/* FMS2 Body */}
                <div style={{background:"#fff",padding:"18px 20px"}}>
                  {/* Client Info grid */}
                  <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>CLIENT INFORMATION</div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:"0",border:"1px solid #E5E7EB",borderRadius:8,overflow:"hidden",marginBottom:20}}>
                    {[{label:"Client Name",val:data.clientName},{label:"Project Name",val:data.projectName},{label:"Proposal Type",val:data.proposalType},{label:"Concerned Person",val:data.concernedPerson},{label:"Team Leader",val:data.teamLeader},{label:"Assistant",val:data.assistant}].map((item,i)=>(
                      <div key={item.label} style={{padding:"10px 14px",borderRight:i%3!==2?"1px solid #E5E7EB":"none",borderBottom:i<3?"1px solid #E5E7EB":"none",background:"#fff"}}>
                        <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.4px",marginBottom:3}}>{item.label}</div>
                        <div style={{fontSize:12,fontWeight:700,color:C.text}}>{item.val||"—"}</div>
                      </div>
                    ))}
                  </div>

                  {/* Bank-wise Details */}
                  <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:12}}>BANK-WISE DETAILS ({banks.length} BANKS)</div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat("+Math.min(banks.length,3)+",1fr)",gap:12,marginBottom:20}}>
                    {banks.map((bank,bi)=>{
                      const bd=data.bankFms2[bi]||initSteps(fms2Steps);
                      const bp=calcPct(bd,fms2Steps);
                      return(
                        <div key={bi} style={{border:"1.5px solid #BFDBFE",borderRadius:12,overflow:"hidden"}}>
                          {/* Bank card header */}
                          <div style={{background:"linear-gradient(135deg,#EFF6FF,#DBEAFE)",padding:"10px 14px",borderBottom:"1px solid #BFDBFE",display:"flex",alignItems:"center",gap:8}}>
                            <div style={{width:24,height:24,borderRadius:6,background:"#3B82F6",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="bank" s={12} c="#fff"/></div>
                            <div style={{fontWeight:800,fontSize:12,color:"#1E40AF"}}>{bank.bank}</div>
                          </div>
                          {/* Bank card body */}
                          <div style={{padding:"12px 14px",background:"#fff"}}>
                            <div style={{display:"flex",flexDirection:"column",gap:5,marginBottom:10}}>
                              <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>Branch</span><span style={{fontSize:11,fontWeight:600,color:C.text}}>{bank.branch}</span></div>
                              <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>RM Name</span><span style={{fontSize:11,fontWeight:600,color:C.text}}>{bank.rm}</span></div>
                              <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>Loan Amount</span><span style={{fontSize:11,fontWeight:700,color:"#7C3AED"}}>&#8377; {bank.amount} Cr</span></div>
                            </div>
                            <div style={{height:5,background:"#E5E7EB",borderRadius:3,overflow:"hidden",marginBottom:5}}><div style={{width:bp+"%",height:"100%",background:bp>=75?"#22C55E":bp>=40?"#3B82F6":"#F59E0B",borderRadius:3,transition:"width 0.4s"}}/></div>
                            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                              <span style={{fontSize:9,fontWeight:700,color:"#3B82F6",textTransform:"uppercase",letterSpacing:"0.5px"}}>BANK {bi+1} OF {banks.length}</span>
                              <span style={{fontSize:11,fontWeight:800,color:bp>=75?"#166534":bp>=40?"#1D4ED8":"#92650A"}}>{bp}%</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add More Banks */}
                  <div style={{display:"flex",justifyContent:"flex-end",alignItems:"center",paddingTop:14,borderTop:"1px solid #E5E7EB"}}>
                    <div style={{display:"flex",alignItems:"center",gap:16}}>
                      <button style={{...btn("outline"),padding:"7px 14px",fontSize:12,borderColor:C.accent,color:C.accent}} onClick={()=>setShowForm2(true)}><Ic n="plus" s={12} c={C.accent}/> Add More Banks to this Project</button>
                    </div>
                  </div>
                </div>
              </div>
            ):(
              <div style={{border:"1.5px solid #FCD34D",borderRadius:14,overflow:"hidden"}}>
                <div style={{background:"#FFFBEB",padding:"14px 20px",display:"flex",alignItems:"center",gap:10}}>
                  <div style={{width:28,height:28,borderRadius:"50%",background:"#F59E0B",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="info" s={14} c="#fff"/></div>
                  <div>
                    <div style={{fontWeight:800,fontSize:14,color:"#92650A"}}>FMS2 Not Yet Activated</div>
                    <div style={{fontSize:11,color:"#B45309",marginTop:1}}>Submit Form 2 — Set to Bank to activate FMS2 bank-wise processing.</div>
                  </div>
                  <button style={{...btn("warning"),marginLeft:"auto",padding:"7px 16px",fontSize:12}} onClick={()=>setShowForm2(true)}><Ic n="bank" s={12} c="#fff"/> Submit Set to Bank</button>
                </div>
              </div>
            )}
          </div>
        )}
        {tab==="fms1"&&<StepTracker stepDef={fms1Steps} stepData={data.fms1} color={C.warning} onChange={updFms1} canEdit={canEdit}/>}
        {tab==="fms2"&&data.form2Submitted&&<BankWiseFms2Tracker banks={banks} bankFms2={data.bankFms2||{}} onChange={updBankFms2} canEdit={canEdit} fms2Steps={fms2Steps}/>}
        {tab==="timeline"&&(
          <div style={{padding:"24px"}}>
            <div style={{fontWeight:800,fontSize:14,color:C.text,marginBottom:16}}>Activity Timeline</div>
            {[...fms1Steps,...fms2Steps].map(step=>{
              if(step.id>8&&!data.form2Submitted) return null;
              if(step.id>8) return banks.map((bank,bi)=>{
                const bd=(data.bankFms2&&data.bankFms2[bi])||{};
                const d=bd[step.id]||{};
                if(!d.actual&&!d.planned) return null;
                const ov=isOverdue(d.planned,d.status);
                return(<div key={bi+"-"+step.id} style={{display:"flex",gap:12,marginBottom:10,alignItems:"flex-start"}}>
                  <div style={{width:28,height:28,borderRadius:"50%",background:d.status==="Completed"?"#DCFCE7":ov?"#FEE2E2":"#EFF6FF",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><span style={{fontSize:11,fontWeight:800,color:d.status==="Completed"?"#166534":ov?"#B91C1C":C.accent}}>{step.id}</span></div>
                  <div style={{flex:1,background:"#FAFBFF",borderRadius:8,padding:"8px 12px",border:"1px solid "+C.border}}>
                    <div style={{fontWeight:700,fontSize:12,color:C.text}}>Step {step.id} — {bank.bank}</div>
                    <div style={{fontSize:11,color:C.muted,marginTop:2}}>{step.name}</div>
                    <div style={{display:"flex",gap:8,marginTop:4,alignItems:"center"}}><Badge status={d.status||"Pending"}/>{d.planned&&<span style={{fontSize:10,color:C.muted}}>Plan: {d.planned}</span>}{d.actual&&<span style={{fontSize:10,color:C.success}}>Done: {d.actual}</span>}<DaysBadge planned={d.planned} status={d.status||"Pending"}/></div>
                  </div>
                </div>);
              });
              const d=data.fms1[step.id]||{};
              if(!d.actual&&!d.planned) return null;
              const ov=isOverdue(d.planned,d.status);
              return(<div key={step.id} style={{display:"flex",gap:12,marginBottom:10,alignItems:"flex-start"}}>
                <div style={{width:28,height:28,borderRadius:"50%",background:d.status==="Completed"?"#DCFCE7":ov?"#FEE2E2":"#FFFBEB",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><span style={{fontSize:11,fontWeight:800,color:d.status==="Completed"?"#166534":ov?"#B91C1C":C.warning}}>{step.id}</span></div>
                <div style={{flex:1,background:"#FAFBFF",borderRadius:8,padding:"8px 12px",border:"1px solid "+C.border}}>
                  <div style={{fontWeight:700,fontSize:12,color:C.text}}>Step {step.id} — FMS1</div>
                  <div style={{fontSize:11,color:C.muted,marginTop:2}}>{step.name}</div>
                  <div style={{display:"flex",gap:8,marginTop:4,alignItems:"center"}}><Badge status={d.status||"Pending"}/>{d.planned&&<span style={{fontSize:10,color:C.muted}}>Plan: {d.planned}</span>}{d.actual&&<span style={{fontSize:10,color:C.success}}>Done: {d.actual}</span>}<DaysBadge planned={d.planned} status={d.status||"Pending"}/></div>
                </div>
              </div>);
            })}
          </div>
        )}
        {tab==="stepdash"&&<StepDashboard data={data} fms1Steps={fms1Steps} fms2Steps={fms2Steps}/>}
        {tab==="info"&&(
          <div style={{padding:"24px"}}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:14,marginBottom:20}}>
              {[{label:"Project ID",val:data.id},{label:"Client Name",val:data.clientName},{label:"Project Name",val:data.projectName},{label:"Proposal Type",val:data.proposalType},{label:"Concerned Person",val:data.concernedPerson},{label:"Team Leader",val:data.teamLeader},{label:"Assistant",val:data.assistant},{label:"Registered Date",val:data.createdDate},{label:"FMS2 Status",val:data.form2Submitted?"Activated ("+banks.length+" banks)":"Pending"}].map(it=>(<div key={it.label} style={{background:"#F8FAFC",borderRadius:8,padding:"12px 16px"}}><div style={{fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",marginBottom:4}}>{it.label}</div><div style={{fontSize:14,fontWeight:700,color:C.text}}>{it.val||"—"}</div></div>))}
            </div>
            {data.loanAmounts&&Object.values(data.loanAmounts).some(v=>v)&&(<div style={{marginBottom:20}}><div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>Loan Amounts (Rs. Crores)</div><div style={{display:"flex",flexWrap:"wrap",gap:8}}>{Object.entries(data.loanAmounts).filter(([,v])=>v).map(([k,v])=>(<span key={k} style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:20,padding:"5px 14px",fontSize:13,fontWeight:700,color:C.primary}}>{LOAN_LABELS[k]||k}: Rs.{v} Cr</span>))}</div></div>)}
            {data.form2Submitted&&banks.length>0&&(
              <div>
                <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>Banks ({banks.length})</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10}}>
                  {banks.map((b,i)=>(<div key={i} style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:10,padding:"10px 14px"}}><div style={{fontWeight:800,fontSize:12,color:C.primary}}>{b.bank}</div><div style={{fontSize:11,color:C.muted,marginTop:2}}>{b.branch} | RM: {b.rm}</div><div style={{fontSize:11,fontWeight:700,color:"#7C3AED",marginTop:3}}>Rs. {b.amount} Cr</div></div>))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

// DASHBOARD
function Dashboard({cases,onNavigate,canEdit=true,fms1Steps:f1s,fms2Steps:f2s,dp={}}){
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const total=cases.length;
  const fms1Only=cases.filter(c=>!c.form2Submitted).length;
  const fms2On=cases.filter(c=>c.form2Submitted).length;
  const done=cases.filter(c=>calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[])===100).length;
  const totalLoanAmt=cases.reduce((s,c)=>s+totalLoan(c.loanAmounts||{}),0);
  const tlData=TEAM_LEADERS.map((tl,i)=>({name:tl.replace("CA ",""),count:cases.filter(c=>c.teamLeader===tl).length,color:TL_COLORS[i]}));
  const maxTL=Math.max(...tlData.map(d=>d.count),1);
  const monthCounts=Array(12).fill(0);
  cases.forEach(c=>{if(c.createdDate){const m=new Date(c.createdDate).getMonth();monthCounts[m]++;}});
  const maxMonth=Math.max(...monthCounts,1);
  const upcoming=[];
  cases.forEach(c=>{
    fms1Steps.forEach(step=>{
      const d=c.fms1[step.id]||{};
      if(!d.planned||d.status==="Completed"||d.status==="N/A") return;
      const diff=daysDiff(d.planned);
      if(diff!==null&&diff>=-14&&diff<=7) upcoming.push({caseId:c.id,client:c.clientName,stepId:step.id,bank:"FMS1",planned:d.planned,diff,overdue:diff>0});
    });
    if(c.form2Submitted){
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      banks.forEach((bank,bi)=>{
        const bd=(c.bankFms2&&c.bankFms2[bi])||{};
        fms2Steps.forEach(step=>{
          const d=bd[step.id]||{};
          if(!d.planned||d.status==="Completed"||d.status==="N/A") return;
          const diff=daysDiff(d.planned);
          if(diff!==null&&diff>=-14&&diff<=7) upcoming.push({caseId:c.id,client:c.clientName,stepId:step.id,bank:bank.bank,planned:d.planned,diff,overdue:diff>0});
        });
      });
    }
  });
  upcoming.sort((a,b)=>a.diff-b.diff);
  const totalOverdue=upcoming.filter(u=>u.overdue).length;

  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:24}}>
        <div><div style={{fontSize:27,fontWeight:900,color:C.text,letterSpacing:"-0.5px"}}>Dashboard</div><div style={{fontSize:14,color:C.muted,marginTop:3}}>File Management System Overview</div></div>
        {canEdit&&<button style={btn("primary")} onClick={()=>onNavigate("form1")}><Ic n="plus" s={15} c="#fff"/> New Project</button>}
      </div>
      {dp.dash_statCards!==false&&<div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:14,marginBottom:22}}>
        {[{label:"Total Projects",val:total,color:C.primary,sub:"All registered",icon:"folder"},{label:"FMS1 Active",val:fms1Only,color:C.warning,sub:"Document collection",icon:"edit"},{label:"FMS2 Active",val:fms2On,color:C.accent,sub:"Bank processing",icon:"bank"},{label:"Completed",val:done,color:C.success,sub:"Disbursed loans",icon:"check"},{label:"Total Loan",val:"Rs."+fmtAmt(totalLoanAmt)+"Cr",color:"#7C3AED",sub:"Across all cases",icon:"chart"}].map(s=>(<div key={s.label} style={{background:"#fff",borderRadius:12,padding:"18px 20px",boxShadow:"0 2px 10px rgba(21,87,160,0.07)",borderLeft:"4px solid "+s.color}}><div style={{fontSize:s.label==="Total Loan"?20:34,fontWeight:900,color:s.color}}>{s.val}</div><div style={{fontWeight:700,color:C.text,fontSize:13}}>{s.label}</div><div style={{fontSize:11,color:C.muted,marginTop:2}}>{s.sub}</div></div>))}
      </div>}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:16,marginBottom:22}}>
        {dp.dash_teamLeaderChart!==false&&<Card>
          <CardHead title="Projects by Team Leader" sub="Active distribution"/>
          <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:12}}>
            {tlData.map(d=>(<div key={d.name}><div style={{display:"flex",justifyContent:"space-between",marginBottom:5}}><span style={{fontSize:12,fontWeight:600,color:C.text}}>{d.name}</span><span style={{fontSize:12,fontWeight:800,color:d.color}}>{d.count} project{d.count!==1?"s":""}</span></div><div style={{height:10,background:"#EDF0F7",borderRadius:6,overflow:"hidden"}}><div style={{width:(d.count/maxTL)*100+"%",height:"100%",background:d.color,borderRadius:6,transition:"width 0.5s"}}/></div></div>))}
          </div>
        </Card>}
        {dp.dash_monthlyChart!==false&&<Card>
          <CardHead title="Monthly New Projects" sub="Current year"/>
          <div style={{padding:"16px 20px"}}>
            <div style={{display:"flex",alignItems:"flex-end",gap:4,height:90}}>
              {MONTHS.map((m,i)=>{const h=monthCounts[i]===0?4:Math.max(8,(monthCounts[i]/maxMonth)*80);return(<div key={m} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:3}}><div style={{fontSize:9,fontWeight:700,color:C.primary}}>{monthCounts[i]||""}</div><div style={{width:"100%",height:h,background:monthCounts[i]>0?"linear-gradient(180deg,"+C.accent+","+C.primary+")":"#EDF0F7",borderRadius:"3px 3px 0 0",transition:"height 0.4s"}}/><div style={{fontSize:8,color:C.muted,fontWeight:600}}>{m}</div></div>);})}
            </div>
          </div>
        </Card>}
        {dp.dash_loanSummary!==false&&<Card>
          <CardHead title="Loan Amount Summary" sub="Rs. Crores"/>
          <div style={{padding:"16px 20px"}}>
            {Object.keys(LOAN_LABELS).map(k=>{const sum=cases.reduce((s,c)=>s+(parseFloat((c.loanAmounts&&c.loanAmounts[k])||0)),0);if(sum===0)return null;const pct=totalLoanAmt?Math.round((sum/totalLoanAmt)*100):0;return(<div key={k} style={{marginBottom:10}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:C.text,fontWeight:500}}>{LOAN_LABELS[k]}</span><span style={{fontSize:12,fontWeight:800,color:C.primary}}>Rs.{fmtAmt(sum)} Cr</span></div><Bar val={pct} color={C.accent}/></div>);})}
          </div>
        </Card>}
      </div>
      {upcoming.length>0&&dp.dash_upcomingDeadlines!==false&&(
        <Card style={{marginBottom:22}}>
          <CardHead title={totalOverdue>0?"Upcoming Deadlines ("+totalOverdue+" overdue)":"Upcoming Deadlines"} sub="Next 14 days · Bank-wise"/>
          <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse"}}>
              <thead><tr><Th>Project ID</Th><Th>Client</Th><Th>Step</Th><Th>Bank</Th><Th>Planned Date</Th><Th>Status</Th></tr></thead>
              <tbody>
                {upcoming.slice(0,10).map((u,i)=>(<tr key={i} style={{background:u.overdue?"#FEF2F2":"#fff",cursor:"pointer"}} onClick={()=>onNavigate("detail",u.caseId)}><Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{u.caseId}</span></Td><Td style={{fontWeight:600,fontSize:12}}>{u.client}</Td><Td style={{fontSize:12,color:C.muted}}>Step {u.stepId}</Td><Td style={{fontSize:11}}>{u.bank}</Td><Td style={{fontSize:12}}>{u.planned}</Td><Td><DaysBadge planned={u.planned} status="Pending"/></Td></tr>))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {dp.dash_recentProjects!==false&&<Card>
        <CardHead title="Recent Projects" right={<button style={btn("ghost")} onClick={()=>onNavigate("cases")}>View All</button>}/>
        <table style={{width:"100%",borderCollapse:"collapse"}}>
          <thead><tr><Th>Project ID</Th><Th>Client Name</Th><Th>Type</Th><Th>Team Leader</Th><Th>FMS1 %</Th><Th>FMS2 %</Th><Th>Banks</Th><Th>Stage</Th></tr></thead>
          <tbody>
            {cases.slice(0,6).map(c=>{
              const p1=calcPct(c.fms1,fms1Steps);
              const banks=(c.form2Data&&c.form2Data.banks)||[];
              const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks):0;
              return(<tr key={c.id} style={{cursor:"pointer"}} onClick={()=>onNavigate("detail",c.id)}><Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</span></Td><Td style={{fontWeight:600}}>{c.clientName}</Td><Td style={{color:C.muted}}>{c.proposalType}</Td><Td style={{fontSize:12}}>{c.teamLeader}</Td><Td style={{minWidth:110}}><div style={{display:"flex",alignItems:"center",gap:8}}><div style={{flex:1}}><Bar val={p1} color={C.warning}/></div><span style={{fontSize:11,fontWeight:700,color:C.warning,width:28}}>{p1}%</span></div></Td><Td style={{minWidth:110}}><div style={{display:"flex",alignItems:"center",gap:8}}><div style={{flex:1}}><Bar val={p2} color={C.accent}/></div><span style={{fontSize:11,fontWeight:700,color:C.accent,width:28}}>{p2}%</span></div></Td><Td style={{fontSize:11,color:C.muted}}>{banks.length>0?banks.length+" bank"+(banks.length>1?"s":""):"—"}</Td><Td><Badge status={c.form2Submitted?"In Progress":"Pending"}/></Td></tr>);
            })}
          </tbody>
        </table>
      </Card>}
    </div>
  );
}
function CasesList({cases,onNavigate,canEdit=true,isAdmin=false,fms1Steps:f1s,fms2Steps:f2s}){
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const [q,setQ]=useState("");
  const [filterType,setFilterType]=useState("");
  const [filterLeader,setFilterLeader]=useState("");
  const [filterStage,setFilterStage]=useState("");
  const filtered=useMemo(()=>cases.filter(c=>{
    if(q&&!c.id.toLowerCase().includes(q.toLowerCase())&&!c.clientName.toLowerCase().includes(q.toLowerCase())) return false;
    if(filterType&&c.proposalType!==filterType) return false;
    if(filterLeader&&c.teamLeader!==filterLeader) return false;
    if(filterStage==="fms1") return !c.form2Submitted;
    if(filterStage==="fms2") return c.form2Submitted;
    if(filterStage==="done") return calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[])===100;
    return true;
  }),[cases,q,filterType,filterLeader,filterStage]);
  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:20}}>
        <div><div style={{fontSize:27,fontWeight:900,color:C.text}}>All Projects</div><div style={{fontSize:14,color:C.muted,marginTop:3}}>{filtered.length} of {cases.length} projects</div></div>
        <button style={btn("primary")} onClick={()=>onNavigate("form1")}><Ic n="plus" s={15} c="#fff"/> New Project</button>
      </div>
      <Card style={{marginBottom:16}}>
        <div style={{padding:"14px 20px",display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
          <div style={{display:"flex",alignItems:"center",gap:6,color:C.muted,fontSize:13,fontWeight:600}}><Ic n="filter" s={14} c={C.muted}/> Filters:</div>
          <div style={{position:"relative",flex:1,minWidth:220}}><span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)"}}><Ic n="search" s={13} c={C.muted}/></span><input style={{...inp,paddingLeft:32,fontSize:12}} placeholder="Search Project ID or Client..." value={q} onChange={e=>setQ(e.target.value)}/></div>
          <select style={{...sel,width:160,fontSize:12}} value={filterType} onChange={e=>setFilterType(e.target.value)}><option value="">All Types</option>{PROPOSAL_TYPES.map(t=><option key={t}>{t}</option>)}</select>
          <select style={{...sel,width:180,fontSize:12}} value={filterLeader} onChange={e=>setFilterLeader(e.target.value)}><option value="">All Leaders</option>{TEAM_LEADERS.map(t=><option key={t}>{t}</option>)}</select>
          <select style={{...sel,width:140,fontSize:12}} value={filterStage} onChange={e=>setFilterStage(e.target.value)}><option value="">All Stages</option><option value="fms1">FMS1 Active</option><option value="fms2">FMS2 Active</option><option value="done">Completed</option></select>
          {(filterType||filterLeader||filterStage)&&<button style={{...btn("ghost"),fontSize:12,padding:"6px 12px",color:C.danger}} onClick={()=>{setFilterType("");setFilterLeader("");setFilterStage("");}}>Clear</button>}
        </div>
      </Card>
      <Card>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:900}}>
            <thead><tr><Th>Project ID</Th><Th>Client Name</Th><Th>Type</Th><Th>Team Leader</Th><Th>Banks</Th><Th>FMS1 %</Th><Th>FMS2 %</Th><Th>Overdue</Th><Th>Action</Th></tr></thead>
            <tbody>
              {filtered.length===0&&<tr><Td colSpan={9} style={{textAlign:"center",color:C.muted,padding:"30px"}}>No projects match your filters</Td></tr>}
              {filtered.map(c=>{
                const p1=calcPct(c.fms1,fms1Steps);
                const banks=(c.form2Data&&c.form2Data.banks)||[];
                const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks,fms2Steps):0;
                const ovdFms1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
                const ovdFms2=c.form2Submitted?banks.reduce((sum,_,bi)=>sum+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
                const ovd=ovdFms1+ovdFms2;
                return(<tr key={c.id}><Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</span></Td><Td style={{fontWeight:600}}>{c.clientName}</Td><Td style={{color:C.muted,fontSize:12}}>{c.proposalType}</Td><Td style={{fontSize:12}}>{c.teamLeader}</Td><Td style={{fontSize:11,color:C.muted}}>{banks.length>0?banks.length+" bank"+(banks.length>1?"s":""):"—"}</Td><Td><Ring val={p1} size={40} color={C.warning}/></Td><Td><Ring val={p2} size={40} color={C.accent}/></Td><Td>{ovd>0?<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:11,fontWeight:700,background:"#FEE2E2",color:"#B91C1C"}}><Ic n="alert" s={10} c="#B91C1C"/> {ovd}</span>:<span style={{color:C.muted,fontSize:12}}>—</span>}</Td><Td><button style={{...btn("outline"),padding:"6px 12px",fontSize:12}} onClick={()=>onNavigate("detail",c.id)}><Ic n="edit" s={12} c={C.text}/> Open</button></Td></tr>);
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ALL PROJECTS DASHBOARD — Bank-wise rows
const CA_COLORS={
  "CA Danesh Sahu":    {grad:"linear-gradient(135deg,#6366F1,#818CF8)",light:"#EEF2FF",dot:"#6366F1",text:"#3730A3"},
  "CA Mohd. Mustaqueem":{grad:"linear-gradient(135deg,#F59E0B,#FBBF24)",light:"#FFFBEB",dot:"#F59E0B",text:"#92650A"},
  "CA Anubhuti Chopda":{grad:"linear-gradient(135deg,#EC4899,#F472B6)",light:"#FDF2F8",dot:"#EC4899",text:"#9D174D"},
  "CA Pulkit Pagaria": {grad:"linear-gradient(135deg,#10B981,#34D399)",light:"#ECFDF5",dot:"#10B981",text:"#065F46"},
};

// DASH_FMS1/DASH_FMS2 are now computed dynamically inside AllProjectsDashboard from props

const DC={done:{bg:"#DCFCE7",tc:"#15803D",fw:700,border:"#86EFAC"},na:{bg:"#F1F5F9",tc:"#64748B",fw:700,border:"#CBD5E1"},inprog:{bg:"#FEF9C3",tc:"#92650A",fw:700,border:"#FDE047"},planned:{bg:"#EFF6FF",tc:"#1D4ED8",fw:500,border:"#BFDBFE"},overdue:{bg:"#FEE2E2",tc:"#B91C1C",fw:700,border:"#FCA5A5"},locked:{bg:"#F8FAFC",tc:"#CBD5E1",fw:400,border:"#E2E8F0"},empty:{bg:"#FAFAFA",tc:"#D1D5DB",fw:400,border:"#F1F5F9"}};

function getDCell(stepData,sid,locked){
  if(locked) return {v:"—",type:"locked"};
  const d=(stepData&&stepData[sid])||{};
  const st=d.status||"Pending";
  if(st==="Completed") return {v:d.actual||d.planned||"Done",type:"done"};
  if(st==="N/A") return {v:"NA",type:"na"};
  if(st==="In Progress") return {v:d.planned||"Prog.",type:"inprog"};
  if(d.planned){const diff=daysDiff(d.planned);if(diff!==null&&diff>0)return {v:d.planned,type:"overdue"};}
  if(d.planned) return {v:d.planned,type:"planned"};
  return {v:"—",type:"empty"};
}

// Helper components for bank rows (no block-form map with const inside JSX)
function BankDashFms2Cells({bankData,selFMS,dash_fms2}){
  if(selFMS==="fms1") return null;
  var cells=[];
  (dash_fms2||[]).forEach(function(s){
    var cell=getDCell(bankData,s.id,false);
    var cs=DC[cell.type];
    cells.push(
      <td key={s.id} style={{padding:"6px 4px",textAlign:"center",fontSize:9,fontWeight:cs.fw,color:cs.tc,background:cs.bg,border:"1px solid "+cs.border}}>
        {cell.type==="done"?<div style={{fontSize:12}}>✓</div>:cell.type==="na"?<span>NA</span>:cell.type==="locked"?<span>🔒</span>:cell.type==="inprog"?<div style={{fontSize:8}}>Prog.</div>:cell.type==="overdue"?<div style={{fontSize:8}}>⚠{cell.v.slice(-5)}</div>:cell.type==="planned"?<div style={{fontSize:8}}>{cell.v.slice(-5)}</div>:<span>—</span>}
      </td>
    );
  });
  return cells;
}

function AllProjectsDashboard({cases,onNavigate,fms1Steps:f1s,fms2Steps:f2s,dp={}}){
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  // Dynamic step columns from configured steps
  const DASH_FMS1=fms1Steps.map(s=>({id:s.id,short:s.name.replace(/[aeiou\s]/gi,"").slice(0,4)||"S"+s.id}));
  const DASH_FMS2=fms2Steps.map(s=>({id:s.id,short:s.name.replace(/[aeiou\s]/gi,"").slice(0,4)||"S"+s.id}));
  const [selCA,setSelCA]=useState("");
  const [selFMS,setSelFMS]=useState("all");

  const filtered=cases.filter(c=>{
    if(selCA&&c.teamLeader!==selCA) return false;
    if(selFMS==="fms1") return !c.form2Submitted;
    if(selFMS==="fms2") return c.form2Submitted;
    return true;
  });

  const caStats=TEAM_LEADERS.map((tl,i)=>{
    const proj=cases.filter(c=>c.teamLeader===tl);
    const fms1Pcts=proj.map(c=>calcPct(c.fms1,fms1Steps));
    const fms2Pcts=proj.filter(c=>c.form2Submitted).map(c=>calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[]));
    const avgFms1=fms1Pcts.length?Math.round(fms1Pcts.reduce((a,b)=>a+b,0)/fms1Pcts.length):0;
    const avgFms2=fms2Pcts.length?Math.round(fms2Pcts.reduce((a,b)=>a+b,0)/fms2Pcts.length):0;
    const overall=Math.round((avgFms1+avgFms2)/2);
    const col=CA_COLORS[tl]||{grad:"linear-gradient(135deg,#6366F1,#818CF8)",light:"#EEF2FF",dot:"#6366F1",text:"#3730A3"};
    return {tl,shortName:tl.replace("CA ",""),proj,total:proj.length,avgFms1,avgFms2,overall,col,fms2Count:proj.filter(c=>c.form2Submitted).length};
  });

  const totalOverdue=cases.reduce((sum,c)=>{
    const o1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const o2=c.form2Submitted?banks.reduce((s2,_,bi)=>s2+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
    return sum+o1+o2;
  },0);

  const thS={padding:"8px 6px",textAlign:"center",fontSize:9,fontWeight:800,border:"1px solid #E2E8F0",whiteSpace:"nowrap"};
  const tdBase={padding:"7px 6px",textAlign:"center",fontSize:9,border:"1px solid #E5E7EB"};

  // Build table rows using imperative approach (avoid block-form map with JSX)
  var rows=[];
  if(filtered.length===0){
    rows.push(<tr key="empty"><td colSpan={30} style={{textAlign:"center",padding:"40px",color:C.muted,fontSize:14}}>No projects match your filters</td></tr>);
  } else {
    for(var ci=0;ci<filtered.length;ci++){
      var c=filtered[ci];
      var p1=calcPct(c.fms1,fms1Steps);
      var banks=(c.form2Data&&c.form2Data.banks)||[];
      var overallP2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks):0;
      var caCol=CA_COLORS[c.teamLeader]||{dot:"#6366F1",light:"#EEF2FF",text:"#3730A3"};
      var loanAmt=totalLoan(c.loanAmounts||{});
      var bankRows=c.form2Submitted&&banks.length>0?banks.length:1;
      var rowBg=ci%2===0?"#fff":"#FAFBFE";

      for(var bi=0;bi<bankRows;bi++){
        var isFirst=bi===0;
        var bankData=c.form2Submitted&&banks.length>0?(c.bankFms2&&c.bankFms2[bi])||initSteps(fms2Steps):null;
        var bankName=c.form2Submitted&&banks.length>0?banks[bi].bank:"—";
        var bankBranch=c.form2Submitted&&banks.length>0?banks[bi].branch:"";
        var bankAmt=c.form2Submitted&&banks.length>0?banks[bi].amount:"";
        var bankPct=bankData?calcPct(bankData,fms2Steps):0;

        // FMS1 cells (only first bank row)
        var fms1Cells=[];
        if(isFirst&&(selFMS==="all"||selFMS==="fms1")&&dp.sd_showFMS1Cols!==false){
          for(var si=0;si<DASH_FMS1.length;si++){
            var s1=DASH_FMS1[si];
            var cv1=getDCell(c.fms1,s1.id,false);
            var cs1=DC[cv1.type];
            fms1Cells.push(
              <td key={s1.id} rowSpan={bankRows} style={{...tdBase,background:cs1.bg,color:cs1.tc,fontWeight:cs1.fw,border:"1px solid "+cs1.border}}>
                {cv1.type==="done"?<div style={{fontSize:13}}>✓</div>:cv1.type==="na"?<span>NA</span>:cv1.type==="inprog"?<div style={{fontSize:8}}>Prog.</div>:cv1.type==="overdue"?<div style={{fontSize:8}}>⚠{cv1.v.slice(-5)}</div>:cv1.type==="planned"?<div style={{fontSize:8}}>{cv1.v.slice(-5)}</div>:<span>—</span>}
              </td>
            );
          }
          // FMS1 % cell (rowspan) - only if enabled
          if(dp.sd_showFMS1Pct!==false){
            fms1Cells.push(
              <td key="fms1pct" rowSpan={bankRows} style={{...tdBase,background:"#FEF3C7",fontWeight:800,fontSize:11,color:p1>=75?"#166534":p1>=40?"#92650A":"#B91C1C"}}>
                {p1}%
              </td>
            );
          }
        }

        // FMS2 cells (per bank)
        var fms2Cells=[];
        if((selFMS==="all"||selFMS==="fms2")&&dp.sd_showFMS2Cols!==false){
          if(!c.form2Submitted){
            if(isFirst){
              for(var s2i=0;s2i<DASH_FMS2.length;s2i++){
                fms2Cells.push(<td key={DASH_FMS2[s2i].id} rowSpan={1} style={{...tdBase,background:"#F8FAFC",color:"#CBD5E1"}}>🔒</td>);
              }
              if(dp.sd_showFMS2Pct!==false) fms2Cells.push(<td key="fms2pct" style={{...tdBase,background:"#F8FAFC",color:"#CBD5E1",fontSize:9}}>N/A</td>);
            }
          } else {
            for(var s2j=0;s2j<DASH_FMS2.length;s2j++){
              var s2=DASH_FMS2[s2j];
              var cv2=getDCell(bankData,s2.id,false);
              var cs2=DC[cv2.type];
              fms2Cells.push(
                <td key={s2.id} style={{...tdBase,background:cs2.bg,color:cs2.tc,fontWeight:cs2.fw,border:"1px solid "+cs2.border}}>
                  {cv2.type==="done"?<div style={{fontSize:12}}>✓</div>:cv2.type==="na"?<span>NA</span>:cv2.type==="inprog"?<div style={{fontSize:8}}>Prog.</div>:cv2.type==="overdue"?<div style={{fontSize:8}}>⚠{cv2.v.slice(-5)}</div>:cv2.type==="planned"?<div style={{fontSize:8}}>{cv2.v.slice(-5)}</div>:<span>—</span>}
                </td>
              );
            }
            if(dp.sd_showFMS2Pct!==false){
              fms2Cells.push(
                <td key="fms2pct" style={{...tdBase,background:"#DBEAFE",fontWeight:800,fontSize:11,color:bankPct>=75?"#166534":bankPct>=40?"#1D4ED8":"#B91C1C"}}>
                  {bankPct}%
                </td>
              );
            }
          }
        }

        rows.push(
          <tr key={c.id+"-"+bi} style={{background:rowBg,cursor:"pointer"}} onClick={()=>onNavigate("detail",c.id)}>
            {isFirst&&(
              <td rowSpan={bankRows} style={{...tdBase,textAlign:"center",fontWeight:600,color:C.muted,fontSize:10,background:rowBg}}>{ci+1}</td>
            )}
            {isFirst&&dp.sd_showProjectId!==false&&(
              <td rowSpan={bankRows} style={{...tdBase,padding:"8px 8px",textAlign:"left"}}>
                <span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:10}}>{c.id}</span>
              </td>
            )}
            {isFirst&&dp.sd_showClient!==false&&(
              <td rowSpan={bankRows} style={{...tdBase,textAlign:"left",padding:"8px 8px"}}>
                <div style={{fontWeight:700,fontSize:11,color:C.text}}>{c.clientName}</div>
                <div style={{fontSize:9,color:C.muted,marginTop:1}}>{c.proposalType}</div>
              </td>
            )}
            {isFirst&&dp.sd_showCA!==false&&(
              <td rowSpan={bankRows} style={{...tdBase,padding:"7px 8px"}}>
                <div style={{display:"inline-flex",alignItems:"center",gap:4,background:caCol.light,borderRadius:20,padding:"2px 7px"}}>
                  <div style={{width:6,height:6,borderRadius:"50%",background:caCol.dot}}/>
                  <span style={{fontSize:9,fontWeight:700,color:caCol.text,whiteSpace:"nowrap"}}>{c.teamLeader.replace("CA ","")}</span>
                </div>
              </td>
            )}
            {fms1Cells}
            {dp.sd_showBank!==false&&<td style={{...tdBase,textAlign:"left",padding:"6px 8px",fontWeight:600,fontSize:10,color:C.text,background:"#F8FAFC",borderRight:"2px solid "+C.border}}>
              {bankName}{bankBranch&&<div style={{fontSize:8,color:C.muted,fontWeight:400}}>{bankBranch}</div>}
              {bankAmt&&<div style={{fontSize:9,fontWeight:700,color:"#7C3AED"}}>Rs.{bankAmt}</div>}
            </td>}
            {fms2Cells}
          </tr>
        );
      }
    }
  }

  return(
    <div>
      {dp.sd_showHeaderBanner!==false&&<div style={{background:"linear-gradient(135deg,#0D2137 0%,#1557A0 60%,#2196F3 100%)",borderRadius:16,padding:"24px 28px",marginBottom:20,position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",top:-30,right:-30,width:160,height:160,borderRadius:"50%",background:"rgba(255,255,255,0.05)"}}/>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.55)",fontWeight:700,textTransform:"uppercase",letterSpacing:"1.5px",marginBottom:6}}>All Projects</div>
        <div style={{fontSize:24,fontWeight:900,color:"#fff",marginBottom:4}}>Bank-wise Step Dashboard</div>
        <div style={{fontSize:12,color:"rgba(255,255,255,0.65)"}}>CA-wise project tracking with per-bank FMS2 step status</div>
        <div style={{display:"flex",gap:10,marginTop:14,flexWrap:"wrap"}}>
          {[{label:"Total Projects",val:cases.length,bg:"rgba(255,255,255,0.12)"},{label:"FMS2 Active",val:cases.filter(c=>c.form2Submitted).length,bg:"rgba(33,150,243,0.3)"},{label:"Overdue Steps",val:totalOverdue,bg:totalOverdue>0?"rgba(239,68,68,0.3)":"rgba(34,197,94,0.2)"}].map(stat=>(<div key={stat.label} style={{background:stat.bg,borderRadius:10,padding:"10px 16px",minWidth:110}}><div style={{fontSize:20,fontWeight:900,color:"#fff"}}>{stat.val}</div><div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:2}}>{stat.label}</div></div>))}
        </div>
      </div>}

      {/* CA Summary */}
      {dp.sd_showCACards!==false&&<div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:20}}>
        {caStats.map(ca=>(
          <div key={ca.tl} onClick={()=>setSelCA(selCA===ca.tl?"":ca.tl)} style={{background:"#fff",borderRadius:14,overflow:"hidden",boxShadow:selCA===ca.tl?"0 0 0 2.5px "+ca.col.dot+",0 4px 20px rgba(0,0,0,0.1)":"0 2px 12px rgba(21,87,160,0.07)",cursor:"pointer",transition:"all 0.2s",border:selCA===ca.tl?"2px solid "+ca.col.dot:"2px solid transparent"}}>
            <div style={{background:ca.col.grad,padding:"12px 14px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <div><div style={{fontSize:10,color:"rgba(255,255,255,0.75)",fontWeight:600,textTransform:"uppercase"}}>Team Leader</div><div style={{fontSize:14,fontWeight:900,color:"#fff",marginTop:2}}>{ca.shortName}</div></div>
                <div style={{textAlign:"right"}}><div style={{fontSize:24,fontWeight:900,color:"#fff"}}>{ca.total}</div><div style={{fontSize:9,color:"rgba(255,255,255,0.75)"}}>Projects</div></div>
              </div>
            </div>
            <div style={{padding:"10px 14px"}}>
              <div style={{marginBottom:6}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:10,fontWeight:700,color:C.muted}}>FMS1</span><span style={{fontSize:10,fontWeight:800,color:C.warning}}>{ca.avgFms1}%</span></div><div style={{height:5,background:"#F1F5F9",borderRadius:3,overflow:"hidden"}}><div style={{width:ca.avgFms1+"%",height:"100%",background:"linear-gradient(90deg,#B45309,#F59E0B)",borderRadius:3}}/></div></div>
              <div style={{marginBottom:8}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:10,fontWeight:700,color:C.muted}}>FMS2 ({ca.fms2Count} active)</span><span style={{fontSize:10,fontWeight:800,color:C.accent}}>{ca.avgFms2}%</span></div><div style={{height:5,background:"#F1F5F9",borderRadius:3,overflow:"hidden"}}><div style={{width:ca.avgFms2+"%",height:"100%",background:"linear-gradient(90deg,#1557A0,#2196F3)",borderRadius:3}}/></div></div>
              <div style={{display:"flex",justifyContent:"space-between",paddingTop:6,borderTop:"1px solid #F1F5F9"}}>
                <span style={{fontSize:10,color:C.muted}}>Overall: <strong style={{color:ca.col.text}}>{ca.overall}%</strong></span>
              </div>
            </div>
          </div>
        ))}
      </div>}

      {/* Filter bar */}
      <div style={{background:"#fff",borderRadius:12,padding:"10px 16px",marginBottom:14,display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",boxShadow:"0 1px 4px rgba(21,87,160,0.06)",border:"1px solid "+C.border}}>
        <span style={{fontSize:12,fontWeight:700,color:C.muted}}>Filter:</span>
        {[{v:"all",l:"All"},{v:"fms1",l:"FMS1 Only"},{v:"fms2",l:"FMS2 Only"}].map(f=>(<button key={f.v} onClick={()=>setSelFMS(f.v)} style={{padding:"4px 12px",borderRadius:20,border:"none",cursor:"pointer",fontWeight:700,fontSize:11,fontFamily:"inherit",background:selFMS===f.v?(f.v==="fms1"?"linear-gradient(135deg,#B45309,#F59E0B)":f.v==="fms2"?"linear-gradient(135deg,#1557A0,#2196F3)":"linear-gradient(135deg,#0D2137,#1557A0)"):"#F1F5F9",color:selFMS===f.v?"#fff":C.muted}}>{f.l}</button>))}
        <div style={{width:1,height:18,background:C.border,margin:"0 4px"}}/>
        {TEAM_LEADERS.map(tl=>{const col=CA_COLORS[tl]||{dot:"#6366F1",light:"#EEF2FF"};return(<button key={tl} onClick={()=>setSelCA(selCA===tl?"":tl)} style={{padding:"4px 10px",borderRadius:20,border:"1.5px solid "+(selCA===tl?col.dot:C.border),cursor:"pointer",fontWeight:selCA===tl?700:500,fontSize:10,fontFamily:"inherit",background:selCA===tl?col.light:"#fff",color:selCA===tl?(col.text||C.muted):C.muted,transition:"all 0.15s"}}>{tl.replace("CA ","")}</button>);})}
        {(selCA||selFMS!=="all")&&<button onClick={()=>{setSelCA("");setSelFMS("all");}} style={{padding:"4px 10px",borderRadius:20,border:"none",cursor:"pointer",fontWeight:700,fontSize:11,fontFamily:"inherit",background:"#FEE2E2",color:"#B91C1C"}}>Clear</button>}
        <span style={{marginLeft:"auto",fontSize:11,color:C.muted,fontWeight:600}}>{filtered.length} projects</span>
      </div>

      {/* Table */}
      <div style={{background:"#fff",borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",overflow:"hidden",border:"1px solid "+C.border}}>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:1000}}>
            <thead>
              <tr>
                <th colSpan={(dp.sd_showProjectId!==false?1:0)+(dp.sd_showClient!==false?1:0)+(dp.sd_showCA!==false?1:0)+2} style={{...thS,background:"#0D2137",color:"rgba(255,255,255,0.6)",textAlign:"left",padding:"8px 10px",borderRight:"1px solid rgba(255,255,255,0.1)"}}>Project Details</th>
                {dp.sd_showBank!==false&&<th style={{...thS,background:"#374151",color:"rgba(255,255,255,0.6)",padding:"8px 8px",minWidth:90}}>Bank</th>}
                {(selFMS==="all"||selFMS==="fms1")&&dp.sd_showFMS1Cols!==false&&<th colSpan={DASH_FMS1.length+(dp.sd_showFMS1Pct!==false?1:0)} style={{...thS,background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff",borderRight:"2px solid #fff"}}>FMS1 — Document Collection</th>}
                {(selFMS==="all"||selFMS==="fms2")&&dp.sd_showFMS2Cols!==false&&<th colSpan={DASH_FMS2.length+(dp.sd_showFMS2Pct!==false?1:0)} style={{...thS,background:"linear-gradient(135deg,#1557A0,#2196F3)",color:"#fff"}}>FMS2 — Bank Processing (Per Bank)</th>}
              </tr>
              <tr style={{background:"#F8FAFC"}}>
                <th style={{...thS,textAlign:"left",minWidth:30,background:"#F8FAFC",color:C.muted,padding:"7px 8px"}}>#</th>
                {dp.sd_showProjectId!==false&&<th style={{...thS,textAlign:"left",minWidth:90,background:"#F8FAFC",color:C.muted,padding:"7px 8px"}}>Project ID</th>}
                {dp.sd_showClient!==false&&<th style={{...thS,textAlign:"left",minWidth:140,background:"#F8FAFC",color:C.muted,padding:"7px 8px"}}>Client</th>}
                {dp.sd_showCA!==false&&<th style={{...thS,textAlign:"left",minWidth:110,background:"#F8FAFC",color:C.muted,padding:"7px 8px"}}>CA</th>}
                {dp.sd_showBank!==false&&<th style={{...thS,background:"#F1F5F9",color:C.muted,minWidth:90,textAlign:"left",padding:"7px 8px",borderRight:"2px solid "+C.border}}>Bank / Branch</th>}
                {(selFMS==="all"||selFMS==="fms1")&&dp.sd_showFMS1Cols!==false&&DASH_FMS1.map(s=>(<th key={s.id} style={{...thS,background:"#FFFBEB",color:"#92650A",minWidth:44}}>S{s.id}<div style={{fontSize:8,fontWeight:400,color:"#B45309"}}>{s.short}</div></th>))}
                {(selFMS==="all"||selFMS==="fms1")&&dp.sd_showFMS1Pct!==false&&<th style={{...thS,background:"#FEF3C7",color:"#92650A",minWidth:44,borderRight:"2px solid #CBD5E1"}}>FMS1%</th>}
                {(selFMS==="all"||selFMS==="fms2")&&dp.sd_showFMS2Cols!==false&&DASH_FMS2.map(s=>(<th key={s.id} style={{...thS,background:"#EFF6FF",color:"#1E40AF",minWidth:40}}>S{s.id}<div style={{fontSize:8,fontWeight:400,color:"#3B82F6"}}>{s.short}</div></th>))}
                {(selFMS==="all"||selFMS==="fms2")&&dp.sd_showFMS2Pct!==false&&<th style={{...thS,background:"#DBEAFE",color:"#1E40AF",minWidth:44}}>FMS2%</th>}
              </tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        </div>
        {/* Legend */}
        <div style={{padding:"10px 16px",borderTop:"1px solid "+C.border,background:"#F8FAFC",display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
          <span style={{fontSize:11,fontWeight:700,color:C.muted}}>Legend:</span>
          {[{bg:"#DCFCE7",tc:"#15803D",label:"✓ Done"},{bg:"#FEF9C3",tc:"#92650A",label:"In Progress"},{bg:"#EFF6FF",tc:"#1D4ED8",label:"Planned"},{bg:"#FEE2E2",tc:"#B91C1C",label:"⚠ Overdue"},{bg:"#F1F5F9",tc:"#64748B",label:"NA"},{bg:"#FAFAFA",tc:"#D1D5DB",label:"— Empty"},{bg:"#F8FAFC",tc:"#CBD5E1",label:"🔒 FMS2 Locked"}].map(l=>(<span key={l.label} style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:10,color:l.tc}}><span style={{width:12,height:12,borderRadius:2,background:l.bg,border:"1px solid "+C.border,display:"inline-block"}}/>{l.label}</span>))}
        </div>
      </div>
    </div>
  );
}

// REPORTS
function Reports({cases,fms1Steps:f1s,fms2Steps:f2s,dp={}}){
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  return(
    <div>
      <div style={{fontSize:27,fontWeight:900,color:C.text,marginBottom:6}}>Reports &amp; Analytics</div>
      <div style={{fontSize:14,color:C.muted,marginBottom:24}}>Bank-wise step completion and overall case progress</div>
      {dp.rep_progressSummary!==false&&<Card style={{marginBottom:24}}>
        <CardHead title="All Projects — Progress Summary" sub={cases.length+" projects total"}/>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:900}}>
            <thead><tr>
              {dp.rep_col_id!==false&&<Th>Project ID</Th>}
              {dp.rep_col_client!==false&&<Th>Client Name</Th>}
              {dp.rep_col_type!==false&&<Th>Proposal Type</Th>}
              {dp.rep_col_leader!==false&&<Th>Team Leader</Th>}
              {dp.rep_col_banks!==false&&<Th>Banks</Th>}
              {dp.rep_col_fms1!==false&&<Th>FMS1 %</Th>}
              {dp.rep_col_fms2!==false&&<Th>FMS2 %</Th>}
              {dp.rep_col_overdue!==false&&<Th>Overdue</Th>}
              {dp.rep_col_stage!==false&&<Th>Stage</Th>}
            </tr></thead>
            <tbody>
              {cases.map(c=>{
                const p1=calcPct(c.fms1,fms1Steps);
                const banks=(c.form2Data&&c.form2Data.banks)||[];
                const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks):0;
                const ovd=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length+(c.form2Submitted?banks.reduce((s,_,bi)=>s+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0);
                return(<tr key={c.id}>
                  {dp.rep_col_id!==false&&<Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</span></Td>}
                  {dp.rep_col_client!==false&&<Td style={{fontWeight:600}}>{c.clientName}</Td>}
                  {dp.rep_col_type!==false&&<Td style={{color:C.muted}}>{c.proposalType}</Td>}
                  {dp.rep_col_leader!==false&&<Td style={{fontSize:12}}>{c.teamLeader}</Td>}
                  {dp.rep_col_banks!==false&&<Td style={{fontSize:11,color:C.muted}}>{banks.length>0?banks.length+" bank"+(banks.length>1?"s":""):"—"}</Td>}
                  {dp.rep_col_fms1!==false&&<Td><div style={{display:"flex",alignItems:"center",gap:6}}><div style={{width:60}}><Bar val={p1} color={C.warning}/></div><span style={{fontSize:12,fontWeight:700,color:C.warning}}>{p1}%</span></div></Td>}
                  {dp.rep_col_fms2!==false&&<Td>{c.form2Submitted?<div style={{display:"flex",alignItems:"center",gap:6}}><div style={{width:60}}><Bar val={p2} color={C.accent}/></div><span style={{fontSize:12,fontWeight:700,color:C.accent}}>{p2}%</span></div>:<span style={{fontSize:11,color:C.muted,fontStyle:"italic"}}>Not started</span>}</Td>}
                  {dp.rep_col_overdue!==false&&<Td>{ovd>0?<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:11,fontWeight:700,background:"#FEE2E2",color:"#B91C1C"}}><Ic n="alert" s={10} c="#B91C1C"/> {ovd}</span>:<span style={{color:"#22C55E",fontWeight:700,fontSize:12}}>✓</span>}</Td>}
                  {dp.rep_col_stage!==false&&<Td><Badge status={c.form2Submitted?"In Progress":"Pending"}/></Td>}
                </tr>);
              })}
            </tbody>
          </table>
        </div>
      </Card>}

      {(dp.rep_fms1StepChart!==false||dp.rep_fms2StepChart!==false)&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:20,marginBottom:32}}>
        {dp.rep_fms1StepChart!==false&&<Card>
          <CardHead title="FMS1 — Step-wise Completion (Steps 1-8)"/>
          <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:10}}>
            {fms1Steps.map(step=>{const total=cases.length;const done=cases.filter(c=>c.fms1[step.id]&&c.fms1[step.id].status==="Completed").length;const pct=total?Math.round((done/total)*100):0;return(<div key={step.id}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:C.text}}><strong>S{step.id}</strong> — <span style={{color:C.muted}}>{step.name.length>38?step.name.slice(0,38)+"...":step.name}</span></span><span style={{fontSize:12,fontWeight:800,color:C.warning,marginLeft:8}}>{done}/{total}</span></div><Bar val={pct} color={C.warning}/></div>);})}
          </div>
        </Card>}
        {dp.rep_fms2StepChart!==false&&<Card>
          <CardHead title="FMS2 — Bank-wise Step Completion (Steps 9-18)"/>
          <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:10}}>
            {fms2Steps.map(step=>{
              var fms2cases=cases.filter(c=>c.form2Submitted);
              var totalBankSteps=fms2cases.reduce((s,c)=>{const banks=(c.form2Data&&c.form2Data.banks)||[];return s+banks.length;},0);
              var done=fms2cases.reduce((s,c)=>{const banks=(c.form2Data&&c.form2Data.banks)||[];return s+banks.filter((_,bi)=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};return (bd[step.id]&&bd[step.id].status)==="Completed";}).length;},0);
              var pct=totalBankSteps?Math.round((done/totalBankSteps)*100):0;
              return(<div key={step.id}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:C.text}}><strong>S{step.id}</strong> — <span style={{color:C.muted}}>{step.name.length>38?step.name.slice(0,38)+"...":step.name}</span></span><span style={{fontSize:12,fontWeight:800,color:C.accent,marginLeft:8}}>{done}/{totalBankSteps}</span></div><Bar val={pct} color={C.accent}/></div>);
            })}
          </div>
        </Card>}
      </div>}

      {dp.rep_allProjectsDash!==false&&<div style={{marginBottom:8}}>
        <div style={{fontSize:22,fontWeight:900,color:C.text,marginBottom:4}}>All Projects — Bank-wise Step Dashboard</div>
        <div style={{fontSize:13,color:C.muted,marginBottom:20}}>CA-wise project tracking · per-bank FMS2 step completion</div>
        <AllProjectsDashboard cases={cases} onNavigate={()=>{}} fms1Steps={fms1Steps} fms2Steps={fms2Steps} dp={dp}/>
      </div>}
    </div>
  );
}

// DEMO DATA
const DEMO_BANK_FMS2_102={
  0:{9:{planned:"2024-03-01",actual:"2024-03-02",status:"Completed",remarks:"Board note ready",assignedTo:"CA Mohd. Mustaqueem"},10:{planned:"2024-03-10",actual:"",status:"In Progress",remarks:"In process",assignedTo:"Legal Team"},11:{planned:"2024-03-15",actual:"",status:"Pending",remarks:"",assignedTo:"Valuation Team"},12:{planned:"",actual:"",status:"N/A",remarks:"",assignedTo:""},13:{planned:"2024-03-20",actual:"",status:"Pending",remarks:"",assignedTo:""},14:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},15:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},16:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},17:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},18:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""}},
  1:{9:{planned:"2024-03-03",actual:"2024-03-04",status:"Completed",remarks:"Done",assignedTo:"CA Mohd. Mustaqueem"},10:{planned:"2024-03-12",actual:"2024-03-13",status:"Completed",remarks:"Legal done",assignedTo:"Legal Team"},11:{planned:"2024-03-18",actual:"",status:"In Progress",remarks:"Ongoing",assignedTo:"Valuation Team"},12:{planned:"",actual:"",status:"N/A",remarks:"",assignedTo:""},13:{planned:"2024-03-22",actual:"",status:"Pending",remarks:"",assignedTo:""},14:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},15:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},16:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},17:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},18:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""}},
  2:{9:{planned:"2024-03-05",actual:"",status:"In Progress",remarks:"Draft ready",assignedTo:"III - Mustaqueem Sir"},10:{planned:"2024-03-08",actual:"",status:"Pending",remarks:"",assignedTo:""},11:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},12:{planned:"",actual:"",status:"N/A",remarks:"",assignedTo:""},13:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},14:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},15:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},16:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},17:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},18:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""}}
};

const DEMO=[
  {id:"C-2024-101",clientName:"Rajesh Industries Pvt Ltd",projectName:"Plant Capacity Expansion",proposalType:"Fresh",concernedPerson:"Mr. Mehta",teamLeader:"CA Danesh Sahu",assistant:"I - Danesh Sir",createdDate:"2024-01-15",form1Submitted:true,form2Submitted:false,form2Data:null,bankFms2:null,loanAmounts:{termLoan:"2.50",cashCredit:"",bankGuarantee:"",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:""},
    fms1:{1:{planned:"2024-01-18",actual:"2024-01-20",status:"Completed",remarks:"All docs collected",assignedTo:"I - Danesh Sir"},2:{planned:"2024-01-22",actual:"2024-01-23",status:"Completed",remarks:"",assignedTo:"I - Danesh Sir"},3:{planned:"2024-01-25",actual:"",status:"In Progress",remarks:"",assignedTo:""},4:{planned:"2024-01-10",actual:"",status:"Pending",remarks:"",assignedTo:""},5:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},6:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},7:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},8:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""}}},
  {id:"C-2024-102",clientName:"Sunita Agro Foods Ltd",projectName:"Working Capital Enhancement",proposalType:"Enhancement",concernedPerson:"Ms. Verma",teamLeader:"CA Mohd. Mustaqueem",assistant:"III - Mustaqueem Sir",createdDate:"2024-02-10",form1Submitted:true,form2Submitted:true,loanAmounts:{termLoan:"",cashCredit:"1.75",bankGuarantee:"0.50",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:""},
    form2Data:{banks:[{bank:"State Bank of India",branch:"Raipur Main",rm:"Mr. Sharma",amount:"1.00"},{bank:"Punjab National Bank",branch:"Civil Lines",rm:"Mr. Tiwari",amount:"0.75"},{bank:"Bank of Baroda",branch:"GE Road",rm:"Ms. Pandey",amount:"0.50"}]},
    bankFms2:DEMO_BANK_FMS2_102,
    fms1:Object.fromEntries(getFms1Steps().map(s=>[s.id,{planned:"2024-02-12",actual:"2024-02-13",status:"Completed",remarks:"Done",assignedTo:"III - Mustaqueem Sir"}]))},
  {id:"C-2024-103",clientName:"Anubhuti Textile Mills",projectName:"Machinery Modernisation",proposalType:"Fresh",concernedPerson:"Mr. Jain",teamLeader:"CA Anubhuti Chopda",assistant:"IV - Anubhuti Ma'am",createdDate:"2024-03-05",form1Submitted:true,form2Submitted:false,form2Data:null,bankFms2:null,loanAmounts:{termLoan:"5.00",cashCredit:"1.00",bankGuarantee:"",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:""},
    fms1:{1:{planned:"2024-03-08",actual:"2024-03-09",status:"Completed",remarks:"",assignedTo:"IV - Anubhuti Ma'am"},2:{planned:"2024-03-01",actual:"",status:"Pending",remarks:"",assignedTo:""},3:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},4:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},5:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},6:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},7:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},8:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""}}},
  {id:"C-2024-104",clientName:"Pulkit Pharma Pvt Ltd",projectName:"API Manufacturing Unit",proposalType:"Fresh",concernedPerson:"Mr. Agarwal",teamLeader:"CA Pulkit Pagaria",assistant:"V - Pulkit Sir",createdDate:"2024-04-12",form1Submitted:true,form2Submitted:false,form2Data:null,bankFms2:null,loanAmounts:{termLoan:"8.00",cashCredit:"2.00",bankGuarantee:"1.00",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:""},
    fms1:{1:{planned:"2024-04-15",actual:"2024-04-16",status:"Completed",remarks:"",assignedTo:"V - Pulkit Sir"},2:{planned:"2024-04-18",actual:"2024-04-19",status:"Completed",remarks:"",assignedTo:"V - Pulkit Sir"},3:{planned:"2024-04-20",actual:"",status:"In Progress",remarks:"Pending from client",assignedTo:""},4:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},5:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},6:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},7:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""},8:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:""}}},
];

// SIDEBAR TOGGLE ICON
function IcMenu({s=20,c="currentColor"}){return(<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>);}
function IcClose({s=20,c="currentColor"}){return(<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>);}
function IcChevron({s=16,c="currentColor",dir="left"}){const rot=dir==="right"?"rotate(180deg)":"none";return(<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round" style={{transform:rot,transition:"transform 0.3s"}}><polyline points="15 18 9 12 15 6"/></svg>);}


// ── DISPLAY CUSTOMIZER SYSTEM ─────────────────────────────────
// Defines what widgets/columns are visible in Dashboard, Reports, Step Dashboard
// Admin sets global defaults; each user can override for themselves

const DISPLAY_DEFAULTS = {
  // ── DASHBOARD WIDGETS ──
  dash_statCards:         true,  // Top 5 stat cards (Total, FMS1, FMS2, Completed, Loan)
  dash_teamLeaderChart:   true,  // Projects by Team Leader bar chart
  dash_monthlyChart:      true,  // Monthly New Projects bar chart
  dash_loanSummary:       true,  // Loan Amount Summary breakdown
  dash_upcomingDeadlines: true,  // Upcoming Deadlines table
  dash_recentProjects:    true,  // Recent Projects table

  // ── REPORTS WIDGETS ──
  rep_progressSummary:    true,  // All Projects Progress Summary table
  rep_fms1StepChart:      true,  // FMS1 Step-wise Completion bars
  rep_fms2StepChart:      true,  // FMS2 Bank-wise Step Completion bars
  rep_allProjectsDash:    true,  // Embedded All Projects bank-wise table in Reports

  // ── STEP DASHBOARD COLUMNS ──
  sd_showProjectId:       true,
  sd_showClient:          true,
  sd_showCA:              true,
  sd_showBank:            true,
  sd_showFMS1Cols:        true,
  sd_showFMS1Pct:         true,
  sd_showFMS2Cols:        true,
  sd_showFMS2Pct:         true,
  sd_showCACards:         true,  // CA summary cards at top of Step Dashboard
  sd_showHeaderBanner:    true,  // Blue header banner in Step Dashboard

  // ── REPORTS TABLE COLUMNS ──
  rep_col_id:             true,
  rep_col_client:         true,
  rep_col_type:           true,
  rep_col_leader:         true,
  rep_col_banks:          true,
  rep_col_fms1:           true,
  rep_col_fms2:           true,
  rep_col_overdue:        true,
  rep_col_stage:          true,
};

// Per-user display prefs store (keyed by userId)
let _displayPrefs = {};
// Admin global overrides — if admin locks a key, users cannot override it
let _adminDisplayLocks = {}; // { key: boolean } — locked value
let _adminDisplayOverrides = {}; // { key: boolean } — global forced value

const getDisplayPrefs = (userId) => {
  const userPrefs = _displayPrefs[userId] || {};
  const merged = { ..._adminDisplayOverrides, ...DISPLAY_DEFAULTS, ..._adminDisplayOverrides, ...userPrefs };
  // Apply locks: locked keys always use admin value
  Object.keys(_adminDisplayLocks).forEach(k => {
    if (_adminDisplayLocks[k]) merged[k] = _adminDisplayOverrides[k] ?? DISPLAY_DEFAULTS[k];
  });
  return merged;
};

const setDisplayPref = (userId, key, val) => {
  if (_adminDisplayLocks[key]) return; // locked by admin
  _displayPrefs[userId] = { ...(_displayPrefs[userId] || {}), [key]: val };
};

const setAdminDisplayOverride = (key, val, lock) => {
  _adminDisplayOverrides[key] = val;
  if (lock !== undefined) _adminDisplayLocks[key] = lock;
};

const resetUserDisplayPrefs = (userId) => { _displayPrefs[userId] = {}; };

// Display Customizer UI groups
const DISPLAY_GROUPS = [
  {
    id: "dashboard", label: "Dashboard", icon: "home", color: "#6366F1",
    items: [
      { key: "dash_statCards",         label: "Stat Cards",              desc: "Total, FMS1, FMS2, Completed, Loan Amount" },
      { key: "dash_teamLeaderChart",   label: "Team Leader Chart",       desc: "Project distribution by CA" },
      { key: "dash_monthlyChart",      label: "Monthly Projects Chart",  desc: "Bar chart of new projects per month" },
      { key: "dash_loanSummary",       label: "Loan Amount Summary",     desc: "Type-wise loan breakdown (TL, CC, BG...)" },
      { key: "dash_upcomingDeadlines", label: "Upcoming Deadlines",      desc: "Steps due in next 14 days" },
      { key: "dash_recentProjects",    label: "Recent Projects Table",   desc: "Last 6 projects with FMS% progress" },
    ]
  },
  {
    id: "reports", label: "Reports", icon: "chart", color: "#10B981",
    items: [
      { key: "rep_progressSummary",  label: "Progress Summary Table",      desc: "All projects with FMS1/FMS2 % columns" },
      { key: "rep_fms1StepChart",    label: "FMS1 Step-wise Chart",        desc: "Step 1–8 completion bars" },
      { key: "rep_fms2StepChart",    label: "FMS2 Step-wise Chart",        desc: "Step 9–18 bank-wise completion bars" },
      { key: "rep_allProjectsDash",  label: "Embedded Step Dashboard",     desc: "Full bank-wise table inside Reports" },
    ]
  },
  {
    id: "reports_cols", label: "Reports — Columns", icon: "filter", color: "#F59E0B",
    items: [
      { key: "rep_col_id",      label: "Project ID" },
      { key: "rep_col_client",  label: "Client Name" },
      { key: "rep_col_type",    label: "Proposal Type" },
      { key: "rep_col_leader",  label: "Team Leader" },
      { key: "rep_col_banks",   label: "Banks Count" },
      { key: "rep_col_fms1",    label: "FMS1 %" },
      { key: "rep_col_fms2",    label: "FMS2 %" },
      { key: "rep_col_overdue", label: "Overdue" },
      { key: "rep_col_stage",   label: "Stage Badge" },
    ]
  },
  {
    id: "stepdash", label: "Step Dashboard", icon: "timeline", color: "#EC4899",
    items: [
      { key: "sd_showHeaderBanner",  label: "Header Banner",          desc: "Dark blue banner with stats at top" },
      { key: "sd_showCACards",       label: "CA Summary Cards",       desc: "4 CA cards with FMS1/FMS2 avg %" },
      { key: "sd_showProjectId",     label: "Column: Project ID" },
      { key: "sd_showClient",        label: "Column: Client Name" },
      { key: "sd_showCA",            label: "Column: Team Leader (CA)" },
      { key: "sd_showBank",          label: "Column: Bank / Branch" },
      { key: "sd_showFMS1Cols",      label: "FMS1 Step Columns",      desc: "All S1–S8 step cells" },
      { key: "sd_showFMS1Pct",       label: "FMS1 % Column" },
      { key: "sd_showFMS2Cols",      label: "FMS2 Step Columns",      desc: "All S9–S18 step cells" },
      { key: "sd_showFMS2Pct",       label: "FMS2 % Column" },
    ]
  },
];

function Toggle({ val, onChange, disabled }) {
  return (
    <div onClick={() => !disabled && onChange(!val)}
      style={{ position:"relative", width:42, height:24, background:val?"#22C55E":"#D1D5DB",
        borderRadius:12, transition:"background 0.2s", cursor:disabled?"not-allowed":"pointer",
        opacity:disabled?0.5:1, flexShrink:0 }}>
      <div style={{ position:"absolute", top:3, left:val?21:3, width:18, height:18,
        borderRadius:"50%", background:"#fff", transition:"left 0.2s",
        boxShadow:"0 1px 4px rgba(0,0,0,0.2)" }}/>
    </div>
  );
}

function DisplayCustomizerPanel({ currentUser, isAdmin, onBack }) {
  const [activeGroup, setActiveGroup] = useState("dashboard");
  const [saved, setSaved] = useState(false);
  const [viewAs, setViewAs] = useState(currentUser.id); // admin can preview other users

  // Local state mirrors the store
  const [localPrefs, setLocalPrefs] = useState(() => ({
    userPrefs: { ..._displayPrefs[currentUser.id] },
    adminOverrides: { ..._adminDisplayOverrides },
    adminLocks: { ..._adminDisplayLocks },
  }));

  const effectivePrefs = (uid) => {
    const uPrefs = uid === currentUser.id ? localPrefs.userPrefs : (_displayPrefs[uid] || {});
    const merged = { ...DISPLAY_DEFAULTS, ...localPrefs.adminOverrides, ...uPrefs };
    Object.keys(localPrefs.adminLocks).forEach(k => {
      if (localPrefs.adminLocks[k]) merged[k] = localPrefs.adminOverrides[k] ?? DISPLAY_DEFAULTS[k];
    });
    return merged;
  };

  const prefs = effectivePrefs(viewAs);

  const toggleUser = (key) => {
    if (localPrefs.adminLocks[key] && !isAdmin) return;
    if (viewAs === currentUser.id) {
      setLocalPrefs(p => ({ ...p, userPrefs: { ...p.userPrefs, [key]: !prefs[key] } }));
    }
  };

  const toggleAdmin = (key) => {
    if (!isAdmin) return;
    const newVal = !prefs[key];
    setLocalPrefs(p => ({
      ...p,
      adminOverrides: { ...p.adminOverrides, [key]: newVal },
    }));
  };

  const toggleLock = (key) => {
    if (!isAdmin) return;
    setLocalPrefs(p => ({
      ...p,
      adminLocks: { ...p.adminLocks, [key]: !p.adminLocks[key] },
    }));
  };

  const handleSave = () => {
    // Flush to global store
    _displayPrefs[currentUser.id] = { ...localPrefs.userPrefs };
    if (isAdmin) {
      _adminDisplayOverrides = { ...localPrefs.adminOverrides };
      _adminDisplayLocks = { ...localPrefs.adminLocks };
    }
    // Firebase save
    if(_FB().saveDisplayPrefs) _FB().saveDisplayPrefs({
      adminOverrides: localPrefs.adminOverrides,
      adminLocks: localPrefs.adminLocks,
      userPrefs: { ..._displayPrefs },
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const resetMine = () => {
    setLocalPrefs(p => ({ ...p, userPrefs: {} }));
  };

  const grp = DISPLAY_GROUPS.find(g => g.id === activeGroup);

  return (
    <div style={{ fontFamily:"'DM Sans','Segoe UI',sans-serif" }}>
      {/* Header */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:24 }}>
        <div>
          <button style={{ ...btn("ghost"), marginBottom:8 }} onClick={onBack}>
            <Ic n="back" s={14} c={C.muted}/> Back
          </button>
          <div style={{ fontSize:26, fontWeight:900, color:C.text }}>Display Customizer</div>
          <div style={{ fontSize:13, color:C.muted, marginTop:3 }}>
            {isAdmin ? "Admin: set global defaults & lock settings for all users" : "Personalize what you see on Dashboard, Reports & Step Dashboard"}
          </div>
        </div>
        <div style={{ display:"flex", gap:8, alignItems:"center" }}>
          {!isAdmin && (
            <button onClick={resetMine} style={{ ...btn("outline"), fontSize:12, padding:"7px 14px", color:"#B91C1C", borderColor:"#FECACA" }}>
              <Ic n="trash" s={12} c="#B91C1C"/> Reset My Preferences
            </button>
          )}
          <button onClick={handleSave} style={{ ...btn(saved?"success":"primary"), padding:"9px 22px" }}>
            {saved ? <><Ic n="check" s={14} c="#fff"/> Saved!</> : <><Ic n="save" s={14} c="#fff"/> Save Settings</>}
          </button>
        </div>
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"220px 1fr", gap:20 }}>
        {/* Left: Group Nav */}
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          {DISPLAY_GROUPS.map(g => (
            <button key={g.id} onClick={() => setActiveGroup(g.id)} style={{
              display:"flex", alignItems:"center", gap:10, padding:"11px 14px",
              borderRadius:10, border:"none", cursor:"pointer", fontFamily:"inherit",
              fontWeight:700, fontSize:13, textAlign:"left",
              background: activeGroup===g.id ? g.color+"18" : "transparent",
              color: activeGroup===g.id ? g.color : C.muted,
              borderLeft: activeGroup===g.id ? "3px solid "+g.color : "3px solid transparent",
              transition:"all 0.15s"
            }}>
              <Ic n={g.icon} s={15} c={activeGroup===g.id?g.color:C.muted}/>
              {g.label}
              <span style={{ marginLeft:"auto", fontSize:10, background:activeGroup===g.id?g.color:"#E5E7EB",
                color:activeGroup===g.id?"#fff":"#6B7280", borderRadius:20, padding:"1px 7px", fontWeight:700 }}>
                {g.items.length}
              </span>
            </button>
          ))}

          {/* Admin legend */}
          {isAdmin && (
            <div style={{ marginTop:16, padding:"12px 14px", background:"#FFFBEB", border:"1px solid #FCD34D", borderRadius:10 }}>
              <div style={{ fontSize:11, fontWeight:800, color:"#92650A", marginBottom:8 }}>Admin Controls</div>
              <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:5 }}>
                <div style={{ width:10, height:10, borderRadius:2, background:"#6366F1" }}/>
                <span style={{ fontSize:11, color:"#92650A" }}>Global override value</span>
              </div>
              <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                <div style={{ width:10, height:10, borderRadius:2, background:"#EF4444" }}/>
                <span style={{ fontSize:11, color:"#92650A" }}>🔒 Locked = users cannot change</span>
              </div>
            </div>
          )}
        </div>

        {/* Right: Items */}
        <div>
          <div style={{ background:"#fff", borderRadius:14, boxShadow:"0 2px 12px rgba(21,87,160,0.07)", overflow:"hidden" }}>
            <div style={{ padding:"16px 22px", borderBottom:"1px solid "+C.border,
              background:"linear-gradient(135deg,"+grp.color+"15,"+grp.color+"05)" }}>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <div style={{ width:36, height:36, borderRadius:10, background:grp.color,
                  display:"flex", alignItems:"center", justifyContent:"center" }}>
                  <Ic n={grp.icon} s={18} c="#fff"/>
                </div>
                <div>
                  <div style={{ fontWeight:800, fontSize:15, color:C.text }}>{grp.label}</div>
                  <div style={{ fontSize:12, color:C.muted }}>Toggle visibility of each element</div>
                </div>
                {isAdmin && (
                  <div style={{ marginLeft:"auto", display:"flex", gap:8, alignItems:"center" }}>
                    <span style={{ fontSize:11, fontWeight:700, color:C.muted }}>Admin Column:</span>
                    <span style={{ fontSize:10, background:"#6366F1", color:"#fff", borderRadius:20, padding:"2px 8px", fontWeight:700 }}>
                      Global Override
                    </span>
                    <span style={{ fontSize:10, background:"#EF4444", color:"#fff", borderRadius:20, padding:"2px 8px", fontWeight:700 }}>
                      Lock for Users
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Column headers */}
            <div style={{ display:"grid",
              gridTemplateColumns: isAdmin ? "1fr 120px 100px 100px" : "1fr 130px",
              padding:"9px 22px", background:"#F8FAFC", borderBottom:"1px solid "+C.border }}>
              <span style={{ fontSize:11, fontWeight:700, color:C.muted, textTransform:"uppercase", letterSpacing:"0.4px" }}>
                {isAdmin ? "Setting" : "Setting / Widget"}
              </span>
              {isAdmin && <span style={{ fontSize:11, fontWeight:700, color:"#6366F1", textAlign:"center", textTransform:"uppercase", letterSpacing:"0.4px" }}>Global Value</span>}
              {isAdmin && <span style={{ fontSize:11, fontWeight:700, color:"#EF4444", textAlign:"center", textTransform:"uppercase", letterSpacing:"0.4px" }}>Lock</span>}
              <span style={{ fontSize:11, fontWeight:700, color:C.muted, textAlign:"center", textTransform:"uppercase", letterSpacing:"0.4px" }}>
                {isAdmin ? "My View" : "My View"}
              </span>
            </div>

            {grp.items.map((item, idx) => {
              const locked = !!localPrefs.adminLocks[item.key];
              const adminVal = localPrefs.adminOverrides[item.key] ?? DISPLAY_DEFAULTS[item.key];
              const myVal = prefs[item.key];

              return (
                <div key={item.key} style={{
                  display:"grid",
                  gridTemplateColumns: isAdmin ? "1fr 120px 100px 100px" : "1fr 130px",
                  alignItems:"center", padding:"14px 22px",
                  borderBottom: idx < grp.items.length-1 ? "1px solid "+C.border : "none",
                  background: locked && !isAdmin ? "#FFFBEB" : idx%2===0?"#fff":"#FAFBFE",
                  transition:"background 0.15s"
                }}>
                  <div>
                    <div style={{ fontWeight:600, fontSize:13, color:C.text, display:"flex", alignItems:"center", gap:6 }}>
                      {item.label}
                      {locked && <span style={{ fontSize:9, background:"#FEE2E2", color:"#B91C1C", padding:"1px 6px", borderRadius:10, fontWeight:700 }}>🔒 Locked</span>}
                    </div>
                    {item.desc && <div style={{ fontSize:11, color:C.muted, marginTop:2 }}>{item.desc}</div>}
                  </div>

                  {isAdmin && (
                    <div style={{ display:"flex", justifyContent:"center" }}>
                      <Toggle val={adminVal} onChange={() => toggleAdmin(item.key)} disabled={false}/>
                    </div>
                  )}

                  {isAdmin && (
                    <div style={{ display:"flex", justifyContent:"center", alignItems:"center", gap:6 }}>
                      <Toggle val={locked} onChange={() => toggleLock(item.key)} disabled={false}/>
                      {locked && <span style={{ fontSize:9, color:"#B91C1C", fontWeight:700 }}>ON</span>}
                    </div>
                  )}

                  <div style={{ display:"flex", justifyContent:"center" }}>
                    <Toggle
                      val={myVal}
                      onChange={() => toggleUser(item.key)}
                      disabled={locked && !isAdmin}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick actions */}
          <div style={{ marginTop:14, display:"flex", gap:10 }}>
            <button onClick={() => {
              const allOn = {};
              grp.items.forEach(it => {
                if (!localPrefs.adminLocks[it.key] || isAdmin) {
                  allOn[it.key] = true;
                }
              });
              setLocalPrefs(p => ({
                ...p,
                userPrefs: { ...p.userPrefs, ...allOn },
                ...(isAdmin ? { adminOverrides: { ...p.adminOverrides, ...allOn } } : {})
              }));
            }} style={{ ...btn("outline"), fontSize:12, padding:"7px 14px" }}>
              <Ic n="check" s={12} c={C.muted}/> Show All in {grp.label}
            </button>
            <button onClick={() => {
              const allOff = {};
              grp.items.forEach(it => {
                if (!localPrefs.adminLocks[it.key] || isAdmin) {
                  allOff[it.key] = false;
                }
              });
              setLocalPrefs(p => ({
                ...p,
                userPrefs: { ...p.userPrefs, ...allOff },
                ...(isAdmin ? { adminOverrides: { ...p.adminOverrides, ...allOff } } : {})
              }));
            }} style={{ ...btn("outline"), fontSize:12, padding:"7px 14px", color:"#B91C1C", borderColor:"#FECACA" }}>
              Hide All in {grp.label}
            </button>
            {isAdmin && (
              <div style={{ marginLeft:"auto", padding:"8px 14px", background:"#EFF6FF", border:"1px solid #BFDBFE", borderRadius:8, fontSize:12, color:"#1E40AF" }}>
                <strong>Admin tip:</strong> Lock = users cannot override. Global value = default for everyone.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── SETTINGS PANEL ────────────────────────────────────────────
function SettingsPanel({fms1Steps,fms2Steps,onUpdateFms1,onUpdateFms2,onBack}){
  const [activeTab,setActiveTab]=useState("fms1");
  const [saved,setSaved]=useState(false);
  const [nextId,setNextId]=useState(200);
  const [idErrors,setIdErrors]=useState({});
  const [expandedSteps,setExpandedSteps]=useState({});

  const steps=activeTab==="fms1"?fms1Steps:fms2Steps;
  const onUpdate=activeTab==="fms1"?onUpdateFms1:onUpdateFms2;
  const accentColor=activeTab==="fms1"?"#F59E0B":"#2196F3";
  const accentLight=activeTab==="fms1"?"#FFF8E7":"#EFF6FF";
  const accentBorder=activeTab==="fms1"?"#FCD34D":"#BFDBFE";
  const accentText=activeTab==="fms1"?"#92650A":"#1E40AF";

  const toggleExpand=(id)=>setExpandedSteps(p=>({...p,[id]:!p[id]}));

  // ── Step number (ID) edit — with duplicate check
  const editStepId=(oldId,newIdStr)=>{
    const newId=parseInt(newIdStr,10);
    if(isNaN(newId)||newId<=0){setIdErrors(p=>({...p,[oldId]:"Must be a positive number"}));return;}
    const duplicate=steps.some(s=>s.id!==oldId&&s.id===newId);
    if(duplicate){setIdErrors(p=>({...p,[oldId]:"Number "+newId+" already used"}));return;}
    setIdErrors(p=>({...p,[oldId]:""}));
    // Also update nextLink references pointing to oldId
    onUpdate(prev=>prev.map(s=>{
      const updated={...s};
      if(s.id===oldId) updated.id=newId;
      if(s.nextLink===oldId) updated.nextLink=newId;
      return updated;
    }));
  };

  // ── Step name edit
  const editStepName=(stepId,name)=>{
    onUpdate(prev=>prev.map(s=>s.id===stepId?{...s,name}:s));
  };

  // ── Next link edit
  const editNextLink=(stepId,val)=>{
    const linkId=val===""?null:parseInt(val,10);
    onUpdate(prev=>prev.map(s=>s.id===stepId?{...s,nextLink:linkId}:s));
  };

  // ── Add new step — auto-sets nextLink to next in sequence
  const addStep=()=>{
    const id=nextId;
    setNextId(p=>p+1);
    const label=activeTab==="fms1"?"New FMS1 Step":"New FMS2 Step";
    // Auto-link: last step's nextLink → new step
    onUpdate(prev=>{
      const arr=[...prev,{id,name:label,subSteps:[],nextLink:null}];
      if(arr.length>=2){
        const prevLast=arr[arr.length-2];
        if(prevLast.nextLink===null||prevLast.nextLink===undefined){
          arr[arr.length-2]={...prevLast,nextLink:id};
        }
      }
      return arr;
    });
  };

  // ── Delete step
  const deleteStep=(stepId)=>{
    // Clean up nextLink references pointing to deleted step
    onUpdate(prev=>prev.filter(s=>s.id!==stepId).map(s=>s.nextLink===stepId?{...s,nextLink:null}:s));
  };

  // ── Move step up/down (swap positions)
  const moveStep=(stepId,dir)=>{
    onUpdate(prev=>{
      const idx=prev.findIndex(s=>s.id===stepId);
      if(dir==="up"&&idx===0) return prev;
      if(dir==="down"&&idx===prev.length-1) return prev;
      const arr=[...prev];
      const swap=dir==="up"?idx-1:idx+1;
      [arr[idx],arr[swap]]=[arr[swap],arr[idx]];
      return arr;
    });
  };

  // ── Sub-step ops
  const addSubStep=(stepId)=>{
    const subId="sub_"+Date.now();
    onUpdate(prev=>prev.map(s=>s.id===stepId?{...s,subSteps:[...(s.subSteps||[]),{id:subId,name:"New Sub-step"}]}:s));
  };
  const editSubStep=(stepId,subId,name)=>{
    onUpdate(prev=>prev.map(s=>s.id===stepId?{...s,subSteps:(s.subSteps||[]).map(ss=>ss.id===subId?{...ss,name}:ss)}:s));
  };
  const deleteSubStep=(stepId,subId)=>{
    onUpdate(prev=>prev.map(s=>s.id===stepId?{...s,subSteps:(s.subSteps||[]).filter(ss=>ss.id!==subId)}:s));
  };
  const moveSubStep=(stepId,subId,dir)=>{
    onUpdate(prev=>prev.map(s=>{
      if(s.id!==stepId) return s;
      const arr=[...(s.subSteps||[])];
      const idx=arr.findIndex(ss=>ss.id===subId);
      if(dir==="up"&&idx===0) return s;
      if(dir==="down"&&idx===arr.length-1) return s;
      const swap=dir==="up"?idx-1:idx+1;
      [arr[idx],arr[swap]]=[arr[swap],arr[idx]];
      return {...s,subSteps:arr};
    }));
  };

  const handleSave=()=>{setSaved(true);setTimeout(()=>setSaved(false),2000);};

  // Input styles
  const numInp={width:56,padding:"7px 8px",border:"1.5px solid "+C.border,borderRadius:7,fontSize:13,fontWeight:700,color:accentText,background:accentLight,outline:"none",textAlign:"center",fontFamily:"inherit"};
  const nameInp={flex:1,padding:"7px 11px",border:"1.5px solid "+C.border,borderRadius:7,fontSize:13,color:C.text,background:"#FAFBFF",outline:"none",fontFamily:"inherit"};

  return(
    <div>
      {/* Header */}
      <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:24}}>
        <button style={btn("ghost")} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>
        <div style={{flex:1}}>
          <div style={{fontSize:22,fontWeight:900,color:C.text}}>Step Settings</div>
          <div style={{fontSize:13,color:C.muted,marginTop:2}}>Edit step numbers, names, next-step links, sub-steps — all pages update instantly</div>
        </div>
        <button style={btn(saved?"success":"primary")} onClick={handleSave}><Ic n="save" s={14} c="#fff"/> {saved?"Saved!":"Save Changes"}</button>
      </div>

      {/* Tab selector */}
      <div style={{display:"flex",gap:0,marginBottom:16,background:"#F1F5F9",borderRadius:12,padding:4,width:"fit-content"}}>
        {[{key:"fms1",label:"FMS1 — Steps 1-8",color:"#F59E0B"},{key:"fms2",label:"FMS2 — Steps 9-18",color:"#2196F3"}].map(t=>(
          <button key={t.key} onClick={()=>{setActiveTab(t.key);setIdErrors({});}} style={{padding:"8px 20px",borderRadius:9,border:"none",fontWeight:700,fontSize:13,cursor:"pointer",fontFamily:"inherit",transition:"all 0.2s",
            background:activeTab===t.key?"#fff":"transparent",
            color:activeTab===t.key?t.color:C.muted,
            boxShadow:activeTab===t.key?"0 2px 8px rgba(0,0,0,0.1)":"none"
          }}>{t.label}</button>
        ))}
      </div>

      {/* Column headers */}
      <div style={{display:"grid",gridTemplateColumns:"64px 1fr 180px 120px 110px",gap:8,padding:"6px 16px",marginBottom:4}}>
        <div style={{fontSize:10,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",textAlign:"center"}}>No.</div>
        <div style={{fontSize:10,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px"}}>Step Name</div>
        <div style={{fontSize:10,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",display:"flex",alignItems:"center",gap:4}}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/></svg>
          Next Step Link
        </div>
        <div style={{fontSize:10,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",textAlign:"center"}}>Sub-steps</div>
        <div style={{fontSize:10,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",textAlign:"center"}}>Actions</div>
      </div>

      {/* Steps list */}
      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
        {steps.map((step,idx)=>{
          const isExp=expandedSteps[step.id];
          const subCount=(step.subSteps||[]).length;
          const idErr=idErrors[step.id];
          // Resolve nextLink label
          const linkedStep=steps.find(s=>s.id===step.nextLink);
          const otherSteps=steps.filter(s=>s.id!==step.id);
          return(
            <div key={step.id} style={{background:"#fff",borderRadius:12,border:"1.5px solid "+(isExp?accentColor:idErr?"#FCA5A5":C.border),overflow:"hidden",transition:"border-color 0.2s"}}>
              {/* Main row */}
              <div style={{display:"grid",gridTemplateColumns:"64px 1fr 180px 120px 110px",gap:8,padding:"10px 16px",alignItems:"center",background:isExp?accentLight:"#fff"}}>

                {/* ── Step Number (editable) */}
                <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:2}}>
                  <input
                    type="number"
                    style={{...numInp,borderColor:idErr?"#EF4444":accentBorder,background:idErr?"#FEF2F2":accentLight,color:idErr?"#B91C1C":accentText}}
                    value={step.id}
                    min={1}
                    onChange={e=>editStepId(step.id,e.target.value)}
                    title="Step Number"
                  />
                  {idErr&&<div style={{fontSize:9,color:"#B91C1C",textAlign:"center",lineHeight:1.2}}>{idErr}</div>}
                </div>

                {/* ── Step Name */}
                <input
                  style={nameInp}
                  value={step.name}
                  onChange={e=>editStepName(step.id,e.target.value)}
                  placeholder="Step name..."
                />

                {/* ── Next Step Link dropdown */}
                <div style={{display:"flex",flexDirection:"column",gap:2}}>
                  <select
                    style={{...sel,fontSize:12,padding:"6px 8px",borderColor:step.nextLink?accentColor:C.border,background:step.nextLink?accentLight:"#FAFBFF",color:step.nextLink?accentText:C.muted,fontWeight:step.nextLink?700:400}}
                    value={step.nextLink??""} 
                    onChange={e=>editNextLink(step.id,e.target.value)}
                  >
                    <option value="">— No link (chain ends)</option>
                    {otherSteps.map(s=>(
                      <option key={s.id} value={s.id}>
                        Step {s.id}: {s.name.slice(0,28)}{s.name.length>28?"...":""}
                      </option>
                    ))}
                  </select>
                  {step.nextLink&&<div style={{fontSize:9,color:accentText,paddingLeft:2}}>✓ Actual → sets Step {step.nextLink} Planned</div>}
                </div>

                {/* ── Sub-steps toggle */}
                <div style={{textAlign:"center"}}>
                  <button onClick={()=>toggleExpand(step.id)} style={{...btn(isExp?"outline":"ghost"),padding:"5px 10px",fontSize:11,color:isExp?accentColor:C.muted,borderColor:isExp?accentColor:C.border,borderWidth:"1.5px",background:isExp?accentLight:"transparent"}}>
                    {subCount>0?<><Ic n="sub" s={11} c={isExp?accentColor:C.muted}/> {subCount}</>:<><Ic n="plus" s={11} c={isExp?accentColor:C.muted}/> Add</>}
                  </button>
                </div>

                {/* ── Action buttons */}
                <div style={{display:"flex",gap:3,justifyContent:"center"}}>
                  <button onClick={()=>moveStep(step.id,"up")} disabled={idx===0} title="Move up" style={{...btn("ghost"),padding:"5px 7px",opacity:idx===0?0.3:1}}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg></button>
                  <button onClick={()=>moveStep(step.id,"down")} disabled={idx===steps.length-1} title="Move down" style={{...btn("ghost"),padding:"5px 7px",opacity:idx===steps.length-1?0.3:1}}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg></button>
                  <button onClick={()=>deleteStep(step.id)} title="Delete" style={{...btn("danger"),padding:"5px 8px"}}><Ic n="trash" s={12} c="#B91C1C"/></button>
                </div>
              </div>

              {/* Sub-steps panel */}
              {isExp&&(
                <div style={{borderTop:"1px solid "+accentBorder,background:"#FAFCFF",padding:"12px 16px 12px 80px"}}>
                  <div style={{fontSize:11,fontWeight:700,color:accentText,marginBottom:8}}>Sub-steps for Step {step.id}: <span style={{fontWeight:500,color:C.muted}}>{step.name.slice(0,45)}{step.name.length>45?"...":""}</span></div>
                  {(step.subSteps||[]).length===0&&(
                    <div style={{fontSize:12,color:C.muted,fontStyle:"italic",padding:"7px 12px",background:"#F1F5F9",borderRadius:7,marginBottom:8}}>No sub-steps yet.</div>
                  )}
                  {(step.subSteps||[]).map((ss,si)=>(
                    <div key={ss.id} style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
                      <div style={{width:5,height:5,borderRadius:"50%",background:accentColor,flexShrink:0}}/>
                      <input style={{flex:1,padding:"6px 10px",border:"1px solid "+C.border,borderRadius:6,fontSize:12,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit"}} value={ss.name} onChange={e=>editSubStep(step.id,ss.id,e.target.value)} placeholder="Sub-step name..."/>
                      <button onClick={()=>moveSubStep(step.id,ss.id,"up")} disabled={si===0} style={{...btn("ghost"),padding:"4px 5px",opacity:si===0?0.3:1}}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg></button>
                      <button onClick={()=>moveSubStep(step.id,ss.id,"down")} disabled={si===(step.subSteps||[]).length-1} style={{...btn("ghost"),padding:"4px 5px",opacity:si===(step.subSteps||[]).length-1?0.3:1}}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg></button>
                      <button onClick={()=>deleteSubStep(step.id,ss.id)} style={{...btn("danger"),padding:"4px 7px"}}><Ic n="trash" s={11} c="#B91C1C"/></button>
                    </div>
                  ))}
                  <button onClick={()=>addSubStep(step.id)} style={{...btn("outline"),fontSize:11,padding:"5px 12px",marginTop:4,color:accentColor,borderColor:accentColor}}>
                    <Ic n="plus" s={11} c={accentColor}/> Add Sub-step
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add step button */}
      <button onClick={addStep} style={{...btn("outline"),width:"100%",justifyContent:"center",padding:"11px",fontSize:13,color:accentColor,borderColor:accentColor,borderStyle:"dashed",borderRadius:10}}>
        <Ic n="plus" s={14} c={accentColor}/> Add New {activeTab==="fms1"?"FMS1":"FMS2"} Step
      </button>

      {/* Chain preview */}
      <div style={{marginTop:20,background:"#F8FAFC",border:"1px solid "+C.border,borderRadius:12,padding:"16px 20px"}}>
        <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:12}}>Auto-date Chain Preview</div>
        <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:4}}>
          {steps.map((step,idx)=>{
            const linked=steps.find(s=>s.id===step.nextLink);
            return(
              <div key={step.id} style={{display:"flex",alignItems:"center",gap:4}}>
                <div style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"6px 10px",background:accentLight,border:"1.5px solid "+accentBorder,borderRadius:8,minWidth:60,textAlign:"center"}}>
                  <span style={{fontSize:10,fontWeight:800,color:accentText}}>S{step.id}</span>
                  <span style={{fontSize:9,color:C.muted,marginTop:1}}>{step.name.split(" ").slice(0,2).join(" ").slice(0,12)}</span>
                  {(step.subSteps||[]).length>0&&<span style={{fontSize:8,color:"#166534",background:"#DCFCE7",padding:"1px 4px",borderRadius:4,marginTop:2}}>{(step.subSteps||[]).length} sub</span>}
                </div>
                {step.nextLink!=null&&linked?(
                  <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
                    <svg width="20" height="16" viewBox="0 0 24 24" fill="none" stroke={accentColor} strokeWidth="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                    <span style={{fontSize:8,color:accentText,fontWeight:600,whiteSpace:"nowrap"}}>→S{step.nextLink}</span>
                  </div>
                ):(
                  <div style={{width:16,height:16,display:"flex",alignItems:"center",justifyContent:"center"}}>
                    <div style={{width:6,height:6,borderRadius:"50%",background:"#E5E7EB"}}/>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div style={{fontSize:11,color:C.muted,marginTop:10}}>Arrow (→) means: when this step's Actual Date fills, the linked step's Planned Date auto-sets.</div>
      </div>
    </div>
  );
}


// ── LOGIN SCREEN ──────────────────────────────────────────────
function LoginScreen({onLogin}){
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [showPwd,setShowPwd]=useState(false);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const handleLogin=()=>{
    if(!username.trim()||!password.trim()){setError("Please enter username and password.");return;}
    setBusy(true);setError("");
    setTimeout(()=>{
      const user=getUsersStore().find(u=>u.username.toLowerCase()===username.trim().toLowerCase()&&u.password===password.trim());
      if(user){onLogin(user);}else{setError("Invalid username or password.");setBusy(false);}
    },600);
  };
  return(
    <div style={{minHeight:"100vh",background:"linear-gradient(135deg,#0D2137 0%,#1557A0 55%,#2196F3 100%)",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'DM Sans','Segoe UI',sans-serif",padding:20}}>
      <div style={{position:"fixed",top:-120,right:-120,width:400,height:400,borderRadius:"50%",background:"rgba(255,255,255,0.04)",pointerEvents:"none"}}/>
      <div style={{position:"fixed",bottom:-100,left:-80,width:300,height:300,borderRadius:"50%",background:"rgba(255,255,255,0.03)",pointerEvents:"none"}}/>
      <div style={{width:"100%",maxWidth:420}}>
        <div style={{textAlign:"center",marginBottom:32}}>
          <div style={{width:64,height:64,background:"linear-gradient(135deg,#F59E0B,#F97316)",borderRadius:18,display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px",boxShadow:"0 8px 24px rgba(245,158,11,0.4)"}}>
            <Ic n="bank" s={28} c="#fff"/>
          </div>
          <div style={{fontSize:28,fontWeight:900,color:"#fff",letterSpacing:"-0.5px"}}>FMS Portal</div>
          <div style={{fontSize:13,color:"rgba(255,255,255,0.55)",marginTop:4,letterSpacing:"0.5px"}}>LOAN FILE MANAGEMENT SYSTEM</div>
        </div>
        <div style={{background:"#fff",borderRadius:20,padding:"36px 36px 32px",boxShadow:"0 24px 60px rgba(0,0,0,0.25)"}}>
          <div style={{fontSize:18,fontWeight:800,color:C.text,marginBottom:4}}>Sign In</div>
          <div style={{fontSize:13,color:C.muted,marginBottom:28}}>Enter your credentials to access the portal</div>
          <div style={{marginBottom:18}}>
            <label style={{fontSize:11,fontWeight:700,color:C.muted,display:"block",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.5px"}}>Username</label>
            <div style={{position:"relative"}}>
              <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)"}}><Ic n="user" s={15} c={C.muted}/></span>
              <input style={{...inp,paddingLeft:38,fontSize:14}} placeholder="Enter username" value={username} onChange={e=>{setUsername(e.target.value);setError("");}} onKeyDown={e=>e.key==="Enter"&&handleLogin()} autoComplete="username"/>
            </div>
          </div>
          <div style={{marginBottom:24}}>
            <label style={{fontSize:11,fontWeight:700,color:C.muted,display:"block",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.5px"}}>Password</label>
            <div style={{position:"relative"}}>
              <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)"}}><Ic n="lock" s={15} c={C.muted}/></span>
              <input style={{...inp,paddingLeft:38,paddingRight:44,fontSize:14}} type={showPwd?"text":"password"} placeholder="Enter password" value={password} onChange={e=>{setPassword(e.target.value);setError("");}} onKeyDown={e=>e.key==="Enter"&&handleLogin()} autoComplete="current-password"/>
              <button onClick={()=>setShowPwd(p=>!p)} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:C.muted,padding:4,display:"flex",alignItems:"center"}}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">{showPwd?<><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></>:<><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>}</svg>
              </button>
            </div>
          </div>
          {error&&(<div style={{background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:8,padding:"10px 14px",marginBottom:18,display:"flex",alignItems:"center",gap:8}}><Ic n="alert" s={14} c="#B91C1C"/><span style={{fontSize:13,color:"#B91C1C",fontWeight:600}}>{error}</span></div>)}
          <button onClick={handleLogin} disabled={busy} style={{...btn("primary"),width:"100%",justifyContent:"center",padding:"12px",fontSize:15,opacity:busy?0.8:1}}>{busy?"Signing in...":"Sign In →"}</button>
          
        </div>
        <div style={{textAlign:"center",marginTop:18,fontSize:11,color:"rgba(255,255,255,0.35)"}}>FMS v4.7 · Loan File Management System</div>
      </div>
    </div>
  );
}

// ── ADMIN PANEL ──────────────────────────────────────────────
function AdminPanel({onBack}){
  const [users,setUsers]=useState(()=>[...getUsersStore()]);
  const [editId,setEditId]=useState(null);
  const [showAdd,setShowAdd]=useState(false);
  const [newUser,setNewUser]=useState({username:"",password:"",name:"",role:"user",canEdit:true,color:"#6366F1"});
  const [addErr,setAddErr]=useState({});
  const [delConfirm,setDelConfirm]=useState(null);
  const COLORS=["#6366F1","#F59E0B","#EC4899","#10B981","#8B5CF6","#EF4444","#0EA5E9","#F97316"];
  const syncStore=(updated)=>{setUsersStore(()=>updated);setUsers([...updated]);if(_FB().saveUsers)_FB().saveUsers(updated);};
  const toggleEdit=(uid,field,val)=>{const updated=users.map(u=>u.id===uid?{...u,[field]:val}:u);syncStore(updated);};
  const deleteUser=(uid)=>{syncStore(users.filter(u=>u.id!==uid));setDelConfirm(null);};
  const validateNew=()=>{
    const e={};
    if(!newUser.username.trim())e.username="Required";
    else if(users.find(u=>u.username.toLowerCase()===newUser.username.toLowerCase()))e.username="Username taken";
    if(!newUser.password.trim())e.password="Required";
    if(!newUser.name.trim())e.name="Required";
    return e;
  };
  const addUser=()=>{
    const e=validateNew();if(Object.keys(e).length){setAddErr(e);return;}
    const id="u"+Date.now();
    const avatar=newUser.name.split(" ").map(w=>w[0]).join("").toUpperCase().slice(0,2);
    const updated=[...users,{...newUser,id,avatar}];
    syncStore(updated);setShowAdd(false);setNewUser({username:"",password:"",name:"",role:"user",canEdit:true,color:"#6366F1"});setAddErr({});
  };
  const inpA=(k)=>({width:"100%",padding:"8px 11px",border:"1.5px solid "+(addErr[k]?"#EF4444":C.border),borderRadius:7,fontSize:13,color:C.text,background:"#FAFBFF",outline:"none",boxSizing:"border-box",fontFamily:"inherit"});
  return(
    <div>
      {delConfirm&&(<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center"}}>
        <div style={{background:"#fff",borderRadius:16,padding:"28px 32px",maxWidth:380,width:"90%",textAlign:"center",boxShadow:"0 20px 60px rgba(0,0,0,0.2)"}}>
          <div style={{width:50,height:50,background:"#FEE2E2",borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 14px"}}><Ic n="trash" s={22} c="#B91C1C"/></div>
          <div style={{fontSize:16,fontWeight:800,color:C.text,marginBottom:8}}>Delete User?</div>
          <div style={{fontSize:13,color:C.muted,marginBottom:20}}>Remove <strong>"{delConfirm.name}"</strong>? This cannot be undone.</div>
          <div style={{display:"flex",gap:10,justifyContent:"center"}}>
            <button style={{...btn("outline"),minWidth:90}} onClick={()=>setDelConfirm(null)}>Cancel</button>
            <button style={{...btn("danger"),minWidth:120}} onClick={()=>deleteUser(delConfirm.id)}><Ic n="trash" s={13} c="#B91C1C"/> Delete</button>
          </div>
        </div>
      </div>)}
      <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:24}}>
        <button style={btn("ghost")} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>
        <div style={{flex:1}}><div style={{fontSize:22,fontWeight:900,color:C.text}}>User Management</div><div style={{fontSize:13,color:C.muted,marginTop:2}}>Manage portal users and their permissions</div></div>
        <button style={btn("primary")} onClick={()=>{setShowAdd(true);setAddErr({});}}><Ic n="plus" s={14} c="#fff"/> Add User</button>
      </div>
      {showAdd&&(
        <div style={{background:"#fff",border:"1.5px solid "+C.accent,borderRadius:14,padding:"22px 24px",marginBottom:20,boxShadow:"0 4px 20px rgba(21,87,160,0.1)"}}>
          <div style={{fontWeight:800,fontSize:14,color:C.primary,marginBottom:16}}><Ic n="user" s={15} c={C.primary}/> Add New User</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:14,marginBottom:14}}>
            <div><label style={lbl}>Full Name</label><input style={inpA("name")} value={newUser.name} onChange={e=>setNewUser(p=>({...p,name:e.target.value}))} placeholder="e.g. CA Ravi Sharma"/>{addErr.name&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{addErr.name}</div>}</div>
            <div><label style={lbl}>Username</label><input style={inpA("username")} value={newUser.username} onChange={e=>setNewUser(p=>({...p,username:e.target.value}))} placeholder="e.g. ravi"/>{addErr.username&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{addErr.username}</div>}</div>
            <div><label style={lbl}>Password</label><input style={inpA("password")} value={newUser.password} onChange={e=>setNewUser(p=>({...p,password:e.target.value}))} placeholder="Min 4 chars"/>{addErr.password&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{addErr.password}</div>}</div>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:14,marginBottom:16}}>
            <div><label style={lbl}>Role</label><select style={{...sel,fontSize:13}} value={newUser.role} onChange={e=>setNewUser(p=>({...p,role:e.target.value}))}><option value="user">User</option><option value="admin">Admin</option></select></div>
            <div><label style={lbl}>Edit Permission</label><select style={{...sel,fontSize:13}} value={newUser.canEdit?"yes":"no"} onChange={e=>setNewUser(p=>({...p,canEdit:e.target.value==="yes"}))}><option value="yes">Can Edit</option><option value="no">View Only</option></select></div>
            <div><label style={lbl}>Avatar Color</label><div style={{display:"flex",gap:6,marginTop:6}}>{COLORS.map(c=>(<div key={c} onClick={()=>setNewUser(p=>({...p,color:c}))} style={{width:22,height:22,borderRadius:"50%",background:c,cursor:"pointer",border:newUser.color===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box"}}/>))}</div></div>
          </div>
          <div style={{display:"flex",gap:10}}>
            <button style={btn("primary")} onClick={addUser}><Ic n="check" s={14} c="#fff"/> Create User</button>
            <button style={btn("outline")} onClick={()=>{setShowAdd(false);setAddErr({});}}>Cancel</button>
          </div>
        </div>
      )}
      <div style={{background:"#fff",borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",overflow:"hidden"}}>
        <div style={{padding:"14px 20px",borderBottom:"1px solid "+C.border}}><span style={{fontWeight:800,fontSize:14,color:C.text}}>All Users</span><span style={{fontSize:12,fontWeight:500,color:C.muted,marginLeft:8}}>{users.length} total</span></div>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:700}}>
            <thead><tr>{["User","Username","Role","Edit Permission","Password","Actions"].map(h=>(<th key={h} style={{padding:"10px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px",background:"#F8FAFC",borderBottom:"1px solid "+C.border}}>{h}</th>))}</tr></thead>
            <tbody>
              {users.map((u,i)=>(
                <tr key={u.id} style={{background:i%2===0?"#fff":"#FAFBFE"}}>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <div style={{width:34,height:34,borderRadius:"50%",background:u.color,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,color:"#fff",flexShrink:0}}>{u.avatar}</div>
                      <div><div style={{fontWeight:700,fontSize:13,color:C.text}}>{u.name}</div>{u.role==="admin"&&<div style={{fontSize:10,color:"#6366F1",fontWeight:700}}>ADMINISTRATOR</div>}</div>
                    </div>
                  </td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border,fontFamily:"monospace",fontSize:12,color:C.primary,fontWeight:700}}>{u.username}</td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>{u.role==="admin"?<span style={{display:"inline-flex",padding:"3px 10px",borderRadius:20,background:"#EEF2FF",color:"#3730A3",fontSize:11,fontWeight:700}}>Admin</span>:<span style={{display:"inline-flex",padding:"3px 10px",borderRadius:20,background:"#F1F5F9",color:"#475569",fontSize:11,fontWeight:700}}>User</span>}</td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>
                    {u.role==="admin"?<span style={{fontSize:12,color:C.muted,fontStyle:"italic"}}>Full Access</span>:
                    <div style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}} onClick={()=>toggleEdit(u.id,"canEdit",!u.canEdit)}>
                      <div style={{position:"relative",width:40,height:22,background:u.canEdit?"#22C55E":"#D1D5DB",borderRadius:11,transition:"background 0.2s"}}>
                        <div style={{position:"absolute",top:2,left:u.canEdit?20:2,width:18,height:18,borderRadius:"50%",background:"#fff",transition:"left 0.2s",boxShadow:"0 1px 4px rgba(0,0,0,0.2)"}}/>
                      </div>
                      <span style={{fontSize:12,fontWeight:700,color:u.canEdit?"#16A34A":"#6B7A99"}}>{u.canEdit?"Can Edit":"View Only"}</span>
                    </div>}
                  </td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>
                    {editId===u.id
                      ?<input style={{...inp,width:130,fontSize:12,padding:"6px 10px"}} defaultValue={u.password} onBlur={e=>{toggleEdit(u.id,"password",e.target.value);setEditId(null);}} onKeyDown={e=>e.key==="Enter"&&e.target.blur()} autoFocus/>
                      :<div style={{display:"flex",alignItems:"center",gap:6}}><span style={{fontFamily:"monospace",fontSize:11,color:C.muted}}>{"•".repeat(Math.min(u.password.length,8))}</span><button onClick={()=>setEditId(u.id)} style={{...btn("ghost"),padding:"3px 8px",fontSize:11,color:C.accent}}><Ic n="edit" s={11} c={C.accent}/> Change</button></div>
                    }
                  </td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>{u.id==="u1"?<span style={{fontSize:11,color:C.muted,fontStyle:"italic"}}>Protected</span>:<button style={{...btn("danger"),padding:"5px 12px",fontSize:11}} onClick={()=>setDelConfirm(u)}><Ic n="trash" s={12} c="#B91C1C"/> Remove</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{marginTop:16,padding:"12px 16px",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:10,fontSize:12,color:"#92650A"}}><strong>Note:</strong> Toggle "Can Edit" to instantly grant or revoke edit permissions. Changes take effect on next action.</div>
    </div>
  );
}

// ROOT APP
export function FMSApp(){
  const [currentUser,setCurrentUser]=useState(null);
  const [page,setPage]=useState("dashboard");
  const [selId,setSelId]=useState(null);
  const [cases,setCases]=useState(DEMO);
  // Load Firebase data when available (passed via window.__FMS_FIREBASE__)
  useEffect(()=>{
    const fb = _FB();
    if(fb.cases && fb.cases.length > 0) setCases(fb.cases);
    if(fb.fms1Steps) setFms1StepsState(fb.fms1Steps);
    if(fb.fms2Steps) setFms2StepsState(fb.fms2Steps);
  },[]);
  const [sideOpen,setSideOpen]=useState(true);
  const [fms1Steps,setFms1StepsState]=useState(()=>[...getFms1Steps()]);
  const [fms2Steps,setFms2StepsState]=useState(()=>[...getFms2Steps()]);
  const [displayPrefsVer,setDisplayPrefsVer]=useState(0); // bump to re-read global store

  // Keep module-level store in sync with React state
  const updateFms1Steps=(fn)=>{setFms1StepsState(prev=>{const next=fn(prev);setFms1Steps(()=>next);if(_FB().saveSteps)_FB().saveSteps(next,fms2Steps);return next;});};
  const updateFms2Steps=(fn)=>{setFms2StepsState(prev=>{const next=fn(prev);setFms2Steps(()=>next);if(_FB().saveSteps)_FB().saveSteps(fms1Steps,next);return next;});};

  if(!currentUser) return <LoginScreen onLogin={(u)=>setCurrentUser(u)}/>;
  const isAdmin=currentUser.role==="admin";
  const canEdit=isAdmin||currentUser.canEdit;
  // Current user's effective display preferences
  const dp = getDisplayPrefs(currentUser.id);

  const SIDEBAR_W=240;
  const SIDEBAR_MINI=64;

  const nav=(p,id=null)=>{setPage(p);setSelId(id);};
  const selCase=cases.find(c=>c.id===selId);
  const saveCase=(updated)=>{
    setCases(p=>p.map(c=>c.id===updated.id?updated:c));
    // Firebase save
    if(_FB().saveCase) _FB().saveCase(updated);
  };

  const handleForm1Submit=(formData)=>{
    const id=genId();
    const fms1Init=initSteps(fms1Steps);
    // Auto-set Step 1 planned date = today on project creation (response received)
    fms1Init[1]={...fms1Init[1],planned:todayStr()};
    const newCase={id,...formData,createdDate:todayStr(),form1Submitted:true,form2Submitted:false,form2Data:null,bankFms2:null,fms1:fms1Init};
    setCases(p=>[newCase,...p]);
    // Firebase save
    if(_FB().addCase) _FB().addCase(newCase);
    nav("detail",id);
  };

  const navItems=[
    {key:"dashboard",label:"Dashboard",icon:"home"},
    {key:"cases",label:"All Projects",icon:"folder"},
    {key:"reports",label:"Reports",icon:"chart"},
    {key:"projdash",label:"Step Dashboard",icon:"timeline"},
    {key:"display",label:"Display Setup",icon:"eye"},
    ...(isAdmin?[{key:"admin",label:"User Management",icon:"shield"},{key:"settings",label:"Step Settings",icon:"settings"}]:[]),
  ];

  const totalOverdue=cases.reduce((sum,c)=>{
    const o1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const o2=c.form2Submitted?banks.reduce((s2,_,bi)=>s2+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
    return sum+o1+o2;
  },0);

  const sideW=sideOpen?SIDEBAR_W:SIDEBAR_MINI;

  // Tooltip for mini mode
  const NavTooltip=({label,children})=>{
    const [hov,setHov]=useState(false);
    return(
      <div style={{position:"relative",width:"100%"}} onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}>
        {children}
        {!sideOpen&&hov&&(
          <div style={{position:"absolute",left:"calc(100% + 10px)",top:"50%",transform:"translateY(-50%)",background:"#1A2B45",color:"#fff",padding:"6px 12px",borderRadius:8,fontSize:12,fontWeight:700,whiteSpace:"nowrap",zIndex:9999,pointerEvents:"none",boxShadow:"0 4px 16px rgba(0,0,0,0.3)"}}>
            {label}
            <div style={{position:"absolute",left:-5,top:"50%",transform:"translateY(-50%)",width:0,height:0,borderTop:"5px solid transparent",borderBottom:"5px solid transparent",borderRight:"5px solid #1A2B45"}}/>
          </div>
        )}
      </div>
    );
  };

  return(
    <div style={{display:"flex",minHeight:"100vh",fontFamily:"'DM Sans','Segoe UI',sans-serif",background:C.bg}}>

      {/* ── SIDEBAR ── */}
      <nav style={{
        width:sideW,
        minWidth:sideW,
        background:`linear-gradient(175deg, ${C.sidebar} 0%, #0A1929 100%)`,
        display:"flex",
        flexDirection:"column",
        position:"fixed",
        top:0,left:0,bottom:0,
        zIndex:200,
        transition:"width 0.28s cubic-bezier(0.4,0,0.2,1)",
        overflow:"hidden",
        boxShadow:"4px 0 32px rgba(0,0,0,0.22)",
        borderRight:"1px solid rgba(255,255,255,0.04)"
      }}>

        {/* Logo area */}
        <div style={{
          padding: sideOpen?"20px 18px":"14px 0",
          borderBottom:"1px solid rgba(255,255,255,0.07)",
          display:"flex",
          alignItems:"center",
          justifyContent: sideOpen?"space-between":"center",
          minHeight:72,
          flexShrink:0,
          gap:10
        }}>
          <div style={{display:"flex",alignItems:"center",gap:10,overflow:"hidden",flexShrink:0}}>
            <div style={{
              width:40,height:40,
              background:"linear-gradient(135deg,#F59E0B,#F97316)",
              borderRadius:12,
              display:"flex",alignItems:"center",justifyContent:"center",
              flexShrink:0,
              boxShadow:"0 4px 12px rgba(245,158,11,0.4)"
            }}>
              <Ic n="bank" s={18} c="#fff"/>
            </div>
            {sideOpen&&(
              <div style={{overflow:"hidden"}}>
                <div style={{color:"#fff",fontWeight:900,fontSize:17,letterSpacing:"-0.3px",whiteSpace:"nowrap"}}>FMS Portal</div>
                <div style={{color:"rgba(255,255,255,0.35)",fontSize:9.5,letterSpacing:"1.2px",textTransform:"uppercase",whiteSpace:"nowrap"}}>Loan File System</div>
              </div>
            )}
          </div>
          {sideOpen&&(
            <button onClick={()=>setSideOpen(false)} title="Collapse sidebar" style={{
              background:"rgba(255,255,255,0.07)",
              border:"1px solid rgba(255,255,255,0.1)",
              borderRadius:8,
              width:32,height:32,
              display:"flex",alignItems:"center",justifyContent:"center",
              cursor:"pointer",
              color:"rgba(255,255,255,0.5)",
              flexShrink:0,
              transition:"all 0.15s"
            }}>
              <IcChevron s={15} c="rgba(255,255,255,0.6)" dir="left"/>
            </button>
          )}
          {!sideOpen&&(
            <button onClick={()=>setSideOpen(true)} title="Expand sidebar" style={{
              background:"rgba(255,255,255,0.07)",
              border:"1px solid rgba(255,255,255,0.1)",
              borderRadius:8,
              width:36,height:36,
              display:"flex",alignItems:"center",justifyContent:"center",
              cursor:"pointer",
              color:"rgba(255,255,255,0.5)",
              transition:"all 0.15s"
            }}>
              <IcChevron s={15} c="rgba(255,255,255,0.6)" dir="right"/>
            </button>
          )}
        </div>

        {/* Nav items */}
        <div style={{flex:1,padding: sideOpen?"14px 10px":"12px 8px",display:"flex",flexDirection:"column",gap:2,overflowY:"auto",overflowX:"hidden"}}>

          {sideOpen&&<div style={{margin:"4px 0 8px 10px",fontSize:9.5,fontWeight:800,color:"rgba(255,255,255,0.2)",textTransform:"uppercase",letterSpacing:"1.2px"}}>Navigation</div>}

          {navItems.map(n=>{
            const active=page===n.key||(n.key==="cases"&&page==="detail");
            return(
              <NavTooltip key={n.key} label={n.label}>
                <button onClick={()=>nav(n.key)} style={{
                  display:"flex",
                  alignItems:"center",
                  justifyContent: sideOpen?"space-between":"center",
                  padding: sideOpen?"10px 12px":"10px",
                  borderRadius:10,
                  cursor:"pointer",
                  border:"none",
                  width:"100%",
                  textAlign:"left",
                  fontSize:13.5,
                  fontWeight:active?700:500,
                  background:active?"rgba(255,255,255,0.12)":"transparent",
                  color:active?"#fff":"rgba(255,255,255,0.5)",
                  transition:"all 0.15s",
                  fontFamily:"inherit",
                  position:"relative",
                  overflow:"hidden"
                }}>
                  {active&&<span style={{position:"absolute",left:0,top:"20%",bottom:"20%",width:3,background:"linear-gradient(180deg,#F59E0B,#F97316)",borderRadius:"0 3px 3px 0"}}/>}
                  <span style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
                    <span style={{
                      width:32,height:32,
                      borderRadius:8,
                      display:"flex",alignItems:"center",justifyContent:"center",
                      background: active?"rgba(255,255,255,0.15)":"rgba(255,255,255,0.05)",
                      flexShrink:0,
                      transition:"all 0.15s"
                    }}>
                      <Ic n={n.icon} s={15} c={active?"#fff":"rgba(255,255,255,0.6)"}/>
                    </span>
                    {sideOpen&&<span style={{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{n.label}</span>}
                  </span>
                  {sideOpen&&n.key==="dashboard"&&totalOverdue>0&&(
                    <span style={{background:"#EF4444",color:"#fff",borderRadius:10,fontSize:10,fontWeight:800,padding:"2px 7px",flexShrink:0}}>
                      {totalOverdue}
                    </span>
                  )}
                  {!sideOpen&&n.key==="dashboard"&&totalOverdue>0&&(
                    <span style={{position:"absolute",top:6,right:6,width:8,height:8,borderRadius:"50%",background:"#EF4444",border:"1.5px solid #0D2137"}}/>
                  )}
                </button>
              </NavTooltip>
            );
          })}

          {/* Divider */}
          <div style={{margin:"12px 8px",height:1,background:"rgba(255,255,255,0.06)"}}/>

          {sideOpen&&<div style={{margin:"0 0 8px 10px",fontSize:9.5,fontWeight:800,color:"rgba(255,255,255,0.2)",textTransform:"uppercase",letterSpacing:"1.2px"}}>Quick Actions</div>}

          {canEdit&&<NavTooltip label="New Project">
            <button onClick={()=>nav("form1")} style={{
              display:"flex",
              alignItems:"center",
              justifyContent: sideOpen?"flex-start":"center",
              gap:10,
              padding: sideOpen?"10px 12px":"10px",
              borderRadius:10,
              cursor:"pointer",
              border:"1px dashed rgba(255,255,255,0.15)",
              width:"100%",
              textAlign:"left",
              fontSize:13.5,
              fontWeight:600,
              background:"rgba(255,255,255,0.04)",
              color:"rgba(255,255,255,0.65)",
              transition:"all 0.15s",
              fontFamily:"inherit"
            }}>
              <span style={{
                width:32,height:32,
                borderRadius:8,
                display:"flex",alignItems:"center",justifyContent:"center",
                background:"rgba(245,158,11,0.15)",
                flexShrink:0
              }}>
                <Ic n="plus" s={15} c="#F59E0B"/>
              </span>
              {sideOpen&&<span style={{whiteSpace:"nowrap"}}>New Project (Form 1)</span>}
            </button>
          </NavTooltip>}
        </div>

        {/* Footer — User Info + Logout */}
        <div style={{borderTop:"1px solid rgba(255,255,255,0.06)",flexShrink:0}}>
          {/* User card */}
          <div style={{padding:sideOpen?"12px 16px":"10px 8px",display:"flex",alignItems:"center",gap:10,justifyContent:sideOpen?"flex-start":"center"}}>
            <div style={{width:34,height:34,borderRadius:"50%",background:currentUser.color,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,color:"#fff",flexShrink:0}}>{currentUser.avatar}</div>
            {sideOpen&&(
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:12,fontWeight:700,color:"rgba(255,255,255,0.85)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{currentUser.name}</div>
                <div style={{display:"flex",alignItems:"center",gap:4,marginTop:2}}>
                  {isAdmin
                    ?<span style={{fontSize:9,fontWeight:700,color:"#F59E0B",textTransform:"uppercase",letterSpacing:"0.5px"}}>Admin</span>
                    :<span style={{fontSize:9,fontWeight:700,color:canEdit?"#22C55E":"#94A3B8",textTransform:"uppercase",letterSpacing:"0.5px"}}>{canEdit?"Can Edit":"View Only"}</span>
                  }
                </div>
              </div>
            )}
            {sideOpen&&(
              <button onClick={()=>setCurrentUser(null)} title="Logout" style={{background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:7,width:30,height:30,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"rgba(255,255,255,0.5)",flexShrink:0,transition:"all 0.15s"}}>
                <Ic n="logout" s={13} c="rgba(255,255,255,0.6)"/>
              </button>
            )}
          </div>
          {!sideOpen&&(
            <div style={{padding:"4px 8px 10px",display:"flex",justifyContent:"center"}}>
              <button onClick={()=>setCurrentUser(null)} title="Logout" style={{background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:7,width:34,height:28,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",transition:"all 0.15s"}}>
                <Ic n="logout" s={13} c="rgba(255,255,255,0.5)"/>
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* ── TOPBAR ── */}
      <div style={{
        position:"fixed",
        top:0,
        left:sideW,
        right:0,
        height:56,
        background:"rgba(244,247,251,0.92)",
        backdropFilter:"blur(10px)",
        borderBottom:"1px solid "+C.border,
        zIndex:100,
        display:"flex",
        alignItems:"center",
        padding:"0 28px",
        gap:14,
        transition:"left 0.28s cubic-bezier(0.4,0,0.2,1)"
      }}>
        {/* Hamburger toggle */}
        <button onClick={()=>setSideOpen(p=>!p)} title={sideOpen?"Collapse":"Expand"} style={{
          width:36,height:36,
          borderRadius:9,
          background:"transparent",
          border:"1.5px solid "+C.border,
          display:"flex",alignItems:"center",justifyContent:"center",
          cursor:"pointer",
          color:C.muted,
          transition:"all 0.15s",
          flexShrink:0
        }}>
          <IcMenu s={16} c={C.muted}/>
        </button>

        {/* Breadcrumb */}
        <div style={{display:"flex",alignItems:"center",gap:6,flex:1,minWidth:0}}>
          <span style={{fontSize:12,color:C.muted,fontWeight:500}}>FMS Portal</span>
          <span style={{color:C.border,fontSize:14}}>/</span>
          <span style={{fontSize:13,fontWeight:700,color:C.text}}>
            {page==="dashboard"?"Dashboard":page==="cases"||page==="detail"?"All Projects":page==="reports"?"Reports":page==="projdash"?"Step Dashboard":page==="form1"?"New Project":page==="admin"?"User Management":page==="settings"?"Step Settings":page==="display"?"Display Setup":"—"}
          </span>
        </div>

        {/* Overdue pill */}
        {totalOverdue>0&&(
          <div style={{display:"flex",alignItems:"center",gap:6,background:"#FEE2E2",border:"1px solid #FECACA",borderRadius:20,padding:"5px 12px",flexShrink:0}}>
            <Ic n="alert" s={12} c="#B91C1C"/>
            <span style={{fontSize:12,fontWeight:700,color:"#B91C1C"}}>{totalOverdue} Overdue</span>
          </div>
        )}

        {/* Role badge */}
        {!canEdit&&!isAdmin&&(
          <div style={{display:"flex",alignItems:"center",gap:5,background:"#F1F5F9",border:"1px solid #CBD5E1",borderRadius:20,padding:"4px 10px",flexShrink:0}}>
            <Ic n="eye" s={11} c="#64748B"/>
            <span style={{fontSize:11,fontWeight:700,color:"#475569"}}>View Only</span>
          </div>
        )}
        {/* Version badge */}
        <div style={{background:"linear-gradient(135deg,#1557A0,#2196F3)",borderRadius:20,padding:"4px 12px",flexShrink:0}}>
          <span style={{fontSize:10,fontWeight:800,color:"#fff",letterSpacing:"0.5px"}}>v7.0</span>
        </div>
      </div>

      {/* ── MAIN CONTENT ── */}
      <main style={{
        marginLeft:sideW,
        flex:1,
        padding:"84px 30px 30px",
        minHeight:"100vh",
        transition:"margin-left 0.28s cubic-bezier(0.4,0,0.2,1)"
      }}>
        {page==="dashboard"&&<Dashboard cases={cases} onNavigate={nav} canEdit={canEdit} fms1Steps={fms1Steps} fms2Steps={fms2Steps} dp={dp}/>}
        {page==="cases"&&<CasesList cases={cases} onNavigate={nav} canEdit={canEdit} isAdmin={isAdmin} fms1Steps={fms1Steps} fms2Steps={fms2Steps}/>}
        {page==="reports"&&<Reports cases={cases} fms1Steps={fms1Steps} fms2Steps={fms2Steps} dp={dp}/>}
        {page==="projdash"&&(<div><div style={{fontSize:27,fontWeight:900,color:C.text,marginBottom:4}}>Step Dashboard</div><div style={{fontSize:14,color:C.muted,marginBottom:20}}>All projects · CA-wise · Bank-wise FMS2 tracking</div><AllProjectsDashboard cases={cases} onNavigate={nav} fms1Steps={fms1Steps} fms2Steps={fms2Steps} dp={dp}/></div>)}
        {page==="form1"&&canEdit&&(<div><button style={{...btn("ghost"),marginBottom:20}} onClick={()=>nav("dashboard")}><Ic n="back" s={16} c={C.muted}/> Back</button><Form1 onSubmit={handleForm1Submit} onCancel={()=>nav("dashboard")}/></div>)}
        {page==="form1"&&!canEdit&&(<div style={{textAlign:"center",padding:"60px 20px"}}><div style={{width:56,height:56,background:"#FEE2E2",borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px"}}><Ic n="lock" s={24} c="#B91C1C"/></div><div style={{fontSize:16,fontWeight:800,color:C.text,marginBottom:8}}>Access Restricted</div><div style={{fontSize:13,color:C.muted}}>You have View Only access. Contact Admin to enable editing.</div><button style={{...btn("outline"),marginTop:20}} onClick={()=>nav("dashboard")}><Ic n="back" s={14} c={C.muted}/> Back to Dashboard</button></div>)}
        {page==="detail"&&selCase&&<CaseDetail c={selCase} onBack={()=>nav("cases")} onSave={saveCase} canEdit={canEdit} isAdmin={isAdmin} fms1Steps={fms1Steps} fms2Steps={fms2Steps} onDelete={(id)=>{setCases(p=>p.filter(c=>c.id!==id));if(_FB().deleteCase)_FB().deleteCase(id);nav("cases");}}/>}
        {page==="admin"&&isAdmin&&<AdminPanel onBack={()=>nav("dashboard")}/>}
        {page==="settings"&&isAdmin&&<SettingsPanel fms1Steps={fms1Steps} fms2Steps={fms2Steps} onUpdateFms1={updateFms1Steps} onUpdateFms2={updateFms2Steps} onBack={()=>nav("dashboard")}/>}
        {page==="settings"&&!isAdmin&&(<div style={{textAlign:"center",padding:"60px 20px"}}><Ic n="shield" s={32} c={C.muted}/><div style={{fontSize:16,fontWeight:800,color:C.text,marginTop:16,marginBottom:8}}>Admin Only</div><div style={{fontSize:13,color:C.muted}}>Settings is restricted to administrators.</div></div>)}
        {page==="admin"&&!isAdmin&&(<div style={{textAlign:"center",padding:"60px 20px"}}><Ic n="shield" s={32} c={C.muted}/><div style={{fontSize:16,fontWeight:800,color:C.text,marginTop:16,marginBottom:8}}>Admin Only</div><div style={{fontSize:13,color:C.muted}}>This page is restricted to administrators.</div></div>)}
        {page==="display"&&<DisplayCustomizerPanel currentUser={currentUser} isAdmin={isAdmin} onBack={()=>{setDisplayPrefsVer(v=>v+1);nav("dashboard");}}/>}
      </main>
    </div>
  );
}
