import { useFirestore } from "./useFirestore";
import { useState, useMemo, useEffect, useRef, lazy, Suspense } from "react";
// Speed: Admin ke Import / WhatsApp tab ka code tabhi load hoga jab tab khulega
const ImportFromSheet = lazy(() => import("./ImportFromSheet").then((m) => ({ default: m.ImportFromSheet })));
const WhatsAppSettings = lazy(() => import("./WhatsAppSettings"));
const _LazyLoading = <div style={{padding:24,textAlign:"center",color:"#6B7A99",fontSize:13}}>Loading...</div>;
import { MobileShell, MobileCasesList } from "./MobileView";
import { RMA_LOGO, BRAND_NAME, BRAND_SHORT } from "./brandLogo";
import { db as _fbDb } from "./firebase";
import { doc as _fsDoc, onSnapshot as _fsOnSnapshot, setDoc as _fsSetDoc, getDoc as _fsGetDoc } from "firebase/firestore";
import { requireAdminPassword, guardAdmin } from "./AdminGate";
import { FN, fmsL, setFmsNames, setFmsRanges, showRange, rng, hideBankBar } from "./fmsNames";

// ── FMS GROUP (step kis FMS tab me DIKHE) — sirf display ke liye ──────────
//  Step Settings me kisi bhi step ko kisi bhi FMS me "Move" kar sakte hain.
//  Kaam karne ka tarika step ki ORIGIN list se hi chalta hai:
//   • fms1Steps (project-level)  → data.fms1, sheet FMS1_UPDATE
//   • fms2Steps (bank-wise)      → data.bankFms2, sheet FMS2_UPDATE
//  Isliye mark-done, auto-chain, sheet-sync, dashboards, reports sab same rehte hain.
let _extraKeys=null, _extraList=[];
const setValidExtraKeys=(list)=>{_extraList=list||[];_extraKeys=new Set(_extraList.map(f=>"extra_"+f.id));};
const stepGroup=(s,origin)=>{const g=s&&s.group;if(!g||g===origin)return origin;if(g==="fms1"||g==="fms2")return g;if(String(g).startsWith("extra_")&&(!_extraKeys||_extraKeys.has(g)))return g;return origin;};
const groupSteps=(g,f1,f2)=>({f1:(f1||[]).filter(s=>stepGroup(s,"fms1")===g),f2:(f2||[]).filter(s=>stepGroup(s,"fms2")===g)});
const rangeLabel=(arr)=>{if(!arr||!arr.length)return "No Steps";const ids=arr.map(s=>s.id).sort((a,b)=>a-b);return ids.length===1?"Step "+ids[0]:"Steps "+ids[0]+"-"+ids[ids.length-1];};
const groupRange=(g,f1,f2)=>{const x=groupSteps(g,f1,f2);return rangeLabel([...x.f1,...x.f2]);};
// Cross-FMS link: step.nextLinkFms = "fms1"/"fms2" (sirf tab set hota hai jab link DOOSRI list ke step par ho)
// Same-list link me ye field nahi hota → purane saare links bilkul pehle jaise chalte hain.
const linkTarget=(step,origin)=>{if(!step||step.nextLink==null)return null;const f=step.nextLinkFms;return {fms:(f==="fms1"||f==="fms2")?f:origin,id:step.nextLink};};
const groupName=(g,extraList)=>g==="fms1"||g==="fms2"?FN(g):(((extraList||_extraList||[]).find(f=>"extra_"+f.id===g)||{}).name||g);
// -- RESPONSIVE HOOK ----------------------------------------------
function useBreakpoint() {
  const getBreakpoint = () => {
    const w = window.innerWidth;
    if (w < 640)  return "mobile";
    if (w < 1024) return "tablet";
    return "desktop";
  };
  const [bp, setBp] = useState(getBreakpoint);
  useEffect(() => {
    const handler = () => setBp(getBreakpoint());
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);
  return bp;
}

// CONSTANTS
const PROPOSAL_TYPES = ["Fresh","Enhancement","Term Loan","Cash Credit (CC)","Bank Guarantee (BG)","Letter of Credit (LC)","Overdraft (OD)","Loan Against Property (LAP)","MSME Loan","Project Finance","Working Capital"];
const TEAM_LEADERS   = ["CA Danesh Sahu","CA Mohd. Mustaqueem","CA Anubhuti Chopda","CA Pulkit Pagaria"];
const ASSISTANTS     = ["I - Danesh Sir","II - Danesh Sir","III - Mustaqueem Sir","IV - Anubhuti Ma'am","V - Pulkit Sir"];
const BANKS          = ["State Bank of India","Punjab National Bank","Bank of Baroda","Canara Bank","Union Bank of India","HDFC Bank","ICICI Bank","Axis Bank","IDBI Bank","Indian Bank","Bank of India","Central Bank of India","UCO Bank","Indian Overseas Bank"];
const ALL_MEMBERS    = [...TEAM_LEADERS, ...ASSISTANTS, "External Consultant", "Legal Team", "Valuation Team"];

// -- STEPS STORE (mutable — Settings panel updates these) --------------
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
// -- EXTRA FMS STORES (user-created custom FMS groups) --------
// Each: {id, name, color, steps:[...]}
let _extraFmsStore = [];
const getExtraFms = () => _extraFmsStore;
const setExtraFms = (fn) => { _extraFmsStore = fn(_extraFmsStore); };

// -- DASHBOARDS STORE -----------------------------------------
// Each dashboard: {id, name, type:"stepdash"|"custom", config:{...}}
// stepdash config: {visibleFms1:[ids], visibleFms2:[ids], colHeaders:{stepId:"label"}, projectDetailCols:[...], showFms1:bool, showFms2:bool}
// custom config: {widgets:[{id,type,title,...}], groupBy:"teamLeader"|"proposalType"|"status"|"bank", filterStatus:""|"fms1"|"fms2"|"completed"}
// Default widget config for new dashboards
const DEFAULT_DASH_SECTIONS={
  showStatPills:true,
  showPill_total:true,
  showPill_fms1:true,
  showPill_fms2:true,
  showPill_overdue:true,
  showPill_completed:true,
  showPill_loan:true,
  showProjectStatus:true,
  showPS_running:true,
  showPS_completed:true,
  showPS_drop:true,
  showPS_postSanction:true,
  showPS_withdraw:true,
  showMonthlyChart:true,
  showLoanChart:true,
  showUpcomingDeadlines:true,
  showRecentProjects:true,
};
const DEFAULT_DASH_WIDGETS={
  showStatPills:true,
  statPills:[{id:"total",label:"Total Projects",color:"#1557A0",visible:true},{id:"fms2",label:"FMS2 Active",color:"#2196F3",visible:true},{id:"overdue",label:"Overdue Steps",color:"#EF4444",visible:true},{id:"completed",label:"Completed",color:"#16A34A",visible:true},{id:"loan",label:"Total Loan",color:"#7C3AED",visible:true}],
  showCaCards:true,
  caCardStyle:"gradient",
  caColors:{"CA Danesh Sahu":"#6366F1","CA Mohd. Mustaqueem":"#F59E0B","CA Anubhuti Chopda":"#EC4899","CA Pulkit Pagaria":"#10B981"},
  caCustomNames:{},  // {originalName: displayName} — rename CA display name
  visibleCAs:["CA Danesh Sahu","CA Mohd. Mustaqueem","CA Anubhuti Chopda","CA Pulkit Pagaria"],
  caShowFms1:true,caShowFms2:true,caShowOverall:true,caShowCount:true,
  showCaPillBar:true,
  projectFilter:"all", // "all" | "fms1" | "fms2" | "completed"
  projectFilterLeaders:[], // [] = all leaders | ["CA X","CA Y"] = only these
};

// Empty store — all dashboards created via Dashboard Builder
let _dashboardsStore = [];
const getDashboards=()=>_dashboardsStore;
const setDashboards=(fn)=>{_dashboardsStore=fn(_dashboardsStore);};
let _activeDashId="d1";
const getActiveDash=()=>_activeDashId;
const setActiveDash=(id)=>{_activeDashId=id;};

// -- REPORTS CONFIG STORE --------------------------------------
// Controls every section of the Reports & Analytics page
let _reportsCfg = {
  pageTitle:"Reports & Analytics",
  pageSubtitle:"Bank-wise step completion and overall case progress",
  dashSections:{showStatPills:true,showPill_total:true,showPill_fms1:true,showPill_fms2:true,showPill_overdue:true,showPill_completed:true,showPill_loan:true,showProjectStatus:true,showPS_running:true,showPS_completed:true,showPS_drop:true,showPS_postSanction:true,showPS_withdraw:true,showTeamLeaderChart:true,showMonthlyChart:true,showLoanChart:true,showUpcomingDeadlines:true,showRecentProjects:true},
  // Section 1 — Progress Summary table
  sec1:{
    visible:true,
    title:"All Projects — Progress Summary",
    showCols:{projectId:true,clientName:true,proposalType:true,teamLeader:true,banks:true,fms1pct:true,fms2pct:true,overdue:true,stage:true},
    colLabels:{projectId:"Project ID",clientName:"Client Name",proposalType:"Proposal Type",teamLeader:"Team Leader",banks:"Banks",fms1pct:"FMS1 %",fms2pct:"FMS2 %",overdue:"Overdue",stage:"Stage"},
    filter:"all", // all | fms1 | fms2 | completed
  },
  // Section 2 — FMS1 step bars
  sec2:{
    visible:true,
    title:"FMS1 — Step-wise Completion (Steps 1-8)",
    color:"#F59E0B",
    barStyle:"bar", // bar | ring
    showStepIds:true,
    visibleSteps:null,   // null = all steps visible; [1,2,3,...] = only these step IDs
    stepLabels:{},       // {stepId: "Custom Label"} — rename individual steps
  },
  // Section 3 — FMS2 step bars
  sec3:{
    visible:true,
    title:"FMS2 — Bank-wise Step Completion (Steps 9-18)",
    color:"#2196F3",
    barStyle:"bar",
    showStepIds:true,
    visibleSteps:null,
    stepLabels:{},
  },
  // Section 4 — CA Team cards
  sec4:{
    visible:true,
    title:"Team Leader Performance",
    showFms1Avg:true,
    showFms2Avg:true,
    showOverall:true,
    showProjectCount:true,
    cardStyle:"gradient", // gradient | flat | minimal
    colors:{
      "CA Danesh Sahu":"#6366F1",
      "CA Mohd. Mustaqueem":"#F59E0B",
      "CA Anubhuti Chopda":"#EC4899",
      "CA Pulkit Pagaria":"#10B981",
    },
  },
  // Section 5 — Stat pills (Total Projects, FMS Active, Overdue)
  sec5:{
    visible:true,
    title:"Summary Stats",
    pills:[
      {id:"total",label:"Total Projects",color:"#1557A0",visible:true},
      {id:"fms1",label:"FMS1 Active",color:"#F59E0B",visible:true},
      {id:"fms2",label:"FMS2 Active",color:"#2196F3",visible:true},
      {id:"overdue",label:"Overdue Steps",color:"#EF4444",visible:true},
      {id:"completed",label:"Completed",color:"#16A34A",visible:true},
      {id:"loan",label:"Total Loan",color:"#7C3AED",visible:true},
    ],
  },
  // Section 6 — Bank-wise step dashboard (AllProjectsDashboard)
  sec6:{
    visible:true,
    title:"All Projects — Bank-wise Step Dashboard",
    subtitle:"CA-wise project tracking — per-bank FMS2 step completion",
    // Step visibility — null = all visible
    visibleFms1Steps:null,   // [1,2,...] or null
    visibleFms2Steps:null,
    fms1StepLabels:{},       // {stepId:"Custom Label"} — renames the S1,S2 badge AND column header
    fms2StepLabels:{},
    // Cell display mode per FMS: "checkmark" | "date" | "done_check"
    fms1CellDoneMode:"checkmark",
    fms2CellDoneMode:"checkmark",
    // Editable group-level column headers
    tableHeaders:{
      projectDetails:"Project Details",  // top-left group
      fms1Header:"FMS1 — Document Collection",
      fms2Header:"FMS2 — Bank Processing",
      fms1Pct:"FMS1%",
      fms2Pct:"FMS2%",
    },
  },
  // Section 7 — Extra FMS (user-created FMS groups) step bars & table
  sec7:{
    visible:true,
    title:"Extra FMS Groups — Step Completion",
    // Per-fms config: {[fmsId]: {visible, color, visibleSteps, stepLabels, showStepIds, cellDoneMode}}
    fmsConfig:{},
  },
};
const getReportsCfg=()=>_reportsCfg;
const setReportsCfg=(fn)=>{_reportsCfg=fn(_reportsCfg);};

// -- PROJECT STATUS CONFIG STORE ---------------------------------
// Structure: { statuses:{[caseId]:{projectStatus,banks:{[bi]:status}}}, labels:{}, colors:{}, showIn* }
const DEFAULT_PROJECT_STATUS_CFG={
  statuses:{},
  labels:{running:"Running",completed:"Completed",drop:"Drop",postSanction:"Post Sanction",withdraw:"Withdraw"},
  colors:{running:"#2196F3",completed:"#16A34A",drop:"#EF4444",postSanction:"#7C3AED",withdraw:"#64748B"},
  showInDashboard:true,showInReports:true,showInAllProjects:true,showInBankWise:true,
};
let _projectStatusCfg={...DEFAULT_PROJECT_STATUS_CFG};
const getProjectStatusCfg=()=>_projectStatusCfg;
const setProjectStatusCfg=(fn)=>{_projectStatusCfg=fn(_projectStatusCfg);};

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
const STATUS_LIST_FMS2= [...STATUS_LIST,"Draft Received","Drop Project"]; // FMS2 (bank-wise) ke Status dropdown me extra options — sheet ke Status column ki validation list se match
// FMS2 sheet ke Status column me EXACTLY yeh 5 values allowed hain (data
// validation lagi hai): Done, NA, In Process, Draft Received, Drop Project.
// App ke andar hum apne existing naam hi use karte hain (Completed, N/A,
// In Progress) taaki baaki saari existing logic (calcPct, Badge, filters)
// na tootein — bas SHEET ko bhejte waqt exact matching text me translate
// kar dete hain. "Pending" ka sheet me koi equivalent nahi hai, isliye
// Pending status ke liye sheet-sync skip ho jata hai (null return).
const mapFms2StatusForSheet=(val)=>{
  const map={
    "Completed":"Done",
    "N/A":"NA",
    "In Progress":"In Process",
    "Draft Received":"Draft Received",
    "Drop Project":"Drop Project",
  };
  return map[val]||null;
};
const STATUS_CFG = {
  "Pending":    {bg:"#FFF8E7",text:"#92650A",dot:"#F59E0B"},
  "In Progress":{bg:"#EFF6FF",text:"#1E40AF",dot:"#3B82F6"},
  "Completed":  {bg:"#F0FDF4",text:"#166534",dot:"#22C55E"},
  "N/A":        {bg:"#F3F4F6",text:"#6B7280",dot:"#9CA3AF"},
  "Drop Project":{bg:"#FEE2E2",text:"#B91C1C",dot:"#EF4444"},
};
const TL_COLORS = ["#6366F1","#F59E0B","#EC4899","#10B981"];
const MONTHS    = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// -- USER DATABASE ----------------------------------------------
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

// -- MESSAGES STORE --------------------------------------------
// Each msg: {id, fromId, fromName, toId, toName, projectId, projectName, stepId, stepName, fmsLabel, text, createdAt, read:bool}
let _messagesStore = [];
const getMessages = () => _messagesStore;
const setMessages = (fn) => { _messagesStore = fn(_messagesStore); };

// -- HELPERS
const initSteps     = (steps) => steps.reduce((a,s)=>({...a,[s.id]:{planned:"",actual:"",status:"Pending",remarks:"",assignedTo:"",subStepsDone:{}}}),{});
const initBankFms2  = (banks, fms2Steps) => banks.reduce((a,_,i)=>({...a,[i]:initSteps(fms2Steps||getFms2Steps())}),{});

// -- CASE NORMALIZE (CaseDetail ka purana initializer — ab bina original object mutate kiye) --
const normalizeCase=(c,fms1Steps,fms2Steps)=>{
  const d={...(c||{})};
  d.fms1={...initSteps(fms1Steps),...(d.fms1||{})};
  if(d.form2Submitted&&d.form2Data&&d.form2Data.banks){
    if(!d.bankFms2) d.bankFms2=initBankFms2(d.form2Data.banks,fms2Steps);
    else{
      d.bankFms2={...d.bankFms2};
      const bankCount=(d.form2Data.banks||[]).length;
      for(let i=0;i<bankCount;i++) d.bankFms2[i]={...initSteps(fms2Steps),...(d.bankFms2[i]||{})};
    }
  }
  return d;
};
// -- 3-WAY MERGE (stale overwrite fix) ----------------------------------
// base  = Firestore ka wo version jisse local data bana tha
// local = project page pe user ke edits
// remote= Firestore ka latest (My Tasks / dusre user ke changes)
// Jo field/step local me badla wahi local se jata hai, baaki sab remote (latest) se.
const _isPlainObj=(v)=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const merge3=(base,local,remote)=>{
  if(local===base) return remote;
  if(_isPlainObj(base)&&_isPlainObj(local)&&_isPlainObj(remote)){
    const out={...remote};
    new Set([...Object.keys(base),...Object.keys(local)]).forEach(k=>{
      if(local[k]===base[k]) return;
      if(local[k]===undefined) delete out[k];
      else out[k]=merge3(base[k],local[k],remote[k]);
    });
    return out;
  }
  return local;
};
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
// User / Client ke linked projects — naya clientCaseIds (multiple) + purana clientCaseId (single) dono support
const getLinkedCaseIds=(u)=>{ if(!u) return []; const arr=Array.isArray(u.clientCaseIds)?u.clientCaseIds.filter(Boolean):[]; if(arr.length) return arr; return u.clientCaseId?[u.clientCaseId]:[]; };
const genId     = () => "C-"+new Date().getFullYear()+"-"+String(Math.floor(Math.random()*900)+100);
const todayStr  = () => new Date().toISOString().split("T")[0];
const daysDiff  = (dateStr) => { if(!dateStr) return null; const d=Math.floor((new Date()-new Date(dateStr))/(1000*60*60*24)); return d; };
// Overdue portal me kahin bhi show nahi hota (Client / User / Admin sab). Wapas chahiye to SHOW_OVERDUE=true kar do.
const SHOW_OVERDUE = false;
// Step Dashboards me pending step ki Planned date nahi dikhegi (sirf ✓ / NA / Prog.). Data me planned date
// (auto-chain, FMS tab, WhatsApp, Sheet) pehle jaisi save hoti hai. Wapas dikhani ho to true kar do.
const SHOW_PLANNED_IN_DASH = false;
const isOverdueRaw = (planned,status) => { if(!planned||status==="Completed"||status==="N/A") return false; return daysDiff(planned)>0; };
const isOverdue = (planned,status) => SHOW_OVERDUE && isOverdueRaw(planned,status);
// Sub-step "done" entry ab {done:true,by:userName,at:timestamp} object hota hai
// (purane data me sirf boolean `true` ho sakta hai — dono handle karta hai)
const isSubStepOn = (v) => v===true || (v && v.done===true);

// -- GOOGLE SHEET RESPONSE WEBHOOK --------------------------------------
// New Project (Form1) submit -> RAW DATA sheet, Add More Banks (Form2)
// submit -> RAW DATA2 sheet. Ek Google Apps Script Web App URL localStorage
// me set karna hota hai (Admin -> Sheet Webhook tab se) — us URL pe POST
// hota hai, GAS script apni taraf se sahi sheet me appendRow() karta hai
// (jo hamesha "last row check karke" hi next row me likhta hai).
// Sheet Webhook URL ab Firestore me save hota hai (webhookCfg doc) — sab Gmail/browser
// me same dikhega. `_liveWebhookUrl` ek module-level cache hai jise App() component
// Firestore se live sync karta hai (useEffect neeche). Firestore se pehli value aane
// tak (ya agar kabhi Firestore fail ho jaye) is browser ka purana localStorage value
// fallback ke roop me use hota hai — data loss nahi hoga.
let _liveWebhookUrl = null; // null = Firestore se abhi sync nahi hua
function setLiveWebhookUrl(url) { _liveWebhookUrl = url || ""; }
const getSheetWebhookUrl = () => {
  if (_liveWebhookUrl !== null) return _liveWebhookUrl;
  try { return localStorage.getItem("fms_sheet_webhook_url") || ""; } catch { return ""; }
};
// Activity log → Google Sheet "Log" tab. Sub-step UNCHECK par naya row nahi likhte,
// balki pehle wala "Sub-step Checked" row sheet se hata dete hain (LOG_REMOVE).
// Portal ka apna Activity Log (Firestore) pehle jaisa hi rehta hai.
function sendLogToSheet(entry) {
  // Team & Doers: Log sheet column J "Doer" = us step / sub-step ka assigned doer
  if (entry && entry.doer === undefined) { try { entry = { ...entry, doer: _logDoerFor(entry) }; } catch (_) {} }
  // Log sheet "Project Name" (Client Name ke baad) — entry me na ho to project se le lo
  if (entry && entry.projectName === undefined) {
    try {
      const cases = ((window.__FMS_FIREBASE__ || {}).cases) || [];
      const c = cases.find(x => (entry.caseId && x.id === entry.caseId) || (_nk(x.clientJobCode) && _nk(x.clientJobCode) === _nk(entry.clientJobCode)));
      entry = { ...entry, projectName: (c && c.projectName) || "" };
    } catch (_) { entry = { ...entry, projectName: "" }; }
  }
  if (entry && entry.action === "Sub-step Unchecked") {
    return sendToRawDataSheet("LOG_REMOVE", { ...entry, matchAction: "Sub-step Checked" });
  }
  return sendToRawDataSheet("LOG_ENTRY", entry);
}

async function sendToRawDataSheet(type, payload, _isRetry) {
  const url = getSheetWebhookUrl();
  if (!url) return null; // configure nahi kiya to silently skip, app kabhi block nahi hoga
  // Team & Doers: step complete / status sync par Sheet "Doer" = assigned doer (setting se; na mile to purana user)
  if ((type === "FMS1_UPDATE" || type === "FMS2_UPDATE") && payload) {
    if (payload._doerFixed) { payload = { ...payload }; delete payload._doerFixed; }
    else if (payload.doer && (payload.actual || payload.status)) {
      if (getTeamCfg().completeDoerOn === false) { payload = { ...payload }; delete payload.doer; } // OFF: Sheet Doer column me kuch nahi
      else { try { const _d = _completionDoerFor(type, payload); if (_d) payload = { ...payload, doer: _d }; } catch (_) {} }
    }
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // CORS preflight avoid karne ke liye
      body: JSON.stringify({ type, ...payload }),
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = null; } // GAS response {success, clientJobCode, ...}
    // Agar GAS "busy" (do requests ek saath) bole to ek baar khud hi retry karo —
    // user ko kuch pata nahi chalega, bina wait kiye extra chance mil jayega.
    if (data && data.success === false && !_isRetry && /busy/i.test(data.error || "")) {
      await new Promise(r => setTimeout(r, 4000));
      return sendToRawDataSheet(type, payload, true);
    }
    return data;
  } catch (e) {
    console.error("Sheet webhook failed (RAW DATA sync):", e);
    return null;
  }
}

// -- JOB CODE RECOVERY ---------------------------------------------------
// RAW_DATA ka jawab beech me kho jaaye (CORS / network / script slow) to row sheet me
// ban chuki hoti hai par Job Code portal tak nahi aata. Ye halka "lookup" request
// (lock ke bina, nayi row NAHI banata) script se wahi Job Code wapas maangta hai.
async function lookupJobCode(caseId, info) {
  const r = await sendToRawDataSheet("RAW_DATA_LOOKUP", { submissionId: caseId, clientName: (info&&info.clientName)||"", projectName: (info&&info.projectName)||"", teamLeader: (info&&info.teamLeader)||"" });
  return r && r.success && r.clientJobCode ? r.clientJobCode : "";
}
async function recoverJobCode(caseId, info, delaysSec) {
  for (const d of (delaysSec || [10, 20, 40, 80, 160])) {
    await new Promise(r => setTimeout(r, d * 1000));
    try { const code = await lookupJobCode(caseId, info); if (code) return code; } catch (_) {}
  }
  return "";
}

// Project page: Job Code missing ho to sheet se laane ka button
function FetchJobCodeBtn({caseData,onCode,canEdit}){
  const [st,setSt]=useState("");
  if(!canEdit) return null;
  const run=async(e)=>{
    e.stopPropagation();setSt("busy");
    try{
      const code=await lookupJobCode(caseData.id,{clientName:caseData.clientName,projectName:caseData.projectName,teamLeader:caseData.teamLeader});
      if(code){onCode(code);setSt("");}
      else setSt("RAW DATA me ek pakka match nahi mila — Edit All Fields se set karein (ya Apps Script update check karein).");
    }catch(err){setSt("Failed: "+(err&&err.message?err.message:"try again"));}
  };
  return(
    <div style={{marginTop:6}}>
      <button type="button" onClick={run} disabled={st==="busy"} style={{fontSize:11,fontWeight:700,color:"#1557A0",background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:7,padding:"4px 10px",cursor:st==="busy"?"wait":"pointer",fontFamily:"inherit"}}>
        {st==="busy"?"Fetching…":"🔄 Fetch Job Code from Sheet"}
      </button>
      {st&&st!=="busy"&&<div style={{fontSize:11,color:"#B45309",marginTop:4,fontWeight:500}}>{st}</div>}
    </div>
  );
}

const totalLoan = (la={}) => Object.values(la).reduce((s,v)=>s+(parseFloat(v)||0),0);
const fmtAmt    = (n) => n.toFixed(2);
const LOAN_LABELS={termLoan:"TL",cashCredit:"CC",bankGuarantee:"BG",letterOfCredit:"LC",overdraft:"OD",lap:"LAP",sublimitCC:"Sub CC"};

// -- PROJECT STATUS HELPERS -----------------------------------
const getProjStatus=(cfg,caseId)=>{
  const v=cfg?.statuses?.[caseId]?.projectStatus;
  if(!v) return "";
  return Array.isArray(v)?v[0]||"":v;
};
const getProjStatusArr=(cfg,caseId)=>{
  const v=cfg?.statuses?.[caseId]?.projectStatus;
  if(!v) return [];
  return Array.isArray(v)?v:[v];
};
const getBankStatus=(cfg,caseId,bi)=>{
  const v=cfg?.statuses?.[caseId]?.banks?.[bi];
  if(!v) return "";
  return Array.isArray(v)?v[0]||"":v;
};
const getBankStatusArr=(cfg,caseId,bi)=>{
  const v=cfg?.statuses?.[caseId]?.banks?.[bi];
  if(!v) return [];
  return Array.isArray(v)?v:[v];
};
const getStatusBadgeCfg=(cfg,key)=>{
  if(!key) return null;
  return {label:(cfg?.labels||{})[key]||key, color:(cfg?.colors||{})[key]||"#6B7A99"};
};
const countByStatus=(cases,cfg)=>{
  const counts={running:0,completed:0,drop:0,postSanction:0,withdraw:0,unset:0};
  (cases||[]).forEach(c=>{
    const v=cfg?.statuses?.[c.id]?.projectStatus;
    const arr=Array.isArray(v)?v:v?[v]:[];
    if(arr.length===0){counts.unset++;}
    else{arr.forEach(st=>{if(counts[st]!==undefined)counts[st]++;});}
  });
  return counts;
};
// Bank-aware status tally: agar kisi project ke banks ka apna status set hai
// (auto-sync se, per-bank), to HAR BANK ka status alag se count hota hai —
// isse yeh number seedha dash-sheets (NEW DASH/Completed Dash/...) ke row
// count se match karta hai. Agar kisi project ke kisi bank ka status set
// nahi hai (no banks, ya sirf project-level status mila), to us project ko
// ek baar uske overall projectStatus se count kiya jata hai (fallback).
const countByStatusBankAware=(cases,cfg)=>{
  const counts={running:0,completed:0,drop:0,postSanction:0,withdraw:0,unset:0};
  (cases||[]).forEach(c=>{
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    let anyBankStatus=false;
    banks.forEach((_,bi)=>{
      const arr=getBankStatusArr(cfg,c.id,bi);
      if(arr.length>0){
        anyBankStatus=true;
        arr.forEach(st=>{if(counts[st]!==undefined)counts[st]++;});
      }
    });
    if(!anyBankStatus){
      const parr=getProjStatusArr(cfg,c.id);
      if(parr.length===0){counts.unset++;}
      else{parr.forEach(st=>{if(counts[st]!==undefined)counts[st]++;});}
    }
  });
  return counts;
};

// -- DASH SHEETS → PROJECT STATUS AUTO-SYNC ------------------------
// NEW DASH → Running, Post sanction → Post Sanction, Completed Dash → Completed,
// Drop Dash → Drop, Withdraw Dash → Withdraw. Har dash sheet ki har row =
// ek project + ek bank. Client Code (col B) se project match hota hai, aur
// "Bank Name & Branch" (col D) se us project ka bank. Project status = jitni
// sheets me woh project mila un sab ka status (multi-select, jaisa manual me).
// Jis status ki sheet configured nahi / fetch fail hui, us status ko existing
// data se as-it-is rakha jata hai. Jo project kisi bhi sheet me nahi mila,
// uska manual status untouched rehta hai.
const DASH_SYNC_SHEETS=[
  {key:"running",     sheet:"NEW DASH"},
  {key:"postSanction",sheet:"Post sanction"},
  {key:"completed",   sheet:"Completed Dash"},
  {key:"drop",        sheet:"Drop Dash"},
  {key:"withdraw",    sheet:"Withdraw Dash"},
];
const DEFAULT_DASH_SYNC={urls:{},cols:{code:1,name:2,bank:3},autoSync:false,intervalMin:10,lastSync:"",lastResult:""};
const getDashSyncCfg=(cfg)=>({...DEFAULT_DASH_SYNC,...(cfg?.dashSync||{}),urls:{...((cfg?.dashSync||{}).urls||{})},cols:{...DEFAULT_DASH_SYNC.cols,...((cfg?.dashSync||{}).cols||{})}});
const dashSyncHasUrls=(cfg)=>Object.values((cfg?.dashSync||{}).urls||{}).some(u=>u&&String(u).trim());
// Sheet ka "CA Danesh Sahu" / "Danesh Sahu" → TEAM_LEADERS ka exact naam
const _dsTLKey=(raw)=>{
  const a=(raw||"").toLowerCase().replace(/[^a-z0-9]/g,""); if(!a) return "";
  const hit=TEAM_LEADERS.find(t=>{const last=t.split(" ").slice(-1)[0].toLowerCase().replace(/[^a-z0-9]/g,"");return last&&a.includes(last);});
  return hit||String(raw).trim();
};
// Status count — Dash Sheets sync ON ho to bilkul sheet ke header jaisa count
// (Client Name COUNTUNIQUE, total ya Team Leader-wise). Warna purana case-count.
const statusCountsSheetAware=(cases,cfg,tl)=>{
  const base=countByStatus(cases,cfg);
  const ds=cfg?.dashSync;
  if(!ds||!dashSyncHasUrls(cfg)||!Array.isArray(ds.lastStats)) return base;
  const tlKey=tl?_dsTLKey(tl.startsWith("CA ")?tl:"CA "+tl):"";
  ds.lastStats.forEach(p=>{
    if(!p||typeof p.nameCount!=="number"||base[p.key]===undefined) return;
    base[p.key]=tl?((p.byTL||{})[tlKey]||0):p.nameCount;
  });
  return base;
};

function dashSheetCsvUrl(url){
  if(!url||!String(url).trim()) return null;
  const idM=String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if(!idM) return null;
  const gidM=String(url).match(/[#&?]gid=(\d+)/);
  return "https://docs.google.com/spreadsheets/d/"+idM[1]+"/export?format=csv&gid="+(gidM?gidM[1]:"0");
}
// Proper CSV parser (quoted cells me comma / newline bhi handle karta hai)
function parseCsvText(text){
  const rows=[];let row=[],cur="",inQ=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(inQ){
      if(ch==='"'){ if(text[i+1]==='"'){cur+='"';i++;} else inQ=false; }
      else cur+=ch;
    }else{
      if(ch==='"') inQ=true;
      else if(ch===","){row.push(cur);cur="";}
      else if(ch==="\n"){row.push(cur);rows.push(row);row=[];cur="";}
      else if(ch!=="\r") cur+=ch;
    }
  }
  if(cur!==""||row.length){row.push(cur);rows.push(row);}
  return rows.map(r=>r.map(c=>(c||"").replace(/\s+/g," ").trim()));
}
async function fetchDashSheetRows(url){
  const csvUrl=dashSheetCsvUrl(url);
  if(!csvUrl) throw new Error("Invalid Google Sheet link");
  try{
    const r=await fetch(csvUrl,{mode:"cors"});
    if(r.ok){const t=await r.text(); if(t&&t.trim().length>5&&!/^\s*<(!doctype|html)/i.test(t)) return parseCsvText(t);}
  }catch(_){}
  try{
    const r=await fetch("https://api.allorigins.win/get?url="+encodeURIComponent(csvUrl));
    if(r.ok){const d=await r.json(); if(d.contents&&d.contents.trim().length>5&&!/^\s*<(!doctype|html)/i.test(d.contents)) return parseCsvText(d.contents);}
  }catch(_){}
  throw new Error("Fetch failed — set the sheet to 'Anyone with link → Viewer'");
}
const _dsCode=(s)=>(s||"").toUpperCase().replace(/\s+/g,"");
const _dsAlnum=(s)=>(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
// Bank short-names / aliases → ek common form (PNB = Punjab National Bank, etc.)
const DASH_BANK_ALIASES=[
  [/\bpnb\b/g,"punjab national bank"],[/\bsbi\b/g,"state bank of india"],[/\bbob\b/g,"bank of baroda"],
  [/\bcbi\b/g,"central bank of india"],[/\bubi\b/g,"union bank of india"],[/\biob\b/g,"indian overseas bank"],
  [/\bboi\b/g,"bank of india"],[/\bbom\b/g,"bank of maharashtra"],[/\bpsb\b/g,"punjab and sind bank"],
  [/\buco\b/g,"uco bank"],[/\bidbi\b/g,"idbi bank"],[/\bhdfc\b/g,"hdfc bank"],[/\bicici\b/g,"icici bank"],
  [/\baxis\b/g,"axis bank"],[/\bkotak\b/g,"kotak mahindra bank"],[/\byes\b/g,"yes bank"],
  [/\bcanara\b/g,"canara bank"],[/\bindian bank\b/g,"indian bank"],[/\bfederal\b/g,"federal bank"],
  [/\bindusind\b/g,"indusind bank"],[/\bsidbi\b/g,"sidbi"],[/\btata capital\b/g,"tata capital"],
  [/\b&\b/g," and "],
];
const _dsBankNorm=(s)=>{
  let t=" "+(s||"").toLowerCase().replace(/[.,()]/g," ").replace(/\s+/g," ").trim()+" ";
  DASH_BANK_ALIASES.forEach(([re,v])=>{t=t.replace(re,v);});
  t=t.replace(/\bbank bank\b/g,"bank").replace(/\b(ltd|limited)\b/g,"");
  return _dsAlnum(t);
};
// Sheet ka "Bank – Branch" label → project ke banks array me index (nahi mila to -1)
function matchDashBankIndex(banks,sheetBank){
  const raw=(sheetBank||"").replace(/\s+/g," ").trim();
  if(!raw||!banks||!banks.length) return -1;
  const full=_dsAlnum(raw);
  // 1) exact bank+branch
  let i=banks.findIndex(b=>_dsAlnum((b.bank||"")+(b.branch||""))===full);
  if(i>=0) return i;
  // 2) pehle dash (–, —, -) par bank aur branch alag karo — "HDFC-Sunder Nagar", "PNB – MCC-1"
  const m=raw.match(/^(.*?)\s*[–—-]\s*(.*)$/);
  const sBankRaw=m?m[1]:raw; const sBranchRaw=m?m[2]:"";
  const sBank=_dsBankNorm(sBankRaw); const sBranch=_dsAlnum(sBranchRaw);
  const bankHit=(b)=>{const n=_dsBankNorm(b.bank);return n&&sBank&&(n===sBank||n.includes(sBank)||sBank.includes(n));};
  const branchHit=(b)=>{const br=_dsAlnum(b.branch);return br&&sBranch&&(br===sBranch||br.includes(sBranch)||sBranch.includes(br));};
  const exact=banks.map((b,bi)=>({b,bi})).filter(({b})=>_dsBankNorm(b.bank)===sBank);
  const cands=exact.length?exact:banks.map((b,bi)=>({b,bi})).filter(({b})=>bankHit(b));
  if(cands.length===1) return cands[0].bi;
  if(cands.length>1){
    const hit=sBranch?cands.filter(({b})=>branchHit(b)):[];
    if(hit.length>=1) return hit[0].bi;
    return -1;
  }
  // 3) bank naam nahi mila — branch unique ho to usse
  if(sBranch){
    const br=banks.map((b,bi)=>({b,bi})).filter(({b})=>branchHit(b));
    if(br.length===1) return br[0].bi;
  }
  // 4) poora label kisi bank+branch me contained ho
  const cont=banks.map((b,bi)=>({bi,k:_dsBankNorm((b.bank||"")+" "+(b.branch||""))})).filter(x=>x.k&&(x.k.includes(_dsBankNorm(raw))||_dsBankNorm(raw).includes(x.k)));
  if(cont.length===1) return cont[0].bi;
  // 5) project me sirf ek hi bank hai to wahi
  if(banks.length===1) return 0;
  return -1;
}
// Sab configured dash sheets fetch karke naya projectStatusCfg banata hai
async function runDashStatusSync(cases,cfg){
  const ds=getDashSyncCfg(cfg);
  const cols=ds.cols;
  const okKeys=[];const errors=[];const rowsByKey={};
  for(const {key,sheet} of DASH_SYNC_SHEETS){
    const url=(ds.urls[key]||"").trim();
    if(!url) continue;
    try{
      const rows=await fetchDashSheetRows(url);
      let hIdx=rows.findIndex(r=>r.some(c=>_dsAlnum(c)==="clientcode"));
      // Header row se har sheet ke apne column khud detect karo (hidden column /
      // alag layout ho to bhi sahi column mile); na mile to manual Column No. use hoga.
      const sc={...cols};
      if(hIdx>=0){
        const h=rows[hIdx].map(_dsAlnum);
        const fi=(fn)=>h.findIndex(fn);
        const ci=fi(x=>x==="clientcode"); if(ci>=0) sc.code=ci;
        const ni=fi(x=>x==="clientname"); if(ni>=0) sc.name=ni;
        const bi=fi(x=>x.startsWith("bankname")||x==="bank"||x==="bankbranch"); if(bi>=0) sc.bank=bi; else sc.bank=-1;
        sc.tl=fi(x=>x==="teamleader"||x==="tl"||x==="ca");
      }
      const start=hIdx>=0?hIdx+1:10;
      rowsByKey[key]=rows.slice(start)
        .filter(r=>(r[sc.code]||"").trim()||(r[sc.name]||"").trim())
        .map(r=>({code:r[sc.code]||"",name:r[sc.name]||"",bank:sc.bank>=0?(r[sc.bank]||""):"",tl:sc.tl>=0?(r[sc.tl]||""):""}));
      // BLANK-SHEET GUARD: sheet khaali mili (data delete / galti se clear) lekin portal me
      // is status ke projects hain → sheet ko "error" maano, status untouched rahe.
      if(rowsByKey[key].length===0){
        const _toA=(v)=>Array.isArray(v)?v:v?[v]:[];
        const inPortal=Object.values((cfg&&cfg.statuses)||{}).filter(st=>st&&(
          _toA(st.projectStatus).includes(key)||Object.values(st.banks||{}).some(b=>_toA(b).includes(key))
        )).length;
        if(inPortal>0){
          delete rowsByKey[key];
          errors.push(sheet+" khaali mili (0 rows) — portal ke "+inPortal+" project ka status untouched, skip kiya");
          continue;
        }
      }
      okKeys.push(key);
    }catch(e){errors.push(sheet+": "+e.message);}
  }
  const projSets={};const bankSets={};const unmatched=[];let totalRows=0,matchedRows=0;
  const byCode={};const byName={};
  (cases||[]).forEach(c=>{
    const k=_dsCode(c.clientJobCode); if(k){(byCode[k]=byCode[k]||[]).push(c);}
    const n=_dsAlnum(c.clientName); if(n){(byName[n]=byName[n]||[]).push(c);}
  });
  const perSheet=[];
  okKeys.forEach(key=>{
    const sheetName=(DASH_SYNC_SHEETS.find(s=>s.key===key)||{}).sheet;
    const sheetProjects=new Set();      // sheet ke unique projects (Client Code, warna Client Name)
    const projToCases={};               // sheet project → portal case ids
    const pending={};                   // sheet project → [{r, cands:[{c,bi}]}]
    rowsByKey[key].forEach(r=>{
      totalRows++;
      const code=_dsCode(r.code); const name=r.name; const bankLbl=r.bank;
      const pKey=code||("N:"+_dsAlnum(name));
      sheetProjects.add(pKey);
      // Client Code ho to SIRF code se match (galat project na pakde); code khaali ho tabhi naam se
      const cands=code?(byCode[code]||[]):(byName[_dsAlnum(name)]||[]);
      if(!cands.length){unmatched.push({sheet:sheetName,code:r.code,name,bank:bankLbl,why:code?"This Client Code is not in the portal":"Client Code empty — no project found by name either"});return;}
      matchedRows++;
      (pending[pKey]=pending[pKey]||[]).push({r,cands:cands.map(c=>({c,bi:matchDashBankIndex((c.form2Data&&c.form2Data.banks)||[],bankLbl)}))});
    });
    Object.entries(pending).forEach(([pKey,items])=>{
      // Portal me ek hi code ke duplicate cases ho to status SIRF ek case par lagao
      // (jiske banks sheet ki rows se sabse zyada match karein) — taaki count sheet jaisa rahe.
      const caseMap={};
      items.forEach(it=>it.cands.forEach(({c,bi})=>{
        const e=caseMap[c.id]=caseMap[c.id]||{c,score:0};
        if(bi>=0) e.score++;
      }));
      const ranked=Object.values(caseMap).sort((x,y)=>
        (y.score-x.score)||
        ((((y.c.form2Data&&y.c.form2Data.banks)||[]).length)-(((x.c.form2Data&&x.c.form2Data.banks)||[]).length))||
        String(x.c.id).localeCompare(String(y.c.id)));
      const chosen=ranked[0].c;
      if(ranked.length>1) unmatched.push({sheet:sheetName,code:pKey.startsWith("N:")?"":pKey,name:chosen.clientName||"",bank:"",why:ranked.length+" duplicate cases in portal ("+ranked.map(x=>x.c.id).join(", ")+") — status applied only to "+chosen.id});
      (projToCases[pKey]=new Set()).add(chosen.id);
      (projSets[chosen.id]=projSets[chosen.id]||new Set()).add(key);
      items.forEach(({r,cands})=>{
        const hit=cands.find(x=>x.c.id===chosen.id);
        const bi=hit?hit.bi:-1;
        if(bi>=0){bankSets[chosen.id]=bankSets[chosen.id]||{};(bankSets[chosen.id][bi]=bankSets[chosen.id][bi]||new Set()).add(key);}
        else if(r.bank){unmatched.push({sheet:sheetName,code:r.code,name:r.name,bank:r.bank,why:"Bank not matched ("+chosen.id+") — project status was set"});}
      });
    });
    // Sheet ke header jaisa count: Client Name ka COUNTUNIQUE — total aur har Team Leader ka
    const nameSet=new Set();const tlSets={};
    rowsByKey[key].forEach(r=>{
      const nm=(r.name||"").trim(); if(!nm) return;
      nameSet.add(nm);
      const tk=_dsTLKey(r.tl); if(!tk) return;
      (tlSets[tk]=tlSets[tk]||new Set()).add(nm);
    });
    const byTL={};Object.entries(tlSets).forEach(([k,v])=>{byTL[k]=v.size;});
    perSheet.push({key,sheet:sheetName,sheetCount:sheetProjects.size,matched:Object.keys(projToCases).length,portalCount:0,nameCount:nameSet.size,byTL});
  });
  const order=DASH_SYNC_SHEETS.map(s=>s.key);
  const toVal=(arr)=>arr.length===1?arr[0]:arr.length===0?"":arr;
  const toArr=(v)=>Array.isArray(v)?v:v?[v]:[];
  // Sheet = master: jis status ki sheet successfully fetch hui, wo status SIRF un
  // projects/banks par rahega jo us sheet me hain. Baaki sab se hata diya jata hai
  // (purane manual / FMS-import wale status bhi), taaki portal count = sheet count.
  // Jis status ki sheet configured nahi / fetch fail hui, wo as-it-is rehta hai.
  const merge=(prevV,set)=>{
    const keep=toArr(prevV).filter(k=>!okKeys.includes(k));
    const all=[...new Set([...keep,...order.filter(k=>set&&set.has(k))])];
    return toVal(all);
  };
  // Race-safe: sheet fetch ke beech kisi Bank Submit ne auto-Running set kiya ho
  // to uska latest entry lo (warna sync ka purana cfg usko overwrite kar deta).
  const prevStatuses={...(cfg?.statuses||{})};
  const _latestSt=(getProjectStatusCfg()||{}).statuses||{};
  Object.entries(_latestSt).forEach(([cid,lv])=>{
    const pv=prevStatuses[cid];
    if(lv&&lv.autoRun&&JSON.stringify(lv.autoRun)!==JSON.stringify(pv&&pv.autoRun)) prevStatuses[cid]=lv;
    // Portal se abhi-abhi (sheet me likhte hue) set kiya status — latest entry lo
    else if(lv&&lv.manualAt&&JSON.stringify(lv.manualAt)!==JSON.stringify(pv&&pv.manualAt)) prevStatuses[cid]=lv;
  });
  const _holdNow=Date.now();
  const _held=(ts)=>!!ts&&(_holdNow-Number(ts))<PS_MANUAL_HOLD_MS;
  const newStatuses={...prevStatuses};
  let changedCases=0;
  const keptRows=new Set(); // jin projects ka status sheet me na milne ki wajah se bachaya gaya
  const allIds=new Set([...(cases||[]).map(c=>c.id),...Object.keys(prevStatuses)]);
  const caseById={};(cases||[]).forEach(c=>{caseById[c.id]=c;});
  allIds.forEach(cid=>{
    const prev=prevStatuses[cid]||{};
    const c=caseById[cid];
    const nb=((c&&c.form2Data&&c.form2Data.banks)||[]).length;
    const banks={...(prev.banks||{})};
    const ar=prev.autoRun||{};
    const arBanks={...(ar.banks||{})};let arProject=ar.project||"";
    const biKeys=new Set([...Object.keys(banks),...Array.from({length:nb},(_,i)=>String(i))]);
    biKeys.forEach(bi=>{
      const set=(bankSets[cid]||{})[bi];
      let v=merge(banks[bi],set);
      // PARTIAL-DELETE GUARD: bank kisi bhi dash sheet me nahi mila (row delete / galti) →
      // status hatao mat, purana hi rahe. Sirf tab badlega jab bank kisi sheet me dikhe (move).
      if(!(set&&set.size)&&toArr(banks[bi]).length>0){
        if(JSON.stringify(v)!==JSON.stringify(banks[bi])&&caseById[cid]) keptRows.add(cid);
        v=banks[bi];
      }
      // MANUAL HOLD: portal se sheet me likha (30 min tak) — dash sheet ka purana/cached data na palte
      if(_held(((prev.manualAt||{}).banks||{})[bi])) v=banks[bi]===undefined?"":banks[bi];
      if(arBanks[bi]){
        // Bank Submit se auto-Running: sheet me (kisi bhi dash me) aate hi sheet master → marker hata do
        if(set&&set.size) delete arBanks[bi];
        // Sheet me nahi aaya: status upar guard se as-it-is hai. Admin ne manually Running hata diya ho
        // to marker bhi hata do — sync Running dobara nahi lagayega.
        else if(!toArr(v).includes("running")) delete arBanks[bi];
      }
      if(v===""&&banks[bi]===undefined) return;
      banks[bi]=v;
    });
    let pStatus=merge(prev.projectStatus,projSets[cid]);
    // PARTIAL-DELETE GUARD: project kisi bhi dash sheet me nahi mila → purana status untouched
    if(!(projSets[cid]&&projSets[cid].size)&&toArr(prev.projectStatus).length>0){
      if(JSON.stringify(pStatus)!==JSON.stringify(prev.projectStatus)&&caseById[cid]) keptRows.add(cid);
      pStatus=prev.projectStatus;
    }
    if(_held((prev.manualAt||{}).p)) pStatus=prev.projectStatus===undefined?"":prev.projectStatus; // MANUAL HOLD
    if(arProject){
      if(projSets[cid]&&projSets[cid].size) arProject="";
      else if(!toArr(pStatus).includes("running")) arProject=""; // manual change → sync nahi chhedega
    }
    const next={...prev,projectStatus:pStatus};
    if(Object.keys(banks).length) next.banks=banks;
    if(arProject||Object.keys(arBanks).length) next.autoRun={...(arProject?{project:arProject}:{}),banks:arBanks};
    else delete next.autoRun;
    if(JSON.stringify(next)!==JSON.stringify(prev)) changedCases++;
    newStatuses[cid]=next;
  });
  // Portal me ab har status ke kitne projects hain (sheet se compare ke liye)
  perSheet.forEach(p=>{
    p.portalCount=(cases||[]).filter(c=>toArr(newStatuses[c.id]?.projectStatus).includes(p.key)).length;
  });
  const now=new Date().toLocaleString("en-IN");
  const summary=okKeys.length
    ? perSheet.map(p=>`${p.sheet}: ${p.sheetCount}→${p.portalCount}`).join(" · ")+` · ${changedCases} updated`+(keptRows.size?` · 🛡 ${keptRows.size} project sheet me nahi mile — status untouched`:"")+(unmatched.length?` · ${unmatched.length} issues`:"")+(errors.length?` · ⚠ ${errors.join("; ")}`:"")
    : (errors.length?"❌ "+errors.join("; "):"❌ No sheet URL is set");
  const newCfg={...cfg,statuses:newStatuses,dashSync:{...ds,lastSync:now,lastResult:summary,lastStats:perSheet}};
  return {cfg:newCfg,changed:changedCases>0,ok:okKeys.length>0,summary,unmatched,errors,perSheet};
}

// -- AI ASSISTANT SNAPSHOT -----------------------------------------
// AI Chat ko wahi data/numbers milein jo portal ke All Projects aur Reports
// section me dikhte hain — same functions (calcPct, calcBankFms2Pct,
// isOverdue, statusCountsSheetAware) se. Sirf READ, kuch save nahi hota.
function buildAISnapshot(cases,fms1Steps,fms2Steps,psCfg){
  const cfg=psCfg||getProjectStatusCfg();
  const labels={...DEFAULT_PROJECT_STATUS_CFG.labels,...(cfg.labels||{})};
  const lbl=(arr)=>arr.map(k=>labels[k]||k);
  const ovdList=(data,steps)=>steps.filter(st=>{const d=(data||{})[st.id]||{};return isOverdueRaw(d.planned,d.status);})
    .map(st=>{const d=(data||{})[st.id]||{};return st.name+" ("+daysDiff(d.planned)+"d)";});
  const pendList=(data,steps)=>steps.filter(st=>{const d=(data||{})[st.id]||{};return d.status!=="Completed"&&d.status!=="N/A";}).map(st=>st.name);
  const projects=(cases||[]).map(c=>{
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const fms1=c.fms1||{};
    const f1pend=pendList(fms1,fms1Steps);
    return {
      id:c.id, client:c.clientName||"", code:c.clientJobCode||"", project:c.projectName||"", type:c.proposalType||"",
      tl:c.teamLeader||"", created:c.createdDate||"", loan:totalLoan(c.loanAmounts||{}),
      fms1Pct:calcPct(fms1,fms1Steps), fms2Pct:c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks,fms2Steps):null,
      form2:!!c.form2Submitted, status:lbl(getProjStatusArr(cfg,c.id)), statusKeys:getProjStatusArr(cfg,c.id),
      fms1Current:f1pend[0]||"", fms1Pending:f1pend, fms1Overdue:ovdList(fms1,fms1Steps),
      banks:c.form2Submitted?banks.map((b,bi)=>{
        const bd=(c.bankFms2&&c.bankFms2[bi])||{};
        const pend=pendList(bd,fms2Steps);
        return {bank:b.bank||"",branch:b.branch||"",amount:b.amount||"",rm:b.rm||"",status:lbl(getBankStatusArr(cfg,c.id,bi)),statusKeys:getBankStatusArr(cfg,c.id,bi),
          fms2Pct:calcPct(bd,fms2Steps),current:pend[0]||"",pending:pend,overdue:ovdList(bd,fms2Steps)};
      }):[],
    };
  });
  const ovdCount=(c)=>{
    const o1=fms1Steps.filter(step=>{const d=(c.fms1||{})[step.id]||{};return isOverdueRaw(d.planned,d.status);}).length;
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const o2=c.form2Submitted?banks.reduce((s,_,bi)=>s+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdueRaw(d.planned,d.status);}).length,0):0;
    return o1+o2;
  };
  const sc=statusCountsSheetAware(cases||[],cfg);
  const caCards=TEAM_LEADERS.map(tl=>{
    const proj=(cases||[]).filter(c=>c.teamLeader===tl);
    if(!proj.length) return null;
    const avgF1=Math.round(proj.reduce((s,c)=>s+calcPct(c.fms1||{},fms1Steps),0)/proj.length);
    const f2proj=proj.filter(c=>c.form2Submitted);
    const avgF2=f2proj.length?Math.round(f2proj.reduce((s,c)=>s+calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[],fms2Steps),0)/f2proj.length):0;
    const st=statusCountsSheetAware(proj,cfg,tl);
    return {tl,projects:proj.length,fms1Avg:avgF1,fms2Avg:avgF2,fms2Active:f2proj.length,overall:Math.round((avgF1+avgF2)/2),
      overdueSteps:proj.reduce((s,c)=>s+ovdCount(c),0),
      status:Object.keys(labels).filter(k=>st[k]).map(k=>labels[k]+" "+st[k]),
      loan:proj.reduce((s,c)=>s+totalLoan(c.loanAmounts||{}),0)};
  }).filter(Boolean);
  return {
    asOf:new Date().toLocaleString("en-IN"),
    stepNames:{fms1:fms1Steps.map(s=>s.name),fms2:fms2Steps.map(s=>s.name)},
    totals:{totalProjects:(cases||[]).length, fms1Only:(cases||[]).filter(c=>!c.form2Submitted).length, fms2Active:(cases||[]).filter(c=>c.form2Submitted).length,
      overdueSteps:(cases||[]).reduce((s,c)=>s+ovdCount(c),0),
      fms2Completed100:(cases||[]).filter(c=>calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[],fms2Steps)===100).length,
      totalLoan:(cases||[]).reduce((s,c)=>s+totalLoan(c.loanAmounts||{}),0)},
    statusCounts:Object.keys(labels).map(k=>({key:k,label:labels[k],count:sc[k]||0})),
    caCards, projects,
  };
}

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
  if(n==="chart2")  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>;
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
// Project Status Badges
function ProjectStatusBadge({status,cfg,small=false}){
  if(!status) return null;
  const sc=getStatusBadgeCfg(cfg,status);
  if(!sc) return null;
  return(<span style={{display:"inline-flex",alignItems:"center",gap:small?3:5,padding:small?"2px 7px":"3px 10px",borderRadius:20,fontSize:small?9:11,fontWeight:700,background:sc.color+"22",color:sc.color,border:"1px solid "+sc.color+"66",letterSpacing:"0.3px",flexShrink:0}}><span style={{width:small?5:6,height:small?5:6,borderRadius:"50%",background:sc.color,flexShrink:0}}/>{sc.label}</span>);
}
function BankStatusBadge({status,cfg}){
  if(!status) return <span style={{fontSize:9,color:"#CBD5E1",fontStyle:"italic"}}>—</span>;
  const sc=getStatusBadgeCfg(cfg,status);
  if(!sc) return null;
  return(<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"1px 6px",borderRadius:10,fontSize:9,fontWeight:700,background:sc.color+"18",color:sc.color,border:"1px solid "+sc.color+"44"}}>{sc.label}</span>);
}
const Ring=({val,size=56,color=C.primary})=>{const r=(size-8)/2,circ=2*Math.PI*r,off=circ-(val/100)*circ;return(<svg width={size} height={size}><circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#E8EDF5" strokeWidth={5}/><circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={5} strokeDasharray={circ} strokeDashoffset={off} strokeLinecap="round" transform={"rotate(-90 "+(size/2)+" "+(size/2)+")"} style={{transition:"stroke-dashoffset 0.5s"}}/><text x={size/2} y={size/2+5} textAnchor="middle" fontSize={11} fontWeight="800" fill={color}>{val}%</text></svg>);};
const Bar=({val,color})=>(<div style={{height:7,background:"#EDF0F7",borderRadius:4,overflow:"hidden"}}><div style={{width:val+"%",height:"100%",background:color,borderRadius:4,transition:"width 0.5s"}}/></div>);
const Card=({children,style={}})=>(<div style={{background:C.white,borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",overflow:"hidden",...style}}>{children}</div>);
const CardHead=({title,sub,right})=>(<div style={{padding:"16px 22px",borderBottom:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center"}}><div><div style={{fontWeight:800,fontSize:15,color:C.text}}>{fmsL(title)}</div>{sub&&<div style={{fontSize:12,color:C.muted,marginTop:2}}>{fmsL(sub)}</div>}</div>{right}</div>);
const Th=({children,style={}})=>(<th style={{padding:"11px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px",background:"#F8FAFC",borderBottom:"1px solid "+C.border,whiteSpace:"nowrap",...style}}>{typeof children==="string"?fmsL(children):children}</th>);
const Td=({children,style={}})=>(<td style={{padding:"11px 16px",borderBottom:"1px solid "+C.border,fontSize:13,color:C.text,verticalAlign:"middle",...style}}>{children}</td>);

function DaysBadge({planned,status}){
  if(!planned||status==="Completed"||status==="N/A") return null;
  const d=daysDiff(planned);
  if(d===null) return null;
  if(d>0&&!SHOW_OVERDUE) return null;
  if(d>0) return <span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:700,background:"#FEE2E2",color:"#B91C1C",border:"1px solid #FECACA"}}><Ic n="alert" s={10} c="#B91C1C"/> {d}d overdue</span>;
  if(d===0) return <span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:700,background:"#FFF8E7",color:"#92650A"}}>Due today</span>;
  return <span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:600,background:"#F0FDF4",color:"#166534"}}>{Math.abs(d)}d left</span>;
}

// Completed step (portal se locked ho ya Sheet import se "Completed") ke sub-steps band — koi tick / untick nahi
// Final status — Completed ya N/A: dono par step lock + Actual date + sheet auto-fill
const isFinalSt=(st)=>st==="Completed"||st==="N/A";
const stepSubsClosed=(d)=>!!d&&(d.locked===true||d.status==="Completed");
// FORM 1 — Project Proposal Intake (professional + interactive; data / submit logic same)
function Form1({onSubmit,onCancel}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const EMPTY={clientName:"",projectName:"",proposalType:"",concernedPerson:"",mobileNumber:"",teamLeader:"",assistant:"",termLoan:"",cashCredit:"",bankGuarantee:"",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:"",attachment:null};
  const [f,setF]=useState(EMPTY);
  const [errors,setErrors]=useState({});
  const [touched,setTouched]=useState({});
  const [busy,setBusy]=useState(false);
  const [drag,setDrag]=useState(false);
  const teamCfg=useTeamCfg();
  const set=(k,v)=>{setF(p=>({...p,[k]:v}));setErrors(p=>({...p,[k]:""}));};
  const touch=(k)=>setTouched(p=>({...p,[k]:true}));
  const mobClean=String(f.mobileNumber||"").replace(/[\s-]/g,"").replace(/^(\+91|0)/,"");
  const mobOk=!mobClean||/^[6-9]\d{9}$/.test(mobClean);
  const validate=()=>{const e={};if(!f.clientName.trim())e.clientName="Required";if(!f.projectName.trim())e.projectName="Required";if(!f.proposalType)e.proposalType="Select type";if(!f.concernedPerson.trim())e.concernedPerson="Required";if(!mobOk)e.mobileNumber="Valid 10-digit mobile number daalein";if(!f.teamLeader)e.teamLeader="Select leader";if(!f.assistant)e.assistant="Select assistant";
    LOAN_FIELDS.forEach(([k])=>{const v=f[k];if(v!==""&&(isNaN(Number(v))||Number(v)<0))e[k]="Valid amount";});return e;};
  const handleSubmit=()=>{
    const e=validate();
    if(Object.keys(e).length){
      setErrors(e);setTouched(p=>({...p,...Object.keys(e).reduce((a,k)=>({...a,[k]:true}),{})}));
      const first=document.querySelector('[data-f1="'+Object.keys(e)[0]+'"]');if(first&&first.scrollIntoView)first.scrollIntoView({behavior:"smooth",block:"center"});
      return;
    }
    setBusy(true);setTimeout(()=>onSubmit({clientName:f.clientName,projectName:f.projectName,proposalType:f.proposalType,concernedPerson:f.concernedPerson,mobileNumber:String(f.mobileNumber||"").trim(),teamLeader:f.teamLeader,assistant:f.assistant,loanAmounts:{termLoan:f.termLoan,cashCredit:f.cashCredit,bankGuarantee:f.bankGuarantee,letterOfCredit:f.letterOfCredit,overdraft:f.overdraft,lap:f.lap,sublimitCC:f.sublimitCC}}),500);
  };
  const dirty=Object.keys(EMPTY).some(k=>k!=="attachment"&&String(f[k]||"").trim())||!!f.attachment;
  const reset=()=>{if(dirty&&!window.confirm("Saari bhari hui details hata dein?"))return;setF(EMPTY);setErrors({});setTouched({});};
  const cancel=()=>{if(dirty&&!window.confirm("Form band karein? Bhari hui details save nahi hongi."))return;onCancel();};

  // -- Progress (7 required fields) --
  const REQ=["clientName","projectName","proposalType","concernedPerson","teamLeader","assistant"];
  const reqDone=REQ.filter(k=>String(f[k]||"").trim()).length+(mobOk?1:0);
  const pct=Math.round(reqDone/(REQ.length+1)*100);
  const sec1=!!(f.clientName.trim()&&f.projectName.trim()&&f.proposalType&&f.concernedPerson.trim()&&mobOk);
  const sec2=!!(f.teamLeader&&f.assistant);
  const loanVals=LOAN_FIELDS.filter(([k])=>f[k]!==""&&Number(f[k])>0);
  const sec3=loanVals.length>0;
  const total=totalLoan({termLoan:f.termLoan,cashCredit:f.cashCredit,bankGuarantee:f.bankGuarantee,letterOfCredit:f.letterOfCredit,overdraft:f.overdraft,lap:f.lap,sublimitCC:f.sublimitCC});

  // -- Team preview (Team & Doers se) + TL ke hisaab se suggested team --
  const suggested=suggestTeams(f.teamLeader);
  const teamName=(teamCfg.teams||[]).find(t=>_nk(t)===_nk(f.assistant))||"";
  const teamMem=teamName?(teamCfg.levels||[]).map(lv=>({lv,n:((teamCfg.members||{})[teamName]||{})[lv]||""})).filter(x=>x.n):[];

  // -- Styles --
  const bd=(k)=>errors[k]?"#EF4444":(touched[k]&&String(f[k]||"").trim()?"#86EFAC":"#D7DEE8");
  const inpStyle=(k)=>({width:"100%",padding:"10px 12px",border:"1.5px solid "+bd(k),borderRadius:9,fontSize:13,color:C.text,background:"#fff",outline:"none",boxSizing:"border-box",fontFamily:"inherit",transition:"border-color .15s, box-shadow .15s"});
  const selStyle=(k)=>({...inpStyle(k),cursor:"pointer",appearance:"auto",height:42});
  const lblStyle={fontSize:11,fontWeight:700,color:"#475569",display:"flex",alignItems:"center",gap:4,marginBottom:6,textTransform:"uppercase",letterSpacing:"0.5px"};
  const req=<span style={{color:"#DC2626"}}>*</span>;
  const err=(k)=>errors[k]?<div style={{fontSize:11,color:"#DC2626",marginTop:4,fontWeight:600}}>⚠ {errors[k]}</div>:null;
  const focusOn=(e)=>{e.target.style.boxShadow="0 0 0 3px rgba(21,87,160,0.12)";e.target.style.borderColor="#1557A0";};
  const focusOff=(k)=>(e)=>{e.target.style.boxShadow="none";e.target.style.borderColor=bd(k);touch(k);};
  const card={background:"#fff",borderRadius:14,border:"1px solid #E3EAF4",boxShadow:"0 2px 12px rgba(13,33,55,0.05)",marginBottom:16,overflow:"hidden"};
  const secHead=(n,title,sub,done)=>(
    <div style={{display:"flex",alignItems:"center",gap:12,padding:isMob?"14px 16px":"16px 22px",borderBottom:"1px solid #EEF2F7",background:"linear-gradient(180deg,#FBFCFE,#fff)"}}>
      <span style={{width:28,height:28,borderRadius:"50%",display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,flexShrink:0,background:done?"#16A34A":"#E0E7FF",color:done?"#fff":"#3730A3",transition:"all .2s"}}>{done?"✓":n}</span>
      <div style={{minWidth:0}}>
        <div style={{fontSize:14,fontWeight:800,color:C.text}}>{title}</div>
        <div style={{fontSize:11,color:C.muted,marginTop:1}}>{sub}</div>
      </div>
    </div>
  );
  const body={padding:isMob?"16px":"20px 22px"};
  const grid={display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:16};

  const summaryRow=(l,v)=>(<div style={{display:"flex",justifyContent:"space-between",gap:10,padding:"7px 0",borderBottom:"1px dashed #E5E7EB",fontSize:12}}><span style={{color:C.muted}}>{l}</span><span style={{fontWeight:700,color:v?C.text:"#CBD5E1",textAlign:"right",wordBreak:"break-word"}}>{v||"—"}</span></div>);
  const Summary=(
    <div style={{...card,position:isMob?"static":"sticky",top:16,marginBottom:isMob?16:0}}>
      <div style={{padding:"14px 18px",borderBottom:"1px solid #EEF2F7",fontSize:13,fontWeight:800,color:C.text}}>Proposal Summary</div>
      <div style={{padding:"10px 18px 16px"}}>
        {summaryRow("Client",f.clientName.trim())}
        {summaryRow("Project",f.projectName.trim())}
        {summaryRow("Type",f.proposalType)}
        {summaryRow("Contact",f.concernedPerson.trim()+(mobClean&&mobOk?" · "+mobClean:""))}
        {summaryRow("Team Leader",f.teamLeader)}
        {summaryRow("Team",f.assistant)}
        <div style={{marginTop:12,padding:"12px 14px",borderRadius:10,background:"linear-gradient(135deg,#EFF6FF,#F5F3FF)",border:"1px solid #DBEAFE"}}>
          <div style={{fontSize:10,fontWeight:700,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.5px"}}>Total Loan Amount</div>
          <div style={{fontSize:22,fontWeight:800,color:"#1557A0",marginTop:2}}>₹ {fmtAmt(total)} <span style={{fontSize:12,fontWeight:700}}>Cr</span></div>
          {loanVals.length>0&&<div style={{display:"flex",flexWrap:"wrap",gap:5,marginTop:8}}>
            {loanVals.map(([k,lb])=><span key={k} style={{fontSize:10,fontWeight:700,color:"#1E3A8A",background:"#fff",border:"1px solid #BFDBFE",borderRadius:20,padding:"2px 8px"}}>{LOAN_LABELS[k]||lb}: ₹{Number(f[k]).toFixed(2)}</span>)}
          </div>}
        </div>
        {f.attachment&&<div style={{fontSize:11,color:C.muted,marginTop:10}}>📎 {f.attachment}</div>}
      </div>
    </div>
  );

  return(
    <div style={{maxWidth:isMob?560:1040,margin:"0 auto",padding:isMob?"0 0 24px":"4px 0 32px"}}>
      {/* Header + progress */}
      <div style={{borderRadius:16,overflow:"hidden",marginBottom:16,boxShadow:"0 6px 24px rgba(13,33,55,0.12)"}}>
        <div style={{background:"linear-gradient(135deg,#0D2137 0%,#1557A0 100%)",padding:isMob?"18px":"22px 26px",display:"flex",alignItems:"center",gap:14}}>
          <div style={{width:46,height:46,borderRadius:12,background:"rgba(255,255,255,0.14)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="plus" s={22} c="#fff"/></div>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:isMob?17:19,fontWeight:800,color:"#fff"}}>Project Proposal Intake</div>
            <div style={{fontSize:12,color:"rgba(255,255,255,0.78)",marginTop:3}}>New project ke client, team aur loan details — submit par Job Code apne aap banega.</div>
          </div>
          {!isMob&&<div style={{textAlign:"right",flexShrink:0}}><div style={{fontSize:24,fontWeight:800,color:"#fff"}}>{pct}%</div><div style={{fontSize:10,color:"rgba(255,255,255,0.7)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Complete</div></div>}
        </div>
        <div style={{background:"#0B1B2E",padding:"10px 26px",display:"flex",alignItems:"center",gap:12}}>
          <div style={{flex:1,height:6,borderRadius:4,background:"rgba(255,255,255,0.12)",overflow:"hidden"}}><div style={{width:pct+"%",height:"100%",background:pct===100?"#22C55E":"linear-gradient(90deg,#60A5FA,#22D3EE)",transition:"width .3s"}}/></div>
          {[["Client",sec1],["Team",sec2],["Loan",sec3]].map(([l,d])=>(
            <span key={l} style={{fontSize:10,fontWeight:700,color:d?"#86EFAC":"rgba(255,255,255,0.55)",whiteSpace:"nowrap"}}>{d?"✓ ":"○ "}{l}</span>
          ))}
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:isMob?"minmax(0,1fr)":"minmax(0,1fr) 300px",gap:18,alignItems:"start"}}>
        <div>
          {/* 1. Client & Project */}
          <div style={card}>
            {secHead(1,"Client & Project","Kis client ka kaunsa project, aur kaun contact person",sec1)}
            <div style={body}>
              <div style={{...grid,marginBottom:16}}>
                <div data-f1="clientName">
                  <label style={lblStyle}>Client Name {req}</label>
                  <input style={inpStyle("clientName")} value={f.clientName} onFocus={focusOn} onBlur={focusOff("clientName")} onChange={e=>set("clientName",e.target.value)} placeholder="e.g., ABC Pvt Ltd"/>
                  {err("clientName")}
                </div>
                <div data-f1="projectName">
                  <label style={lblStyle}>Project Name {req}</label>
                  <input style={inpStyle("projectName")} value={f.projectName} onFocus={focusOn} onBlur={focusOff("projectName")} onChange={e=>set("projectName",e.target.value)} placeholder="e.g., Term Loan Expansion"/>
                  {err("projectName")}
                </div>
              </div>
              <div data-f1="proposalType" style={{marginBottom:16}}>
                <label style={lblStyle}>Proposal Type {req}</label>
                <div style={{display:"flex",flexWrap:"wrap",gap:7}}>
                  {PROPOSAL_TYPES.map(o=>{const on=f.proposalType===o;return(
                    <button key={o} type="button" onClick={()=>set("proposalType",on?"":o)}
                      style={{padding:"7px 13px",borderRadius:20,fontSize:12,fontWeight:on?700:600,cursor:"pointer",fontFamily:"inherit",transition:"all .15s",
                        border:"1.5px solid "+(on?"#1557A0":errors.proposalType?"#FCA5A5":"#D7DEE8"),background:on?"#1557A0":"#fff",color:on?"#fff":"#334155",boxShadow:on?"0 2px 8px rgba(21,87,160,0.25)":"none"}}>
                      {on?"✓ ":""}{o}
                    </button>);})}
                </div>
                {err("proposalType")}
              </div>
              <div style={grid}>
                <div data-f1="concernedPerson">
                  <label style={lblStyle}>Concerned Person {req}</label>
                  <input style={inpStyle("concernedPerson")} value={f.concernedPerson} onFocus={focusOn} onBlur={focusOff("concernedPerson")} onChange={e=>set("concernedPerson",e.target.value)} placeholder="e.g., Mr. Sharma"/>
                  {err("concernedPerson")}
                </div>
                <div data-f1="mobileNumber">
                  <label style={lblStyle}>Mobile Number <span style={{textTransform:"none",fontWeight:500,color:"#94A3B8",letterSpacing:0}}>(optional)</span></label>
                  <div style={{display:"flex",alignItems:"stretch"}}>
                    <span style={{display:"flex",alignItems:"center",padding:"0 10px",fontSize:12,fontWeight:700,color:"#475569",background:"#F1F5F9",border:"1.5px solid "+(errors.mobileNumber?"#EF4444":"#D7DEE8"),borderRight:"none",borderRadius:"9px 0 0 9px"}}>+91</span>
                    <input style={{...inpStyle("mobileNumber"),borderRadius:"0 9px 9px 0",borderColor:errors.mobileNumber?"#EF4444":(mobClean&&mobOk&&mobClean.length===10?"#86EFAC":"#D7DEE8")}} type="tel" inputMode="numeric" maxLength={14} value={f.mobileNumber} onFocus={focusOn} onBlur={focusOff("mobileNumber")} onChange={e=>set("mobileNumber",e.target.value.replace(/[^\d+\s-]/g,""))} placeholder="9876543210"/>
                  </div>
                  {err("mobileNumber")||(mobClean&&!mobOk&&touched.mobileNumber?<div style={{fontSize:11,color:"#B45309",marginTop:4}}>10 digit, 6–9 se shuru</div>:null)}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Team */}
          <div style={card}>
            {secHead(2,"Team","Team Leader aur project handle karne wali team",sec2)}
            <div style={body}>
              <div style={grid}>
                <div data-f1="teamLeader">
                  <label style={lblStyle}>Team Leader {req}</label>
                  <select style={selStyle("teamLeader")} value={f.teamLeader} onChange={e=>{const v=e.target.value;set("teamLeader",v);touch("teamLeader");
                      const sug=suggestTeams(v);
                      if(sug.length===1&&!f.assistant)set("assistant",sug[0]);}}>
                    <option value="">— Select Team Leader —</option>
                    {TEAM_LEADERS.map(o=><option key={o} value={o}>{o}</option>)}
                  </select>
                  {err("teamLeader")}
                </div>
                <div data-f1="assistant">
                  <label style={lblStyle}>Assistant (Team) {req}</label>
                  <select style={selStyle("assistant")} value={f.assistant} onChange={e=>{set("assistant",e.target.value);touch("assistant");}}>
                    <option value="">— Select Team —</option>
                    {suggested.length>0&&<optgroup label="Suggested for this Team Leader">{suggested.map(o=><option key={"s"+o} value={o}>★ {o}</option>)}</optgroup>}
                    <optgroup label="All teams">{ASSISTANTS.map(o=><option key={o} value={o}>{o}</option>)}</optgroup>
                  </select>
                  {err("assistant")}
                </div>
              </div>
              {teamMem.length>0&&(
                <div style={{marginTop:14,padding:"12px 14px",borderRadius:10,background:"#F8FAFF",border:"1px solid #E0E7FF"}}>
                  <div style={{fontSize:11,fontWeight:800,color:"#3730A3",marginBottom:8}}>👥 {teamName} — is project ke doers isi team se aayenge</div>
                  <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                    {teamMem.map(m=><span key={m.lv} style={{fontSize:11,background:"#fff",border:"1px solid #E2E8F0",borderRadius:8,padding:"3px 9px"}}><span style={{color:C.muted}}>{m.lv}:</span> <strong style={{color:C.text}}>{m.n}</strong></span>)}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Loan Amounts */}
          <div style={card}>
            {secHead(3,"Loan Amounts (₹ Crores)","Jo facility lagu ho wahi bharein — baaki khaali chhod dein",sec3)}
            <div style={body}>
              <div style={{display:"grid",gridTemplateColumns:isMob?"repeat(2,minmax(0,1fr))":"repeat(3,minmax(0,1fr))",gap:12}}>
                {LOAN_FIELDS.map(([k,lb])=>{const has=f[k]!==""&&Number(f[k])>0;return(
                  <div key={k} data-f1={k} style={{padding:"10px 12px",borderRadius:10,border:"1.5px solid "+(errors[k]?"#FCA5A5":has?"#BFDBFE":"#EEF2F7"),background:has?"#F5F9FF":"#FBFCFE",transition:"all .15s"}}>
                    <div style={{fontSize:10,fontWeight:700,color:has?"#1557A0":"#64748B",textTransform:"uppercase",letterSpacing:"0.4px",marginBottom:6,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}} title={lb}>{lb}</div>
                    <div style={{display:"flex",alignItems:"center",gap:4}}>
                      <span style={{fontSize:13,fontWeight:700,color:"#94A3B8"}}>₹</span>
                      <input type="number" step="0.01" min="0" value={f[k]} onChange={e=>set(k,e.target.value)} onFocus={focusOn} onBlur={focusOff(k)} placeholder="0.00"
                        style={{flex:1,minWidth:0,width:"100%",border:"none",borderBottom:"1.5px solid #E2E8F0",background:"transparent",fontSize:15,fontWeight:700,color:C.text,padding:"3px 2px",outline:"none",fontFamily:"inherit"}}/>
                      <span style={{fontSize:11,fontWeight:700,color:"#94A3B8"}}>Cr</span>
                    </div>
                    {err(k)}
                  </div>);})}
              </div>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:14,paddingTop:12,borderTop:"1px dashed #E2E8F0"}}>
                <span style={{fontSize:11,color:C.muted}}>Numbers only, up to 2 decimals.</span>
                <span style={{fontSize:13,fontWeight:800,color:"#1557A0"}}>Total: ₹ {fmtAmt(total)} Cr</span>
              </div>
            </div>
          </div>

          {/* 4. Attachment */}
          <div style={card}>
            {secHead(4,"Attachment","Optional — supporting file ho to",!!f.attachment)}
            <div style={body}>
              <label onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)}
                onDrop={e=>{e.preventDefault();setDrag(false);const fl=e.dataTransfer.files&&e.dataTransfer.files[0];if(fl)set("attachment",fl.name);}}
                style={{display:"flex",alignItems:"center",gap:12,border:"2px dashed "+(drag?"#1557A0":f.attachment?"#86EFAC":"#CBD5E1"),background:drag?"#EFF6FF":f.attachment?"#F0FDF4":"#F8FAFC",borderRadius:12,padding:"16px",cursor:"pointer",transition:"all .15s"}}>
                <span style={{width:40,height:40,borderRadius:"50%",background:f.attachment?"#DCFCE7":"#E0ECFB",display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="upload" s={18} c={f.attachment?"#16A34A":"#1557A0"}/></span>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:13,fontWeight:700,color:C.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{f.attachment||"Click to choose a file"}{!f.attachment&&<span style={{fontWeight:500,color:C.muted}}> or drag & drop</span>}</div>
                  <div style={{fontSize:11,color:C.muted,marginTop:2}}>Max ~10–15 MB recommended</div>
                </div>
                {f.attachment&&<button type="button" onClick={e=>{e.preventDefault();set("attachment",null);}} style={{...btn("outline"),padding:"5px 10px",fontSize:12}}>Remove</button>}
                <input type="file" style={{display:"none"}} onChange={e=>set("attachment",e.target.files[0]?e.target.files[0].name:null)}/>
              </label>
            </div>
          </div>

          {/* Actions */}
          <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",padding:isMob?"4px 0":"4px 2px"}}>
            <button type="button" style={{...btn("ghost"),padding:"10px 18px",fontSize:13,color:"#6B7280"}} onClick={cancel}>Cancel</button>
            <button type="button" style={{...btn("outline"),padding:"10px 18px",fontSize:13}} onClick={reset}>Reset</button>
            <div style={{flex:1}}/>
            {pct<100&&!isMob&&<span style={{fontSize:12,color:C.muted}}>{REQ.length+1-reqDone} required field{REQ.length+1-reqDone!==1?"s":""} baaki</span>}
            <button type="button" onClick={handleSubmit} disabled={busy}
              style={{...btn("primary"),padding:"11px 30px",fontSize:14,minWidth:isMob?"100%":180,justifyContent:"center",opacity:busy?0.7:1,boxShadow:pct===100?"0 4px 14px rgba(21,87,160,0.35)":"none"}}>
              {busy?"Submitting…":"Submit Proposal"}
            </button>
          </div>
        </div>

        {/* Live summary (desktop: right side sticky; mobile: neeche) */}
        <div>{Summary}</div>
      </div>
    </div>
  );
}
// Team Leader naam → uski team(s): "CA Mohd. Mustaqueem" → III, "CA Danesh Sahu" → I, II
function suggestTeams(tl){
  const words=String(tl||"").toLowerCase().replace(/[^a-z ]/g," ").split(/\s+/).filter(w=>w.length>=4&&!["mohd","sahu","chopda","pagaria"].includes(w));
  if(!words.length) return [];
  return ASSISTANTS.filter(a=>{const n=String(a).toLowerCase();return words.some(w=>n.includes(w));});
}
const LOAN_FIELDS=[["termLoan","Term Loan (TL)"],["cashCredit","Cash Credit (CC)"],["bankGuarantee","Bank Guarantee (BG)"],["letterOfCredit","Letter of Credit (LC)"],["overdraft","Overdraft (OD)"],["lap","Loan Against Property (LAP)"],["sublimitCC","Sublimit of CC (LC/BG/WCDL)"]];

// FORM 2
function Form2({jobCode,existingBanks,onSubmit,onCancel}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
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
            <div key={i} style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":"auto 1fr 1fr 1fr 1fr auto",gap:8,alignItems:"center",marginBottom:isMob?16:8,padding:isMob?"10px":"0",border:isMob?"1px solid #E5E7EB":undefined,borderRadius:isMob?8:undefined,background:isMob?"#FAFBFF":undefined}}>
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
                <input style={{...inpF,borderColor:(errors[i]&&errors[i].amount)?"#EF4444":"#D1D5DB",opacity:b.enabled?1:0.45}} type="number" step="0.01" value={b.amount} onChange={e=>setBank(i,"amount",e.target.value)} placeholder="Loan Amt (? Cr)" disabled={!b.enabled}/>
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
function StepTracker({stepDef,stepData,color,onChange,canEdit=true,currentUser,isAdmin=false,onSyncToSheet,onLogActivity,docCode,docMap,docStage,doerCtx}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const [exp,setExp]=useState(null);
  return(
    <div style={{padding:"20px"}}>
      {stepDef.map((step,idx)=>{
        const d=stepData[step.id]||{};
        const over=isOverdue(d.planned,d.status);
        const isExp=exp===step.id;
        return(
          <div key={step.id} style={{borderRadius:10,border:"1.5px solid "+(over?"#FCA5A5":isExp?color:C.border),marginBottom:10,overflow:"hidden",background:over?"#FFFBFB":"#fff",transition:"all 0.2s"}}>
            {(()=>{
              const isLocked=d.locked===true;
              const doneBy=d.doneBy||"";
              const lockedAt=d.lockedAt||"";
              const stepCanEdit=canEdit&&!isLocked;
              return(
                <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 18px",cursor:"pointer",background:isLocked?"linear-gradient(135deg,#F8FAFC,#F1F5F9)":isExp?"linear-gradient(135deg,"+color+"11,"+color+"06)":"transparent"}} onClick={()=>setExp(isExp?null:step.id)}>
                  {/* Step number circle */}
                  <div style={{width:32,height:32,borderRadius:"50%",background:isLocked?"#F1F5F9":d.status==="Completed"?"#DCFCE7":d.status==="N/A"?"#F3F4F6":over?"#FEE2E2":"#EFF6FF",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,border:isLocked?"2px solid #CBD5E1":d.status==="Completed"?"2px solid #86EFAC":"none",position:"relative"}}>
                    {isLocked
                      ?<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      :<span style={{fontWeight:800,fontSize:12,color:d.status==="Completed"?"#166534":d.status==="N/A"?"#6B7280":over?"#B91C1C":color}}>{step.id}</span>
                    }
                  </div>
                  <div style={{flex:1}}>
                    <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                      <span style={{fontWeight:700,fontSize:13,color:isLocked?C.muted:C.text}}>{step.name}</span>
                      {isLocked&&<span style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:10,fontWeight:700,color:"#64748B",background:"#F1F5F9",padding:"2px 7px",borderRadius:20,border:"1px solid #CBD5E1"}}>?? Locked</span>}
                    </div>
                    <div style={{display:"flex",gap:8,marginTop:4,flexWrap:"wrap",alignItems:"center"}}>
                      <Badge status={d.status||"Pending"}/>
                      {d.assignedTo&&<span style={{fontSize:11,color:C.muted}}>{d.assignedTo}</span>}
                      {doerCtx&&d.status!=="Completed"&&d.status!=="N/A"&&<DoerChip c={doerCtx.c} stage={doerCtx.stage} step={step} d={d} current canSet={false}/>}
                      {d.planned&&<span style={{fontSize:11,color:C.muted}}>Plan: {d.planned}</span>}
                      {d.actual&&<span style={{fontSize:11,color:C.success}}>Done: {d.actual}</span>}
                      <DaysBadge planned={d.planned} status={d.status||"Pending"}/>
                      {/* Done-by badge */}
                      {doneBy&&<span style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:10,fontWeight:700,color:"#166534",background:"#F0FDF4",padding:"2px 7px",borderRadius:20,border:"1px solid #86EFAC"}}>? {doneBy}</span>}
                      {lockedAt&&<span style={{fontSize:10,color:C.muted}}>{lockedAt}</span>}
                      {(step.subSteps||[]).length>0&&(()=>{const sd=d.subStepsDone||{};const tot=(step.subSteps||[]).length;const dc=Object.values(sd).filter(isSubStepOn).length;return(<span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:10,background:dc===tot?"#DCFCE7":"#F1F5F9",color:dc===tot?"#166534":C.muted,border:"1px solid "+(dc===tot?"#86EFAC":C.border)}}>{dc}/{tot} ?</span>);})()}
                    </div>
                  </div>
                  {/* Admin unlock button */}
                  {isLocked&&isAdmin&&(
                    <button style={{...btn("outline"),padding:"4px 10px",fontSize:11,borderColor:"#F59E0B",color:"#92650A",background:"#FFF8E7",flexShrink:0}}
                      onClick={e=>{e.stopPropagation();onChange(step.id,"locked",false);onChange(step.id,"doneBy","");onChange(step.id,"lockedAt","");}}>
                      🔓 Unlock
                    </button>
                  )}
                  {!isLocked&&<span style={{fontSize:13,color:C.muted}}>{isExp?"v":">"}</span>}
                </div>
              );
            })()}
            {isExp&&(()=>{
              const isLocked=d.locked===true;
              const stepCanEdit=canEdit&&!isLocked;
              return(
              <div style={{padding:"16px 20px",borderTop:"1px solid "+C.border,background:isLocked?"#F8FAFC":"#FAFBFF"}}>
                {/* Locked state banner */}
                {isLocked&&(
                  <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",background:"#F1F5F9",border:"1px solid #CBD5E1",borderRadius:9,marginBottom:14}}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    <div style={{flex:1}}>
                      <div style={{fontSize:12,fontWeight:700,color:"#374151"}}>Step Locked — {d.status==="N/A"?"Marked N/A by":"Completed by"} <span style={{color:"#166534"}}>{d.doneBy||"user"}</span>{d.lockedAt?<span style={{color:C.muted,fontWeight:500}}> on {d.lockedAt}</span>:""}</div>
                      <div style={{fontSize:11,color:C.muted,marginTop:1}}>This step is read-only. {isAdmin?"Click Unlock above to edit.":"Contact Admin to unlock for editing."}</div>
                    </div>
                    {onSyncToSheet&&<button onClick={()=>onSyncToSheet(step.id)} style={{...btn("outline"),padding:"5px 10px",fontSize:11,flexShrink:0}}>🔄 Sync to Sheet</button>}
                  </div>
                )}
                {!isLocked&&!canEdit&&<div style={{display:"flex",alignItems:"center",gap:6,padding:"8px 12px",background:"#F8FAFC",border:"1px solid #CBD5E1",borderRadius:8,marginBottom:12,fontSize:12,color:"#64748B"}}><Ic n="lock" s={13} c="#94A3B8"/> View Only — Contact Admin to edit this step</div>}
               <div style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":"1fr 1fr 1fr",gap:12,marginBottom:12,opacity:isLocked?0.65:1}}>
                  <div><label style={lbl}>Status</label><select style={{...sel,opacity:stepCanEdit?1:0.7}} disabled={!stepCanEdit} value={d.status||"Pending"} onChange={e=>{if(!stepCanEdit)return;const newStatus=e.target.value;onChange(step.id,"status",newStatus);if(isFinalSt(newStatus)){const uname=currentUser?.name||currentUser?.username||"User";onChange(step.id,"doneBy",uname);onChange(step.id,"lockedAt",todayStr());onChange(step.id,"locked",true);onLogActivity&&onLogActivity("FMS1",null,step.name,null,newStatus==="N/A"?"Step N/A":"Step Completed");}}}>{STATUS_LIST.map(s=><option key={s}>{s}</option>)}</select></div>
                  {/* Assigned To field hataya gaya — data (assignedTo) jaisa hai waisa rahega */}
                  <div>
                    <label style={lbl}>Planned Date {idx===0&&!d.planned?<span style={{fontSize:9,background:"#EFF6FF",color:"#1E40AF",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Response</span>:null}</label>
                    <input type="date" readOnly={!stepCanEdit} style={{...inp,borderColor:d.planned?"#86EFAC":inp.borderColor,opacity:stepCanEdit?1:0.7,cursor:stepCanEdit?"text":"default"}} value={d.planned||""} onChange={e=>stepCanEdit&&onChange(step.id,"planned",e.target.value)}/>
                  </div>
                  <div>
                    <label style={lbl}>Actual Date <span style={{fontSize:9,background:"#F0FDF4",color:"#166534",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Complete</span></label>
                    <input type="date" readOnly={!stepCanEdit} style={{...inp,borderColor:d.actual?"#86EFAC":inp.borderColor,opacity:stepCanEdit?1:0.7,cursor:stepCanEdit?"text":"default"}} value={d.actual||""} onChange={e=>stepCanEdit&&onChange(step.id,"actual",e.target.value)}/>
                  </div>
                </div>
                <div style={{opacity:isLocked?0.65:1}}><label style={lbl}>Remarks</label><input style={{...inp,opacity:stepCanEdit?1:0.7}} readOnly={!stepCanEdit} value={d.remarks||""} onChange={e=>stepCanEdit&&onChange(step.id,"remarks",e.target.value)} placeholder={stepCanEdit?"Add remarks...":"(Locked)"}/></div>
                {/* -- Query Record / Reply (Query step) -- */}
                {docStage&&isQueryStep(step)&&<QueryPanel code={docCode} bank="" bankOptions={[]} canUpload={canEdit}/>}
                {/* -- Document upload (Report Upload Form ka doc type is step se juda ho to) -- */}
                {docMap&&docStage&&docMap[docStage+":"+step.id]&&<DocUploadBtn code={docCode} header={docMap[docStage+":"+step.id]} bankLabel="" canUpload={canEdit} uploader={currentUser?.name||currentUser?.username||""}/>}
                {/* Sub-steps checklist — interactive, tracks kis user ne kab check kiya */}
                {(step.subSteps||[]).length>0&&(()=>{
                  const done=d.subStepsDone||{};
                  const total=(step.subSteps||[]).length;
                  const doneCount=Object.values(done).filter(isSubStepOn).length;
                  const allDone=doneCount===total;
                  return(
                    <div style={{marginTop:12,padding:"12px 14px",background:"#F8FAFC",borderRadius:8,border:"1px solid "+(allDone?"#86EFAC":C.border)}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
                        <div style={{fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px"}}>Sub-steps Checklist</div>
                        <span style={{fontSize:11,fontWeight:700,color:allDone?"#166534":C.muted,background:allDone?"#DCFCE7":"#F1F5F9",padding:"2px 8px",borderRadius:10}}>{doneCount}/{total} done</span>
                      </div>
                      {(step.subSteps||[]).map((ss)=>{
                        const entry=done[ss.id];
                        const isChecked=isSubStepOn(entry);
                        const subBy=(entry&&entry!==true&&entry.by)||"";
                        const subAt=(entry&&entry!==true&&entry.at)||"";
                        return(
                          <div key={ss.id} onClick={()=>{
                            if(!canEdit||d.locked||stepSubsClosed(d)) return;
                            let newDone;
                            if(isChecked){
                              // Tick hua sub-step LOCKED — sirf Admin untick kar sakta hai (confirm ke saath)
                              if(!isAdmin) return;
                              if(!window.confirm('"'+ss.name+'" sub-step locked hai.\nAdmin ke roop me untick karein?')) return;
                              newDone={...done,[ss.id]:false};
                            }else{
                              const uname=currentUser?.name||currentUser?.username||"User";
                              const ts=new Date().toLocaleString("en-IN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
                              newDone={...done,[ss.id]:{done:true,by:uname,at:ts,locked:true}};
                            }
                            onChange(step.id,"subStepsDone",newDone);
                            onLogActivity&&onLogActivity("FMS1",null,step.name,ss.name,isChecked?"Sub-step Unchecked":"Sub-step Checked");
                          }} style={{display:"flex",alignItems:"center",gap:10,marginBottom:7,cursor:(canEdit&&!stepSubsClosed(d)&&(!isChecked||isAdmin))?"pointer":"default",padding:"6px 8px",borderRadius:6,background:isChecked?"#F0FDF4":stepSubsClosed(d)?"#F8FAFC":"#fff",border:"1px solid "+(isChecked?"#86EFAC":"#E5E7EB"),transition:"all 0.15s"}}>
                            <div title={stepSubsClosed(d)&&!isChecked?"Step complete — ye sub-step band hai":undefined} style={{width:16,height:16,borderRadius:4,border:(stepSubsClosed(d)&&!isChecked)?"2px dashed #CBD5E1":"2px solid "+(isChecked?"#22C55E":C.border),background:isChecked?"#22C55E":(stepSubsClosed(d)?"#F1F5F9":"#fff"),display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s",fontSize:11,fontWeight:800,color:"#94A3B8",lineHeight:1}}>
                              {stepSubsClosed(d)&&!isChecked&&"–"}
                              {isChecked&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            <span style={{flex:1,fontSize:12,color:isChecked?"#166534":(stepSubsClosed(d)?"#94A3B8":C.text),textDecoration:isChecked?"line-through":"none",fontWeight:isChecked?600:400,transition:"all 0.15s"}}>{ss.name}{stepSubsClosed(d)&&!isChecked&&<span style={{fontSize:10,fontWeight:600,color:"#94A3B8",marginLeft:6}}>(not ticked · step complete)</span>}</span>
                            {isChecked&&<span title={isAdmin?"Locked — Admin click karke untick kar sakta hai":"Locked — tick hone ke baad badla nahi ja sakta"} style={{fontSize:11,flexShrink:0}}>🔒</span>}
                            {doerCtx&&<DoerChip c={doerCtx.c} stage={doerCtx.stage} stepId={step.id} subId={ss.id} canSet={doerCtx.canSet} onSet={doerCtx.onSet}/>}
                            {isChecked&&subBy&&(
                              <span style={{fontSize:10,fontWeight:600,color:"#166534",background:"#DCFCE7",padding:"2px 8px",borderRadius:20,whiteSpace:"nowrap",flexShrink:0}}>
                                {subBy}{subAt?" · "+subAt:""}
                              </span>
                            )}
                          </div>
                        );
                      })}
                      {allDone&&d.status!=="Completed"&&canEdit&&(
                        <div style={{marginTop:8,padding:"6px 10px",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:6,fontSize:11,color:"#92650A",display:"flex",alignItems:"center",gap:6}}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                          All sub-steps done! Mark as <strong style={{cursor:"pointer",textDecoration:"underline"}} onClick={()=>{const uname=currentUser?.name||currentUser?.username||"User";onChange(step.id,"status","Completed");onChange(step.id,"doneBy",uname);onChange(step.id,"lockedAt",todayStr());onChange(step.id,"locked",true);onLogActivity&&onLogActivity("FMS1",null,step.name,null,"Step Completed");}}>Completed ? (auto-lock)</strong>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );})()}
          </div>
        );
      })}
    </div>
  );
}

// BANK-WISE FMS2 STEP TRACKER (new — per bank)
function BankWiseFms2Tracker({banks,bankFms2,onChange,canEdit=true,fms2Steps:f2s,currentUser,isAdmin=false,onSyncToSheet,onLogActivity,hideBankBar:hideBar=false,docCode,docMap,doerCtx,bankDrops}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const fms2Steps=f2s||getFms2Steps();
  const [selBank,setSelBank]=useState(0);
  const [exp,setExp]=useState(null);
  const bankData=bankFms2[selBank]||initSteps(fms2Steps);
  const bankPct=banks.map((_,i)=>calcPct(bankFms2[i]||initSteps(fms2Steps),fms2Steps));

  return(
    <div style={{padding:"20px"}}>
      {/* Bank selector tabs — hideBar ho to sirf chhupta hai, steps pehle bank (selBank) par hi kaam karte hain */}
      {!hideBar&&<div style={{display:"flex",gap:8,marginBottom:20,flexWrap:"wrap"}}>
        {banks.map((b,i)=>{const _dr=bankDrops&&bankDrops[i];const _d=!!(_dr&&_dr.dropped);return(
          <button key={i} title={_d?"Bank Drop: "+_dr.why:undefined} onClick={()=>{setSelBank(i);setExp(null);}} style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"10px 16px",borderRadius:10,border:"2px solid "+(selBank===i?(_d?"#EF4444":C.accent):(_d?"#FCA5A5":C.border)),background:selBank===i?(_d?"#FEF2F2":"#EFF6FF"):(_d?"#FFF7F7":"#fff"),cursor:"pointer",fontFamily:"inherit",minWidth:130,transition:"all 0.15s",position:"relative"}}>
            {_d&&<span style={{position:"absolute",top:-8,right:-6}}><DropTag info={_dr} small/></span>}
            <span style={{fontWeight:800,fontSize:12,color:_d?"#B91C1C":(selBank===i?C.accent:C.text),textDecoration:_d?"line-through":"none"}}>{b.bank}</span>
            <span style={{fontSize:10,color:C.muted,marginTop:2}}>{b.branch}</span>
            <div style={{marginTop:6,display:"flex",alignItems:"center",gap:6}}>
              <div style={{width:50,height:5,background:"#E5E7EB",borderRadius:3,overflow:"hidden"}}><div style={{width:bankPct[i]+"%",height:"100%",background:bankPct[i]>=75?"#22C55E":bankPct[i]>=40?"#3B82F6":"#F59E0B",borderRadius:3}}/></div>
              <span style={{fontSize:10,fontWeight:700,color:bankPct[i]>=75?"#166534":bankPct[i]>=40?C.accent:C.warning}}>{bankPct[i]}%</span>
            </div>
          </button>
        );})}
      </div>}

      {/* Selected bank header */}
      {!hideBar&&<div style={{background:"linear-gradient(135deg,#EFF6FF,#DBEAFE)",border:"1px solid #BFDBFE",borderRadius:10,padding:"12px 16px",marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div>
          <div style={{fontWeight:800,fontSize:14,color:C.primary,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}><Ic n="bank" s={14} c={C.primary}/> {banks[selBank].bank} <DropTag info={bankDrops&&bankDrops[selBank]}/></div>
          <div style={{fontSize:12,color:C.muted,marginTop:2}}>Branch: {banks[selBank].branch} | RM: {banks[selBank].rm} | Rs.{banks[selBank].amount} Cr</div>
        </div>
        <div style={{textAlign:"right"}}>
          <div style={{fontSize:20,fontWeight:900,color:bankPct[selBank]>=75?"#166534":bankPct[selBank]>=40?C.accent:C.warning}}>{bankPct[selBank]}%</div>
          <div style={{fontSize:10,color:C.muted}}>{fmsL("FMS2 Complete")}</div>
        </div>
      </div>}

      {/* Steps for selected bank */}
      {fms2Steps.map((step)=>{
        const d=bankData[step.id]||{};
        const over=isOverdue(d.planned,d.status);
        const isExp=exp===step.id;
        return(
          <div key={step.id} style={{borderRadius:10,border:"1.5px solid "+(d.locked?"#CBD5E1":over?"#FCA5A5":isExp?C.accent:C.border),marginBottom:10,overflow:"hidden",background:d.locked?"#F8FAFC":over?"#FFFBFB":"#fff",transition:"all 0.2s"}}>
            <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 18px",cursor:"pointer",background:d.locked?"linear-gradient(135deg,#F8FAFC,#F1F5F9)":isExp?"linear-gradient(135deg,"+C.accent+"11,"+C.accent+"06)":"transparent"}} onClick={()=>setExp(isExp?null:step.id)}>
              {/* Step circle — lock icon when locked */}
              <div style={{width:32,height:32,borderRadius:"50%",background:d.locked?"#F1F5F9":d.status==="Completed"?"#DCFCE7":d.status==="N/A"?"#F3F4F6":over?"#FEE2E2":"#EFF6FF",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,border:d.locked?"2px solid #CBD5E1":d.status==="Completed"?"2px solid #86EFAC":"none"}}>
                {d.locked
                  ?<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  :<span style={{fontWeight:800,fontSize:12,color:d.status==="Completed"?"#166534":d.status==="N/A"?"#6B7280":over?"#B91C1C":C.accent}}>{step.id}</span>
                }
              </div>
              <div style={{flex:1}}>
                <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
                  <span style={{fontWeight:700,fontSize:13,color:d.locked?C.muted:C.text}}>{step.name}</span>
                  {d.locked&&<span style={{fontSize:10,fontWeight:700,color:"#64748B",background:"#F1F5F9",padding:"2px 7px",borderRadius:20,border:"1px solid #CBD5E1"}}>?? Locked</span>}
                </div>
                <div style={{display:"flex",gap:8,marginTop:4,flexWrap:"wrap",alignItems:"center"}}>
                  <Badge status={d.status||"Pending"}/>
                  {d.assignedTo&&<span style={{fontSize:11,color:C.muted}}>{d.assignedTo}</span>}
                  {doerCtx&&d.status!=="Completed"&&d.status!=="N/A"&&<DoerChip c={doerCtx.c} stage="f2" step={step} d={d} current canSet={false}/>}
                  {d.planned&&<span style={{fontSize:11,color:C.muted}}>Plan: {d.planned}</span>}
                  {d.actual&&<span style={{fontSize:11,color:C.success}}>Done: {d.actual}</span>}
                  <DaysBadge planned={d.planned} status={d.status||"Pending"}/>
                  {d.doneBy&&<span style={{fontSize:10,fontWeight:700,color:"#166534",background:"#F0FDF4",padding:"2px 7px",borderRadius:20,border:"1px solid #86EFAC"}}>? {d.doneBy}</span>}
                  {d.lockedAt&&<span style={{fontSize:10,color:C.muted}}>{d.lockedAt}</span>}
                  {(step.subSteps||[]).length>0&&(()=>{const sd=d.subStepsDone||{};const tot=(step.subSteps||[]).length;const dc=Object.values(sd).filter(isSubStepOn).length;return(<span style={{fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:10,background:dc===tot?"#DCFCE7":"#F1F5F9",color:dc===tot?"#166534":C.muted,border:"1px solid "+(dc===tot?"#86EFAC":C.border)}}>{dc}/{tot} ?</span>);})()}
                </div>
              </div>
              {/* Admin unlock */}
              {d.locked&&isAdmin&&(
                <button style={{...btn("outline"),padding:"4px 10px",fontSize:11,borderColor:"#F59E0B",color:"#92650A",background:"#FFF8E7",flexShrink:0}}
                  onClick={e=>{e.stopPropagation();onChange(selBank,step.id,"locked",false);onChange(selBank,step.id,"doneBy","");onChange(selBank,step.id,"lockedAt","");}}>
                  🔓 Unlock
                </button>
              )}
              {!d.locked&&<span style={{fontSize:13,color:C.muted}}>{isExp?"v":">"}</span>}
            </div>
            {isExp&&(()=>{
              const isLocked=d.locked===true;
              const stepCanEdit=canEdit&&!isLocked;
              const doLock=()=>{const un=currentUser?.name||currentUser?.username||"User";onChange(selBank,step.id,"doneBy",un);onChange(selBank,step.id,"lockedAt",todayStr());onChange(selBank,step.id,"locked",true);};
              return(
              <div style={{padding:"16px 20px",borderTop:"1px solid "+C.border,background:isLocked?"#F8FAFC":"#FAFBFF"}}>
                {/* -- Lock banner -- */}
                {isLocked&&(
                  <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",background:"#F1F5F9",border:"1px solid #CBD5E1",borderRadius:9,marginBottom:14}}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    <div style={{flex:1}}>
                      <div style={{fontSize:12,fontWeight:700,color:"#374151"}}>Step Locked — {d.status==="N/A"?"Marked N/A by":"Completed by"} <span style={{color:"#166534"}}>{d.doneBy||"user"}</span>{d.lockedAt?<span style={{color:C.muted,fontWeight:500}}> on {d.lockedAt}</span>:""}</div>
                      <div style={{fontSize:11,color:C.muted,marginTop:1}}>{isAdmin?"Click Unlock above to re-edit.":"Contact Admin to unlock for editing."}</div>
                    </div>
                    {onSyncToSheet&&<button onClick={()=>onSyncToSheet(selBank,step.id)} style={{...btn("outline"),padding:"5px 10px",fontSize:11,flexShrink:0}}>🔄 Sync to Sheet</button>}
                  </div>
                )}
                {!isLocked&&!canEdit&&<div style={{display:"flex",alignItems:"center",gap:6,padding:"8px 12px",background:"#F8FAFC",border:"1px solid #CBD5E1",borderRadius:8,marginBottom:12,fontSize:12,color:"#64748B"}}><Ic n="lock" s={13} c="#94A3B8"/> View Only — Contact Admin to edit this step</div>}
                <div style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":"1fr 1fr 1fr",gap:12,marginBottom:12,opacity:isLocked?0.65:1}}>
                  <div><label style={lbl}>Status</label>
                    <select style={{...sel,opacity:stepCanEdit?1:0.7}} disabled={!stepCanEdit}
                      value={d.status||"Pending"}
                      onChange={e=>{if(!stepCanEdit)return;const nv=e.target.value;onChange(selBank,step.id,"status",nv);if(isFinalSt(nv)){onChange(selBank,step.id,"actual",todayStr());doLock();const bl=(banks[selBank]?.bank||"")+(banks[selBank]?.branch?(" – "+banks[selBank].branch):"");onLogActivity&&onLogActivity("FMS2",bl,step.name,null,nv==="N/A"?"Step N/A":"Step Completed");}}}>
                      {STATUS_LIST_FMS2.map(s=><option key={s}>{s}</option>)}
                    </select>
                  </div>
                  {/* Assigned To field hataya gaya — data (assignedTo) jaisa hai waisa rahega */}
                  <div>
                    <label style={lbl}>Planned Date {step.id===9&&!d.planned?<span style={{fontSize:9,background:"#EFF6FF",color:"#1E40AF",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Response</span>:null}</label>
                    <input type="date" readOnly={!stepCanEdit} style={{...inp,borderColor:d.planned?"#86EFAC":inp.borderColor,opacity:stepCanEdit?1:0.7,cursor:stepCanEdit?"text":"default"}} value={d.planned||""} onChange={e=>stepCanEdit&&onChange(selBank,step.id,"planned",e.target.value)}/>
                  </div>
                  <div>
                    <label style={lbl}>Actual Date <span style={{fontSize:9,background:"#F0FDF4",color:"#166534",padding:"1px 5px",borderRadius:4,marginLeft:3}}>Auto on Complete</span></label>
                    <input type="date" readOnly={!stepCanEdit} style={{...inp,borderColor:d.actual?"#86EFAC":inp.borderColor,opacity:stepCanEdit?1:0.7,cursor:stepCanEdit?"text":"default"}} value={d.actual||""} onChange={e=>stepCanEdit&&onChange(selBank,step.id,"actual",e.target.value)}/>
                  </div>
                </div>
                <div style={{opacity:isLocked?0.65:1}}><label style={lbl}>Remarks</label><input style={{...inp,opacity:stepCanEdit?1:0.7}} readOnly={!stepCanEdit} value={d.remarks||""} onChange={e=>stepCanEdit&&onChange(selBank,step.id,"remarks",e.target.value)} placeholder={stepCanEdit?"Add remarks...":"(Locked)"}/></div>
                {/* -- Query Record / Reply (Query step) -- */}
                {isQueryStep(step)&&<QueryPanel code={docCode} bank={(banks[selBank]&&banks[selBank].bank)||""} bankOptions={banks.map(b=>b&&b.bank).filter(Boolean)} canUpload={canEdit}/>}
                {/* -- Document upload (bank-wise) -- */}
                {docMap&&docMap["f2:"+step.id]&&<DocUploadBtn code={docCode} header={docMap["f2:"+step.id]} bankLabel={((banks[selBank]&&banks[selBank].bank)||"")+((banks[selBank]&&banks[selBank].branch)?(" – "+banks[selBank].branch):"")} canUpload={canEdit} uploader={currentUser?.name||currentUser?.username||""}/>}
                {/* -- Sub-steps checklist -- */}
                {(step.subSteps||[]).length>0&&(()=>{
                  const done=d.subStepsDone||{};
                  const total=(step.subSteps||[]).length;
                  const doneCount=Object.values(done).filter(isSubStepOn).length;
                  const allDone=doneCount===total;
                  return(
                    <div style={{marginTop:12,padding:"12px 14px",background:"#F8FAFC",borderRadius:8,border:"1px solid "+(allDone?"#86EFAC":C.border),opacity:isLocked?0.65:1}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
                        <div style={{fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px"}}>Sub-steps Checklist</div>
                        <span style={{fontSize:11,fontWeight:700,color:allDone?"#166534":C.muted,background:allDone?"#DCFCE7":"#F1F5F9",padding:"2px 8px",borderRadius:10}}>{doneCount}/{total} done</span>
                      </div>
                      {(step.subSteps||[]).map((ss)=>{
                        const entry=done[ss.id];
                        const isChecked=isSubStepOn(entry);
                        const subBy=(entry&&entry!==true&&entry.by)||"";
                        const subAt=(entry&&entry!==true&&entry.at)||"";
                        return(
                          <div key={ss.id} onClick={()=>{
                            if(!canEdit||isLocked||stepSubsClosed(d)) return;
                            let newDone;
                            if(isChecked){
                              // Tick hua sub-step LOCKED — sirf Admin untick kar sakta hai (confirm ke saath)
                              if(!isAdmin) return;
                              if(!window.confirm('"'+ss.name+'" sub-step locked hai.\nAdmin ke roop me untick karein?')) return;
                              newDone={...done,[ss.id]:false};
                            }else{
                              const uname=currentUser?.name||currentUser?.username||"User";
                              const ts=new Date().toLocaleString("en-IN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
                              newDone={...done,[ss.id]:{done:true,by:uname,at:ts,locked:true}};
                            }
                            onChange(selBank,step.id,"subStepsDone",newDone);
                            const bl=(banks[selBank]?.bank||"")+(banks[selBank]?.branch?(" – "+banks[selBank].branch):"");
                            onLogActivity&&onLogActivity("FMS2",bl,step.name,ss.name,isChecked?"Sub-step Unchecked":"Sub-step Checked");
                          }} style={{display:"flex",alignItems:"center",gap:10,marginBottom:7,cursor:(canEdit&&!isLocked&&!stepSubsClosed(d)&&(!isChecked||isAdmin))?"pointer":"default",padding:"6px 8px",borderRadius:6,background:isChecked?"#F0FDF4":"#fff",border:"1px solid "+(isChecked?"#86EFAC":"#E5E7EB"),transition:"all 0.15s"}}>
                            <div title={stepSubsClosed(d)&&!isChecked?"Step complete — ye sub-step band hai":undefined} style={{width:16,height:16,borderRadius:4,border:(stepSubsClosed(d)&&!isChecked)?"2px dashed #CBD5E1":"2px solid "+(isChecked?"#22C55E":C.border),background:isChecked?"#22C55E":(stepSubsClosed(d)?"#F1F5F9":"#fff"),display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s",fontSize:11,fontWeight:800,color:"#94A3B8",lineHeight:1}}>
                              {stepSubsClosed(d)&&!isChecked&&"–"}
                              {isChecked&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            <span style={{flex:1,fontSize:12,color:isChecked?"#166534":(stepSubsClosed(d)?"#94A3B8":C.text),textDecoration:isChecked?"line-through":"none",fontWeight:isChecked?600:400,transition:"all 0.15s"}}>{ss.name}{stepSubsClosed(d)&&!isChecked&&<span style={{fontSize:10,fontWeight:600,color:"#94A3B8",marginLeft:6}}>(not ticked · step complete)</span>}</span>
                            {isChecked&&<span title={isAdmin?"Locked — Admin click karke untick kar sakta hai":"Locked — tick hone ke baad badla nahi ja sakta"} style={{fontSize:11,flexShrink:0}}>🔒</span>}
                            {doerCtx&&<DoerChip c={doerCtx.c} stage="f2" stepId={step.id} subId={ss.id} canSet={doerCtx.canSet} onSet={doerCtx.onSet}/>}
                            {isChecked&&subBy&&(
                              <span style={{fontSize:10,fontWeight:600,color:"#166534",background:"#DCFCE7",padding:"2px 8px",borderRadius:20,whiteSpace:"nowrap",flexShrink:0}}>
                                {subBy}{subAt?" · "+subAt:""}
                              </span>
                            )}
                          </div>
                        );
                      })}
                      {allDone&&d.status!=="Completed"&&stepCanEdit&&(
                        <div style={{marginTop:8,padding:"6px 10px",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:6,fontSize:11,color:"#92650A",display:"flex",alignItems:"center",gap:6}}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                          All sub-steps done! Mark as <strong style={{cursor:"pointer",textDecoration:"underline"}} onClick={()=>{onChange(selBank,step.id,"status","Completed");onChange(selBank,step.id,"actual",todayStr());doLock();const bl=(banks[selBank]?.bank||"")+(banks[selBank]?.branch?(" – "+banks[selBank].branch):"");onLogActivity&&onLogActivity("FMS2",bl,step.name,null,"Step Completed");}}>Completed ? (auto-lock)</strong>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
              );
            })()}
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


  const CS={done:{bg:"#DCFCE7",tc:"#166534",fw:700},na:{bg:"#F1F5F9",tc:"#64748B",fw:700},inprog:{bg:"#FEF9C3",tc:"#92650A",fw:700},pending:{bg:"#EFF6FF",tc:"#1D4ED8",fw:500},overdue:{bg:"#FEE2E2",tc:"#B91C1C",fw:700},empty:{bg:"#FAFAFA",tc:"#D1D5DB",fw:400}};

  const getCell=(stepData,sid)=>{
    const d=(stepData&&stepData[sid])||{};
    const st=d.status||"Pending";
    if(st==="Completed") return {v:d.actual||"Done",type:"done"};
    if(st==="N/A") return {v:"NA",type:"na"};
    if(st==="In Progress") return {v:"Prog.",type:"inprog"};
    if(SHOW_OVERDUE&&d.planned){const diff=daysDiff(d.planned);if(diff!==null&&diff>0)return {v:d.planned,type:"overdue"};}
    if(SHOW_PLANNED_IN_DASH&&d.planned) return {v:d.planned,type:"pending"};
    return {v:"—",type:"empty"};
  };

  const tdS={padding:"7px 5px",textAlign:"center",fontSize:9,border:"1px solid #E5E7EB"};
  const thS={padding:"6px 4px",textAlign:"center",fontSize:9,fontWeight:800,border:"1px solid #E5E7EB",whiteSpace:"nowrap"};

  // Bank ka status — Reports / Project Status jaisa: pehle bank ka apna status, na ho to project ka status
  const psc=getProjectStatusCfg();
  const psLabels={...DEFAULT_PROJECT_STATUS_CFG.labels,...(psc.labels||{})};
  const psColors={...DEFAULT_PROJECT_STATUS_CFG.colors,...(psc.colors||{})};
  const projSt=getProjStatusArr(psc,data.id);
  // Reports jaisa rule: kisi bhi bank ka status set ho to bina-status wale bank ko project ka status NAHI milta
  // (wo "Status not set" me dikhta hai). Kisi bank ka status set na ho tab hi project ka status sab banks pe.
  const anyBankSt=fms2Active&&banks.some((_,bi)=>getBankStatusArr(psc,data.id,bi).length>0);
  const bankSt=(bi)=>{const a=getBankStatusArr(psc,data.id,bi);return a.length?a:(anyBankSt?[]:projSt);};
  const rows=fms2Active?banks.map((bank,bi)=>({bank,bi,st:bankSt(bi)})):[{bank:null,bi:-1,st:projSt}];
  const SECTIONS=["running","postSanction","completed","withdraw"];
  const others=rows.filter(r=>!SECTIONS.some(k=>r.st.includes(k)));

  // Step short names — Reports (Dashboard Builder → All Projects Dashboard) ke step labels se;
  // label set na ho to step ke naam se built-in short name
  const _rc=getReportsCfg()||{};
  const f1Lbl={...((_rc.sec2||{}).stepLabels||{}),...((_rc.sec6||{}).fms1StepLabels||{})};
  const f2Lbl={...((_rc.sec3||{}).stepLabels||{}),...((_rc.sec6||{}).fms2StepLabels||{})};
  const AUTO_SHORT=[
    [/primary\s*doc/i,"Primary Doc"],[/secondary/i,"Secondary Doc"],
    [/further.*-\s*1\b/i,"Further Doc-1"],[/further.*-\s*2\b/i,"Further Doc-2"],[/further.*-\s*3\b/i,"Further Doc-3"],[/further.*-\s*4\b/i,"Further Doc-4"],
    [/preparation of set|set\s*\(soft/i,"Set Prep."],[/project report/i,"Project Report"],
    [/board note|process note|loan application/i,"Board Note"],[/legal/i,"Legal Search"],[/valuation/i,"Valuation"],
    [/\btev\b/i,"TEV"],[/\bddr\b/i,"DDR"],[/^\s*query/i,"Query"],[/documentation/i,"Documentation"],[/sanction letter|obtain sanction/i,"Sanction"],
    [/pre[\s-]*disb|\bpdc\b/i,"PDC"],[/disbursement|\bdisb/i,"Full Disb."],
  ];
  const shortName=(st,lbl)=>{const c=(lbl[st.id]||"").trim();if(c)return c;const n=st.name||"";const m=AUTO_SHORT.find(([re])=>re.test(n));if(m)return m[1];return n.length>18?n.slice(0,16)+"…":n;};
  // Post Sanction dashboard me sirf Documentation, PDC, Full Disb. steps
  const POST_RE=/documentation|pre[\s-]*disb|\bpdc\b|disbursement|\bdisb/i;
  const postSteps=fms2Steps.filter(st=>POST_RE.test(st.name||"")||POST_RE.test(f2Lbl[st.id]||""));
  const firstWithData=SECTIONS.find(k=>rows.some(r=>r.st.includes(k)))||"running";
  const [secTab,setSecTab]=useState(firstWithData);

  const cellTxt=(cv)=>cv.type==="done"?"✓":cv.type==="na"?"NA":cv.v==="—"?"—":cv.v.slice(-5);
  const stepTh=(s,bg,tc,sub,lbl,full)=>(<th key={s.id} title={s.name} style={{...thS,background:bg,color:tc,minWidth:full?130:72,maxWidth:full?190:96,whiteSpace:"normal",wordBreak:"normal",overflowWrap:"normal",lineHeight:1.25,verticalAlign:"top",fontWeight:700}}>{full?s.name:shortName(s,lbl)}<div style={{fontSize:8,fontWeight:400,color:sub,marginTop:2}}>S{s.id}</div></th>);

  const renderTable=(list)=>(
      <table style={{borderCollapse:"collapse",fontSize:11,minWidth:900}}>
        <thead>
          <tr>
            <th colSpan={2} style={{...thS,background:"#0D2137",color:"#fff",textAlign:"left",padding:"8px 10px"}}>Details</th>
            <th colSpan={fms1Steps.length+1} style={{...thS,background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff"}}>{fmsL("FMS1")}</th>
            <th colSpan={fms2Steps.length+1} style={{...thS,background:"linear-gradient(135deg,#1557A0,#2196F3)",color:"#fff"}}>{fmsL("FMS2 — Bank Wise")}</th>
          </tr>
          <tr style={{background:"#F8FAFC"}}>
            <th style={{...thS,background:"#F1F5F9",minWidth:110,textAlign:"left",padding:"6px 8px",verticalAlign:"top"}}>Bank</th>
            <th style={{...thS,background:"#F1F5F9",minWidth:60,verticalAlign:"top"}}>Amt(Cr)</th>
            {fms1Steps.map(s=>stepTh(s,"#FFFBEB","#92650A","#B45309",f1Lbl))}
            <th style={{...thS,background:"#FEF3C7",color:"#92650A",minWidth:46,verticalAlign:"top"}}>{fmsL("FMS1%")}</th>
            {fms2Steps.map(s=>stepTh(s,"#EFF6FF","#1E40AF","#3B82F6",f2Lbl))}
            <th style={{...thS,background:"#DBEAFE",color:"#1E40AF",minWidth:46,verticalAlign:"top"}}>{fmsL("FMS2%")}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r,ri)=>{
            const p1=calcPct(data.fms1,fms1Steps);
            if(r.bi<0) return(
              <tr key="nobank">
                <td style={{...tdS,textAlign:"left",padding:"7px 8px"}}>—</td>
                <td style={tdS}>—</td>
                {fms1Steps.map(s=>{const cv=getCell(data.fms1,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cellTxt(cv)}</td>);})}
                <td style={{...tdS,background:"#FEF3C7",fontWeight:800,color:C.warning}}>{p1}%</td>
                {fms2Steps.map(s=><td key={s.id} style={{...tdS,background:"#F8FAFC",color:"#CBD5E1"}}>🔒</td>)}
                <td style={{...tdS,background:"#F8FAFC",color:"#CBD5E1",fontSize:10}}>N/A</td>
              </tr>
            );
            const bd=(data.bankFms2&&data.bankFms2[r.bi])||initSteps(fms2Steps);
            const bp=calcPct(bd,fms2Steps);
            const _dr=bankDropInfo(data,r.bi);const _d=_dr.dropped;
            return(
              <tr key={r.bi} title={_d?"Bank Drop: "+_dr.why:undefined} style={{background:_d?"#FFF5F5":(ri%2===0?"#fff":"#FAFBFE")}}>
                <td style={{...tdS,textAlign:"left",padding:"7px 8px",fontWeight:700,fontSize:11,color:_d?"#B91C1C":C.text,borderRight:"1px solid "+C.border,borderLeft:_d?"3px solid #EF4444":undefined}}><div style={{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}><span style={{textDecoration:_d?"line-through":"none"}}>{r.bank.bank}</span><DropTag info={_dr} small/></div><div style={{fontSize:9,color:C.muted,fontWeight:400}}>{r.bank.branch}</div></td>
                <td style={{...tdS,fontWeight:700,color:"#7C3AED",fontSize:10}}>Rs.{r.bank.amount}</td>
                {fms1Steps.map(s=>{const cv=getCell(data.fms1,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cellTxt(cv)}</td>);})}
                <td style={{...tdS,background:"#FEF3C7",fontWeight:800,color:p1>=75?"#166534":p1>=40?"#92650A":"#B91C1C",fontSize:11}}>{p1}%</td>
                {fms2Steps.map(s=>{const cv=getCell(bd,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cellTxt(cv)}</td>);})}
                <td style={{...tdS,background:"#DBEAFE",fontWeight:800,color:bp>=75?"#166534":bp>=40?"#1D4ED8":"#B91C1C",fontSize:11}}>{bp}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
  );

  // Post Sanction: sirf Documentation, PDC, Full Disb. columns
  const renderPostTable=(list)=>(
      <table style={{borderCollapse:"collapse",fontSize:11,minWidth:420}}>
        <thead>
          <tr>
            <th colSpan={2} style={{...thS,background:"#0D2137",color:"#fff",textAlign:"left",padding:"8px 10px"}}>Details</th>
            <th colSpan={postSteps.length+1} style={{...thS,background:"linear-gradient(135deg,#5B21B6,#7C3AED)",color:"#fff"}}>Post Sanction</th>
          </tr>
          <tr style={{background:"#F8FAFC"}}>
            <th style={{...thS,background:"#F1F5F9",minWidth:110,textAlign:"left",padding:"6px 8px",verticalAlign:"top"}}>Bank</th>
            <th style={{...thS,background:"#F1F5F9",minWidth:60,verticalAlign:"top"}}>Amt(Cr)</th>
            {postSteps.map(s=>stepTh(s,"#F5F3FF","#5B21B6","#7C3AED",f2Lbl,true))}
            <th style={{...thS,background:"#EDE9FE",color:"#5B21B6",minWidth:46,verticalAlign:"top"}}>Status %</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r,ri)=>{
            if(r.bi<0) return(
              <tr key="nobank">
                <td style={{...tdS,textAlign:"left",padding:"7px 8px"}}>—</td>
                <td style={tdS}>—</td>
                {postSteps.map(s=><td key={s.id} style={{...tdS,background:"#F8FAFC",color:"#CBD5E1"}}>🔒</td>)}
                <td style={{...tdS,background:"#F8FAFC",color:"#CBD5E1",fontSize:10}}>N/A</td>
              </tr>
            );
            const bd=(data.bankFms2&&data.bankFms2[r.bi])||initSteps(fms2Steps);
            const pp=calcPct(bd,postSteps);
            const _dr=bankDropInfo(data,r.bi);const _d=_dr.dropped;
            return(
              <tr key={r.bi} title={_d?"Bank Drop: "+_dr.why:undefined} style={{background:_d?"#FFF5F5":(ri%2===0?"#fff":"#FAFBFE")}}>
                <td style={{...tdS,textAlign:"left",padding:"7px 8px",fontWeight:700,fontSize:11,color:_d?"#B91C1C":C.text,borderRight:"1px solid "+C.border,borderLeft:_d?"3px solid #EF4444":undefined}}><div style={{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}><span style={{textDecoration:_d?"line-through":"none"}}>{r.bank.bank}</span><DropTag info={_dr} small/></div><div style={{fontSize:9,color:C.muted,fontWeight:400}}>{r.bank.branch}</div></td>
                <td style={{...tdS,fontWeight:700,color:"#7C3AED",fontSize:10}}>Rs.{r.bank.amount}</td>
                {postSteps.map(s=>{const cv=getCell(bd,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cellTxt(cv)}</td>);})}
                <td style={{...tdS,background:"#EDE9FE",fontWeight:800,color:pp>=75?"#166534":pp>=40?"#5B21B6":"#B91C1C",fontSize:11}}>{pp}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
  );

  // -- FMS1 DASHBOARD: bank abhi shuru nahi hua — baaki dashboards jaisi hi table --
  if(!fms2Active){
    const p1=calcPct(data.fms1,fms1Steps);
    const col="#D97706";
    return(
      <div style={{padding:"20px"}}>
        <div style={{fontWeight:800,fontSize:15,color:C.text,marginBottom:12}}>Step Dashboard</div>
        <div style={{marginBottom:18,border:"1.5px solid "+col+"55",borderRadius:12,overflow:"hidden"}}>
          <div style={{display:"flex",alignItems:"center",gap:8,padding:"10px 14px",background:col+"14",borderBottom:"1px solid "+col+"33",flexWrap:"wrap"}}>
            <div style={{width:9,height:9,borderRadius:"50%",background:col}}/>
            <span style={{fontWeight:800,fontSize:13,color:col}}>{fmsL("FMS1 Dashboard")}</span>
            <span style={{fontSize:11,fontWeight:700,color:C.muted}}>— Document Collection · bank processing not started yet</span>
          </div>
          <div style={{overflowX:"auto"}}>
            <table style={{borderCollapse:"collapse",fontSize:11,minWidth:Math.max(520,260+fms1Steps.length*80)}}>
              <thead>
                <tr>
                  <th colSpan={2} style={{...thS,background:"#0D2137",color:"#fff",textAlign:"left",padding:"8px 10px"}}>Details</th>
                  <th colSpan={fms1Steps.length+1} style={{...thS,background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff"}}>{fmsL("FMS1")}</th>
                </tr>
                <tr style={{background:"#F8FAFC"}}>
                  <th style={{...thS,background:"#F1F5F9",minWidth:150,textAlign:"left",padding:"6px 8px",verticalAlign:"top"}}>Client Name</th>
                  <th style={{...thS,background:"#F1F5F9",minWidth:130,textAlign:"left",padding:"6px 8px",verticalAlign:"top"}}>Project Name</th>
                  {fms1Steps.map(s=>stepTh(s,"#FFFBEB","#92650A","#B45309",f1Lbl))}
                  <th style={{...thS,background:"#FEF3C7",color:"#92650A",minWidth:46,verticalAlign:"top"}}>{fmsL("FMS1%")}</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{background:"#fff"}}>
                  <td style={{...tdS,textAlign:"left",padding:"7px 8px",fontWeight:700,fontSize:11,color:C.text,borderRight:"1px solid "+C.border}}>{data.clientName||"—"}{data.clientJobCode&&<div style={{fontSize:9,color:C.muted,fontWeight:400,fontFamily:"monospace"}}>{data.clientJobCode}</div>}</td>
                  <td style={{...tdS,textAlign:"left",padding:"7px 8px",fontWeight:600,fontSize:11,color:C.text}}>{data.projectName||"—"}{data.proposalType&&<div style={{fontSize:9,color:C.muted,fontWeight:400}}>{data.proposalType}</div>}</td>
                  {fms1Steps.map(s=>{const cv=getCell(data.fms1,s.id);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cellTxt(cv)}</td>);})}
                  <td style={{...tdS,background:"#FEF3C7",fontWeight:800,color:p1>=75?"#166534":p1>=40?"#92650A":"#B91C1C",fontSize:11}}>{p1}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return(
    <div style={{padding:"20px"}}>
      <div style={{fontWeight:800,fontSize:15,color:C.text,marginBottom:12}}>Bank-wise Step Dashboard</div>
      {/* Running / Post Sanction / Completed — alag tabs, ek time pe ek */}
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>
        {SECTIONS.map(key=>{
          const cnt=rows.filter(r=>r.st.includes(key)).length;
          const col=psColors[key]||C.primary;
          const on=secTab===key;
          return(
            <button key={key} onClick={()=>setSecTab(key)} style={{display:"inline-flex",alignItems:"center",gap:7,padding:"8px 14px",borderRadius:10,border:"1.5px solid "+(on?col:C.border),background:on?col+"14":"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:on?800:600,color:on?col:C.muted}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:col}}/>
              {psLabels[key]||key}
              <span style={{fontSize:10,fontWeight:800,padding:"1px 7px",borderRadius:20,background:on?col:"#F1F5F9",color:on?"#fff":C.muted}}>{cnt}</span>
            </button>
          );
        })}
      </div>
      {SECTIONS.filter(key=>key===secTab).map(key=>{
        const list=rows.filter(r=>r.st.includes(key));
        const col=psColors[key]||C.primary;
        return(
          <div key={key} style={{marginBottom:18,border:"1.5px solid "+col+"55",borderRadius:12,overflow:"hidden"}}>
            <div style={{display:"flex",alignItems:"center",gap:8,padding:"10px 14px",background:col+"14",borderBottom:"1px solid "+col+"33"}}>
              <div style={{width:9,height:9,borderRadius:"50%",background:col}}/>
              <span style={{fontWeight:800,fontSize:13,color:col}}>{psLabels[key]||key}</span>
              <span style={{fontSize:11,fontWeight:700,color:C.muted}}>— {list.length} {fms2Active?("bank"+(list.length!==1?"s":"")):"project"}</span>
            </div>
            {list.length===0
              ?<div style={{padding:"14px",fontSize:12,color:C.muted,textAlign:"center"}}>No {fms2Active?"bank":"project"} in {psLabels[key]||key}</div>
              :<div style={{overflowX:"auto"}}>{key==="postSanction"?renderPostTable(list):renderTable(list)}</div>}
          </div>
        );
      })}
      {others.length>0&&(
        <div style={{fontSize:11,color:C.muted,padding:"8px 12px",background:"#F8FAFC",border:"1px dashed "+C.border,borderRadius:8}}>
          Not in these dashboards: {others.map(r=>(r.bank?r.bank.bank+(r.bank.branch?" – "+r.bank.branch:""):"This project")+" ("+(r.st.length?r.st.map(k=>psLabels[k]||k).join(", "):"Status not set")+")").join(" · ")}
        </div>
      )}

      {/* Summary */}
      {fms2Active&&(
        <div style={{marginTop:16,display:"flex",gap:12,flexWrap:"wrap"}}>
          {banks.map((bank,bi)=>{
            const bd=data.bankFms2[bi]||initSteps(fms2Steps);
            const bp=calcPct(bd,fms2Steps);
            const done=fms2Steps.filter(s=>(bd[s.id]&&bd[s.id].status)==="Completed").length;
            const appCnt=fms2Steps.filter(s=>(bd[s.id]&&bd[s.id].status)!=="N/A").length;
            const ovd=fms2Steps.filter(s=>isOverdue((bd[s.id]&&bd[s.id].planned)||(bd[s.id]&&bd[s.id].status)||"")).length;
            const _dr=bankDropInfo(data,bi);const _d=_dr.dropped;
            return(
              <div key={bi} title={_d?"Bank Drop: "+_dr.why:undefined} style={{background:_d?"#FEF2F2":"#fff",border:"1px solid "+(_d?"#FCA5A5":C.border),borderRadius:10,padding:"12px 16px",minWidth:160}}>
                <div style={{fontWeight:800,fontSize:12,color:_d?"#B91C1C":C.primary,marginBottom:4,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}><span style={{textDecoration:_d?"line-through":"none"}}>{bank.bank}</span><DropTag info={_dr} small/></div>
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}><Ring val={bp} size={44} color={bp>=75?"#22C55E":bp>=40?C.accent:C.warning}/><div><div style={{fontSize:12,fontWeight:700,color:C.text}}>{done}/{appCnt} done</div>{ovd>0&&<div style={{fontSize:10,color:C.danger}}>? {ovd} overdue</div>}</div></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// CASE DETAIL
// -- REPORT LINKS CACHE (Firestore) --------------------------------
// Sabhi projects ke report links ek hi webhook call (ALL_REPORT_LINKS) se aate
// hain aur Firestore me cache hote hain — Reports tab turant khulta hai.
// Receiving Copy alag doc me hai, jo client login par load hi nahi hota.
const RL_DOC="reportLinksCache", RC_DOC="receivingLinksCache";
const _rlCodeKey=(s)=>String(s||"").toUpperCase().replace(/\s+/g,"");
// Sheet share-link (CSV) se — bina webhook — sabhi projects ke links:
//  • Report Upload Form → har "Upload ..." column ka link (Code column se project)
//  • FMS2 → "Receiving Copy" column (I) ka link (bank-wise)
// URLs Dashboard Builder → Project Status → Dash Sheets panel me set hote hain.
const _urlsIn=(txt)=>String(txt||"").split(/[\s,]+/).map(x=>x.trim()).filter(x=>/^https?:\/\//i.test(x));
async function syncAllReportLinks(cfgArg){
  const ds=getDashSyncCfg(cfgArg||getProjectStatusCfg());
  const repUrl=(ds.reportUrl||"").trim(), recUrl=(ds.receivingUrl||"").trim();
  if(!repUrl&&!recUrl) throw new Error("Report Upload Form / FMS2 sheet link is not set (Dashboard Builder → Project Status)");
  const reports={},receiving={};const errs=[];
  if(repUrl){
    try{
      const rows=await fetchDashSheetRows(repUrl);
      let hi=rows.findIndex(r=>r.some(c=>{const k=_dsAlnum(c);return k==="code"||k==="clientcode"||k==="jobcode"||k==="clientjobcode";}));
      if(hi<0) hi=0;
      const h=rows[hi].map(c=>(c||"").toLowerCase().replace(/\s+/g," ").trim());
      let cCol=h.findIndex(x=>["code","client code","job code","client job code"].includes(x)); if(cCol<0) cCol=1;
      const bCol=h.findIndex(x=>x.startsWith("bank name"));
      const tCol=h.findIndex(x=>x.includes("timestamp"));
      rows.slice(hi+1).forEach(r=>{
        const code=_rlCodeKey(r[cCol]); if(!code) return;
        h.forEach((hd,c)=>{
          if(c===cCol||c===bCol||c===tCol||!hd) return;
          _urlsIn(r[c]).forEach(u=>{
            (reports[code]=reports[code]||[]).push({type:String(rows[hi][c]||"").replace(/^\s*upload\s*/i,"").trim(),url:u,bank:bCol>=0?(r[bCol]||""):"",date:tCol>=0?(r[tCol]||""):""});
          });
        });
      });
    }catch(e){errs.push("Report Upload Form: "+e.message);}
  }
  if(recUrl){
    try{
      // FMS2 tab: header row (row 6) me "Client Job Code", "Bank Name & Branch Name",
      // "Receiving Copy" (column I) — header se khud detect, warna B / F / I
      const rows=await fetchDashSheetRows(recUrl);
      let hi=rows.findIndex((r,i)=>i<30&&r.some(c=>/receiving/i.test(c||"")));
      if(hi<0) hi=rows.findIndex((r,i)=>i<30&&r.some(c=>{const k=_dsAlnum(c);return k==="clientjobcode"||k==="clientcode";}));
      const h=(hi>=0?rows[hi]:[]).map(c=>(c||"").toLowerCase().replace(/\s+/g," ").trim());
      let cCol=h.findIndex(x=>{const k=x.replace(/[^a-z]/g,"");return k==="clientjobcode"||k==="clientcode"||k==="jobcode";}); if(cCol<0) cCol=1;
      let bCol=h.findIndex(x=>x.startsWith("bank name")); if(bCol<0) bCol=5;
      let aCol=h.findIndex(x=>x.includes("receiving")); if(aCol<0) aCol=8;
      rows.slice(hi>=0?hi+1:6).forEach(r=>{
        const code=_rlCodeKey(r[cCol]); if(!code) return;
        const bank=r[bCol]||"";
        _urlsIn(r[aCol]).forEach(u=>{
          const list=(receiving[code]=receiving[code]||[]);
          if(!list.some(x=>x.url===u)) list.push({bank,url:u});
        });
      });
    }catch(e){errs.push("FMS2: "+e.message);}
  }
  if(errs.length&&(!repUrl||errs.some(x=>x.startsWith("Report")))&&(!recUrl||errs.some(x=>x.startsWith("FMS2")))) throw new Error(errs.join("; "));
  const now=new Date().toLocaleString("en-IN");
  if(repUrl&&!errs.some(x=>x.startsWith("Report"))) await _fsSetDoc(_fsDoc(_fbDb,"settings",RL_DOC),{byCode:reports,lastSync:now});
  if(recUrl&&!errs.some(x=>x.startsWith("FMS2"))) await _fsSetDoc(_fsDoc(_fbDb,"settings",RC_DOC),{byCode:receiving,lastSync:now});
  return {now,reports:Object.keys(reports).length,receiving:Object.keys(receiving).length,errors:errs};
}

// -- DOCUMENT UPLOAD (Report Upload Form ke badle Portal se) --------------
// • Doc types = Report Upload Form sheet ke "Upload ..." headers (webhook REPORT_UPLOAD_TYPES)
// • File → Apps Script webhook (REPORT_UPLOAD) → Drive ke us type ke folder me save
//   → link Report Upload Form sheet me nayi row (Timestamp / Code / Upload… / Bank)
// • Step ↔ doc type: header ke shabd se step name match (har type sirf PEHLE matching step pe),
//   jaise "Upload Search Report" → "Legal Search…", "Upload Sanction Letter" → "Obtain Sanction Letter"
const DOC_MAX_MB=20;
const _docLabel=(h)=>String(h||"").replace(/^\s*upload\s*/i,"").trim();
let _docTypesCache=null,_docTypesP=null;
async function getDocUploadTypes(force){
  if(_docTypesCache&&!force) return _docTypesCache;
  if(_docTypesP) return _docTypesP;
  _docTypesP=(async()=>{
    const r=await sendToRawDataSheet("REPORT_UPLOAD_TYPES",{});
    if(r&&r.success&&Array.isArray(r.types)&&r.types.length){
      _docTypesCache=r.types;
      try{localStorage.setItem("fms_doc_types",JSON.stringify(r.types));}catch(_){}
      return r.types;
    }
    try{const l=JSON.parse(localStorage.getItem("fms_doc_types")||"null");if(Array.isArray(l)&&l.length){_docTypesCache=l;return l;}}catch(_){}
    throw new Error((r&&r.error)||"Document types not received from webhook — check Admin → Sheet Webhook URL and update the Apps Script.");
  })();
  try{return await _docTypesP;}finally{_docTypesP=null;}
}
// Shared hook — doc types ek hi baar load (fail ho to [] — baaki portal pe koi asar nahi)
function useDocTypes(){
  const [types,setTypes]=useState(_docTypesCache||[]);
  useEffect(()=>{let alive=true;if(!_docTypesCache&&getSheetWebhookUrl())getDocUploadTypes().then(t=>{if(alive)setTypes(t);}).catch(()=>{});return()=>{alive=false;};},[]);
  return types;
}
const _DOC_STOP=new Set(["upload","report","reports","letter","copy","if","any","the","of","and","file","files","doc","docs","document","documents"]);
const _docWords=(txt)=>String(txt||"").toLowerCase().replace(/[^a-z0-9 ]/g," ").split(/\s+/).filter(Boolean);
const _docKeywords=(h)=>{const w=_docWords(_docLabel(h)).filter(x=>!_DOC_STOP.has(x));return w.length?w:_docWords(_docLabel(h));};
// {"f1:ID" | "f2:ID" → header}
function docTypeMap(types,f1s,f2s){
  const out={};const used=new Set();
  const all=[...(f1s||[]).map(s=>({k:"f1:"+s.id,s})),...(f2s||[]).map(s=>({k:"f2:"+s.id,s}))];
  (types||[]).forEach(h=>{
    const kws=_docKeywords(h);if(!kws.length) return;
    const hit=all.find(({k,s})=>{if(used.has(k))return false;const tw=_docWords(s.name);return kws.every(kw=>tw.some(t=>t===kw||t.startsWith(kw)));});
    if(hit){out[hit.k]=h;used.add(hit.k);}
  });
  return out;
}
const _fileToB64=(file)=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>{const x=String(r.result||"");res(x.slice(x.indexOf(",")+1));};r.onerror=()=>rej(r.error||new Error("File read failed"));r.readAsDataURL(file);});
async function _addToReportCache(code,entry){
  const key=_rlCodeKey(code);if(!key||!entry.url) return;
  const ref=_fsDoc(_fbDb,"settings",RL_DOC);
  const snap=await _fsGetDoc(ref);
  const list=((snap.exists()&&snap.data().byCode)||{})[key]||[];
  if(list.some(x=>x.url===entry.url)) return;
  await _fsSetDoc(ref,{byCode:{[key]:[...list,entry]}},{merge:true});
}
async function uploadDocToSheet({file,code,header,bankLabel,uploader}){
  if(!getSheetWebhookUrl()) throw new Error("Sheet Webhook URL is not set (Admin → Sheet Webhook).");
  if(!file) throw new Error("Please select a file.");
  if(!code) throw new Error("This project has no Client Job Code.");
  if(file.size>DOC_MAX_MB*1024*1024) throw new Error("File is larger than "+DOC_MAX_MB+" MB.");
  const data=await _fileToB64(file);
  const uploadId=Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8);
  const r=await sendToRawDataSheet("REPORT_UPLOAD",{uploadId,clientJobCode:code,docType:header,bankLabel:bankLabel||"",fileName:file.name,mimeType:file.type||"application/octet-stream",data,uploadedBy:uploader||""});
  if(!r) throw new Error("No response from webhook — check internet / webhook URL.");
  if(r.success===false||!r.url) throw new Error(r.error||"Upload failed.");
  try{await _addToReportCache(code,{type:_docLabel(header),url:r.url,bank:bankLabel||"",date:r.timestamp||new Date().toLocaleString("en-IN")});}catch(_){}
  return r;
}
// Report links cache (Reports tab wala) — ek shared listener
const _rlShared={data:null,subs:new Set(),on:false};
function useRlCache(){
  const [v,setV]=useState(_rlShared.data);
  useEffect(()=>{
    _rlShared.subs.add(setV);
    if(!_rlShared.on){_rlShared.on=true;try{_fsOnSnapshot(_fsDoc(_fbDb,"settings",RL_DOC),snap=>{_rlShared.data=snap.exists()?snap.data():{};_rlShared.subs.forEach(f=>f(_rlShared.data));},()=>{});}catch(_){}}
    else setV(_rlShared.data);
    return()=>{_rlShared.subs.delete(setV);};
  },[]);
  return v;
}
const docsFor=(rl,code,header,bankLabel)=>{
  const lbl=_dsAlnum(_docLabel(header)),bk=_dsAlnum(bankLabel);
  return ((((rl&&rl.byCode)||{})[_rlCodeKey(code)])||[]).filter(x=>_dsAlnum(x.type)===lbl&&(!bk||!_dsAlnum(x.bank)||_dsAlnum(x.bank)===bk));
};
// Step ke andar / My Tasks me — "📎 Upload <Doc>" + pehle se upload hue docs
function DocUploadBtn({code,header,bankLabel,canUpload,uploader,compact}){
  const rl=useRlCache();
  const ref=useRef(null);
  const [st,setSt]=useState({busy:false,msg:"",ok:true,url:""});
  if(!header) return null;
  const label=_docLabel(header);
  const list=docsFor(rl,code,header,bankLabel);
  const pick=(e)=>{e.stopPropagation();if(!st.busy&&ref.current)ref.current.click();};
  const onFile=async(e)=>{
    const f=e.target.files&&e.target.files[0];e.target.value="";if(!f) return;
    setSt({busy:true,msg:"Uploading "+f.name+"…",ok:true,url:""});
    try{const r=await uploadDocToSheet({file:f,code,header,bankLabel,uploader});setSt({busy:false,msg:"✓ "+label+" uploaded",ok:true,url:r.url});}
    catch(err){setSt({busy:false,msg:"⚠ "+(err&&err.message?err.message:"Upload failed"),ok:false,url:""});}
  };
  return(
    <div onClick={e=>e.stopPropagation()} style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",marginTop:compact?0:10}}>
      {canUpload&&code&&<>
        <input ref={ref} type="file" style={{display:"none"}} onChange={onFile}/>
        <button type="button" onClick={pick} disabled={st.busy} title={"Upload "+label+" (Drive + Report Upload Form)"}
          style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:"#0E7490",background:"#ECFEFF",border:"1px solid #A5F3FC",borderRadius:8,padding:"4px 10px",cursor:st.busy?"wait":"pointer",fontFamily:"inherit",opacity:st.busy?0.6:1}}>
          <Ic n="upload" s={12} c="#0E7490"/>{st.busy?"Uploading…":"Upload "+label}
        </button>
      </>}
      {list.map((x,i)=>(
        <a key={x.url+i} href={x.url} target="_blank" rel="noopener noreferrer" title={label+(x.bank?" · "+x.bank:"")+(x.date?" · "+x.date:"")}
          style={{fontSize:11,fontWeight:600,color:C.primary,background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:8,padding:"3px 8px",textDecoration:"none"}}>📄 {label}{list.length>1?" "+(i+1):""}</a>
      ))}
      {!code&&canUpload&&<span style={{fontSize:11,color:C.muted}}>Client Job Code not set — upload is not possible</span>}
      {st.msg&&<span style={{fontSize:11,fontWeight:600,color:st.ok?"#166534":"#B91C1C"}}>{st.msg}{st.url&&<> · <a href={st.url} target="_blank" rel="noopener noreferrer" style={{color:C.primary}}>Open</a></>}</span>}
    </div>
  );
}

// -- QUERY RECORD / REPLY (Portal → Form_Record_Responses / Form_Reply_Responses + Query Doc) --
// Google Forms bhi chalte rahte hain; dono ka data same sheets me. Query ID = sheet ka formula.
const _qryCache={};
const isQueryStep=(step)=>/\bquer/i.test(String((step&&step.name)||""));
async function fetchQueries(code,force){
  const k=_nk(code);if(!k) return {items:[],docUrl:""};
  if(_qryCache[k]&&!force) return _qryCache[k];
  const r=await sendToRawDataSheet("QUERY_LIST",{clientCode:code});
  if(!r||r.success===false) throw new Error((r&&r.error)||"Queries load nahi hui — webhook / internet check karein.");
  _qryCache[k]={items:r.items||[],docUrl:r.docUrl||""};
  return _qryCache[k];
}
async function submitQuery(type,{code,file,...rest}){
  if(!getSheetWebhookUrl()) throw new Error("Sheet Webhook URL is not set (Admin → Sheet Webhook).");
  if(!code) throw new Error("Client Job Code nahi hai.");
  if(file&&file.size>DOC_MAX_MB*1024*1024) throw new Error("File is larger than "+DOC_MAX_MB+" MB.");
  const data=file?await _fileToB64(file):"";
  const uploadId=Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8);
  const r=await sendToRawDataSheet(type,{uploadId,clientCode:code,fileName:file?file.name:"",mimeType:file?(file.type||"application/octet-stream"):"",data,...rest});
  if(!r) throw new Error("Webhook se response nahi mila — internet / webhook URL check karein.");
  if(r.success===false) throw new Error(r.error||"Upload failed.");
  delete _qryCache[_nk(code)];
  return r;
}
const _todayIso=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
function QueryPanel({code,bank,bankOptions,canUpload,compact}){
  const [st,setSt]=useState({loading:true,items:[],docUrl:"",err:""});
  const [allBanks,setAllBanks]=useState(!bank);
  const [mode,setMode]=useState(null); // {kind:"record"} | {kind:"reply",q}
  const [form,setForm]=useState({});
  const [busy,setBusy]=useState(false);
  const [msg,setMsg]=useState(null);
  const fileRef=useRef(null);
  const load=async(force)=>{setSt(p=>({...p,loading:true,err:""}));try{const r=await fetchQueries(code,force);setSt({loading:false,items:r.items,docUrl:r.docUrl,err:""});}catch(e){setSt(p=>({...p,loading:false,err:e.message}));}};
  useEffect(()=>{if(code&&getSheetWebhookUrl())load(false);else setSt({loading:false,items:[],docUrl:"",err:code?"Sheet Webhook URL is not set.":""});},[code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{setAllBanks(!bank);},[bank]);
  if(!code) return <div style={{fontSize:11,color:C.muted,marginTop:10}}>Client Job Code not set — queries cannot be recorded.</div>;
  const bk=_dsAlnum(bank);
  const items=st.items.filter(x=>allBanks||!bk||!_dsAlnum(x.bank)||_dsAlnum(x.bank).includes(bk)||bk.includes(_dsAlnum(x.bank)));
  const pending=items.filter(x=>!x.dateReplied&&!x.replyLink).length;
  const open=(kind,q)=>{setMsg(null);setMode({kind,q});setForm(kind==="record"?{date:_todayIso(),bank:bank||"",file:null}:{date:_todayIso(),type:"",file:null});if(fileRef.current)fileRef.current.value="";};
  const submit=async()=>{
    setBusy(true);setMsg(null);
    try{
      const r=mode.kind==="record"
        ?await submitQuery("QUERY_RECORD",{code,file:form.file,dateRecord:form.date,bankName:(form.bank||"").trim()})
        :await submitQuery("QUERY_REPLY",{code,file:form.file,queryId:mode.q.queryId,dateReplied:form.date,typeReplied:(form.type||"").trim()});
      setMsg({ok:true,t:(mode.kind==="record"?"✓ Query recorded"+(r.queryId?" — "+r.queryId:""):"✓ Reply saved — "+r.queryId)+(r.docError?" · ⚠ Doc: "+r.docError:""),doc:r.docUrl,file:r.fileUrl});
      setMode(null);load(true);
    }catch(e){setMsg({ok:false,t:"⚠ "+e.message});}
    finally{setBusy(false);}
  };
  const chip=(bg,c,b)=>({fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,background:bg,color:c,border:"1px solid "+b,whiteSpace:"nowrap"});
  const lnk={fontSize:11,fontWeight:700,color:C.primary,textDecoration:"none"};
  const fin={...inp,padding:"6px 9px",fontSize:12,height:32};
  return(
    <div onClick={e=>e.stopPropagation()} style={{marginTop:compact?8:12,border:"1px solid #E0E7FF",borderRadius:10,background:"#FAFBFF",overflow:"hidden"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",padding:"9px 12px",borderBottom:"1px solid #E0E7FF",background:"#F5F7FF"}}>
        <span style={{fontSize:12,fontWeight:800,color:"#3730A3"}}>📨 Queries</span>
        <span style={chip("#fff","#475569","#E2E8F0")}>{items.length} total</span>
        {pending>0&&<span style={chip("#FFFBEB","#B45309","#FCD34D")}>⏳ {pending} pending reply</span>}
        {st.docUrl&&<a href={st.docUrl} target="_blank" rel="noopener noreferrer" style={{...lnk,marginLeft:4}}>📄 Query Doc</a>}
        <span style={{flex:1}}/>
        {bank&&<label style={{fontSize:11,color:C.muted,display:"flex",alignItems:"center",gap:4,cursor:"pointer"}}><input type="checkbox" checked={allBanks} onChange={e=>setAllBanks(e.target.checked)}/>All banks</label>}
        <button type="button" onClick={()=>load(true)} disabled={st.loading} title="Refresh" style={{...btn("ghost"),padding:"3px 8px",fontSize:11}}>↻</button>
        {canUpload&&<button type="button" onClick={()=>open("record")} disabled={busy} style={{fontSize:11,fontWeight:700,color:"#fff",background:"#4F46E5",border:"none",borderRadius:7,padding:"5px 11px",cursor:"pointer",fontFamily:"inherit"}}>＋ Record Query</button>}
      </div>

      {mode&&(
        <div style={{padding:"12px",borderBottom:"1px solid #E0E7FF",background:"#fff"}}>
          <div style={{fontSize:12,fontWeight:800,color:C.text,marginBottom:8}}>{mode.kind==="record"?"Record new query":"Reply to "+mode.q.queryId+(mode.q.bank?" · "+mode.q.bank:"")}</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>
            <div><label style={{...lbl,fontSize:10}}>{mode.kind==="record"?"Date of Query Record":"Date of Query Replied"}</label>
              <input type="date" style={fin} value={form.date||""} onChange={e=>setForm(f=>({...f,date:e.target.value}))}/></div>
            {mode.kind==="record"?(
              <div><label style={{...lbl,fontSize:10}}>Bank Name</label>
                <input list="qry_banks" style={fin} value={form.bank||""} onChange={e=>setForm(f=>({...f,bank:e.target.value}))} placeholder="e.g., Bank of Baroda"/>
                <datalist id="qry_banks">{(bankOptions||[]).map(b=><option key={b} value={b}/>)}</datalist></div>
            ):(
              <div><label style={{...lbl,fontSize:10}}>Type of Query Replied</label>
                <input list="qry_types" style={fin} value={form.type||""} onChange={e=>setForm(f=>({...f,type:e.target.value}))} placeholder="FULL / Partial / N"/>
                <datalist id="qry_types"><option value="FULL"/><option value="Partial"/><option value="N"/></datalist></div>
            )}
            <div><label style={{...lbl,fontSize:10}}>{mode.kind==="record"?"Query File":"Reply File"} (max {DOC_MAX_MB} MB)</label>
              <input ref={fileRef} type="file" style={{...fin,padding:"4px 6px",height:"auto"}} onChange={e=>setForm(f=>({...f,file:(e.target.files&&e.target.files[0])||null}))}/></div>
          </div>
          <div style={{display:"flex",gap:8,marginTop:10,alignItems:"center"}}>
            <button type="button" onClick={submit} disabled={busy||!form.date||(mode.kind==="record"&&!(form.bank||"").trim())}
              style={{...btn("primary"),padding:"6px 16px",fontSize:12,opacity:(busy||!form.date||(mode.kind==="record"&&!(form.bank||"").trim()))?0.5:1}}>{busy?"Saving… (doc bhi update ho raha hai)":mode.kind==="record"?"Save Query":"Save Reply"}</button>
            <button type="button" onClick={()=>setMode(null)} disabled={busy} style={{...btn("outline"),padding:"6px 12px",fontSize:12}}>Cancel</button>
            {!form.file&&<span style={{fontSize:11,color:C.muted}}>File optional hai</span>}
          </div>
        </div>
      )}
      {msg&&<div style={{padding:"8px 12px",fontSize:11,fontWeight:600,color:msg.ok?"#166534":"#B91C1C",background:msg.ok?"#F0FDF4":"#FEF2F2",borderBottom:"1px solid #E0E7FF"}}>
        {msg.t}{msg.file&&<> · <a href={msg.file} target="_blank" rel="noopener noreferrer" style={lnk}>File</a></>}{msg.doc&&<> · <a href={msg.doc} target="_blank" rel="noopener noreferrer" style={lnk}>Doc</a></>}</div>}

      <div style={{maxHeight:compact?220:320,overflow:"auto"}}>
        {st.loading?<div style={{padding:"10px 12px",fontSize:11,color:C.muted}}>Loading queries…</div>
        :st.err?<div style={{padding:"10px 12px",fontSize:11,color:"#B91C1C"}}>⚠ {st.err}</div>
        :!items.length?<div style={{padding:"10px 12px",fontSize:11,color:C.muted}}>{st.items.length?"Is bank ki koi query nahi (All banks dekhein).":"Abhi koi query nahi."}</div>
        :items.slice().reverse().map(q=>{const replied=!!(q.dateReplied||q.replyLink);return(
          <div key={q.queryId} style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",padding:"8px 12px",borderBottom:"1px solid #EEF2FF",fontSize:12}}>
            <span style={{fontFamily:"monospace",fontWeight:800,color:"#3730A3"}}>{q.queryId}</span>
            {q.bank&&<span style={{color:C.text,fontWeight:600}}>{q.bank}</span>}
            {q.dateRecord&&<span style={{color:C.muted,fontSize:11}}>Rec: {q.dateRecord}</span>}
            {q.queryLink&&/^https?:/i.test(q.queryLink)&&<a href={q.queryLink} target="_blank" rel="noopener noreferrer" style={lnk}>Query</a>}
            <span style={{flex:1}}/>
            {replied?<>
              <span style={chip("#DCFCE7","#166534","#86EFAC")}>✓ Replied{q.dateReplied?" "+q.dateReplied:""}{q.type?" · "+q.type:""}</span>
              {q.replyLink&&/^https?:/i.test(q.replyLink)&&<a href={q.replyLink} target="_blank" rel="noopener noreferrer" style={lnk}>Reply</a>}
            </>:<>
              <span style={chip("#FFFBEB","#B45309","#FCD34D")}>⏳ Pending</span>
              {canUpload&&<button type="button" onClick={()=>open("reply",q)} disabled={busy} style={{fontSize:11,fontWeight:700,color:"#4F46E5",background:"#EEF2FF",border:"1px solid #C7D2FE",borderRadius:7,padding:"3px 9px",cursor:"pointer",fontFamily:"inherit"}}>↩ Reply</button>}
            </>}
          </div>);})}
      </div>
    </div>
  );
}

// -- ADMIN: DOCUMENT UPLOAD PAGE (Google Form "Report Upload Form" jaisa) --
function DocUploadPage({cases,currentUser}){
  const bp=useBreakpoint();const isMob=bp==="mobile";
  const types=useDocTypes();
  const [typesErr,setTypesErr]=useState("");
  const [typesLoading,setTypesLoading]=useState(!types.length);
  const [tList,setTList]=useState(types);
  useEffect(()=>{if(types.length){setTList(types);setTypesLoading(false);}},[types]);
  const [code,setCode]=useState("");
  const [bank,setBank]=useState("");
  const [header,setHeader]=useState("");
  const [file,setFile]=useState(null);
  const [drag,setDrag]=useState(false);
  const [busy,setBusy]=useState(false);
  const [log,setLog]=useState([]);
  const fileRef=useRef(null);
  const rl=useRlCache();
  const opts=useMemo(()=>(cases||[]).filter(c=>(c.clientJobCode||"").trim()).map(c=>({code:c.clientJobCode.trim(),name:c.clientName||"",c}))
    .sort((x,y)=>x.code.localeCompare(y.code)),[cases]);
  const selCase=(opts.find(o=>o.code===code)||{}).c;
  const existing=code?((((rl&&rl.byCode)||{})[_rlCodeKey(code)])||[]):[];
  // Bank dropdown: project ke Form 2 banks + is project ke pehle upload hue docs ke bank naam
  const bankOpts=useMemo(()=>{
    const out=[];const seen=new Set();
    const add=(b)=>{const k=_dsAlnum(b);if(b&&k&&!seen.has(k)){seen.add(k);out.push(b);}};
    ((selCase&&selCase.form2Data&&selCase.form2Data.banks)||[]).forEach(b=>add(((b.bank||"")+(b.branch?(" – "+b.branch):"")).trim()));
    existing.forEach(x=>add(String(x.bank||"").trim()));
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[selCase,code,rl]);
  // Ek hi bank ho to apne aap select
  useEffect(()=>{setBank(bankOpts.length===1?bankOpts[0]:"");},[code]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadTypes=async(force)=>{setTypesErr("");setTypesLoading(true);try{setTList(await getDocUploadTypes(force));}catch(e){setTypesErr(e.message);}finally{setTypesLoading(false);}};
  useEffect(()=>{if(!types.length){if(getSheetWebhookUrl())loadTypes(false);else{setTypesLoading(false);setTypesErr("Sheet Webhook URL is not set (Admin → Sheet Webhook).");}}},[]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickFile=(f)=>{if(!f)return;if(f.size>DOC_MAX_MB*1024*1024){alert("File is larger than "+DOC_MAX_MB+" MB.");return;}setFile(f);};
  const clearFile=()=>{setFile(null);if(fileRef.current)fileRef.current.value="";};
  const ready=!!code&&!!header&&!!file&&!busy;
  const submit=async()=>{
    if(!ready) return;
    setBusy(true);
    try{
      const r=await uploadDocToSheet({file,code,header,bankLabel:bank,uploader:currentUser?.name||currentUser?.username||""});
      setLog(l=>[{ok:true,code,doc:_docLabel(header),bank,name:file.name,url:r.url,at:r.timestamp||new Date().toLocaleString("en-IN")},...l]);
      clearFile();
    }catch(e){setLog(l=>[{ok:false,code,doc:_docLabel(header),bank,name:file.name,err:e.message,at:new Date().toLocaleString("en-IN")},...l]);}
    finally{setBusy(false);}
  };
  const fmtSize=(n)=>n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.round(n/1024))+" KB";
  const [upTab,setUpTab]=useState("reports"); // Reports (Report Upload Form) | Queries (Record / Reply)
  const tabBar=(
    <div style={{display:"flex",gap:6,marginBottom:14,background:"#fff",border:"1px solid #E3EAF4",borderRadius:12,padding:5,boxShadow:"0 2px 10px rgba(13,33,55,0.05)"}}>
      {[["reports","📄 Reports"],["queries","📨 Queries (Record / Reply)"]].map(([k,l])=>(
        <button key={k} type="button" onClick={()=>setUpTab(k)} style={{flex:1,padding:"9px 12px",borderRadius:8,border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:13,fontWeight:700,
          background:upTab===k?"linear-gradient(135deg,#0D2137,#1557A0)":"transparent",color:upTab===k?"#fff":"#475569"}}>{l}</button>
      ))}
    </div>
  );
  const card={background:"#fff",borderRadius:16,boxShadow:"0 4px 24px rgba(13,33,55,0.08)",border:"1px solid #E3EAF4",overflow:"hidden",marginBottom:18};
  const fLbl={fontSize:11,fontWeight:700,color:"#475569",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:6,display:"flex",alignItems:"center",gap:6};
  const num=(n,done)=>(<span style={{width:18,height:18,borderRadius:"50%",background:done?"#16A34A":"#E0E7FF",color:done?"#fff":"#3730A3",fontSize:10,fontWeight:800,display:"inline-flex",alignItems:"center",justifyContent:"center"}}>{done?"✓":n}</span>);
  const fSel={...sel,height:42,borderRadius:10,fontSize:13};
  if(upTab==="queries") return(
    <div style={{maxWidth:820,margin:"0 auto",padding:isMob?"4px 0 24px":"12px 0 32px"}}>
      {tabBar}
      <div style={card}>
        <div style={{padding:isMob?"18px 18px":"22px 28px",background:"linear-gradient(135deg,#312E81 0%,#4F46E5 100%)",color:"#fff",display:"flex",alignItems:"center",gap:14}}>
          <div style={{width:46,height:46,borderRadius:12,background:"rgba(255,255,255,0.14)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:22}}>📨</div>
          <div style={{minWidth:0}}>
            <div style={{fontSize:18,fontWeight:800}}>Query Record / Reply</div>
            <div style={{fontSize:12,opacity:0.85,marginTop:3}}>Google Form jaisa hi — data Form_Record_Responses / Form_Reply_Responses me, file Drive me, aur client ka Query Doc update.</div>
          </div>
        </div>
        <div style={{padding:isMob?"18px":"22px 28px"}}>
          <label style={lbl}>Client Job Code *</label>
          <select style={{...sel,height:42,borderRadius:10}} value={code} onChange={e=>setCode(e.target.value)}>
            <option value="">Select project ({opts.length})</option>
            {opts.map(o=><option key={o.code} value={o.code}>{o.code}{o.name?"  —  "+o.name:""}</option>)}
          </select>
          {selCase&&<div style={{fontSize:12,color:C.muted,marginTop:6}}>{selCase.clientName||""}{selCase.projectName?" · "+selCase.projectName:""}</div>}
          {code&&<QueryPanel code={code} bank="" bankOptions={((selCase&&selCase.form2Data&&selCase.form2Data.banks)||[]).map(b=>b&&b.bank).filter(Boolean)} canUpload={true}/>}
          {!code&&<div style={{fontSize:12,color:C.muted,marginTop:14}}>Project chunein — uski saari queries dikhengi, nayi Record karein ya pending ka Reply.</div>}
        </div>
      </div>
    </div>
  );
  return(
    <div style={{maxWidth:720,margin:"0 auto",padding:isMob?"4px 0 24px":"12px 0 32px"}}>
      {tabBar}
      <div style={card}>
        {/* Header */}
        <div style={{padding:isMob?"18px 18px":"22px 28px",background:"linear-gradient(135deg,#0D2137 0%,#1557A0 100%)",color:"#fff",display:"flex",alignItems:"center",gap:14}}>
          <div style={{width:46,height:46,borderRadius:12,background:"rgba(255,255,255,0.14)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="upload" s={22} c="#fff"/></div>
          <div style={{minWidth:0}}>
            <div style={{fontSize:18,fontWeight:800,letterSpacing:"0.2px"}}>Document Upload</div>
            <div style={{fontSize:12,opacity:0.8,marginTop:3}}>Upload project reports — saved to Drive and recorded in the Report Upload Form sheet.</div>
          </div>
        </div>
        {/* Body */}
        <div style={{padding:isMob?"18px":"24px 28px"}}>
          <div style={{marginBottom:18}}>
            <div style={fLbl}>{num(1,!!code)} Client Job Code <span style={{color:"#DC2626"}}>*</span></div>
            <select style={fSel} value={code} onChange={e=>setCode(e.target.value)}>
              <option value="">Select project ({opts.length})</option>
              {opts.map(o=><option key={o.code} value={o.code}>{o.code}{o.name?"  —  "+o.name:""}</option>)}
            </select>
            {selCase&&<div style={{fontSize:12,color:C.muted,marginTop:6}}>{selCase.clientName||""}{selCase.projectName?" · "+selCase.projectName:""}</div>}
          </div>
          <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:16,marginBottom:18}}>
            <div>
              <div style={fLbl}>{num(2,!!bank)} Bank Name and Branch Name</div>
              <select style={{...fSel,opacity:code?1:0.6}} value={bank} onChange={e=>setBank(e.target.value)} disabled={!code}>
                <option value="">{!code?"Select project first":bankOpts.length?"Select bank (optional)":"No bank for this project"}</option>
                {bankOpts.map(b=><option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <div style={fLbl}>{num(3,!!header)} Document Type <span style={{color:"#DC2626"}}>*</span></div>
              <select style={fSel} value={header} onChange={e=>setHeader(e.target.value)} disabled={typesLoading}>
                <option value="">{typesLoading?"Loading…":tList.length?"Select document":"No document types"}</option>
                {tList.map(h=><option key={h} value={h}>{_docLabel(h)}</option>)}
              </select>
            </div>
          </div>
          <div style={fLbl}>{num(4,!!file)} File <span style={{color:"#DC2626"}}>*</span><span style={{marginLeft:"auto",textTransform:"none",letterSpacing:0,fontWeight:500,color:C.muted}}>Max {DOC_MAX_MB} MB</span></div>
          <input ref={fileRef} type="file" style={{display:"none"}} onChange={e=>pickFile(e.target.files&&e.target.files[0])}/>
          {!file?(
            <div onClick={()=>fileRef.current&&fileRef.current.click()}
              onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)}
              onDrop={e=>{e.preventDefault();setDrag(false);pickFile(e.dataTransfer.files&&e.dataTransfer.files[0]);}}
              style={{border:"2px dashed "+(drag?"#1557A0":"#CBD5E1"),background:drag?"#EFF6FF":"#F8FAFC",borderRadius:12,padding:"26px 16px",textAlign:"center",cursor:"pointer",transition:"all .15s"}}>
              <div style={{width:42,height:42,borderRadius:"50%",background:"#E0ECFB",display:"inline-flex",alignItems:"center",justifyContent:"center"}}><Ic n="upload" s={20} c="#1557A0"/></div>
              <div style={{fontSize:13,fontWeight:700,color:C.text,marginTop:8}}>Click to choose a file <span style={{fontWeight:500,color:C.muted}}>or drag & drop here</span></div>
              <div style={{fontSize:11,color:C.muted,marginTop:3}}>PDF, image, Word, Excel — any format</div>
            </div>
          ):(
            <div style={{display:"flex",alignItems:"center",gap:12,border:"1px solid #BFDBFE",background:"#F0F7FF",borderRadius:12,padding:"12px 14px"}}>
              <div style={{width:38,height:38,borderRadius:9,background:"#1557A0",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:800,flexShrink:0}}>{(file.name.split(".").pop()||"FILE").slice(0,4).toUpperCase()}</div>
              <div style={{minWidth:0,flex:1}}>
                <div style={{fontSize:13,fontWeight:700,color:C.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{file.name}</div>
                <div style={{fontSize:11,color:C.muted}}>{fmtSize(file.size)}</div>
              </div>
              <button type="button" onClick={clearFile} disabled={busy} style={{...btn("outline"),padding:"5px 10px",fontSize:12}}>Remove</button>
            </div>
          )}
          {typesErr&&<div style={{fontSize:12,color:"#B91C1C",background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:9,padding:"8px 12px",marginTop:14}}>⚠ {typesErr}</div>}
        </div>
        {/* Footer */}
        <div style={{padding:isMob?"14px 18px":"16px 28px",borderTop:"1px solid #EEF2F7",background:"#FAFBFD",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <button type="button" style={{...btn("outline"),fontSize:12}} disabled={busy||typesLoading} onClick={()=>loadTypes(true)} title="Re-read the Report Upload Form headers">↻ Refresh types</button>
          <div style={{flex:1}}/>
          <button type="button" onClick={submit} disabled={!ready}
            style={{...btn("primary"),padding:"10px 26px",fontSize:14,opacity:ready?1:0.5,cursor:ready?"pointer":"not-allowed",minWidth:isMob?"100%":160,justifyContent:"center"}}>
            <Ic n="upload" s={15} c="#fff"/>{busy?" Uploading…":" Upload Document"}
          </button>
        </div>
      </div>

      {log.length>0&&<div style={card}>
        <div style={{padding:"14px 22px",borderBottom:"1px solid #EEF2F7",fontSize:13,fontWeight:800,color:C.text}}>Uploaded in this session</div>
        {log.map((x,i)=>(
          <div key={i} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 22px",borderBottom:"1px solid #F4F6FA",fontSize:12}}>
            <span style={{width:22,height:22,borderRadius:"50%",background:x.ok?"#DCFCE7":"#FEE2E2",color:x.ok?"#166534":"#B91C1C",display:"inline-flex",alignItems:"center",justifyContent:"center",fontWeight:800,flexShrink:0}}>{x.ok?"✓":"!"}</span>
            <div style={{minWidth:0,flex:1}}>
              <div style={{fontWeight:700,color:C.text}}>{x.doc} · {x.code}{x.bank?" · "+x.bank:""}</div>
              <div style={{color:x.ok?C.muted:"#B91C1C",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{x.name} · {x.at}{x.ok?"":" — "+x.err}</div>
            </div>
            {x.ok&&<a href={x.url} target="_blank" rel="noopener noreferrer" style={{...btn("outline"),padding:"5px 12px",fontSize:12,textDecoration:"none"}}>Open</a>}
          </div>
        ))}
      </div>}

      {code&&<div style={card}>
        <div style={{padding:"14px 22px",borderBottom:"1px solid #EEF2F7",display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:13,fontWeight:800,color:C.text}}>Documents on file</span>
          <span style={{fontSize:11,fontWeight:700,color:"#1557A0",background:"#EFF6FF",borderRadius:20,padding:"2px 9px"}}>{existing.length}</span>
          <span style={{marginLeft:"auto",fontSize:11,color:C.muted,fontFamily:"monospace"}}>{code}</span>
        </div>
        {existing.length?existing.map((x,i)=>(
          <a key={x.url+i} href={x.url} target="_blank" rel="noopener noreferrer"
            style={{display:"flex",alignItems:"center",gap:10,padding:"10px 22px",borderBottom:"1px solid #F4F6FA",fontSize:12,textDecoration:"none",color:C.text}}>
            <span style={{fontSize:16}}>📄</span>
            <span style={{fontWeight:700,color:C.primary}}>{x.type}</span>
            {x.bank?<span style={{color:C.muted}}>· {x.bank}</span>:null}
            <span style={{marginLeft:"auto",color:C.muted}}>{x.date||""}</span>
          </a>
        )):<div style={{padding:"16px 22px",fontSize:12,color:C.muted}}>No documents uploaded for this project yet.</div>}
      </div>}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════
// -- TEAM & DOERS (team hierarchy + sub-step doer matrix + doer WhatsApp) --
// Firestore: settings/teamDoerCfg (config), settings/doerWaSent (dedup), settings/doerWaLog (log)
// • Project ki team = Form 1 "Assistant" (Team Engaged) ya project me chuni "Doer Team"
// • Doer = project override → Doer Matrix (kaam ↔ portal step/sub-step map) → team column
// • Events SIRF portal me user action se (step shuru / sub-step tick) — import / restore /
//   purane completed steps se kabhi message nahi. Har (project, bank, step, sub-step) ka
//   message sirf EK baar (dedup). Ek save me 12 se zyada events → bulk maana, message nahi.
// ═════════════════════════════════════════════════════════════════════
const DEFAULT_TEAM_CFG={...{"levels": ["Team Leader", "Assistant", "Sr. Article", "Jr. Article", "Doc. Assistant", "Search & Valuation", "Field Staff"], "teams": ["I - Danesh Sir", "II - Danesh Sir", "III - Mustaqueem Sir", "IV - Anubhuti Ma'am", "V - Pulkit Sir"], "members": {"I - Danesh Sir": {"Team Leader": "Danesh Sir", "Assistant": "Aanya Agrawal", "Sr. Article": "Khusal Kotak–Article", "Jr. Article": "Surykant Rathore", "Doc. Assistant": "Dharni Verma - PC", "Search & Valuation": "Ashish Sir", "Field Staff": "Khemraj"}, "II - Danesh Sir": {"Team Leader": "Danesh Sir", "Assistant": "Yes Jain", "Sr. Article": "Abhimanyu Agrawal", "Jr. Article": "Surykant Rathore", "Doc. Assistant": "Dharni Verma - PC", "Search & Valuation": "Ashish Sir", "Field Staff": "Khemraj"}, "III - Mustaqueem Sir": {"Team Leader": "Mustaqueem Sir", "Assistant": "Yes Sharma", "Sr. Article": "Mridul Tejwani-Article", "Jr. Article": "Rohit Shankar sahu", "Doc. Assistant": "Dharni Verma - PC", "Search & Valuation": "Ashish Sir", "Field Staff": "Khemraj"}, "IV - Anubhuti Ma'am": {"Team Leader": "Anubhuti Maam", "Assistant": "Gungun Mishra", "Sr. Article": "Krishna Agrawal", "Jr. Article": "", "Doc. Assistant": "Dharni Verma - PC", "Search & Valuation": "Ashish Sir", "Field Staff": "Khemraj"}, "V - Pulkit Sir": {"Team Leader": "Pulkit Sir", "Assistant": "Pulkit Sir", "Sr. Article": "Pulkit Sir", "Jr. Article": "Pulkit Sir", "Doc. Assistant": "Dharni Verma - PC", "Search & Valuation": "Pulkit Sir", "Field Staff": "Pulkit Sir"}}, "tasks": [{"name": "Primary Checklist Issue", "map": "", "doers": {"I - Danesh Sir": "Surykant Rathore", "II - Danesh Sir": "Surykant Rathore", "III - Mustaqueem Sir": "Rohit Shankar sahu", "IV - Anubhuti Ma'am": "", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Primary Checklist Document Collection", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Secondary Checklist Issue", "map": "", "doers": {"I - Danesh Sir": "Surykant Rathore", "II - Danesh Sir": "Surykant Rathore", "III - Mustaqueem Sir": "Rohit Shankar sahu", "IV - Anubhuti Ma'am": "", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Secondary Checklist Document Collection", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Further Checklist Issue -1", "map": "", "doers": {"I - Danesh Sir": "Surykant Rathore", "II - Danesh Sir": "Surykant Rathore", "III - Mustaqueem Sir": "Rohit Shankar sahu", "IV - Anubhuti Ma'am": "", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "FC1 Checklist Document Collection", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Further Checklist Issue - 2", "map": "", "doers": {"I - Danesh Sir": "Surykant Rathore", "II - Danesh Sir": "Surykant Rathore", "III - Mustaqueem Sir": "Rohit Shankar sahu", "IV - Anubhuti Ma'am": "", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "FC2 Checklist Document Collection", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Further Checklist Issue- 3", "map": "", "doers": {"I - Danesh Sir": "Surykant Rathore", "II - Danesh Sir": "Surykant Rathore", "III - Mustaqueem Sir": "Rohit Shankar sahu", "IV - Anubhuti Ma'am": "", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "FC3 Checklist Document Collection", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Further Checklist Issue- 4", "map": "", "doers": {"I - Danesh Sir": "Surykant Rathore", "II - Danesh Sir": "Surykant Rathore", "III - Mustaqueem Sir": "Rohit Shankar sahu", "IV - Anubhuti Ma'am": "", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "FC4 Checklist Document Collection", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Preparation of Set (Soft Copy)", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Dharni Verma - PC"}}, {"name": "Preparation of Set (Hard copy)", "map": "", "doers": {"I - Danesh Sir": "Dharni Verma - PC", "II - Danesh Sir": "Dharni Verma - PC", "III - Mustaqueem Sir": "Dharni Verma - PC", "IV - Anubhuti Ma'am": "Dharni Verma - PC", "V - Pulkit Sir": "Dharni Verma - PC"}}, {"name": "One Pager", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Submit Set to the Bank", "map": "", "doers": {"I - Danesh Sir": "Khemraj", "II - Danesh Sir": "Khemraj", "III - Mustaqueem Sir": "Khemraj", "IV - Anubhuti Ma'am": "Khemraj", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Receiving copy (Set)", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Project Report / CMA Preparation", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Review DPR / CMA by Team Head", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Confirmation DPR / CMA by Client", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Sent DPR / CMA to Bank", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Preparation of Board Note", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "prepration of Loan Application Form", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Initiate The Process of Search Report", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Obtain Draft Copy of Search Report", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Finalise and Obatin Complete Legal Search of Primary and Collateral", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Initiate the process of Valuation Report", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Obtain Draft Valuation Report", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Complete Valuation of Primary and Collateral Property", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Assign TEV consultant and Obtain Quotation", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Confirmation of Quotation and Sending Primary Documents (TEV)", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Obtain Draft TEV Report and Review of Report With Comments on changes", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Obtain Final TEV Report", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Assign Consultant and provide information as per Checklist for DDR and ROC Search", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Obtain DDR Report", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Obtain ROC Search Report", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Preparing Query Reply Format and Collecting Initial Documents with Reply", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Review Query by team Head and final Preparation", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Submit Query to bank with all documents", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Obtain Sanction Letter and Prepare Summary", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Discussion with Clients and Banks on sanction Terms", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Accept Sanction Letter and Prepare Amendment Letter for Revision of Terms", "map": "", "doers": {"I - Danesh Sir": "Khusal Kotak–Article", "II - Danesh Sir": "Abhimanyu Agrawal", "III - Mustaqueem Sir": "Mridul Tejwani-Article", "IV - Anubhuti Ma'am": "Krishna Agrawal", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Complete Documentation as per Sanction Letter", "map": "", "doers": {"I - Danesh Sir": "Aanya Agrawal", "II - Danesh Sir": "Yes Jain", "III - Mustaqueem Sir": "Yes Sharma", "IV - Anubhuti Ma'am": "Gungun Mishra", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Ensure Completion of Pre Disbursement Condition as mentioned in Sanction Letter", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}, {"name": "Disbursement of Term Loan", "map": "", "doers": {"I - Danesh Sir": "Danesh Sir", "II - Danesh Sir": "Danesh Sir", "III - Mustaqueem Sir": "Mustaqueem Sir", "IV - Anubhuti Ma'am": "Anubhuti Maam", "V - Pulkit Sir": "Pulkit Sir"}}]},
  phones:{},
  emails:{},               // doer ka Email (Gmail) — doer naam → email
  taskMode:"linked",       // My Tasks: "linked" = linked projects ke sab pending (pehle jaisa) · "doer" = sirf apne (doer) pending kaam
  userDoer:{},             // portal user id → doer naam ("" = naam se auto match, "__none__" = koi nahi)
  unassignedToLinked:true, // doer mode: jis kaam ka doer set nahi, wo project se linked users ko dikhe
  tlSeesTeam:false,        // doer mode: Team Leader ko apni team ke saare pending tasks (doer naam ke saath)
  userTaskOpts:{},         // user-wise (Default se alag): {linked,mine,team,unassigned} — na ho to upar wali Default setting
  sheetDoer:true,          // step shuru hone par Sheet ke Doer column me doer naam
  logDoer:true,            // Log sheet me "Doer Assigned" rows (column J = Doer)
  completeDoer:"assigned", // step complete par Sheet Doer: "assigned" (matrix doer) | "user" (mark done karne wala, purana)
  completeDoerOn:true,     // OFF = Mark Done / status sync par Sheet ka Doer column NAHI bharega (Actual/Status/Remark + Log sheet same)
  wa:{enabled:false,productId:"",phoneId:"",token:"",
    template:"🔔 *New Task Assigned*\n\nDear {doer},\n\n*Task:* {task}\n*Step:* {step}\n*Project:* {client} ({code})\n{bankLine}*Team:* {team}\n\nPlease start this task at the earliest.\n— RMA FINANCE"},
  // Email (Gmail) — Sheet Webhook (Apps Script MailApp) se, WhatsApp se alag ON/OFF
  mail:{enabled:false,
    subject:"New Task Assigned – {task} | {client} ({code})",
    template:"Dear {doer},\n\nA new task has been assigned to you.\n\nTask: {task}\nStep: {step}\nProject: {client} ({code})\n{bankLine}Team: {team}\n\nPlease start this task at the earliest.\n\nRegards,\nRMA FINANCE"},
};
const TEAM_DOC="teamDoerCfg",WA_SENT_DOC="doerWaSent",WA_LOG_DOC="doerWaLog";
const _nk=(s)=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const _teamShared={data:null,subs:new Set(),on:false};
const _OLD_WA_TPL="🔔 *Naya Kaam Assign Hua*\n\nNamaste {doer},\n\n*Kaam:* {task}\n*Step:* {step}\n*Project:* {client} ({code})\n{bankLine}*Team:* {team}\n\nKripya kaam shuru karein.\n— RMA FINANCE";
const _withTeamDefaults=(d)=>{const x={...DEFAULT_TEAM_CFG,...(d||{})};x.wa={...DEFAULT_TEAM_CFG.wa,...((d&&d.wa)||{})};if(!x.wa.template||x.wa.template===_OLD_WA_TPL)x.wa.template=DEFAULT_TEAM_CFG.wa.template;x.phones={...((d&&d.phones)||{})};x.mail={...DEFAULT_TEAM_CFG.mail,...((d&&d.mail)||{})};if(!x.mail.subject)x.mail.subject=DEFAULT_TEAM_CFG.mail.subject;if(!x.mail.template)x.mail.template=DEFAULT_TEAM_CFG.mail.template;x.emails={...((d&&d.emails)||{})};return x;};
const _publishTeamCfg=(raw)=>{_teamShared.data=_withTeamDefaults(raw);_teamShared.subs.forEach(f=>f(_teamShared.data));};
function ensureTeamListener(){
  if(_teamShared.on) return;_teamShared.on=true;
  const start=()=>{
    try{
      _fsOnSnapshot(_fsDoc(_fbDb,"settings",TEAM_DOC),
        snap=>_publishTeamCfg(snap.exists()?snap.data():null),
        err=>{console.warn("Team & Doers listener error — 5s me dobara:",err&&err.message);setTimeout(start,5000);});
    }catch(e){setTimeout(start,5000);}
  };
  start();
}
// Server se taaza config (listener ka intezaar kiye bina)
async function fetchTeamCfgFresh(){
  const snap=await _fsGetDoc(_fsDoc(_fbDb,"settings",TEAM_DOC));
  _publishTeamCfg(snap.exists()?snap.data():null);
  return getTeamCfg();
}
const getTeamCfg=()=>_teamShared.data||_withTeamDefaults(null);
function useTeamCfg(){
  const [v,setV]=useState(getTeamCfg());
  useEffect(()=>{_teamShared.subs.add(setV);ensureTeamListener();setV(getTeamCfg());return()=>{_teamShared.subs.delete(setV);};},[]);
  return v;
}
const saveTeamCfg=async(cfg)=>{
  const clean=JSON.parse(JSON.stringify(cfg));
  const ref=_fsDoc(_fbDb,"settings",TEAM_DOC);
  await _fsSetDoc(ref,clean);
  // Verify: Firestore se wapas padho (har browser / login me yahi aayega)
  const snap=await _fsGetDoc(ref);
  const got=snap.exists()?snap.data():null;
  const w1=(clean.wa||{}),w2=((got&&got.wa)||{});
  if(!got||w1.productId!==w2.productId||w1.phoneId!==w2.phoneId||w1.token!==w2.token||!!w1.enabled!==!!w2.enabled||!!((clean.mail||{}).enabled)!==!!(((got&&got.mail)||{}).enabled))
    throw new Error("Save verify failed — Firestore me data nahi mila. Internet check karke dobara Save karein.");
  _publishTeamCfg(got);
  return got;
};
// -- Resolve ----------------------------------------------------------
// Kaam ka doer kisi team ke liye: manual (Doer Matrix dropdown) → warna Level se Team Hierarchy ka member
function taskDoer(task,cfg,team){
  if(!task||!team) return "";
  const man=String((task.doers||{})[team]||"").trim();
  if(man) return man;
  return task.level?String(((cfg.members||{})[team]||{})[task.level]||"").trim():"";
}
// Level auto-detect: jis level ke members zyada teams me is kaam ke doer se match karein
function inferTaskLevel(task,cfg){
  let best="",bestN=0;
  (cfg.levels||[]).forEach(lv=>{
    let n=0;(cfg.teams||[]).forEach(tm=>{const d=_nk((task.doers||{})[tm]),m=_nk(((cfg.members||{})[tm]||{})[lv]);if(d&&m&&d===m)n++;});
    if(n>bestN){bestN=n;best=lv;}
  });
  return best;
}
function caseTeam(c,cfg){const k=_nk(c&&(c.doerTeam||c.assistant));return k?((cfg.teams||[]).find(x=>_nk(x)===k)||""):"";}
const doerKey=(stage,stepId,subId)=>stage+":"+stepId+":"+(subId==null||subId===""?"-":subId);
function resolveDoer(c,cfg,stage,stepId,subId){
  const key=doerKey(stage,stepId,subId);
  const ov=c&&c.doerOverride&&c.doerOverride[key];
  if(ov) return {name:ov,src:"project",key};
  const team=caseTeam(c,cfg);
  const task=(cfg.tasks||[]).find(t=>t.map===key);
  if(!team) return {name:"",src:"noteam",key,task:task&&task.name};
  const _td=taskDoer(task,cfg,team);
  if(_td) return {name:_td,src:"matrix",key,task:task.name};
  return {name:"",src:task?"empty":"nomap",key,task:task&&task.name};
}
// Step ka "abhi ka" doer = pehla adhoora sub-step (uska doer na ho to step-level)
function currentDoer(c,cfg,stage,step,d){
  const subs=step.subSteps||[];const sd=(d&&d.subStepsDone)||{};
  const nx=subs.find(ss=>!isSubStepOn(sd[ss.id]));
  if(nx){const r=resolveDoer(c,cfg,stage,step.id,nx.id);if(r.name)return{...r,sub:nx};}
  return resolveDoer(c,cfg,stage,step.id,null);
}
// Step complete par Sheet ka Doer = step-level doer, warna aakhri sub-step ka doer
function completionDoer(c,cfg,stage,step){
  const r=resolveDoer(c,cfg,stage,step.id,null);if(r.name) return r.name;
  const subs=step.subSteps||[];
  for(let i=subs.length-1;i>=0;i--){const x=resolveDoer(c,cfg,stage,step.id,subs[i].id);if(x.name)return x.name;}
  return "";
}
// Kaam ↔ portal step/sub-step auto-map (naam se)
function autoMapTasks(tasks,f1s,f2s){
  const opts=[];
  [["f1",f1s||[]],["f2",f2s||[]]].forEach(([st,arr])=>arr.forEach(s=>{
    opts.push({key:doerKey(st,s.id,null),n:_nk(s.name)});
    (s.subSteps||[]).forEach(ss=>opts.push({key:doerKey(st,s.id,ss.id),n:_nk(ss.name),sub:true}));
  }));
  const used=new Set((tasks||[]).map(t=>t.map).filter(Boolean));
  return (tasks||[]).map(t=>{
    if(t.map) return t;
    const n=_nk(t.name);if(!n) return t;
    let hit=opts.find(o=>o.sub&&!used.has(o.key)&&o.n===n)||opts.find(o=>!o.sub&&!used.has(o.key)&&o.n===n)
      ||opts.find(o=>o.sub&&!used.has(o.key)&&n.length>10&&(o.n.includes(n)||n.includes(o.n))&&o.n.length>10);
    if(!hit) return t;
    used.add(hit.key);return {...t,map:hit.key};
  });
}
// -- Events (sirf prev → next transition) ------------------------------
function detectDoerEvents(prev,next,f1s,f2s){
  const out=[];
  const scan=(stage,bi,steps,pf,nf)=>{
    steps.forEach(step=>{
      const pd=(pf&&pf[step.id])||{},nd=(nf&&nf[step.id])||{};
      if(nd.status==="Completed"||nd.status==="N/A"||nd.status==="Drop Project") return;
      const subs=step.subSteps||[];const psd=pd.subStepsDone||{},nsd=nd.subStepsDone||{};
      const firstOpen=()=>subs.find(ss=>!isSubStepOn(nsd[ss.id]))||null;
      // 1) Step shuru (Planned date pehli baar lagi)
      if(!pd.planned&&nd.planned){out.push({stage,bi,step,sub:subs.length?firstOpen():null});return;}
      // 2) Sub-step tick hua → agla adhoora sub-step
      if(subs.length){
        const justDone=subs.some(ss=>!isSubStepOn(psd[ss.id])&&isSubStepOn(nsd[ss.id]));
        if(justDone){const nx=firstOpen();if(nx)out.push({stage,bi,step,sub:nx});}
      }
    });
  };
  scan("f1",null,f1s||[],prev&&prev.fms1,next&&next.fms1);
  if(next&&next.form2Submitted){
    const banks=(next.form2Data&&next.form2Data.banks)||[];
    banks.forEach((b,bi)=>{
      const nb=(next.bankFms2&&next.bankFms2[bi])||{};
      if(Object.values(nb).some(x=>x&&x.status==="Drop Project")) return;
      scan("f2",bi,f2s||[],prev&&prev.bankFms2&&prev.bankFms2[bi],nb);
    });
  }
  return out;
}
const _bankLbl=(c,bi)=>{const b=((c&&c.form2Data&&c.form2Data.banks)||[])[bi]||{};return (b.bank||"")+(b.branch?(" – "+b.branch):"");};
const waPhone=(p)=>{let d=String(p||"").replace(/\D/g,"");if(d.length===10)d="91"+d;if(d.length===11&&d[0]==="0")d="91"+d.slice(1);return d.length>=11?d:"";};
async function appendWaLog(entry){
  try{
    const ref=_fsDoc(_fbDb,"settings",WA_LOG_DOC);
    const snap=await _fsGetDoc(ref);
    const items=((snap.exists()&&snap.data().items)||[]);
    await _fsSetDoc(ref,{items:[{...entry,at:new Date().toLocaleString("en-IN")},...items].slice(0,300)});
  }catch(_){}
}
async function sendDoerWhatsApp(wa,to,message){
  const r=await fetch("/api/wa-send",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({productId:wa.productId,phoneId:wa.phoneId,token:wa.token,to,message})});
  let d=null;try{d=await r.json();}catch(_){}
  if(!r.ok||!d||d.success===false) throw new Error((d&&d.error)||("HTTP "+r.status));
  return d;
}
let _waQueue=Promise.resolve();
const _queueWa=(fn)=>{_waQueue=_waQueue.then(fn).then(()=>new Promise(r=>setTimeout(r,1500))).catch(()=>{});return _waQueue;};
// Email (Gmail) — Sheet Webhook ke DOER_MAIL se (Apps Script MailApp), ek-ek karke
const doerEmail=(e)=>{const v=String(e||"").trim();return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v)?v:"";};
async function sendDoerMail(to,subject,body){
  if(!getSheetWebhookUrl()) throw new Error("Sheet Webhook URL set nahi hai");
  const mailId=Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8);
  const d=await sendToRawDataSheet("DOER_MAIL",{mailId,to,subject,body,senderName:"RMA FINANCE"});
  if(!d) throw new Error("Webhook se response nahi mila (internet / webhook URL / Apps Script update check karein)");
  if(d.success===false) throw new Error(d.error||"Mail failed");
  return d;
}
let _mailQueue=Promise.resolve();
const _queueMail=(fn)=>{_mailQueue=_mailQueue.then(fn).then(()=>new Promise(r=>setTimeout(r,1000))).catch(()=>{});return _mailQueue;};
// Sheet Doer column likhna — FMS1/FMS2 ki row RAW DATA / RAW DATA2 se thodi der baad banti hai
// (Form 1 / Bank Submit ke turant baad "row nahi mili"). Isliye sirf us error pe dobara koshish.
async function sendSheetDoerWithRetry(type,payload){
  const waits=[0,15,45,120,240];
  for(let i=0;i<waits.length;i++){
    if(waits[i]) await new Promise(r=>setTimeout(r,waits[i]*1000));
    let x=null;
    try{x=await sendToRawDataSheet(type,{...payload,_doerFixed:true});}catch(_){x=null;}
    if(x&&x.success!==false) return true;
    const err=(x&&x.error)||"";
    const notYet=/nahi mil|not found|no row/i.test(err);
    if(x&&!notYet){console.warn("Sheet doer update failed:",err);return false;} // dusri galti → retry ka fayda nahi
    if(i===waits.length-1){console.warn("Sheet doer update failed (retries ke baad):",err||"no response",payload.clientJobCode,payload.bankLabel||"","Step "+payload.stepNumber);return false;}
  }
  return false;
}
// Dedup claim (transaction jaisa: padho → jo nahi bheje unhe mark karo)
async function claimWaKeys(caseId,keys){
  const ref=_fsDoc(_fbDb,"settings",WA_SENT_DOC);
  const snap=await _fsGetDoc(ref);
  const sent=((snap.exists()&&snap.data()[caseId])||{});
  const fresh=keys.filter(k=>!sent[k]);
  if(!fresh.length) return [];
  const now=new Date().toISOString();
  await _fsSetDoc(ref,{[caseId]:fresh.reduce((a,k)=>({...a,[k]:now}),{})},{merge:true});
  return fresh;
}
const fillWaTemplate=(tpl,v)=>String(tpl||"").replace(/\{(\w+)\}/g,(m,k)=>v[k]!=null?v[k]:m);
async function processDoerEvents(prev,next){
  try{
    if(!next||!next.id) return;
    ensureTeamListener();
    const cfg=getTeamCfg();const wa=cfg.wa||{};
    const waOn=!!(wa.enabled&&wa.productId&&wa.phoneId&&wa.token);
    const mail=cfg.mail||{};const mailOn=!!(mail.enabled&&getSheetWebhookUrl());
    const msgOn=waOn||mailOn;
    const logOn=cfg.logDoer!==false;
    if(!msgOn&&cfg.sheetDoer===false&&!logOn) return;
    const evs=detectDoerEvents(prev,next,getFms1Steps(),getFms2Steps());
    if(!evs.length) return;
    if(evs.length>12){appendWaLog({status:"SKIPPED",client:next.clientName||"",note:"Bulk change ("+evs.length+" steps ek saath) — anti-spam, koi message nahi"});return;}
    const team=caseTeam(next,cfg);
    const groups={};const logRows=[];
    evs.forEach(ev=>{
      const r=ev.sub?resolveDoer(next,cfg,ev.stage,ev.step.id,ev.sub.id):resolveDoer(next,cfg,ev.stage,ev.step.id,null);
      const doer=r.name||(ev.sub?resolveDoer(next,cfg,ev.stage,ev.step.id,null).name:"");
      const bank=ev.bi!=null?_bankLbl(next,ev.bi):"";
      // Sheet Doer column — step-level (jis sub-step/step ka abhi kaam hai uska doer)
      if(cfg.sheetDoer!==false&&doer&&next.clientJobCode){
        sendSheetDoerWithRetry(ev.stage==="f1"?"FMS1_UPDATE":"FMS2_UPDATE",{clientJobCode:next.clientJobCode,stepNumber:ev.step.id,doer,bankLabel:bank});
      }
      // Log sheet: "Doer Assigned" row (har project+bank+step+sub-step sirf ek baar)
      if(logOn&&doer) logRows.push({key:"L|"+ev.stage+"|"+(ev.bi!=null?ev.bi:"-")+"|"+ev.step.id+"|"+(ev.sub?ev.sub.id:"-"),entry:{
        timestamp:new Date().toLocaleString("en-IN"),clientJobCode:next.clientJobCode||next.id||"",caseId:next.id,clientName:next.clientName||"",
        fmsStage:ev.stage==="f1"?"FMS1":"FMS2",bankLabel:bank,stepName:ev.step.name,subStepName:ev.sub?ev.sub.name:"",
        action:"Doer Assigned",user:((window.__FMS_CURRENT_USER__||{}).name)||((window.__FMS_CURRENT_USER__||{}).username)||"",doer}});
      if(!msgOn) return;
      const task=ev.sub?ev.sub.name:ev.step.name;
      const gk=_nk(doer)+"|"+ev.stage+"|"+ev.step.id+"|"+(ev.sub?ev.sub.id:"-");
      const g=groups[gk]||(groups[gk]={doer,task,step:ev.step,stage:ev.stage,banks:[],keys:[]});
      if(bank) g.banks.push(bank);
      g.keys.push(ev.stage+"|"+(ev.bi!=null?ev.bi:"-")+"|"+ev.step.id+"|"+(ev.sub?ev.sub.id:"-"));
    });
    if(logRows.length){
      try{const fresh=await claimWaKeys(next.id,logRows.map(x=>x.key));logRows.filter(x=>fresh.includes(x.key)).forEach(x=>sendLogToSheet(x.entry));}
      catch(e){console.warn("Doer Assigned log failed:",e);}
    }
    if(!msgOn) return;
    for(const g of Object.values(groups)){
      const base={client:next.clientName||"",code:next.clientJobCode||"",task:g.task,step:"Step "+g.step.id+" – "+g.step.name,team};
      if(!g.doer){appendWaLog({status:"SKIPPED",...base,channel:[waOn&&"WhatsApp",mailOn&&"Email"].filter(Boolean).join(" + "),note:"Doer set nahi hai"});continue;}
      // ── Email (Gmail) — WhatsApp se alag dedup key ("M|…"), alag ON/OFF ──
      if(mailOn){
        const toM=doerEmail((cfg.emails||{})[g.doer]);
        if(!toM) appendWaLog({status:"SKIPPED",...base,channel:"Email",doer:g.doer,note:"Doer ka Email nahi hai"});
        else{
          let freshM=[];
          try{freshM=await claimWaKeys(next.id,g.keys.map(k=>"M|"+k));}catch(e){appendWaLog({status:"ERROR",...base,channel:"Email",doer:g.doer,note:"Dedup check failed: "+e.message});freshM=null;}
          if(freshM&&freshM.length){
            const banksM=[...new Set(g.banks)];
            const vM={...base,doer:g.doer,bank:banksM.join(", "),bankLine:banksM.length?"Bank: "+banksM.join(", ")+"\n":""};
            const subj=fillWaTemplate(mail.subject||DEFAULT_TEAM_CFG.mail.subject,vM);
            const bodyM=fillWaTemplate(mail.template||DEFAULT_TEAM_CFG.mail.template,vM);
            _queueMail(async()=>{
              try{await sendDoerMail(toM,subj,bodyM);appendWaLog({status:"SENT",...base,channel:"Email",doer:g.doer,to:toM,bank:banksM.join(", ")});}
              catch(e){appendWaLog({status:"ERROR",...base,channel:"Email",doer:g.doer,to:toM,note:e.message});}
            });
          }
        }
      }
      if(!waOn) continue;
      const to=waPhone((cfg.phones||{})[g.doer]);
      if(!to){appendWaLog({status:"SKIPPED",...base,channel:"WhatsApp",doer:g.doer,note:"Doer ka WhatsApp number nahi hai"});continue;}
      let fresh=[];
      try{fresh=await claimWaKeys(next.id,g.keys);}catch(e){appendWaLog({status:"ERROR",...base,channel:"WhatsApp",doer:g.doer,note:"Dedup check failed: "+e.message});continue;}
      if(!fresh.length) continue; // pehle hi bheja ja chuka
      const banks=[...new Set(g.banks)];
      const message=fillWaTemplate(wa.template||DEFAULT_TEAM_CFG.wa.template,{...base,doer:g.doer,bank:banks.join(", "),bankLine:banks.length?"*Bank:* "+banks.join(", ")+"\n":""});
      _queueWa(async()=>{
        try{await sendDoerWhatsApp(wa,to,message);appendWaLog({status:"SENT",...base,channel:"WhatsApp",doer:g.doer,to,bank:banks.join(", ")});}
        catch(e){appendWaLog({status:"ERROR",...base,channel:"WhatsApp",doer:g.doer,to,note:e.message});}
      });
    }
  }catch(e){console.error("Doer notify failed:",e);}
}
// Log row ka doer: sub-step ho to uska, warna step ka (complete wala rule)
function _logDoerFor(entry){
  const stage=entry.fmsStage==="FMS1"?"f1":entry.fmsStage==="FMS2"?"f2":"";
  if(!stage||!entry.stepName) return "";
  const cfg=getTeamCfg();
  const cases=((window.__FMS_FIREBASE__||{}).cases)||[];
  const c=cases.find(x=>(entry.caseId&&x.id===entry.caseId)||(_nk(x.clientJobCode)&&_nk(x.clientJobCode)===_nk(entry.clientJobCode)));
  if(!c) return "";
  const step=(stage==="f1"?getFms1Steps():getFms2Steps()).find(s=>_nk(s.name)===_nk(entry.stepName));
  if(!step) return "";
  if(entry.subStepName){
    const ss=(step.subSteps||[]).find(x=>_nk(x.name)===_nk(entry.subStepName));
    if(ss){const r=resolveDoer(c,cfg,stage,step.id,ss.id);if(r.name)return r.name;}
    return resolveDoer(c,cfg,stage,step.id,null).name||"";
  }
  return completionDoer(c,cfg,stage,step);
}
// sendToRawDataSheet ke liye: step complete par Sheet Doer = assigned doer
function _completionDoerFor(type,payload){
  const cfg=getTeamCfg();if(cfg.completeDoer==="user") return "";
  const cases=((window.__FMS_FIREBASE__||{}).cases)||[];
  const c=cases.find(x=>_nk(x.clientJobCode)&&_nk(x.clientJobCode)===_nk(payload.clientJobCode));if(!c) return "";
  const stage=type==="FMS1_UPDATE"?"f1":"f2";
  const step=(stage==="f1"?getFms1Steps():getFms2Steps()).find(s=>String(s.id)===String(payload.stepNumber));if(!step) return "";
  return completionDoer(c,cfg,stage,step);
}
// -- UI: Doer chip (step / sub-step / My Tasks) ---------------------------
function DoerChip({c,stage,stepId,subId,step,d,canSet,onSet,current}){
  const cfg=useTeamCfg();
  const [edit,setEdit]=useState(false);
  if(!c) return null;
  const r=current&&step?currentDoer(c,cfg,stage,step,d):resolveDoer(c,cfg,stage,stepId,subId);
  const key=current?(r.key||doerKey(stage,stepId,null)):doerKey(stage,stepId,subId);
  const team=caseTeam(c,cfg);
  const col=r.src==="project"?{c:"#6D28D9",b:"#F5F3FF",bd:"#DDD6FE"}:r.name?{c:"#0369A1",b:"#F0F9FF",bd:"#BAE6FD"}:{c:"#94A3B8",b:"#F8FAFC",bd:"#E2E8F0"};
  const label=r.name||(r.src==="noteam"?"Team not set":"No doer");
  if(edit&&canSet&&onSet){
    const mem=team?Object.values((cfg.members||{})[team]||{}).filter(Boolean):[];
    const all=[...new Set([...mem,...Object.values(cfg.members||{}).flatMap(m=>Object.values(m||{})).filter(Boolean)])];
    return(
      <span onClick={e=>e.stopPropagation()} style={{display:"inline-flex",alignItems:"center",gap:4}}>
        <select autoFocus defaultValue={(c.doerOverride&&c.doerOverride[key])||""} onChange={e=>{onSet(key,e.target.value);setEdit(false);}} onBlur={()=>setEdit(false)}
          style={{fontSize:11,padding:"2px 6px",borderRadius:6,border:"1px solid #C4B5FD",fontFamily:"inherit",maxWidth:200}}>
          <option value="">Default (matrix){r.src!=="project"&&r.name?" — "+r.name:""}</option>
          {mem.length>0&&<optgroup label={"Team "+team}>{[...new Set(mem)].map(n=><option key={"t"+n} value={n}>{n}</option>)}</optgroup>}
          <optgroup label="All members">{all.map(n=><option key={"a"+n} value={n}>{n}</option>)}</optgroup>
        </select>
      </span>
    );
  }
  return(
    <span onClick={e=>{if(canSet&&onSet){e.stopPropagation();setEdit(true);}}}
      title={(r.task?"Kaam: "+r.task+"\n":"")+(r.src==="project"?"Is project ke liye set doer":r.src==="matrix"?"Team matrix ("+team+")":r.src==="noteam"?"Project ki team set nahi (Form 1 Assistant / Doer Team)":"Doer matrix me map nahi")+(canSet&&onSet?"\nClick to change":"")}
      style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:10,fontWeight:700,color:col.c,background:col.b,border:"1px solid "+col.bd,padding:"2px 8px",borderRadius:20,whiteSpace:"nowrap",cursor:canSet&&onSet?"pointer":"default",flexShrink:0}}>
      👤 {label}{r.src==="project"?" ★":""}
    </span>
  );
}
const _setDoerOverride=(c,key,name)=>{const o={...((c&&c.doerOverride)||{})};if(name)o[key]=name;else delete o[key];return o;};

// -- ADMIN: TEAM & DOERS PAGE -----------------------------------------------
function TeamDoersPage({fms1Steps,fms2Steps,onSaveCfg,users}){
  const live=useTeamCfg();
  const [cfg,setCfg]=useState(live);
  const [dirty,setDirty]=useState(false);
  const [tab,setTab]=useState("matrix");
  const [msg,setMsg]=useState("");
  const [busy,setBusy]=useState(false);
  const [paste,setPaste]=useState("");
  const [tst,setTst]=useState({to:"",st:""});
  const [tstM,setTstM]=useState({to:"",st:""});
  const [log,setLog]=useState([]);
  const [showTok,setShowTok]=useState(false);
  const [editHdr,setEditHdr]=useState(false); // Doer Matrix "Kaam (Task)" header edit
  useEffect(()=>{if(!dirty)setCfg(live);},[live,dirty]);
  // Page khulte hi server se taaza (cache / listener pe nirbhar nahi)
  const [loadSt,setLoadSt]=useState("loading");
  useEffect(()=>{let ok=true;fetchTeamCfgFresh().then(()=>{if(ok)setLoadSt("ok");}).catch(e=>{if(ok)setLoadSt("⚠ Server se load nahi hua: "+(e&&e.message?e.message:"")+" — internet check karein");});return()=>{ok=false;};},[]);
  useEffect(()=>{if(tab!=="log")return;const un=_fsOnSnapshot(_fsDoc(_fbDb,"settings",WA_LOG_DOC),s=>setLog((s.exists()&&s.data().items)||[]),()=>{});return()=>un();},[tab]);
  const upd=(fn)=>{setCfg(p=>{const n=fn(JSON.parse(JSON.stringify(p)));return n;});setDirty(true);setMsg("");};
  const save=async()=>{setBusy(true);setMsg("");try{const got=await (onSaveCfg||saveTeamCfg)(cfg);if(got)setCfg(_withTeamDefaults(got));setDirty(false);setMsg("✓ Saved & verified — har login / browser me yahi dikhega");}catch(e){setMsg("⚠ "+(e&&e.message?e.message:"Save failed"));}finally{setBusy(false);}};
  const teams=cfg.teams||[],levels=cfg.levels||[];
  const stepOpts=useMemo(()=>{const o=[];[["f1",fms1Steps||[],"FMS1"],["f2",fms2Steps||[],"FMS2"]].forEach(([st,arr,lb])=>arr.forEach(s=>{o.push({k:doerKey(st,s.id,null),l:lb+" · S"+s.id+" "+s.name+" (whole step)"});(s.subSteps||[]).forEach(ss=>o.push({k:doerKey(st,s.id,ss.id),l:"   S"+s.id+" › "+ss.name}));}));return o;},[fms1Steps,fms2Steps]);
  const unmapped=(cfg.tasks||[]).filter(t=>!t.map||!stepOpts.some(o=>o.k===t.map)).length;
  // Team Hierarchy se: team ke members (level ke saath), ek naam ek baar
  const teamMembers=(tm)=>{const out=[];const seen=new Set();levels.forEach(lv=>{const n=String(((cfg.members||{})[tm]||{})[lv]||"").trim();if(n&&!seen.has(_nk(n))){seen.add(_nk(n));out.push({n,lv});}});return out;};
  const filledCount=(t)=>teams.filter(tm=>taskDoer(t,cfg,tm)).length;
  // Level set karo: jo manual naam ab Level se hi aa raha hai use "Auto" kar do (hierarchy badle to apne aap update)
  const setTaskLevel=(c,i,lv)=>{const t=c.tasks[i];t.level=lv;const d={...(t.doers||{})};
    (c.teams||[]).forEach(tm=>{const auto=lv?String(((c.members||{})[tm]||{})[lv]||"").trim():"";if(auto&&_nk(d[tm])===_nk(auto))delete d[tm];});t.doers=d;};
  const noLevel=(cfg.tasks||[]).filter(t=>!t.level).length;
  const allNames=[...new Set([...Object.values(cfg.members||{}).flatMap(m=>Object.values(m||{})),...(cfg.tasks||[]).flatMap(t=>Object.values(t.doers||{}))].map(x=>String(x||"").trim()).filter(Boolean))].sort();
  const importPaste=()=>{
    const rows=paste.split(/\r?\n/).map(l=>l.split("\t").map(x=>x.replace(/\s+/g," ").replace(/^"|"$/g,"").trim()));
    const hdr=rows.findIndex(r=>r.slice(1).filter(Boolean).length>=2&&r.slice(1).some(x=>teams.some(t=>_nk(t)===_nk(x))));
    if(hdr<0){alert("Header row nahi mili — pehli line me team naam (I - Danesh Sir …) hone chahiye.");return;}
    const cols=rows[hdr].slice(1).map(x=>teams.find(t=>_nk(t)===_nk(x))||"");
    const old=cfg.tasks||[];
    const tasks=rows.slice(hdr+1).filter(r=>r[0]).map(r=>{const prevT=old.find(t=>_nk(t.name)===_nk(r[0]));const doers={};cols.forEach((t,i)=>{if(t&&r[i+1])doers[t]=r[i+1];});return {name:r[0],map:prevT?prevT.map:"",level:prevT?(prevT.level||""):"",doers};});
    if(!tasks.length){alert("Koi kaam nahi mila.");return;}
    upd(c=>{c.tasks=autoMapTasks(tasks,fms1Steps,fms2Steps);c.tasks.forEach((t,i)=>{const lv=t.level||inferTaskLevel(t,c);if(lv)setTaskLevel(c,i,lv);});return c;});setPaste("");setMsg("✓ "+tasks.length+" kaam import hue — Save karein");
  };
  const testSend=async()=>{
    const to=waPhone(tst.to);if(!to){setTst(p=>({...p,st:"⚠ Valid number daalein"}));return;}
    setTst(p=>({...p,st:"Sending…"}));
    try{await sendDoerWhatsApp(cfg.wa,to,"✅ FMS Portal — Doer WhatsApp test message.\n— RMA FINANCE");setTst(p=>({...p,st:"✓ Sent"}));}
    catch(e){setTst(p=>({...p,st:"⚠ "+e.message}));}
  };
  const testMail=async()=>{
    const to=doerEmail(tstM.to);if(!to){setTstM(p=>({...p,st:"⚠ Valid email daalein"}));return;}
    setTstM(p=>({...p,st:"Sending…"}));
    try{await sendDoerMail(to,"FMS Portal — Doer Email test","✅ FMS Portal — Doer Email test message.\n\nRegards,\nRMA FINANCE");setTstM(p=>({...p,st:"✓ Sent — inbox / spam check karein"}));}
    catch(e){setTstM(p=>({...p,st:"⚠ "+e.message}));}
  };
  const card={background:"#fff",borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",border:"1px solid #E3EAF4",padding:20,marginBottom:16};
  const th={fontSize:11,fontWeight:800,color:"#475569",background:"#F1F5F9",padding:"10px 10px",textAlign:"left",position:"sticky",top:0,zIndex:1,whiteSpace:"nowrap",borderBottom:"2px solid #E2E8F0",textTransform:"uppercase",letterSpacing:"0.3px"};
  const td={padding:"5px 8px",borderBottom:"1px solid #F1F5F9",verticalAlign:"middle"};
  const cin={...inp,padding:"6px 8px",fontSize:12};
  const TABS=[["matrix","Doer Matrix"],["hier","Team Hierarchy"],["phones","Contacts (WhatsApp / Email)"],["wa","WhatsApp (Maytapi)"],["mail","Email (Gmail)"],["access","My Tasks Access"],["log","Message Log"]];
  const mailEn=!!(cfg.mail&&cfg.mail.enabled);
  return(
    <div style={{maxWidth:1200,margin:"0 auto"}}>
      <div style={{...card,display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",padding:"16px 20px"}}>
        <div style={{flex:1,minWidth:240}}>
          <div style={{fontSize:17,fontWeight:800,color:C.text}}>Team & Doers</div>
          <div style={{fontSize:12,color:C.muted,marginTop:3}}>Team-wise kaam ka doer · project me apne aap · Sheet Doer column · doer ko WhatsApp / Email</div>
        </div>
        <span style={{fontSize:11,fontWeight:800,padding:"4px 10px",borderRadius:20,background:cfg.wa&&cfg.wa.enabled?"#DCFCE7":"#F1F5F9",color:cfg.wa&&cfg.wa.enabled?"#166534":"#64748B"}}>WhatsApp {cfg.wa&&cfg.wa.enabled?"ON":"OFF"}</span>
        <span style={{fontSize:11,fontWeight:800,padding:"4px 10px",borderRadius:20,background:mailEn?"#DBEAFE":"#F1F5F9",color:mailEn?"#1E40AF":"#64748B"}}>Email {mailEn?"ON":"OFF"}</span>
        {loadSt==="loading"&&<span style={{fontSize:12,color:C.muted}}>Loading saved settings…</span>}
        {loadSt!=="loading"&&loadSt!=="ok"&&<span style={{fontSize:12,fontWeight:700,color:"#B91C1C"}}>{loadSt}</span>}
        {msg&&<span style={{fontSize:12,fontWeight:700,color:msg.startsWith("✓")?"#166534":"#B91C1C"}}>{msg}</span>}
        {dirty&&!busy&&<span style={{fontSize:11,fontWeight:700,color:"#B45309"}}>● Unsaved changes</span>}
        <button style={{...btn("primary"),opacity:dirty&&!busy?1:0.5}} disabled={!dirty||busy} onClick={save}><Ic n="save" s={14} c="#fff"/>{busy?" Saving…":" Save"}</button>
      </div>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
        {TABS.map(([k,l])=><button key={k} onClick={()=>setTab(k)} style={{...btn(tab===k?"primary":"outline"),padding:"7px 14px",fontSize:12}}>{l}{k==="matrix"&&unmapped>0?" ("+unmapped+" unmapped)":""}</button>)}
      </div>

      {tab==="matrix"&&<div style={card}>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginBottom:12}}>
          <div style={{fontSize:12,color:C.muted,flex:1,minWidth:260,lineHeight:1.6}}>Har kaam ko step / sub-step se map karein aur <strong>Level</strong> chunein — har team me us level ka member (Team Hierarchy se) <strong>apne aap doer</strong> ban jaata hai. Kisi team ke liye alag chahiye to dropdown se badlein.
            <span style={{display:"inline-flex",gap:6,marginLeft:6,flexWrap:"wrap"}}>
              <span style={{fontSize:10,fontWeight:700,padding:"1px 8px",borderRadius:20,background:"#F0F9FF",border:"1px solid #BAE6FD",color:"#0369A1"}}>Auto (Level se)</span>
              <span style={{fontSize:10,fontWeight:700,padding:"1px 8px",borderRadius:20,background:"#F5F3FF",border:"1px solid #DDD6FE",color:"#6D28D9"}}>Manual</span>
              <span style={{fontSize:10,fontWeight:700,padding:"1px 8px",borderRadius:20,background:"#FFFBEB",border:"1px solid #FCD34D",color:"#B45309"}}>Not in team / unmapped</span>
              <span style={{fontSize:10,fontWeight:700,padding:"1px 8px",borderRadius:20,background:"#F8FAFC",border:"1px solid #E2E8F0",color:"#94A3B8"}}>Empty</span>
            </span>
            {unmapped>0&&<div style={{color:"#B45309",fontWeight:600}}>{unmapped} kaam abhi map nahi hain — unka doer project me nahi dikhega.</div>}
          </div>
          <button style={{...btn("outline"),fontSize:12}} onClick={()=>upd(c=>{c.tasks=autoMapTasks(c.tasks||[],fms1Steps,fms2Steps);return c;})}>⚡ Auto-map by name</button>
          <button style={{...btn("outline"),fontSize:12}} title="Har kaam ka Level maujooda doer naamon se pehchano (sirf jinka Level khaali hai)"
            onClick={()=>upd(c=>{(c.tasks||[]).forEach((t,i)=>{if(!t.level){const lv=inferTaskLevel(t,c);if(lv)setTaskLevel(c,i,lv);}});return c;})}>⚡ Auto-detect levels{noLevel?" ("+noLevel+")":""}</button>
          <button style={{...btn("outline"),fontSize:12}} onClick={()=>upd(c=>{c.tasks=[...(c.tasks||[]),{name:"New task",map:"",doers:{}}];return c;})}>+ Add task</button>
        </div>
        <div style={{overflow:"auto",maxHeight:"62vh",border:"1px solid #E2E8F0",borderRadius:10}}>
          <table style={{borderCollapse:"collapse",width:"100%",fontSize:12}}>
            <thead><tr>
              <th style={{...th,width:36,textAlign:"center"}}>#</th>
              <th style={{...th,left:0,zIndex:2}}>
                {editHdr?(
                  <input autoFocus defaultValue={cfg.taskHeader||"Kaam (Task)"}
                    onBlur={e=>{const v=e.target.value.trim();upd(c=>{c.taskHeader=v||"Kaam (Task)";return c;});setEditHdr(false);}}
                    onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();if(e.key==="Escape")setEditHdr(false);}}
                    style={{...cin,height:28,fontSize:11,fontWeight:800,textTransform:"uppercase",minWidth:180}}/>
                ):(
                  <span onClick={()=>setEditHdr(true)} title="Header ka naam badlein" style={{cursor:"pointer",display:"inline-flex",alignItems:"center",gap:6}}>
                    {cfg.taskHeader||"Kaam (Task)"}<span style={{fontSize:11,opacity:0.6}}>✏️</span>
                  </span>
                )}
              </th>
              <th style={th}>Portal Step / Sub-step</th>
              <th style={{...th,minWidth:150}} title="Is level ka member har team me apne aap doer">Level (auto doer)</th>
              {teams.map(t=>{const lead=((cfg.members||{})[t]||{})["Team Leader"]||"";return(
                <th key={t} style={{...th,minWidth:170}}>
                  <div style={{fontSize:11,fontWeight:800,color:"#1E3A8A"}}>{t}</div>
                  <div style={{fontSize:10,fontWeight:600,color:"#64748B",textTransform:"none",marginTop:2}}>{teamMembers(t).length} members{lead?" · TL: "+lead:""}</div>
                </th>);})}
              <th style={{...th,width:36}}></th>
            </tr></thead>
            <tbody>{(cfg.tasks||[]).map((t,i)=>{const ok=t.map&&stepOpts.some(o=>o.k===t.map);return(
              <tr key={i} style={{background:ok?(i%2?"#FBFCFE":"#fff"):"#FFFBEB"}}>
                <td style={{...td,color:"#94A3B8",textAlign:"center",fontWeight:700,fontSize:11}}>{i+1}</td>
                <td style={td}><div style={{display:"flex",alignItems:"center",gap:6}}>
                  <input style={{...cin,minWidth:230,fontWeight:600}} value={t.name} onChange={e=>upd(c=>{c.tasks[i].name=e.target.value;return c;})}/>
                  <span title="Kitni teams me doer set hai" style={{fontSize:10,fontWeight:800,whiteSpace:"nowrap",padding:"2px 7px",borderRadius:20,background:filledCount(t)===teams.length?"#DCFCE7":"#F1F5F9",color:filledCount(t)===teams.length?"#166534":"#64748B"}}>{filledCount(t)}/{teams.length}</span>
                </div></td>
                <td style={td}><select style={{...cin,minWidth:240,borderColor:ok?"#BBF7D0":"#FCD34D"}} value={ok?t.map:""} onChange={e=>upd(c=>{c.tasks[i].map=e.target.value;return c;})}>
                  <option value="">— Not mapped —</option>{stepOpts.map(o=><option key={o.k} value={o.k}>{o.l}</option>)}</select></td>
                <td style={td}>
                  <select value={t.level||""} onChange={e=>upd(c=>{setTaskLevel(c,i,e.target.value);return c;})}
                    style={{...cin,minWidth:140,height:32,fontWeight:t.level?700:400,color:t.level?"#3730A3":"#94A3B8",background:t.level?"#EEF2FF":"#F8FAFC",borderColor:t.level?"#C7D2FE":"#E2E8F0"}}>
                    <option value="">— No level —</option>
                    {levels.map(lv=><option key={lv} value={lv}>{lv}</option>)}
                  </select>
                </td>
                {teams.map(tm=>{
                  const man=String((t.doers||{})[tm]||"").trim();
                  const auto=t.level?String(((cfg.members||{})[tm]||{})[t.level]||"").trim():"";
                  const eff=man||auto;
                  const mem=teamMembers(tm);
                  const inTeam=!man||mem.some(m=>_nk(m.n)===_nk(man));
                  const isManual=!!man&&_nk(man)!==_nk(auto);
                  const st=!eff?{c:"#94A3B8",b:"#F8FAFC",bd:"#E2E8F0"}:!inTeam?{c:"#B45309",b:"#FFFBEB",bd:"#FCD34D"}:isManual?{c:"#6D28D9",b:"#F5F3FF",bd:"#DDD6FE"}:{c:"#0F172A",b:"#F0F9FF",bd:"#BAE6FD"};
                  return(
                  <td key={tm} style={td}>
                    <select value={isManual||!inTeam?man:""} onChange={e=>upd(c=>{const d={...(c.tasks[i].doers||{})};if(e.target.value&&_nk(e.target.value)!==_nk(auto))d[tm]=e.target.value;else delete d[tm];c.tasks[i].doers=d;return c;})}
                      title={eff?(eff+(isManual?" — manual (is team ke liye)":auto?" — auto ("+t.level+")":"")+(inTeam?"":" — Team Hierarchy me nahi")):"Doer chunein"}
                      style={{...cin,minWidth:165,height:32,cursor:"pointer",fontWeight:eff?600:400,color:st.c,background:st.b,borderColor:st.bd}}>
                      <option value="">{auto?"Auto: "+auto:t.level?"Auto: — ("+t.level+" khaali)":"— Select doer —"}</option>
                      {mem.map(m=><option key={m.n} value={m.n}>{m.n}  ·  {m.lv}</option>)}
                      {!inTeam&&<option value={man}>{man} (not in team)</option>}
                    </select>
                  </td>);})}
                <td style={td}><button title="Remove" onClick={()=>upd(c=>{c.tasks.splice(i,1);return c;})} style={{...btn("ghost"),padding:"4px 8px",color:"#B91C1C"}}>✕</button></td>
              </tr>);})}</tbody>
          </table>
        </div>
        <details style={{marginTop:14}}>
          <summary style={{fontSize:12,fontWeight:700,color:C.primary,cursor:"pointer"}}>Google Sheet se paste karke update karein</summary>
          <div style={{fontSize:11,color:C.muted,margin:"8px 0"}}>Sheet me "Steps | I - Danesh Sir | II - Danesh Sir …" wala hissa copy karke yahan paste karein. Purani mapping naam se bani rahegi.</div>
          <textarea value={paste} onChange={e=>setPaste(e.target.value)} rows={6} style={{...inp,fontFamily:"monospace",fontSize:11}} placeholder={"Steps\tI - Danesh Sir\tII - Danesh Sir\t...\nPrimary Checklist Issue\tSurykant Rathore\t..."}/>
          <button style={{...btn("outline"),fontSize:12,marginTop:8}} disabled={!paste.trim()} onClick={importPaste}>Import</button>
        </details>
      </div>}

      {tab==="hier"&&<div style={card}>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginBottom:12}}>
          <div style={{fontSize:12,color:C.muted,flex:1,lineHeight:1.6}}>Team-wise hierarchy. Doer Matrix me jis kaam ka <strong>Level</strong> (jaise Jr. Article) set hai, har team me us level ka member <strong>apne aap doer</strong> ban jaata hai — yahan naam badlo, sab kaamon me update.</div>
          <button style={{...btn("outline"),fontSize:12}} onClick={()=>{const n=prompt("New level name (e.g. Article):");if(n&&n.trim())upd(c=>{if(!c.levels.includes(n.trim()))c.levels.push(n.trim());return c;});}}>+ Add level</button>
          <button style={{...btn("outline"),fontSize:12}} onClick={()=>{const n=prompt("New team name (e.g. VI - Name Sir):");if(n&&n.trim())upd(c=>{if(!c.teams.includes(n.trim())){c.teams.push(n.trim());c.members[n.trim()]={};}return c;});}}>+ Add team</button>
        </div>
        <div style={{overflow:"auto",border:"1px solid #E2E8F0",borderRadius:10}}>
          <table style={{borderCollapse:"collapse",width:"100%",fontSize:12}}>
            <thead><tr><th style={th}>Level</th>{teams.map(t=><th key={t} style={th}>{t}</th>)}</tr></thead>
            <tbody>{levels.map((lv,li)=>(
              <tr key={lv}>
                <td style={{...td,fontWeight:700,whiteSpace:"nowrap"}}>{lv} <button title="Remove level" onClick={()=>{if(window.confirm("Remove level '"+lv+"'?"))upd(c=>{c.levels.splice(li,1);return c;});}} style={{border:0,background:"none",color:"#CBD5E1",cursor:"pointer"}}>✕</button></td>
                {teams.map(t=><td key={t} style={td}><input style={{...cin,minWidth:150}} value={((cfg.members||{})[t]||{})[lv]||""} onChange={e=>upd(c=>{c.members[t]={...(c.members[t]||{}),[lv]:e.target.value};return c;})}/></td>)}
              </tr>))}</tbody>
          </table>
        </div>
      </div>}

      {tab==="phones"&&<div style={card}>
        <div style={{fontSize:12,color:C.muted,marginBottom:12}}>Har doer ka WhatsApp number (10 digit ya 91 ke saath) aur Email. Jo na ho us channel pe us doer ko message nahi jaayega (log me "SKIPPED").</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(360px,1fr))",gap:10}}>
          {allNames.map(n=><div key={n} style={{border:"1px solid #E2E8F0",borderRadius:10,padding:"8px 10px"}}>
            <div style={{fontSize:12,fontWeight:700,color:C.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",marginBottom:6}}>{n}</div>
            <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:5}}>
              <span style={{fontSize:10,fontWeight:800,color:"#166534",width:62,flexShrink:0}}>WhatsApp</span>
              <input style={{...cin,flex:1,minWidth:0}} placeholder="98XXXXXXXX" value={(cfg.phones||{})[n]||""} onChange={e=>upd(c=>{c.phones={...(c.phones||{}),[n]:e.target.value.replace(/[^\d+ ]/g,"")};return c;})}/>
              <span style={{fontSize:14,width:20,textAlign:"center"}}>{waPhone((cfg.phones||{})[n])?"✅":"—"}</span>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:6}}>
              <span style={{fontSize:10,fontWeight:800,color:"#1E40AF",width:62,flexShrink:0}}>Email</span>
              <input type="email" style={{...cin,flex:1,minWidth:0}} placeholder="name@gmail.com" autoComplete="off" value={(cfg.emails||{})[n]||""} onChange={e=>upd(c=>{c.emails={...(c.emails||{}),[n]:e.target.value.replace(/\s/g,"")};return c;})}/>
              <span style={{fontSize:14,width:20,textAlign:"center"}}>{doerEmail((cfg.emails||{})[n])?"✅":((cfg.emails||{})[n]?"⚠":"—")}</span>
            </div>
          </div>)}
        </div>
      </div>}

      {tab==="wa"&&<div style={card}>
        <label style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",border:"1px solid "+(cfg.wa.enabled?"#86EFAC":"#E2E8F0"),background:cfg.wa.enabled?"#F0FDF4":"#F8FAFC",borderRadius:10,cursor:"pointer",marginBottom:16}}>
          <input type="checkbox" checked={!!cfg.wa.enabled} onChange={e=>upd(c=>{c.wa.enabled=e.target.checked;return c;})}/>
          <span style={{fontSize:13,fontWeight:800,color:C.text}}>Doer WhatsApp messages ON</span>
          <span style={{fontSize:11,color:C.muted}}>— OFF karte hi koi message nahi jaayega (portal ke baaki WhatsApp se alag)</span>
        </label>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
          <div><label style={lbl}>Maytapi Product ID</label><input style={inp} name="maytapi_product_id" autoComplete="off" data-lpignore="true" value={cfg.wa.productId||""} onChange={e=>upd(c=>{c.wa.productId=e.target.value.trim();return c;})}/></div>
          <div><label style={lbl}>Maytapi Phone ID</label><input style={inp} name="maytapi_phone_id" autoComplete="off" data-lpignore="true" value={cfg.wa.phoneId||""} onChange={e=>upd(c=>{c.wa.phoneId=e.target.value.trim();return c;})}/></div>
          <div style={{gridColumn:"1 / -1"}}><label style={lbl}>Maytapi API Token</label>
            <div style={{display:"flex",gap:8}}><input type={showTok?"text":"password"} name="maytapi_api_token" autoComplete="new-password" data-lpignore="true" style={inp} value={cfg.wa.token||""} onChange={e=>upd(c=>{c.wa.token=e.target.value.trim();return c;})}/><button style={{...btn("outline"),fontSize:12}} onClick={()=>setShowTok(x=>!x)}>{showTok?"Hide":"Show"}</button></div></div>
          <div style={{gridColumn:"1 / -1"}}><label style={lbl}>Message template</label>
            <textarea rows={9} style={{...inp,fontFamily:"inherit",fontSize:12}} value={cfg.wa.template||""} onChange={e=>upd(c=>{c.wa.template=e.target.value;return c;})}/>
            <div style={{display:"flex",alignItems:"center",gap:8,marginTop:4}}>
              <div style={{fontSize:11,color:C.muted,flex:1}}>{"{doer} {task} {step} {client} {code} {bank} {bankLine} {team}"}</div>
              <button type="button" style={{...btn("ghost"),fontSize:11,padding:"3px 8px"}} onClick={()=>upd(c=>{c.wa.template=DEFAULT_TEAM_CFG.wa.template;return c;})}>Reset to default</button>
            </div></div>
          <div><label style={lbl}>Sheet Doer column — step shuru hone par</label>
            <select style={sel} value={cfg.sheetDoer===false?"off":"on"} onChange={e=>upd(c=>{c.sheetDoer=e.target.value==="on";return c;})}><option value="on">Doer naam likho (ON)</option><option value="off">Mat likho (OFF)</option></select></div>
          <div><label style={lbl}>Log sheet — "Doer Assigned" rows</label>
            <select style={sel} value={cfg.logDoer===false?"off":"on"} onChange={e=>upd(c=>{c.logDoer=e.target.value==="on";return c;})}><option value="on">Har naye kaam ki row (ON)</option><option value="off">Mat bhejo (OFF)</option></select></div>
          <div><label style={lbl}>Sheet Doer column — step complete (Mark Done) par</label>
            <div style={{display:"flex",gap:8}}>
              <select style={{...sel,flex:"0 0 120px"}} value={cfg.completeDoerOn===false?"off":"on"} onChange={e=>upd(c=>{c.completeDoerOn=e.target.value==="on";return c;})}>
                <option value="on">ON</option><option value="off">OFF</option>
              </select>
              <select style={{...sel,flex:1,opacity:cfg.completeDoerOn===false?0.5:1}} disabled={cfg.completeDoerOn===false} value={cfg.completeDoer==="user"?"user":"assigned"} onChange={e=>upd(c=>{c.completeDoer=e.target.value;return c;})}>
                <option value="assigned">Assigned doer (matrix)</option><option value="user">Mark Done karne wala user (purana)</option>
              </select>
            </div>
            <div style={{fontSize:11,color:C.muted,marginTop:4}}>{cfg.completeDoerOn===false?"OFF: Mark Done par Sheet ke Doer column me naam nahi jaayega — Actual / Status / Remark aur Log sheet pehle jaise.":"ON: Mark Done par Doer column me upar chuna naam."}</div></div>
        </div>
        <div style={{marginTop:16,paddingTop:14,borderTop:"1px solid #EEF2F7",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <input style={{...inp,width:200}} placeholder="Test number" value={tst.to} onChange={e=>setTst({to:e.target.value,st:""})}/>
          <button style={{...btn("success"),fontSize:12}} onClick={testSend}>Send test</button>
          <span style={{fontSize:12,fontWeight:700,color:tst.st.startsWith("✓")?"#166534":tst.st.startsWith("⚠")?"#B91C1C":C.muted}}>{tst.st}</span>
          <span style={{fontSize:11,color:C.muted}}>(test ke liye Save zaroori nahi)</span>
        </div>
      </div>}

      {tab==="mail"&&<div style={card}>
        <label style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",border:"1px solid "+(mailEn?"#93C5FD":"#E2E8F0"),background:mailEn?"#EFF6FF":"#F8FAFC",borderRadius:10,cursor:"pointer",marginBottom:16}}>
          <input type="checkbox" checked={mailEn} onChange={e=>upd(c=>{c.mail={...(c.mail||{}),enabled:e.target.checked};return c;})}/>
          <span style={{fontSize:13,fontWeight:800,color:C.text}}>Doer Email messages ON</span>
          <span style={{fontSize:11,color:C.muted}}>— WhatsApp se alag. Dono ON, sirf ek, ya dono OFF — jaisa chaho</span>
        </label>
        <div style={{fontSize:12,color:C.muted,lineHeight:1.7,marginBottom:14,background:"#F8FAFC",border:"1px solid #E2E8F0",borderRadius:10,padding:"10px 12px"}}>
          Email <strong>Sheet Webhook (Apps Script)</strong> se jaata hai — us Google account ke Gmail se jisne webhook deploy kiya hai. Koi password / API key nahi chahiye.
          Wahi kaam, wahi time, wahi anti-spam aur duplicate-check jaise WhatsApp me. {!getSheetWebhookUrl()&&<strong style={{color:"#B91C1C"}}> ⚠ Sheet Webhook URL set nahi hai — email nahi jaayega.</strong>}
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr",gap:12}}>
          <div><label style={lbl}>Email subject</label>
            <input style={inp} value={(cfg.mail||{}).subject||""} onChange={e=>upd(c=>{c.mail={...(c.mail||{}),subject:e.target.value};return c;})}/></div>
          <div><label style={lbl}>Email message</label>
            <textarea rows={11} style={{...inp,fontFamily:"inherit",fontSize:12}} value={(cfg.mail||{}).template||""} onChange={e=>upd(c=>{c.mail={...(c.mail||{}),template:e.target.value};return c;})}/>
            <div style={{display:"flex",alignItems:"center",gap:8,marginTop:4}}>
              <div style={{fontSize:11,color:C.muted,flex:1}}>{"{doer} {task} {step} {client} {code} {bank} {bankLine} {team}"}</div>
              <button type="button" style={{...btn("ghost"),fontSize:11,padding:"3px 8px"}} onClick={()=>upd(c=>{c.mail={...(c.mail||{}),subject:DEFAULT_TEAM_CFG.mail.subject,template:DEFAULT_TEAM_CFG.mail.template};return c;})}>Reset to default</button>
            </div></div>
        </div>
        <div style={{marginTop:16,paddingTop:14,borderTop:"1px solid #EEF2F7",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <input type="email" style={{...inp,width:240}} placeholder="Test email" value={tstM.to} onChange={e=>setTstM({to:e.target.value.trim(),st:""})}/>
          <button style={{...btn("success"),fontSize:12}} onClick={testMail}>Send test</button>
          <span style={{fontSize:12,fontWeight:700,color:tstM.st.startsWith("✓")?"#166534":tstM.st.startsWith("⚠")?"#B91C1C":C.muted}}>{tstM.st}</span>
          <span style={{fontSize:11,color:C.muted}}>(test ke liye Save zaroori nahi · Apps Script update hona chahiye)</span>
        </div>
      </div>}

      {tab==="access"&&(()=>{
        const dm=cfg.taskMode==="doer";
        const pUsers=(users||[]).filter(u=>u&&u.role==="user").sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
        const setUD=(id,v)=>upd(c=>{const m={...(c.userDoer||{})};if(v==="")delete m[id];else m[id]=v;c.userDoer=m;return c;});
        const opt=(on)=>({padding:"12px 14px",border:"1.5px solid "+(on?C.primary:"#E2E8F0"),background:on?"#EFF6FF":"#fff",borderRadius:10,cursor:"pointer",display:"flex",gap:10,alignItems:"flex-start",flex:"1 1 260px"});
        const names=teamAllNames(cfg);
        const linkedN=pUsers.filter(u=>userDoerName(u,cfg)).length;
        const OPT_COLS=[["linked","Linked projects","User Management me link kiye projects ke saare pending steps"],["mine","Apne tasks","Jinka abhi ka doer ye user hai (kisi bhi project me)"],["team","Team (TL)","Team Leader ho to apni team ke saare pending kaam"],["unassigned","Bina-doer","Linked projects ke wo kaam jinka doer set nahi"]];
        const setOpt=(u,k,v)=>upd(c=>{const cur=userTaskOpts(u,c);const n={linked:cur.linked,mine:cur.mine,team:cur.team,unassigned:cur.unassigned,[k]:v};c.userTaskOpts={...(c.userTaskOpts||{}),[u.id]:n};return c;});
        const resetOpt=(u)=>upd(c=>{const m={...(c.userTaskOpts||{})};delete m[u.id];c.userTaskOpts=m;return c;});
        const ck={width:16,height:16,cursor:"pointer",accentColor:C.primary};
        return <div style={card}>
          <div style={{fontSize:13,fontWeight:800,color:C.text,marginBottom:2}}>User ke "My Tasks" me kya dikhe — Default</div>
          <div style={{fontSize:11,color:C.muted,marginBottom:10}}>Sab users par lagu, jab tak neeche table me kisi user ke liye alag check mark set na ho.</div>
          <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:12}}>
            <label style={opt(!dm)}><input type="radio" checked={!dm} onChange={()=>upd(c=>{c.taskMode="linked";return c;})} style={{marginTop:2}}/>
              <span><span style={{fontSize:13,fontWeight:800,color:C.text}}>Linked projects (pehle jaisa)</span><br/><span style={{fontSize:11,color:C.muted}}>User Management me link kiye projects ke saare pending steps</span></span></label>
            <label style={opt(dm)}><input type="radio" checked={dm} onChange={()=>upd(c=>{c.taskMode="doer";return c;})} style={{marginTop:2}}/>
              <span><span style={{fontSize:13,fontWeight:800,color:C.text}}>Sirf doer ke apne pending tasks</span><br/><span style={{fontSize:11,color:C.muted}}>Jis step / sub-step ka abhi ka doer wo user hai — kisi bhi project me</span></span></label>
          </div>
          <label style={{display:"flex",alignItems:"center",gap:8,fontSize:12,fontWeight:700,color:dm?C.text:C.muted,marginBottom:14,cursor:"pointer"}}>
            <input type="checkbox" disabled={!dm} checked={cfg.unassignedToLinked!==false} onChange={e=>upd(c=>{c.unassignedToLinked=e.target.checked;return c;})}/>
            <span>Jis kaam ka doer set nahi hai (team / matrix khaali), wo project se linked users ko dikhe <span style={{fontWeight:500,color:C.muted}}>(recommended — koi kaam chhoot-ta nahi)</span></span>
          </label>
          {(()=>{const l0=(cfg.levels&&cfg.levels[0])||"Team Leader";const tls=(cfg.teams||[]).map(tm=>({tm,n:String(((cfg.members||{})[tm]||{})[l0]||"").trim()})).filter(x=>x.n);
            const loginOf=(n)=>pUsers.find(u=>_nk(userDoerName(u,cfg))===_nk(n));
            return <div style={{border:"1.5px solid "+(dm&&cfg.tlSeesTeam?"#C4B5FD":"#E2E8F0"),background:dm&&cfg.tlSeesTeam?"#F5F3FF":"#fff",borderRadius:10,padding:"10px 14px",marginBottom:14}}>
              <label style={{display:"flex",alignItems:"center",gap:8,fontSize:12,fontWeight:800,color:dm?C.text:C.muted,cursor:"pointer"}}>
                <input type="checkbox" disabled={!dm} checked={!!cfg.tlSeesTeam} onChange={e=>upd(c=>{c.tlSeesTeam=e.target.checked;return c;})}/>
                <span>👥 Team Leader ko apni team ke saare pending tasks dikhein <span style={{fontWeight:500,color:C.muted}}>(apne + team members ke, har task pe doer naam · baaki users ka view same)</span></span>
              </label>
              {dm&&cfg.tlSeesTeam&&<div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:8}}>
                {tls.map(x=>{const lg=loginOf(x.n);return <span key={x.tm} style={{fontSize:11,padding:"3px 9px",borderRadius:20,background:lg?"#DCFCE7":"#FEF3C7",color:lg?"#166534":"#92400E",fontWeight:700}}>{x.tm}: {x.n} {lg?"✅ "+(lg.username||lg.name):"⚠ login linked nahi"}</span>;})}
                {!tls.length&&<span style={{fontSize:11,color:C.muted}}>Team Hierarchy me "{l0}" set nahi hai.</span>}
              </div>}
            </div>;})()}
          <div style={{fontSize:12,color:C.muted,lineHeight:1.7,marginBottom:12,background:"#F8FAFC",border:"1px solid #E2E8F0",borderRadius:10,padding:"10px 12px"}}>
            Har portal user ko uske <strong>Doer naam</strong> se jodein. <strong>Auto</strong> = User Management ka naam aur Team Hierarchy ka naam same ho to apne aap. Naam alag ho (jaise "Mohd. Mustaqueem" ↔ "Mustaqueem Sir") to dropdown se chunein.
            {dm&&linkedN<pUsers.length&&<strong style={{color:"#B45309"}}> ⚠ {pUsers.length-linkedN} user linked nahi — unhe sirf bina-doer wale kaam dikhenge.</strong>}
          </div>
          <div style={{fontSize:12,color:C.muted,lineHeight:1.7,marginBottom:10,background:"#F5F3FF",border:"1px solid #DDD6FE",borderRadius:10,padding:"10px 12px"}}>
            <strong style={{color:"#5B21B6"}}>User-wise check mark:</strong> har user ke liye alag chun sakte ho ki uske My Tasks me kya dikhe — ek ya kai (sabka jod dikhega).
            {" "}<span style={{display:"inline-block",fontSize:10,fontWeight:800,padding:"1px 7px",borderRadius:20,background:"#F1F5F9",color:"#475569"}}>Default</span> = upar wali setting ·{" "}
            <span style={{display:"inline-block",fontSize:10,fontWeight:800,padding:"1px 7px",borderRadius:20,background:"#EDE9FE",color:"#5B21B6"}}>Custom</span> = is user ke liye alag ("↺" se wapas Default). Save ke baad lagu.
          </div>
          <div style={{overflowX:"auto",border:"1px solid #E2E8F0",borderRadius:10}}>
            <table style={{width:"100%",borderCollapse:"collapse",minWidth:980}}>
              <thead><tr>{["Portal user","Login","Doer naam","Status"].map(h=><th key={h} style={th}>{h}</th>)}
                {OPT_COLS.map(([k,l,t])=><th key={k} title={t} style={{...th,textAlign:"center",background:"#F5F3FF",color:"#5B21B6"}}>{l}</th>)}
                <th style={{...th,textAlign:"center",background:"#F5F3FF",color:"#5B21B6"}}>Setting</th></tr></thead>
              <tbody>{pUsers.map(u=>{
                const raw=String(((cfg.userDoer||{})[u.id])||"");const auto=autoDoerForUser(u,cfg);const eff=userDoerName(u,cfg);
                const missing=raw&&raw!=="__none__"&&!names.includes(raw);
                return <tr key={u.id}>
                  <td style={{...td,fontWeight:700,fontSize:12}}>{u.name||"—"}</td>
                  <td style={{...td,fontFamily:"monospace",fontSize:11,color:C.muted}}>{u.username||u.email||u.id}</td>
                  <td style={td}><select style={{...cin,minWidth:230}} value={raw} onChange={e=>setUD(u.id,e.target.value)}>
                    <option value="">{auto?"Auto — "+auto:"Auto (naam match nahi)"}</option>
                    {names.map(n=><option key={n} value={n}>{n}</option>)}
                    {missing&&<option value={raw}>{raw} (team me nahi)</option>}
                    <option value="__none__">— Koi nahi —</option>
                  </select></td>
                  <td style={{...td,whiteSpace:"nowrap",fontWeight:700,fontSize:12,color:eff?"#166534":"#B45309"}}>{eff?"✅ "+eff:"⚠ Linked nahi"}</td>
                  {(()=>{const o=userTaskOpts(u,cfg);const isTLu=!!eff&&tlTeamsOf(eff,cfg,true).length>0;const none=!o.linked&&!o.mine&&!o.team&&!o.unassigned;
                    const needDoer=(o.mine||o.team)&&!eff;
                    return <>
                      {OPT_COLS.map(([k,l,t])=>{const dis=k==="team"&&!isTLu&&!o.team;return(
                        <td key={k} style={{...td,textAlign:"center",background:o.custom?"#FCFAFF":undefined}} title={dis?"Ye user kisi team ka Team Leader nahi (Team Hierarchy)":t}>
                          {dis?<span style={{color:"#CBD5E1"}}>—</span>:<input type="checkbox" style={ck} checked={!!o[k]} onChange={e=>setOpt(u,k,e.target.checked)}/>}
                        </td>);})}
                      <td style={{...td,textAlign:"center",whiteSpace:"nowrap"}}>
                        {o.custom
                          ?<span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{fontSize:10,fontWeight:800,padding:"2px 8px",borderRadius:20,background:"#EDE9FE",color:"#5B21B6"}}>Custom</span><button type="button" title="Wapas Default" onClick={()=>resetOpt(u)} style={{border:"1px solid #DDD6FE",background:"#fff",borderRadius:6,cursor:"pointer",fontSize:12,padding:"1px 6px",color:"#5B21B6"}}>↺</button></span>
                          :<span style={{fontSize:10,fontWeight:800,padding:"2px 8px",borderRadius:20,background:"#F1F5F9",color:"#475569"}}>Default</span>}
                        {none&&<div style={{fontSize:10,fontWeight:700,color:"#B91C1C",marginTop:3}}>⚠ Kuch nahi dikhega</div>}
                        {needDoer&&<div style={{fontSize:10,fontWeight:700,color:"#B45309",marginTop:3}}>⚠ Doer naam jodein</div>}
                      </td>
                    </>;})()}
                </tr>;})}
                {!pUsers.length&&<tr><td style={{...td,color:C.muted}} colSpan={9}>Koi "user" role ka login nahi (User Management).</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{fontSize:11,color:C.muted,marginTop:10}}>Admin ka view nahi badalta. Mark Done, sub-step tick, doer assign, WhatsApp / Email, sheet — sab pehle jaisa. Save ke baad har user ke My Tasks me turant lagu.</div>
        </div>;})()}

      {tab==="log"&&<div style={card}>
        <div style={{fontSize:12,color:C.muted,marginBottom:10}}>Aakhri 300 doer messages — WhatsApp aur Email (SENT / SKIPPED / ERROR).</div>
        <div style={{overflow:"auto",maxHeight:"62vh"}}>
          <table style={{borderCollapse:"collapse",width:"100%",fontSize:12}}>
            <thead><tr>{["Time","Channel","Status","Doer","Kaam","Project","Bank","Note"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{log.map((x,i)=><tr key={i}>
              <td style={{...td,whiteSpace:"nowrap"}}>{x.at}</td>
              <td style={{...td,whiteSpace:"nowrap",fontWeight:700,color:x.channel==="Email"?"#1E40AF":"#166534"}}>{x.channel||(x.doer?"WhatsApp":"")}</td>
              <td style={td}><span style={{fontSize:10,fontWeight:800,padding:"2px 8px",borderRadius:20,background:x.status==="SENT"?"#DCFCE7":x.status==="ERROR"?"#FEE2E2":"#F1F5F9",color:x.status==="SENT"?"#166534":x.status==="ERROR"?"#B91C1C":"#64748B"}}>{x.status}</span></td>
              <td style={td}>{x.doer||""}</td><td style={td}>{x.task||""}</td><td style={td}>{x.client||""}{x.code?" ("+x.code+")":""}</td><td style={td}>{x.bank||""}</td><td style={{...td,color:C.muted}}>{x.note||""}</td>
            </tr>)}{!log.length&&<tr><td style={{...td,color:C.muted}} colSpan={8}>No messages yet.</td></tr>}</tbody>
          </table>
        </div>
      </div>}
    </div>
  );
}

// -- REPORTS TAB (case detail) ------------------------------------
// Report Upload Form se is project ke report links + NEW DASH se Receiving
// Copy link — Sheet Webhook (Apps Script) ke through. Client login par
// Receiving Copy na mangaya jata hai, na dikhaya jata hai.
function ReportLinksTab({data,isClient}){
  const [st,setSt]=useState({loading:true,err:"",reports:[],receiving:[]});
  const [cache,setCache]=useState({rl:null,rc:null}); // null = Firestore se abhi aaya nahi
  const [syncing,setSyncing]=useState(false);
  const code=(data&&data.clientJobCode)||"";
  const ck=_rlCodeKey(code);
  // Firestore cache — live (turant load)
  useEffect(()=>{
    const u1=_fsOnSnapshot(_fsDoc(_fbDb,"settings",RL_DOC),snap=>setCache(p=>({...p,rl:snap.exists()?snap.data():{}})),()=>setCache(p=>({...p,rl:{}})));
    // Receiving Copy — Client ko bhi (sirf apne project ka dikhta hai)
    const u2=_fsOnSnapshot(_fsDoc(_fbDb,"settings",RC_DOC),snap=>setCache(p=>({...p,rc:snap.exists()?snap.data():{}})),()=>setCache(p=>({...p,rc:{}})));
    return ()=>{u1();u2();};
  },[isClient]);
  const cacheReady=cache.rl!==null&&cache.rc!==null;
  const cacheHasSync=!!(cache.rl&&cache.rl.lastSync);
  useEffect(()=>{
    if(!cacheReady) return;
    if(!code){setSt({loading:false,err:"Client Job Code is not set for this project.",reports:[],receiving:[]});return;}
    if(cacheHasSync){
      setSt({loading:false,err:"",reports:(cache.rl.byCode||{})[ck]||[],receiving:(((cache.rc||{}).byCode||{})[ck]||[])});
    }else{
      setSt({loading:false,err:isClient?"Reports have not been synced yet.":"Reports have not been synced yet — add the Report Upload Form / FMS2 link in Dashboard Builder → Project Status and click Sync Now (or Refresh here).",reports:[],receiving:[]});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[cacheReady,cacheHasSync,cache.rl,cache.rc,ck,isClient]);
  // Refresh = sabhi projects ka sync (ek call) → Firestore → yahan live update
  const load=async()=>{
    if(isClient) return;
    setSyncing(true);
    try{await syncAllReportLinks();setSt(s=>({...s,err:""}));}
    catch(e){setSt(s=>({...s,err:e.message}));}
    finally{setSyncing(false);}
  };
  const lastSync=cache.rl&&cache.rl.lastSync;

  const groups={};
  st.reports.forEach(r=>{const k=r.type||"Report";(groups[k]=groups[k]||[]).push(r);});
  const palette=["#2563EB","#7C3AED","#0891B2","#16A34A","#EA580C","#DB2777","#4F46E5","#0D9488"];
  const linkBtn=(href,label,sub,color,key)=>(
    <a key={key} href={href} target="_blank" rel="noopener noreferrer"
      style={{display:"inline-flex",flexDirection:"column",alignItems:"flex-start",gap:2,padding:"9px 14px",borderRadius:9,background:color+"10",border:"1.5px solid "+color+"55",textDecoration:"none",minWidth:170,maxWidth:280}}>
      <span style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12,fontWeight:800,color}}><Ic n="eye" s={13} c={color}/>{label}</span>
      {sub&&<span style={{fontSize:10,color:C.muted,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:250}}>{sub}</span>}
    </a>
  );
  return(
    <div style={{padding:"24px"}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
        <div style={{fontWeight:800,fontSize:14,color:C.text}}>Project Reports</div>
        <span style={{fontSize:11,color:C.muted,fontFamily:"monospace"}}>{code}</span>
        <div style={{flex:1}}/>
        {lastSync&&<span style={{fontSize:10,color:C.muted}}>Last sync: {lastSync}</span>}
        {!isClient&&<button onClick={load} disabled={st.loading||syncing} style={{...btn("outline"),padding:"6px 14px",fontSize:12}}>{(st.loading||syncing)?"⏳ Loading...":"🔄 Refresh"}</button>}
      </div>
      {st.err&&<div style={{padding:"10px 14px",borderRadius:9,background:"#FEF2F2",border:"1px solid #FECACA",color:"#B91C1C",fontSize:12,marginBottom:14}}>{st.err}</div>}
      {st.loading&&!st.err&&<div style={{padding:24,textAlign:"center",color:C.muted,fontSize:13}}>Fetching links from sheet...</div>}
      {!st.loading&&!st.err&&(<>
        <div style={{fontSize:11,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>📄 Uploaded Reports</div>
        {Object.keys(groups).length===0?(
          <div style={{padding:"14px",borderRadius:9,background:"#F8FAFC",border:"1px dashed "+C.border,color:C.muted,fontSize:12,marginBottom:20}}>No report for this project in the Report Upload Form yet.</div>
        ):(
          <div style={{display:"flex",flexDirection:"column",gap:14,marginBottom:22}}>
            {Object.entries(groups).map(([type,list],gi)=>{
              const color=palette[gi%palette.length];
              return(
                <div key={type}>
                  <div style={{fontSize:12,fontWeight:800,color,marginBottom:6}}>{type} <span style={{color:C.muted,fontWeight:600}}>({list.length})</span></div>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    {list.map((r,i)=>linkBtn(r.url,list.length>1?type+" "+(i+1):type,[r.bank,r.date].filter(Boolean).join(" · "),color,type+i))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {(<>
          <div style={{fontSize:11,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>📥 Receiving Copy</div>
          {st.receiving.length===0?(
            <div style={{padding:"14px",borderRadius:9,background:"#F8FAFC",border:"1px dashed "+C.border,color:C.muted,fontSize:12}}>{isClient?"Receiving Copy is not available yet.":"Receiving Copy link for this project not found in FMS2."}</div>
          ):(
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              {st.receiving.map((r,i)=>linkBtn(r.url,"Receiving Copy",r.bank||"","#B45309","rc"+i))}
            </div>
          )}
        </>)}
      </>)}
    </div>
  );
}

function CaseDetail({c,onBack,onSave,onDelete,canEdit=true,isAdmin=false,fms1Steps:f1s,fms2Steps:f2s,extraFms:ef,currentUser,activityLog,onAddActivityLog,clientView=false,onUpdateProjectStatus}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  // Mobile layout helpers — desktop pe values bilkul pehle jaisi (3 columns)
  const infoCols=isMob?2:3;
  const infoGrid=isMob?"1fr 1fr":"1fr 1fr 1fr";
  const cellBR=(i)=>i%infoCols!==infoCols-1?"1px solid #E5E7EB":"none";
  const cellBB=(i,n)=>Math.floor(i/infoCols)<Math.ceil(n/infoCols)-1?"1px solid #E5E7EB":"none";
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const extraFms=ef||[];
  // Helper: compute "Steps X-Y" label dynamically from step IDs
  const stepsRange=(arr)=>{if(!arr||arr.length===0)return"No Steps";const ids=arr.map(s=>s.id).sort((a,b)=>a-b);return ids.length===1?"Step "+ids[0]:"Steps "+ids[0]+"-"+ids[ids.length-1];};
  const [tab,setTab]=useState(clientView?"info":"response");
  // Ensure all current step IDs exist (handles newly added steps from Settings)
  const [data,setData]=useState(()=>normalizeCase(c,fms1Steps,fms2Steps));
  const [saved,setSaved]=useState(false);
  // Document upload: Report Upload Form ke doc types ↔ steps
  const docTypes=useDocTypes();
  const docMap=useMemo(()=>docTypeMap(docTypes,fms1Steps,fms2Steps),[docTypes,fms1Steps,fms2Steps]);
  // Team & Doers: project-wise doer override (auto-save se save hota hai)
  const teamCfg=useTeamCfg();
  const setDoerOv=(key,name)=>setData(p=>({...p,doerOverride:_setDoerOverride(p,key,name)}));

  // -- AUTO-SAVE + SAFE MERGE ------------------------------------------
  // baseRef = Firestore ka wo version jisse local `data` bana hai.
  // data !== baseRef  →  unsaved local changes (auto-save 0.7s me).
  // Save hamesha Firestore ke LATEST copy ke upar merge hota hai — taaki
  // My Tasks "Mark Done" / dusre user ka update overwrite na ho.
  const baseRef=useRef(data);
  const dataRef=useRef(data); dataRef.current=data;
  // Sheet sync queue — setData ka updater React 18 me turant nahi chalta (batching), isliye
  // updater ke andar bana payload yahan rakhte hain aur render ke BAAD (effect me) bhejte hain.
  // Pehle closure variable se bhejte the — updater late chalne par payload khaali reh jaata tha
  // aur Actual sheet me sirf "Sync to Sheet" dabane par jaata tha.
  const pendingSheetSyncRef=useRef(new Map());
  const queueSheetSync=(kind,payload)=>{pendingSheetSyncRef.current.set(kind+"|"+JSON.stringify(payload),{kind,payload});};
  useEffect(()=>{
    if(!pendingSheetSyncRef.current.size) return;
    const items=[...pendingSheetSyncRef.current.values()];
    pendingSheetSyncRef.current=new Map();
    const f1=items.filter(x=>x.kind==="fms1").map(x=>x.payload);
    const f2=items.filter(x=>x.kind==="fms2").map(x=>x.payload);
    f1.forEach(pl=>sendFms1SyncRef.current&&sendFms1SyncRef.current(pl));
    if(f2.length&&sendFms2SyncRef.current) sendFms2SyncRef.current(f2);
  },[data]);
  const sendFms1SyncRef=useRef(null);
  const sendFms2SyncRef=useRef(null);
  const cRef=useRef(c); cRef.current=c;
  const lastRemoteRef=useRef(c);
  const saveTimerRef=useRef(null);
  const savedFlash=()=>{setSaved(true);setTimeout(()=>setSaved(false),2000);};
  const commitSave=(opts={})=>{
    clearTimeout(saveTimerRef.current);saveTimerRef.current=null;
    const local=opts.local||dataRef.current;
    const base=baseRef.current;
    if(local===base&&!opts.force) return null;
    const latestN=normalizeCase(cRef.current,fms1Steps,fms2Steps);
    const merged=merge3(base,local,latestN);
    (opts.replaceKeys||[]).forEach(k=>{if(local[k]===undefined)delete merged[k];else merged[k]=local[k];});
    baseRef.current=merged;
    if(opts.local) setData(merged);
    else setData(d=>d===local?merged:merge3(local,d,merged)); // save ke beech naya edit hua ho to wo bhi rahe
    onSave(merged);
    return merged;
  };
  const commitSaveRef=useRef(commitSave); commitSaveRef.current=commitSave;
  const autoSaveOn=canEdit&&!clientView;
  const autoSaveOnRef=useRef(autoSaveOn); autoSaveOnRef.current=autoSaveOn;
  // Firestore se naya data (My Tasks Mark Done, dusra user) → page pe turant dikhe,
  // local unsaved edits safe rahein.
  useEffect(()=>{
    if(c===lastRemoteRef.current) return;
    const prevRemote=lastRemoteRef.current;
    lastRemoteRef.current=c;
    const rN=normalizeCase(c,fms1Steps,fms2Steps);
    if(prevRemote&&c&&prevRemote.id!==c.id){
      // Dusra project khula — purane project ke pending edits pehle save
      clearTimeout(saveTimerRef.current);saveTimerRef.current=null;
      if(autoSaveOnRef.current&&dataRef.current!==baseRef.current) onSave(dataRef.current);
      baseRef.current=rN;setData(rN);return;
    }
    const b=baseRef.current;
    baseRef.current=rN;
    setData(d=>merge3(b,d,rN));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[c]);
  // Step status / date / remark badalte hi auto-save (debounce)
  useEffect(()=>{
    clearTimeout(saveTimerRef.current);saveTimerRef.current=null;
    if(!autoSaveOn||data===baseRef.current) return;
    saveTimerRef.current=setTimeout(()=>{commitSaveRef.current();savedFlash();},700);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[data]);
  // Back / page band karne par pending changes flush
  useEffect(()=>{
    const onUnload=(e)=>{
      if(autoSaveOnRef.current&&dataRef.current!==baseRef.current){commitSaveRef.current();e.preventDefault();e.returnValue="";}
    };
    window.addEventListener("beforeunload",onUnload);
    return ()=>{
      window.removeEventListener("beforeunload",onUnload);
      if(autoSaveOnRef.current&&dataRef.current!==baseRef.current) commitSaveRef.current();
    };
  },[]);
  const [showForm2,setShowForm2]=useState(false);
  const [confirmDel,setConfirmDel]=useState(false);
  const [sheetSyncWarning,setSheetSyncWarning]=useState(""); // FMS1 sheet-sync fail hone par visible banner

  // Job Code Google Sheet se BACKGROUND me generate hoke aata hai (Form1 submit
  // ke turant baad nahi — kuch second lag sakte hain). Agar user isi beech
  // detail page pe pahunch gaya (jo turant hi hota hai), to yeh local `data`
  // state us update ko miss kar deta (sirf mount ke waqt ka snapshot hai) —
  // isliye jab bhi Firestore se naya Job Code aaye (`c.clientJobCode`), usko
  // yahan silently sync kar do (sirf yeh field, baaki kisi bhi local
  // unsaved edit ko touch nahi karta).
  useEffect(()=>{
    if(c.clientJobCode && c.clientJobCode!==data.clientJobCode){
      setData(p=>({...p,clientJobCode:c.clientJobCode}));
    }
  },[c.clientJobCode]);

  const banks=(data.form2Data&&data.form2Data.banks)||[];
  const p1=calcPct(data.fms1,fms1Steps);
  const p2=data.form2Submitted?calcBankFms2Pct(data.bankFms2,banks,fms2Steps):0;
  const fms1Done=p1===100;

  const updFms1=(stepId,field,val)=>{
    setData(p=>{
      let _crossBankFms2=null; // FMS1 → FMS2 cross link ho to bank-wise planned dates
      const updStep={...p.fms1[stepId],[field]:val};
      // Auto actual date when Completed
      if(field==="status"&&isFinalSt(val)&&!updStep.actual){updStep.actual=todayStr();}
      let newFms1={...p.fms1,[stepId]:updStep};
      // Auto-chain: only for status/actual changes, NOT subStepsDone
      if(field!=="subStepsDone"){
        const autoActual=field==="actual"?val:(field==="status"&&isFinalSt(val)?todayStr():null);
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
          const _lt=linkTarget(curStep,"fms1");
          if(_lt&&_lt.fms==="fms2"){
            // FMS1 step → FMS2 step link: har bank me us step ki Planned date (khali ho to) set
            const _bks=(p.form2Data&&p.form2Data.banks)||[];
            if(_bks.length){
              const nbf={...(p.bankFms2||{})};
              _bks.forEach((_,bi)=>{const bd=nbf[bi]||{};if(!bd[nextId]||!bd[nextId].planned)nbf[bi]={...bd,[nextId]:{...(bd[nextId]||{}),planned:autoActual}};});
              _crossBankFms2=nbf;
            }
          } else if(nextId!=null&&(!newFms1[nextId]||!newFms1[nextId].planned)){
            newFms1={...newFms1,[nextId]:{...(newFms1[nextId]||{}),planned:autoActual}};
          }
        }
      }
      // Step "Completed" mark hote hi Google Sheet ki FMS1 tab me bhi
      // Actual date + Doer + Remarks sync karne ke liye payload taiyar karo
      // (bhejna setData ke bahar hoga, neeche)
      if(field==="status"&&isFinalSt(val)){
        const stepDef=fms1Steps.find(s=>s.id===stepId);
        queueSheetSync("fms1",{
          ...(val==="N/A"?{status:"NA"}:{}), // N/A: sheet me Status column ho to "NA" (Completed par pehle jaisa — status nahi bhejte)
          clientJobCode: p.clientJobCode || p.id || "",
          stepName: stepDef?.name || "",
          stepNumber: stepId, // sheet me "Step N" literal text se match karne ke liye
          doer: currentUser?.name || currentUser?.username || "",
          actual: updStep.actual || todayStr(),
          remarks: updStep.remarks || "",
        });
      }
      return _crossBankFms2?{...p,fms1:newFms1,bankFms2:_crossBankFms2}:{...p,fms1:newFms1};
    });
  };
  // FMS1 sheet sync (queue se, render ke baad) — response handling pehle jaisa
  sendFms1SyncRef.current=(fms1SheetSync)=>{
    {
      sendToRawDataSheet("FMS1_UPDATE",fms1SheetSync).then(resp=>{
        if(!resp){
          console.error("⚠ FMS1 sheet sync — no response received (wrong URL or network failure).");
          setSheetSyncWarning("FMS1 sheet sync failed — no response from webhook. Check the URL in Admin → Sheet Webhook.");
        } else if(resp.success===false){
          console.error("⚠ FMS1 sheet sync FAILED — Apps Script error: "+resp.error);
          setSheetSyncWarning("FMS1 sheet sync failed: "+resp.error+" — check whether the Client Job Code is correct (Response tab → Edit All Fields).");
        } else {
          console.log("FMS1 sheet sync OK — row:",resp.row,"doerCol:",resp.doerCol,"actualCol:",resp.actualCol,"remarkCol:",resp.remarkCol);
          setSheetSyncWarning("");
        }
      });
    }
  };
  // Manual re-sync — jo steps PEHLE se hi Completed the (Job Code set hone
  // se pehle), unhe bina Unlock/dubara-complete kiye, seedha sheet me
  // (dubara) bhej dene ke liye. Lock/audit-trail (doneBy/lockedAt) touch
  // nahi hota, sirf sheet-write dubara try hoti hai.
  const syncFms1StepToSheet=(stepId)=>{
    const d=data.fms1[stepId]||{};
    const stepDef=fms1Steps.find(s=>s.id===stepId);
    sendToRawDataSheet("FMS1_UPDATE",{
      clientJobCode: data.clientJobCode || data.id || "",
      stepName: stepDef?.name || "",
      stepNumber: stepId,
      doer: d.doneBy || currentUser?.name || currentUser?.username || "",
      actual: d.actual || todayStr(),
      remarks: d.remarks || "",
    }).then(resp=>{
      if(!resp){
        setSheetSyncWarning("FMS1 sheet sync failed — no response from webhook. Check the URL in Admin → Sheet Webhook.");
      } else if(resp.success===false){
        setSheetSyncWarning("FMS1 sheet sync failed: "+resp.error+" — check whether the Client Job Code is correct.");
      } else {
        setSheetSyncWarning("");
        setSaved(true);setTimeout(()=>setSaved(false),2000);
      }
    });
  };
  // "All banks" wale step (Step Settings me tick) — ek bank me jo bhi set karo
  // (status, dates, remarks, lock) wo project ke SAARE banks me set hota hai.
  // Skip: jis bank par project "Drop Project" ho chuka hai, aur jahan ye step
  // pehle se locked hai (lock/unlock khud status match hone par hi copy hota hai).
  const LOCK_FIELDS=["locked","doneBy","lockedAt"];
  const allBankTargets=(p,bankIdx,stepId,field,val)=>{
    const stepDef=fms2Steps.find(s=>s.id===stepId);
    const banksArr=(p.form2Data&&p.form2Data.banks)||[];
    const t=[bankIdx];
    if(!stepDef||!stepDef.allBanks||banksArr.length<2) return t;
    const srcStep=((p.bankFms2||{})[bankIdx]||{})[stepId]||{};
    const srcStatus=field==="status"?val:(srcStep.status||"Pending");
    banksArr.forEach((_,bi)=>{
      if(bi===bankIdx) return;
      const bd=(p.bankFms2||{})[bi]||{};
      if(Object.entries(bd).some(([sid,x])=>x&&x.status==="Drop Project"&&Number(sid)!==stepId)) return;
      const sd=bd[stepId]||{};
      if(LOCK_FIELDS.includes(field)){
        if((sd.status||"Pending")!==srcStatus) return;
        // lock karte waqt: pehle se locked bank ka doneBy/date mat badlo; unlock (locked=false) sab matching banks par
        if(!(field==="locked"&&val===false)&&sd.locked===true) return;
      }
      else if(sd.locked===true) return;
      t.push(bi);
    });
    return t;
  };
  const sendFms2Sync=(payloads)=>{
    if(!payloads.length) return;
    // ek-ek karke bhejo (Apps Script "busy" na ho) — pehle wale bank ka result hi warning me dikhta hai, baaki console me
    (async()=>{
      for(let i=0;i<payloads.length;i++){
        const resp=await sendToRawDataSheet("FMS2_UPDATE",payloads[i]);
        if(!resp){
          console.error("⚠ FMS2 sheet sync — no response received (wrong URL or network failure).",payloads[i].bankLabel);
          setSheetSyncWarning("FMS2 sheet sync failed — no response from webhook. Check the URL in Admin → Sheet Webhook.");
        } else if(resp.success===false){
          console.error("⚠ FMS2 sheet sync FAILED — Apps Script error: "+resp.error,payloads[i].bankLabel);
          setSheetSyncWarning("FMS2 sheet sync failed"+(payloads.length>1?" ("+payloads[i].bankLabel+")":"")+": "+resp.error+" — check whether the Client Job Code and Bank Name are correct.");
        } else {
          console.log("FMS2 sheet sync OK — bank:",payloads[i].bankLabel,"row:",resp.row,"doerCol:",resp.doerCol,"actualCol:",resp.actualCol,"statusCol:",resp.statusCol,"remarkCol:",resp.remarkCol);
          if(i===0) setSheetSyncWarning("");
        }
      }
    })();
  };
  sendFms2SyncRef.current=sendFms2Sync;
  const updBankFms2=(bankIdx,stepId,field,val)=>{
    setData(p=>{
      let curFms1=p.fms1||{};let fms1Changed=false; // FMS2 → FMS1 cross link ho to FMS1 planned date
      const nextBankFms2={...(p.bankFms2||{})};
      const curStep=fms2Steps.find(s=>s.id===stepId);
      allBankTargets(p,bankIdx,stepId,field,val).forEach(bi=>{
      const prevBank=nextBankFms2[bi]||{};
      const updStep={...(prevBank[stepId]||{}),[field]:val};
      if(field==="status"&&isFinalSt(val)&&!updStep.actual){updStep.actual=todayStr();}
      let newBank={...prevBank,[stepId]:updStep};
      // Auto-chain: only for status/actual, NOT subStepsDone
      if(field!=="subStepsDone"){
        const autoActual=field==="actual"?val:(field==="status"&&isFinalSt(val)?todayStr():null);
        if(autoActual){
          // Use step.nextLink if set, else fall back to next in array order
          let nextId=null;
          if(curStep&&curStep.nextLink!=null){
            nextId=curStep.nextLink;
          } else {
            const allIds=fms2Steps.map(s=>s.id);
            const idx=allIds.indexOf(stepId);
            if(idx>=0&&idx<allIds.length-1) nextId=allIds[idx+1];
          }
          const _lt=linkTarget(curStep,"fms2");
          if(_lt&&_lt.fms==="fms1"){
            // FMS2 step → FMS1 step link: project ke FMS1 step ki Planned date (khali ho to) set
            if(!curFms1[nextId]||!curFms1[nextId].planned){curFms1={...curFms1,[nextId]:{...(curFms1[nextId]||{}),planned:autoActual}};fms1Changed=true;}
          } else if(nextId!=null&&(!newBank[nextId]||!newBank[nextId].planned)){
            newBank={...newBank,[nextId]:{...(newBank[nextId]||{}),planned:autoActual}};
          }
        }
      }
      // Status dropdown me KUCH BHI select karne par (Completed, Drop Project,
      // In Progress, Draft Received, sab pe) Google Sheet ki FMS2 tab me
      // Doer/Actual/Status/Remark sync karne ke liye payload taiyar karo —
      // bhejna neeche, setData ke bahar hoga. Status text sheet ke exact
      // validation-list ke hisab se translate hota hai (Completed→Done,
      // N/A→NA, In Progress→In Process). "Pending" ka sheet me koi
      // equivalent nahi, isliye uske liye sync skip ho jata hai.
      if(field==="status"){
        const sheetStatus=mapFms2StatusForSheet(val);
        if(sheetStatus){
          const bankObj=(p.form2Data&&p.form2Data.banks&&p.form2Data.banks[bi])||{};
          queueSheetSync("fms2",{
            clientJobCode: p.clientJobCode || p.id || "",
            bankLabel: (bankObj.bank||"") + (bankObj.branch?(" – "+bankObj.branch):""),
            stepNumber: stepId, // sheet me "Step N" literal text se match karne ke liye
            doer: currentUser?.name || currentUser?.username || "",
            actual: updStep.actual || "",
            status: sheetStatus,
            remarks: updStep.remarks || "",
          });
        }
      }
      nextBankFms2[bi]=newBank;
      });
      return fms1Changed?{...p,fms1:curFms1,bankFms2:nextBankFms2}:{...p,bankFms2:nextBankFms2};
    });
    // bhejna: queue → effect (render ke baad) — sendFms2Sync wahi purana
  };
  // Manual re-sync — already-locked FMS2 steps ko bina unlock/status-badle
  // dubara sheet me bhejne ke liye (jaise Job Code baad me set hua ho)
  const syncFms2StepToSheet=(bankIdx,stepId)=>{
    const bd=(data.bankFms2&&data.bankFms2[bankIdx])||{};
    const d=bd[stepId]||{};
    const bankObj=(data.form2Data&&data.form2Data.banks&&data.form2Data.banks[bankIdx])||{};
    const curStatus=d.status||"Pending";
    const sheetStatus=mapFms2StatusForSheet(curStatus);
    if(!sheetStatus){
      setSheetSyncWarning("Status \""+curStatus+"\" has no matching value in the sheet — sync skipped.");
      return;
    }
    sendToRawDataSheet("FMS2_UPDATE",{
      clientJobCode: data.clientJobCode || data.id || "",
      bankLabel: (bankObj.bank||"") + (bankObj.branch?(" – "+bankObj.branch):""),
      stepNumber: stepId,
      doer: d.doneBy || currentUser?.name || currentUser?.username || "",
      actual: d.actual || "",
      status: sheetStatus,
      remarks: d.remarks || "",
    }).then(resp=>{
      if(!resp){
        setSheetSyncWarning("FMS2 sheet sync failed — no response from webhook. Check the URL in Admin → Sheet Webhook.");
      } else if(resp.success===false){
        setSheetSyncWarning("FMS2 sheet sync failed: "+resp.error+" — check whether the Client Job Code and Bank Name are correct.");
      } else {
        setSheetSyncWarning("");
        setSaved(true);setTimeout(()=>setSaved(false),2000);
      }
    });
  };
  // Sub-step check/uncheck aur Step Completed — dono ka ek systematic Log
  // Google Sheet ki "Log" tab me bhejta hai (fire-and-forget, non-critical
  // audit trail hai isliye koi visible warning nahi dikhata agar fail ho).
  const logActivity=(fmsStage,bankLabel,stepName,subStepName,action)=>{
    const entry={
      clientJobCode: data.clientJobCode || data.id || "",
      caseId: data.id,
      clientName: data.clientName || "",
      projectName: data.projectName || "",
      fmsStage,
      bankLabel: bankLabel || "",
      stepName: stepName || "",
      subStepName: subStepName || "",
      action,
      user: currentUser?.name || currentUser?.username || "User",
      timestamp: new Date().toLocaleString("en-IN"),
    };
    sendLogToSheet(entry); // Google Sheet me bhi (Uncheck par Checked row hata deta hai)
    onAddActivityLog&&onAddActivityLog(entry); // App ke andar Timeline tab me dikhane ke liye (Firestore)
  };
  const handleSave=()=>{commitSave({force:true});savedFlash();};

  // -- BANK SUBMIT → RUNNING STATUS ------------------------------------
  // Sirf wahi set hota hai jo khaali hai (manual / sheet-sync status kabhi overwrite nahi).
  // autoRun marker: Dash Sheet sync me jab tak ye bank kisi sheet me nahi aata, Running bana rahe;
  // sheet me aate hi sheet master (duplicate status nahi banta).
  const markBanksRunning=(fromIdx,count)=>{
    if(!onUpdateProjectStatus||!count) return;
    try{
      const cfg=getProjectStatusCfg()||{};
      const st=(cfg.statuses||{})[data.id]||{};
      const toArr=(v)=>Array.isArray(v)?v:v?[v]:[];
      const toVal=(a)=>a.length===1?a[0]:a.length===0?"":a;
      const pArr=toArr(st.projectStatus);
      const banksSt={...(st.banks||{})};
      const hasBankSt=Object.values(banksSt).some(v=>toArr(v).length>0);
      const today=todayStr();
      const ar={...(st.autoRun||{}),banks:{...((st.autoRun||{}).banks||{})}};
      const next={...st};let changed=false;
      if(hasBankSt||(pArr.length>0&&!pArr.includes("running"))){
        // Bank-wise mode: purane banks ka status wahi (project status se copy agar bank-wise set nahi tha)
        if(!hasBankSt) for(let bi=0;bi<fromIdx;bi++) banksSt[bi]=toVal(pArr);
        for(let bi=fromIdx;bi<fromIdx+count;bi++){
          if(toArr(banksSt[bi]).length===0){banksSt[bi]="running";ar.banks[bi]=today;changed=true;}
        }
        next.banks=banksSt;
      }else if(pArr.length===0){
        // Project-level mode: project hi Running (saare banks Running Dash me)
        next.projectStatus="running";ar.project=today;changed=true;
      }
      if(!changed) return;
      next.autoRun=ar;
      onUpdateProjectStatus({...cfg,statuses:{...(cfg.statuses||{}),[data.id]:next}});
    }catch(e){console.error("Bank submit → Running status set failed:",e);}
  };

  // -- Response tab: edit-all-fields mode --
  const [editingResponse,setEditingResponse]=useState(false);
  const [respDraft,setRespDraft]=useState(null);
  const startEditResponse=async()=>{
    if(isAdmin&&!(await requireAdminPassword("Project details edit karne"))) return;
    setRespDraft({
      clientJobCode:data.clientJobCode||"",
      clientName:data.clientName||"",
      projectName:data.projectName||"",
      proposalType:data.proposalType||"",
      concernedPerson:data.concernedPerson||"",
      teamLeader:data.teamLeader||"",
      assistant:data.assistant||"",
      loanAmounts:{...(data.loanAmounts||{})},
      banks:banks.map(b=>({...b})),
      delBanks:[], // Edit All Fields me delete ke liye mark kiye gaye banks (index)
    });
    setEditingResponse(true);
  };
  const cancelEditResponse=()=>{setEditingResponse(false);setRespDraft(null);setConfirmBankDel(false);};
  const [confirmBankDel,setConfirmBankDel]=useState(false);
  const toggleDelBank=(bi)=>setRespDraft(p=>({...p,delBanks:(p.delBanks||[]).includes(bi)?(p.delBanks||[]).filter(x=>x!==bi):[...(p.delBanks||[]),bi]}));
  // Save — agar koi bank delete ke liye mark hai to pehle confirm
  const saveEditResponse=()=>{
    if(data.form2Submitted&&(respDraft?.delBanks||[]).length>0){setConfirmBankDel(true);return;}
    doSaveEditResponse();
  };
  const doSaveEditResponse=()=>{
    setConfirmBankDel(false);
    const del=(data.form2Submitted?(respDraft.delBanks||[]):[]);
    // Bache hue banks — purane index → naya index (FMS2 step data + bank status bhi saath shift)
    const keep=respDraft.banks.map((_,i)=>i).filter(i=>!del.includes(i));
    const newBanks=keep.map(i=>respDraft.banks[i]);
    const oldFms2=data.bankFms2||{};
    const newBankFms2={};keep.forEach((oi,ni)=>{if(oldFms2[oi])newBankFms2[ni]=oldFms2[oi];});
    const allGone=data.form2Submitted&&del.length>0&&newBanks.length===0;
    const updated={
      ...data,
      clientJobCode:respDraft.clientJobCode,
      clientName:respDraft.clientName,
      projectName:respDraft.projectName,
      proposalType:respDraft.proposalType,
      concernedPerson:respDraft.concernedPerson,
      teamLeader:respDraft.teamLeader,
      assistant:respDraft.assistant,
      loanAmounts:respDraft.loanAmounts,
      form2Data:data.form2Submitted?{...(data.form2Data||{}),banks:del.length?newBanks:respDraft.banks}:data.form2Data,
      ...(del.length?{bankFms2:newBankFms2}:{}),
      // Saare banks delete ho gaye to FMS2 wapas "Not Yet Activated" (Submit Set to Bank se dobara)
      ...(allGone?{form2Submitted:false,bankFms2:{}}:{}),
    };
    // Bank-wise Project Status (Dashboard Builder) bhi naye index pe shift
    if(del.length&&onUpdateProjectStatus){
      const cfg=getProjectStatusCfg()||{};
      const st=(cfg.statuses||{})[data.id];
      if(st&&st.banks){
        const nb={};keep.forEach((oi,ni)=>{if(st.banks[oi]!==undefined&&st.banks[oi]!=="")nb[ni]=st.banks[oi];});
        const nst={...st,banks:nb};
        // Auto-"Running" marker bhi naye bank index pe shift
        if(st.autoRun&&st.autoRun.banks){const nar={};keep.forEach((oi,ni)=>{if(st.autoRun.banks[oi])nar[ni]=st.autoRun.banks[oi];});nst.autoRun={...st.autoRun,banks:nar};}
        onUpdateProjectStatus({...cfg,statuses:{...(cfg.statuses||{}),[data.id]:nst}});
      }
    }
    // Latest Firestore copy ke upar merge; bank delete hua ho to bank data local (re-indexed) hi jaye
    commitSave({local:updated,force:true,replaceKeys:del.length?["form2Data","bankFms2","form2Submitted"]:[]});
    setEditingResponse(false);
    setRespDraft(null);
    setSaved(true);setTimeout(()=>setSaved(false),2000);
  };
  const updRespField=(field,val)=>setRespDraft(p=>({...p,[field]:val}));
  const updRespLoan=(key,val)=>setRespDraft(p=>({...p,loanAmounts:{...p.loanAmounts,[key]:val}}));
  const updRespBank=(bi,field,val)=>setRespDraft(p=>{
    const nb=[...p.banks];
    nb[bi]={...nb[bi],[field]:val};
    return {...p,banks:nb};
  });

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
        commitSave({local:updated,force:true});setShowForm2(false);setTab("fms2");
        // Bank submit → naye bank(s) Running Dash me (status pehle se set ho to untouched)
        markBanksRunning(prevBanks.length,form2Data.banks.length);
        const bankPayload = form2Data.banks; // sirf NAYE banks jo abhi submit hue — [{bank,branch,rm,amount}]
        sendToRawDataSheet("RAW_DATA2", {
          timestamp: new Date().toLocaleString("en-IN"),
          clientJobCode: data.clientJobCode || data.id || "",
          clientName: data.clientName, projectName: data.projectName,
          banks: bankPayload,
        }).then(resp=>{
          console.log("RAW DATA2 webhook — banks sent:", bankPayload.length, bankPayload, " | GAS response:", resp);
          if(!resp){
            console.error("⚠ RAW DATA2 webhook — no response received (wrong URL or network failure). Check the URL in Admin → Sheet Webhook.");
          } else if(resp.success===false){
            console.error("⚠ RAW DATA2 webhook FAILED — Apps Script error: "+resp.error+". The sheet tab name must be exactly \"RAW DATA2\".");
          } else if(typeof resp.rowsAdded === "number" && resp.rowsAdded !== bankPayload.length){
            console.warn(`⚠ RAW DATA2 mismatch: ${bankPayload.length} banks sent, but only ${resp.rowsAdded} rows were added to the sheet. Did you do a "New deployment" in Apps Script?`);
          }
        }); // fire-and-forget
      }} onCancel={()=>setShowForm2(false)}/>
    </div>
  );

  // Dynamic tabs — step range labels auto-computed from actual configured steps
  // FMS tab body — us FMS group me jo steps set hain (Step Settings → Move) wo dikhenge.
  // Project-level steps → StepTracker (data.fms1), bank-wise steps → BankWiseFms2Tracker.
  // updFms1 / updBankFms2 poori origin list use karte hain, isliye auto-chain + sheet sync same.
  const renderGroupTrackers=(g,colorOverride,showEmpty)=>{
    const gs=groupSteps(g,fms1Steps,fms2Steps);
    const col=colorOverride||(g==="fms2"?C.accent:C.warning);
    const _hideBar=g!=="fms2"&&hideBankBar(); // sirf doosre FMS me move kiye bank-wise steps par
    const both=gs.f1.length>0&&gs.f2.length>0&&!_hideBar;
    const subHdr=(txt)=>(<div style={{padding:"14px 20px 0",fontSize:11,fontWeight:800,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px"}}>{txt}</div>);
    if(!gs.f1.length&&!gs.f2.length) return showEmpty?(<div style={{padding:"32px 24px",textAlign:"center",fontSize:13,color:C.muted}}>No steps in {groupName(g,extraFms)} — add or move steps from Step Settings.</div>):null;
    const _team=caseTeam(data,teamCfg);
    const doerBar=!clientView&&(
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",margin:"14px 20px 0",padding:"8px 12px",background:"#F8FAFF",border:"1px solid #E0E7FF",borderRadius:9,fontSize:12}}>
        <span style={{fontWeight:800,color:"#3730A3"}}>👥 Doer Team</span>
        {canEdit?(
          <select value={data.doerTeam||""} onChange={e=>setData(p=>{const n={...p};if(e.target.value)n.doerTeam=e.target.value;else delete n.doerTeam;return n;})}
            style={{fontSize:12,padding:"3px 8px",borderRadius:6,border:"1px solid #C7D2FE",fontFamily:"inherit"}}>
            <option value="">{"Auto"+(data.assistant?" (Form 1: "+data.assistant+")":"")}</option>
            {(teamCfg.teams||[]).map(t=><option key={t} value={t}>{t}</option>)}
          </select>
        ):<strong>{_team||"—"}</strong>}
        <span style={{color:_team?C.muted:"#B45309"}}>{_team?"Har step / sub-step pe 👤 doer isi team se aata hai — chip pe click karke is project ke liye badlein.":"Team match nahi hui — Doer Team chunein."}</span>
      </div>
    );
    return(<>
      {doerBar}
      {gs.f1.length>0&&<>{both&&subHdr("Project-level steps")}<StepTracker stepDef={gs.f1} stepData={data.fms1} color={col} onChange={updFms1} canEdit={canEdit} currentUser={currentUser} isAdmin={isAdmin} onSyncToSheet={syncFms1StepToSheet} onLogActivity={logActivity} docCode={data.clientJobCode||""} docMap={docMap} docStage="f1" doerCtx={{c:data,stage:"f1",canSet:canEdit&&!clientView,onSet:setDoerOv}}/></>}
      {gs.f2.length>0&&<>{both&&subHdr("Bank-wise steps")}{data.form2Submitted
        ?<BankWiseFms2Tracker bankDrops={banks.map((_,bi)=>bankDropInfo(data,bi))} banks={banks} bankFms2={data.bankFms2||{}} onChange={updBankFms2} canEdit={canEdit} fms2Steps={gs.f2} currentUser={currentUser} isAdmin={isAdmin} onSyncToSheet={syncFms2StepToSheet} onLogActivity={logActivity} hideBankBar={_hideBar} docCode={data.clientJobCode||""} docMap={docMap} doerCtx={{c:data,stage:"f2",canSet:canEdit&&!clientView,onSet:setDoerOv}}/>
        :(<div style={{padding:"32px 24px",textAlign:"center"}}><Ic n="lock" s={28} c={C.muted}/><div style={{fontSize:14,fontWeight:700,color:C.text,marginTop:12,marginBottom:6}}>{g==="fms2"?FN("fms2")+" Locked":"Bank-wise steps locked"}</div><div style={{fontSize:12,color:C.muted}}>Submit Form 2 to activate {FN("fms2")} bank-wise processing</div></div>)}</>}
    </>);
  };
  // Client login ke liye Response, Timeline, Step Dashboard, Project Info dikhte hain — FMS1/FMS2/extra FMS tabs nahi
  // Client: Project Info sabse pehle, Timeline nahi
  const tabs=clientView?[
    {key:"info",label:"Project Info"},
    {key:"response",label:"Response"},
    {key:"reports",label:"Reports"},
    {key:"stepdash",label:"Step Dashboard"},
  ]:[
    {key:"response",label:"Response"},
    {key:"reports",label:"Reports"},
    {key:"fms1",label:FN("fms1")+rng(groupRange("fms1",fms1Steps,fms2Steps)," — "),color:"#F59E0B"},
    {key:"fms2",label:FN("fms2")+rng(groupRange("fms2",fms1Steps,fms2Steps)," — "),locked:!data.form2Submitted&&groupSteps("fms2",fms1Steps,fms2Steps).f1.length===0,color:"#2196F3"},
    ...(extraFms||[]).map(fms=>{const gx=groupSteps("extra_"+fms.id,fms1Steps,fms2Steps);return {key:"extra_"+fms.id,label:fms.name+rng(stepsRange([...(fms.steps||[]),...gx.f1,...gx.f2])," — "),color:fms.color||"#8B5CF6",isExtraFms:true,fmsData:fms};}),
    {key:"timeline",label:"Timeline"},
    {key:"stepdash",label:"Step Dashboard"},
    {key:"pstatus",label:"Project Status",color:"#7C3AED"},
    {key:"info",label:"Project Info"},
  ];

  return(
    <div>
      {confirmBankDel&&respDraft&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center"}}>
          <div style={{background:"#fff",borderRadius:16,padding:"28px 30px",maxWidth:440,width:"90%",boxShadow:"0 20px 60px rgba(0,0,0,0.25)",textAlign:"center"}}>
            <div style={{width:52,height:52,background:"#FEE2E2",borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 14px"}}><Ic n="trash" s={24} c="#B91C1C"/></div>
            <div style={{fontSize:17,fontWeight:800,color:"#1A2B45",marginBottom:8}}>Delete {(respDraft.delBanks||[]).length} Bank{(respDraft.delBanks||[]).length>1?"s":""}?</div>
            <div style={{fontSize:12,color:"#6B7A99",marginBottom:10,lineHeight:1.5}}>{fmsL("These banks and their FMS2 step data will be permanently removed from ")}<strong>{data.clientName}</strong>:</div>
            <div style={{display:"flex",flexDirection:"column",gap:4,marginBottom:20}}>
              {(respDraft.delBanks||[]).slice().sort((a,b)=>a-b).map(bi=>{const b=respDraft.banks[bi]||{};return(<div key={bi} style={{fontSize:12,fontWeight:700,color:"#B91C1C",background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:8,padding:"5px 10px"}}>{b.bank||"Bank"}{b.branch?" – "+b.branch:""}{b.amount?" · Rs."+b.amount+" Cr":""}</div>);})}
            </div>
            <div style={{display:"flex",gap:12,justifyContent:"center"}}>
              <button style={{...btn("outline"),minWidth:100}} onClick={()=>setConfirmBankDel(false)}>Cancel</button>
              <button style={{...btn("danger"),minWidth:150}} onClick={doSaveEditResponse}><Ic n="trash" s={14} c="#B91C1C"/> Yes, Delete & Save</button>
            </div>
          </div>
        </div>
      )}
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
      <div style={{display:"flex",alignItems:isMob?"flex-start":"center",gap:isMob?10:16,marginBottom:isMob?14:20,flexWrap:isMob?"wrap":"nowrap"}}>
        {!clientView&&<button style={isMob?{...btn("ghost"),padding:"6px 10px"}:btn("ghost")} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>}
        <div style={{flex:1,minWidth:isMob?"100%":0,order:isMob?2:0}}>
          <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <div style={{fontSize:isMob?18:22,fontWeight:800,color:C.text,wordBreak:"break-word"}}>{data.clientName}</div>
            {overdueCount>0&&<span style={{display:"inline-flex",alignItems:"center",gap:4,padding:"3px 10px",borderRadius:20,background:"#FEE2E2",color:"#B91C1C",fontSize:11,fontWeight:700}}><Ic n="alert" s={11} c="#B91C1C"/> {overdueCount} Overdue</span>}
          </div>
          <div style={{fontSize:isMob?12:13,color:C.muted,marginTop:2,wordBreak:"break-word"}}>{data.id} — {data.proposalType} — {data.teamLeader}</div>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:isMob?"flex-start":"flex-end",alignItems:"center",order:isMob?3:0,width:isMob?"100%":"auto"}}>
          {!canEdit&&<span style={{display:"inline-flex",alignItems:"center",gap:5,padding:"6px 12px",borderRadius:20,background:"#F1F5F9",border:"1px solid #CBD5E1",fontSize:12,fontWeight:700,color:"#475569"}}><Ic n="eye" s={13} c="#64748B"/> View Only</span>}
          {isAdmin&&<button style={{...btn("danger"),padding:"8px 14px"}} onClick={()=>setConfirmDel(true)}><Ic n="trash" s={14} c="#B91C1C"/> Delete</button>}
          {canEdit&&!data.form2Submitted&&fms1Done&&<button style={btn("warning")} onClick={()=>setShowForm2(true)}><Ic n="bell" s={14} c="#fff"/>{fmsL(" FMS1 Done! Submit to Bank")}</button>}
          {canEdit&&!data.form2Submitted&&!fms1Done&&<button style={btn("success")} onClick={()=>setShowForm2(true)}><Ic n="bank" s={14} c="#fff"/> Submit Set to Bank</button>}
          {canEdit&&data.form2Submitted&&<button style={{...btn("outline"),padding:"8px 14px",borderColor:C.accent,color:C.accent}} onClick={()=>setShowForm2(true)}><Ic n="plus" s={14} c={C.accent}/> Add More Banks</button>}
          {canEdit&&<button style={btn(saved?"success":"primary")} onClick={handleSave}><Ic n="save" s={14} c="#fff"/> {saved?"Saved!":"Save Changes"}</button>}
        </div>
      </div>

      {sheetSyncWarning&&(
        <div style={{background:"#FEF2F2",border:"1.5px solid #FECACA",borderRadius:12,padding:"12px 18px",marginBottom:18,display:"flex",alignItems:"center",gap:10}}>
          <Ic n="alert" s={16} c="#B91C1C"/>
          <div style={{flex:1,fontSize:12,color:"#B91C1C",fontWeight:600}}>{sheetSyncWarning}</div>
          <button onClick={()=>setSheetSyncWarning("")} style={{background:"none",border:"none",cursor:"pointer",color:"#B91C1C",fontSize:16,padding:"0 4px",fontFamily:"inherit"}}>×</button>
        </div>
      )}

      {fms1Done&&!data.form2Submitted&&(
        <div style={{background:"linear-gradient(135deg,#FFF8E7,#FEF3C7)",border:"1.5px solid #FCD34D",borderRadius:12,padding:isMob?"12px 14px":"14px 20px",marginBottom:18,display:"flex",alignItems:"center",gap:12,flexWrap:isMob?"wrap":"nowrap"}}>
          <Ic n="bell" s={20} c="#92650A"/>
          <div style={{flex:1}}><div style={{fontWeight:800,color:"#92650A",fontSize:14}}>{fmsL("FMS1 100% Complete!")}{rng(stepsRange(fms1Steps)," · ")}</div><div style={{fontSize:12,color:"#78350F",marginTop:2}}>All {fms1Steps.length}{fmsL(" steps done. Submit Form 2 to activate FMS2 bank-wise processing.")}</div></div>
          {canEdit&&<button style={btn("warning")} onClick={()=>setShowForm2(true)}><Ic n="bank" s={14} c="#fff"/> Submit Now</button>}
        </div>
      )}

      {/* -- FMS Progress Overview -- Professional unified panel */}
      {(()=>{
        const allFmsItems=[
          {key:"fms1",label:fmsL("FMS1"),fullLabel:fmsL("FMS1 — Document Collection"),range:stepsRange(fms1Steps),steps:fms1Steps,pct:p1,color:"#F59E0B",darkColor:"#92650A",lightBg:"#FFFBEB",borderColor:"#FCD34D",icon:"edit",active:true,stepData:data.fms1},
          {key:"fms2",label:fmsL("FMS2"),fullLabel:fmsL("FMS2 — Bank Processing"),range:stepsRange(fms2Steps),steps:fms2Steps,pct:p2,color:"#2196F3",darkColor:"#1E40AF",lightBg:"#EFF6FF",borderColor:"#BFDBFE",icon:"bank",active:data.form2Submitted,stepData:(()=>{
            if(!data.form2Submitted||!banks.length) return null;
            return fms2Steps.reduce((acc,s)=>{
              const statuses=banks.map((_,bi)=>{const bd=(data.bankFms2&&data.bankFms2[bi])||{};return (bd[s.id]&&bd[s.id].status)||"Pending";});
              const allNA=statuses.every(st=>st==="N/A");
              const allDone=!allNA&&statuses.every(st=>st==="Completed"||st==="N/A");
              const anyProg=statuses.some(st=>st==="In Progress"||st==="Completed");
              const planned=banks.map((_,bi)=>{const bd=(data.bankFms2&&data.bankFms2[bi])||{};return bd[s.id]?.planned||"";}).find(d=>d)||"";
              acc[s.id]={status:allNA?"N/A":allDone?"Completed":anyProg?"In Progress":"Pending",planned};
              return acc;
            },{});
          })()},
          ...(extraFms||[]).map(fms=>{
            const efs=(data.extraFmsData&&data.extraFmsData[fms.id])||{};
            const epct=calcPct(efs,fms.steps||[]);
            const h2r=(h)=>{try{return parseInt(h.slice(1,3),16)+","+parseInt(h.slice(3,5),16)+","+parseInt(h.slice(5,7),16);}catch{return "139,92,246";}};
            return {key:"extra_"+fms.id,label:fms.name,fullLabel:fms.name,range:stepsRange(fms.steps||[]),steps:fms.steps||[],pct:epct,color:fms.color||"#8B5CF6",darkColor:fms.color||"#6D28D9",lightBg:(fms.color||"#8B5CF6")+"18",borderColor:(fms.color||"#8B5CF6")+"55",icon:"shield",active:true,stepData:efs};
          })
        ];
        return(
          <div style={{background:"#fff",borderRadius:14,border:"1px solid "+C.border,overflow:"hidden",marginBottom:20,boxShadow:"0 2px 12px rgba(21,87,160,0.06)"}}>
            {/* Section header */}
            <div style={{padding:isMob?"10px 14px":"12px 20px",borderBottom:"1px solid "+C.border,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap",background:"linear-gradient(135deg,#F8FAFC,#F1F5F9)"}}>
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                <span style={{fontWeight:800,fontSize:13,color:C.text}}>FMS Progress Overview</span>
                <span style={{fontSize:11,color:C.muted}}>— {allFmsItems.length} stage{allFmsItems.length!==1?"s":""}</span>
              </div>
              {/* Overall % pill */}
              <div style={{display:"flex",alignItems:"center",gap:6,padding:"4px 12px",borderRadius:20,background:p1===100&&(p2===100||!data.form2Submitted)?"#F0FDF4":"#EFF6FF",border:"1px solid "+(p1===100&&(p2===100||!data.form2Submitted)?"#86EFAC":"#BFDBFE")}}>
                <div style={{width:7,height:7,borderRadius:"50%",background:p1===100&&(p2===100||!data.form2Submitted)?"#22C55E":"#2196F3"}}/>
                <span style={{fontSize:11,fontWeight:800,color:p1===100&&(p2===100||!data.form2Submitted)?"#166534":"#1E40AF"}}>
                  {data.form2Submitted?Math.round((p1+p2)/2):p1}% Overall
                </span>
              </div>
            </div>
            {/* FMS cards grid — dynamic columns, scroll when many */}
            <div style={{display:"flex",flexDirection:isMob?"column":"row",overflowX:isMob?"visible":"auto",scrollbarWidth:"thin"}}>
              {allFmsItems.map((it,idx)=>{
                const isLast=idx===allFmsItems.length-1;
                const doneCnt=it.steps.filter(s=>{const sd=it.stepData&&it.stepData[s.id];return sd&&sd.status==="Completed";}).length;
                const inProgCnt=it.steps.filter(s=>{const sd=it.stepData&&it.stepData[s.id];return sd&&sd.status==="In Progress";}).length;
                const ovdCnt=it.steps.filter(s=>{const sd=it.stepData&&it.stepData[s.id];return isOverdue(sd?.planned,sd?.status);}).length;
                const lockedCnt=it.steps.filter(s=>{const sd=it.stepData&&it.stepData[s.id];return sd&&sd.locked;}).length;
                return(
                  <div key={it.key} style={{padding:isMob?"14px 16px 22px":"16px 20px",borderRight:isMob||isLast?"none":"1px solid "+C.border,borderBottom:isMob&&!isLast?"1px solid "+C.border:"none",position:"relative",background:!it.active?"#F8FAFC":"#fff",cursor:clientView?"default":"pointer",transition:"background 0.15s",minWidth:isMob?0:200,flex:isMob?"1 1 auto":"1 1 200px",maxWidth:isMob?"none":280}}
                    onClick={()=>{if(!clientView)setTab(it.key);}}>
                    {/* Top row — label + ring */}
                    <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:10}}>
                      <div>
                        {/* Color tag */}
                        <div style={{display:"inline-flex",alignItems:"center",gap:5,padding:"2px 8px",borderRadius:20,background:it.lightBg,border:"1px solid "+it.borderColor,marginBottom:6}}>
                          <div style={{width:6,height:6,borderRadius:"50%",background:it.color}}/>
                          <span style={{fontSize:10,fontWeight:800,color:it.darkColor}}>{it.label}</span>
                        </div>
                        {showRange()&&<div style={{fontSize:11,color:C.muted,marginBottom:2}}>{it.range}</div>}
                        <div style={{fontSize:10,color:C.muted}}>{it.steps.length} steps</div>
                      </div>
                      {/* Ring */}
                      <svg width="52" height="52" viewBox="0 0 52 52">
                        <circle cx="26" cy="26" r="20" fill="none" stroke={it.active?"#EDF0F7":"#F1F5F9"} strokeWidth="5"/>
                        <circle cx="26" cy="26" r="20" fill="none"
                          stroke={!it.active?"#CBD5E1":it.pct===100?"#22C55E":it.color}
                          strokeWidth="5"
                          strokeDasharray={2*Math.PI*20}
                          strokeDashoffset={2*Math.PI*20*(1-(it.active?it.pct:0)/100)}
                          strokeLinecap="round" transform="rotate(-90 26 26)"/>
                        <text x="26" y="30" textAnchor="middle" fontSize="11" fontWeight="900"
                          fill={!it.active?"#CBD5E1":it.pct===100?"#166534":it.color}>
                          {it.active?it.pct+"%":"—"}
                        </text>
                      </svg>
                    </div>
                    {/* Segmented step bar */}
                    {it.active&&it.steps.length>0&&(
                      <div style={{marginBottom:8}}>
                        <div style={{display:"flex",gap:1.5,height:5,borderRadius:3,overflow:"hidden"}}>
                          {it.steps.map(s=>{
                            const sd=it.stepData&&it.stepData[s.id];
                            const st=sd?.status||"Pending";
                            const ov=isOverdue(sd?.planned,st);
                            const bg=st==="Completed"?"#22C55E":st==="In Progress"?"#F59E0B":ov?"#EF4444":"#E5E7EB";
                            return <div key={s.id} style={{flex:1,background:bg,borderRadius:1}} title={"S"+s.id+": "+st}/>;
                          })}
                        </div>
                      </div>
                    )}
                    {/* Stats row */}
                    {it.active&&(
                      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                        {doneCnt>0&&<span style={{fontSize:9,fontWeight:700,color:"#166534",background:"#F0FDF4",padding:"1px 6px",borderRadius:20,border:"1px solid #86EFAC"}}>✓{doneCnt} done</span>}
                        {inProgCnt>0&&<span style={{fontSize:9,fontWeight:700,color:"#92650A",background:"#FFF8E7",padding:"1px 6px",borderRadius:20,border:"1px solid #FCD34D"}}>⏳{inProgCnt}</span>}
                        {ovdCnt>0&&<span style={{fontSize:9,fontWeight:700,color:"#B91C1C",background:"#FEF2F2",padding:"1px 6px",borderRadius:20,border:"1px solid #FCA5A5"}}>⚠{ovdCnt}</span>}
                        {lockedCnt>0&&<span style={{fontSize:9,fontWeight:700,color:"#64748B",background:"#F1F5F9",padding:"1px 6px",borderRadius:20,border:"1px solid #CBD5E1"}}>🔒{lockedCnt}</span>}
                        {doneCnt===0&&inProgCnt===0&&ovdCnt===0&&<span style={{fontSize:9,color:C.muted}}>Not started</span>}
                      </div>
                    )}
                    {/* FMS2 bank breakdown */}
                    {it.key==="fms2"&&data.form2Submitted&&banks.length>0&&(
                      <div style={{marginTop:8,display:"flex",gap:5,flexWrap:"wrap"}}>
                        {banks.map((_,bi)=>{
                          const bp=calcPct((data.bankFms2&&data.bankFms2[bi])||{},fms2Steps);
                          const bname=banks[bi].bank.replace(/State Bank of |Punjab National |Bank of |Canara |Union /,"").slice(0,7);
                          const _dr=bankDropInfo(data,bi);
                          if(_dr.dropped) return <span key={bi} title={"Bank Drop: "+_dr.why} style={{fontSize:9,fontWeight:700,padding:"1px 6px",borderRadius:20,background:"#FEF2F2",color:"#B91C1C",border:"1px solid #FCA5A5"}}>✕ <span style={{textDecoration:"line-through"}}>{bname}</span>: Drop</span>;
                          return <span key={bi} style={{fontSize:9,fontWeight:700,padding:"1px 6px",borderRadius:20,background:bp===100?"#F0FDF4":bp>0?"#EFF6FF":"#F8FAFC",color:bp===100?"#166534":bp>0?"#1E40AF":C.muted,border:"1px solid "+(bp===100?"#86EFAC":bp>0?"#BFDBFE":"#E5E7EB")}}>{bname}: {bp}%</span>;
                        })}
                      </div>
                    )}
                    {/* Inactive state */}
                    {!it.active&&(
                      <div style={{fontSize:10,color:C.muted,fontStyle:"italic",marginTop:4}}>
                        {it.key==="fms2"?"Submit to Bank to activate":"—"}
                      </div>
                    )}
                    {/* Click hint */}
                    {!clientView&&<div style={{position:"absolute",bottom:8,right:10,fontSize:9,color:it.color,opacity:0.6,fontWeight:600}}>View →</div>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      <Card>
        {clientView&&tabs.length>1&&(()=>{
          // Client: chhote tabs — har tab ka apna rangeen border, active tab usi rang se bhara
          const TI={info:{ic:"📋",c:"#1557A0"},response:{ic:"📝",c:"#16A34A"},reports:{ic:"📄",c:"#7C3AED"},stepdash:{ic:"📊",c:"#D97706"}};
          return(
            <div style={{display:"flex",gap:8,flexWrap:"wrap",padding:isMob?"10px 10px":"10px 14px",borderBottom:"1px solid "+C.border}}>
              {tabs.map(t=>{const isAct=tab===t.key;const ti=TI[t.key]||{ic:"",c:C.primary};return(
                <button key={t.key} onClick={()=>setTab(t.key)} className="fms-ctab"
                  style={{display:"inline-flex",alignItems:"center",gap:6,padding:"7px 14px",borderRadius:20,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700,whiteSpace:"nowrap",
                    border:"1.5px solid "+ti.c,
                    background:isAct?ti.c:ti.c+"0F",
                    color:isAct?"#fff":ti.c,
                    boxShadow:isAct?"0 3px 10px "+ti.c+"55":"none"}}>
                  <span style={{fontSize:13,lineHeight:1}}>{ti.ic}</span>{t.label}
                </button>
              );})}
              <style>{".fms-ctab{transition:transform .12s ease,box-shadow .12s ease}.fms-ctab:hover{transform:translateY(-1px)}"}</style>
            </div>
          );
        })()}
        {!clientView&&tabs.length>1&&(
        <div style={{display:"flex",borderBottom:"2px solid "+C.border,overflowX:"auto"}}>
          {tabs.map(t=>{const tabColor=t.color||C.primary;const isAct=tab===t.key;return(<button key={t.key} onClick={()=>!t.locked&&setTab(t.key)} style={{padding:"10px 18px",fontWeight:700,fontSize:12,border:"none",background:isAct?tabColor+"10":"transparent",cursor:t.locked?"not-allowed":"pointer",color:isAct?tabColor:t.locked?"#C0C8D8":C.muted,borderBottom:isAct?"2px solid "+tabColor:"2px solid transparent",marginBottom:"-2px",transition:"all 0.15s",fontFamily:"inherit",whiteSpace:"nowrap",borderRadius:"8px 8px 0 0"}}>{t.label}{t.locked?" 🔒":""}</button>);})}
        </div>
        )}
        {tab==="response"&&(
          <div style={{padding:isMob?"12px":"20px",display:"flex",flexDirection:"column",gap:16}}>

            {/* Edit toggle bar */}
            {canEdit&&(
              <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
                {!editingResponse?(
                  <button style={btn("outline")} onClick={startEditResponse}><Ic n="settings" s={13} c={C.text}/> Edit All Fields</button>
                ):(
                  <>
                    <button style={btn("outline")} onClick={cancelEditResponse}>Cancel</button>
                    <button style={btn(saved?"success":"primary")} onClick={saveEditResponse}><Ic n="check" s={13} c="#fff"/> {saved?"Saved!":"Save Changes"}</button>
                  </>
                )}
              </div>
            )}

            {/* FMS1 Card — Green */}
            <div style={{border:"1.5px solid #86EFAC",borderRadius:14,overflow:"hidden"}}>
              {/* FMS1 Header */}
              <div style={{background:"#F0FDF4",padding:isMob?"12px 14px":"14px 20px",display:"flex",alignItems:"center",gap:10,borderBottom:"1px solid #BBF7D0"}}>
                <div style={{width:28,height:28,borderRadius:"50%",background:"#22C55E",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="check" s={14} c="#fff"/></div>
                <div>
                  <div style={{fontWeight:800,fontSize:isMob?13:14,color:"#166534"}}>{fmsL("FMS1 Activated — Project Proposal Submitted")}</div>
                  <div style={{fontSize:11,color:"#4ADE80",marginTop:1}}>Case ID: {data.id} — Submitted on {data.createdDate}</div>
                </div>
              </div>
              {/* FMS1 Body */}
              <div style={{background:"#fff",padding:isMob?"12px":"18px 20px"}}>
                {!editingResponse?(
                <div style={{display:"grid",gridTemplateColumns:infoGrid,gap:"0",border:"1px solid #E5E7EB",borderRadius:8,overflow:"hidden",marginBottom:16}}>
                  {[{label:"CLIENT JOB CODE",val:data.clientJobCode,warn:!data.clientJobCode},{label:"CLIENT NAME",val:data.clientName},{label:"PROJECT NAME",val:data.projectName},{label:"PROPOSAL TYPE",val:data.proposalType},{label:"CONCERNED PERSON",val:data.concernedPerson},{label:"TEAM LEADER",val:data.teamLeader},{label:"ASSISTANT",val:data.assistant}].map((item,i)=>(
                    <div key={item.label} style={{padding:isMob?"10px 12px":"12px 16px",borderRight:cellBR(i),borderBottom:cellBB(i,7),background:"#fff",minWidth:0}}>
                      <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:4}}>{item.label}</div>
                      <div style={{fontSize:isMob?12:13,fontWeight:700,color:item.warn?"#DC2626":C.text,wordBreak:"break-word"}}>{item.val||(item.warn?"⚠ Missing — set it via Edit All Fields":"—")}</div>
                      {item.warn&&item.label==="CLIENT JOB CODE"&&<FetchJobCodeBtn caseData={data} canEdit={canEdit&&!clientView} onCode={code=>setData(p=>p.clientJobCode?p:{...p,clientJobCode:code})}/>}
                    </div>
                  ))}
                </div>
                ):(
                <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr 1fr",gap:14,marginBottom:16}}>
                  <div><label style={lbl}>Client Job Code</label><input style={inp} value={respDraft.clientJobCode} onChange={e=>updRespField("clientJobCode",e.target.value)} placeholder="e.g. HOACPL-F25F-TL01"/></div>
                  <div><label style={lbl}>Client Name</label><input style={inp} value={respDraft.clientName} onChange={e=>updRespField("clientName",e.target.value)}/></div>
                  <div><label style={lbl}>Project Name</label><input style={inp} value={respDraft.projectName} onChange={e=>updRespField("projectName",e.target.value)}/></div>
                  <div><label style={lbl}>Proposal Type</label><select style={sel} value={respDraft.proposalType} onChange={e=>updRespField("proposalType",e.target.value)}>{PROPOSAL_TYPES.map(o=><option key={o} value={o}>{o}</option>)}</select></div>
                  <div><label style={lbl}>Concerned Person</label><input style={inp} value={respDraft.concernedPerson} onChange={e=>updRespField("concernedPerson",e.target.value)}/></div>
                  <div><label style={lbl}>Team Leader</label><select style={sel} value={respDraft.teamLeader} onChange={e=>updRespField("teamLeader",e.target.value)}>{TEAM_LEADERS.map(t=><option key={t} value={t}>{t}</option>)}</select></div>
                  <div><label style={lbl}>Assistant</label><input style={inp} value={respDraft.assistant} onChange={e=>updRespField("assistant",e.target.value)}/></div>
                </div>
                )}
                {!editingResponse?(
                data.loanAmounts&&Object.values(data.loanAmounts).some(v=>v)&&(
                  <div>
                    <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>LOAN AMOUNTS (&#8377; CRORES)</div>
                    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                      {Object.entries(data.loanAmounts).filter(([,v])=>v).map(([k,v])=>(<span key={k} style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:20,padding:"4px 14px",fontSize:12,fontWeight:700,color:C.primary}}>{LOAN_LABELS[k]||k}: &#8377;{v} Cr</span>))}
                    </div>
                  </div>
                )
                ):(
                <div>
                  <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>LOAN AMOUNTS (&#8377; CRORES)</div>
                  <div style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":"repeat(4,1fr)",gap:10}}>
                    {Object.keys(LOAN_LABELS).map(k=>(
                      <div key={k}><label style={lbl}>{LOAN_LABELS[k]}</label><input style={inp} type="number" step="0.01" value={respDraft.loanAmounts[k]||""} onChange={e=>updRespLoan(k,e.target.value)}/></div>
                    ))}
                  </div>
                </div>
                )}
              </div>
            </div>

            {/* FMS2 Card — Blue (if submitted) or locked notice */}
            {data.form2Submitted&&banks.length>0?(
              <div style={{border:"1.5px solid #93C5FD",borderRadius:14,overflow:"hidden"}}>
                {/* FMS2 Header */}
                <div style={{background:"#EFF6FF",padding:isMob?"12px 14px":"14px 20px",display:"flex",alignItems:"center",gap:10,borderBottom:"1px solid #BFDBFE"}}>
                  <div style={{width:28,height:28,borderRadius:"50%",background:"#3B82F6",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="bank" s={14} c="#fff"/></div>
                  <div>
                    <div style={{fontWeight:800,fontSize:isMob?13:14,color:"#1E40AF"}}>{fmsL("FMS2 Activated — Set Submitted to Bank")}</div>
                    <div style={{fontSize:11,color:"#60A5FA",marginTop:1}}>Case ID: {data.id} — Client: {data.clientName} — {banks.length} Banks</div>
                  </div>
                </div>
                {/* FMS2 Body */}
                <div style={{background:"#fff",padding:isMob?"12px":"18px 20px"}}>
                  {/* Client Info grid */}
                  <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>CLIENT INFORMATION</div>
                  <div style={{display:"grid",gridTemplateColumns:infoGrid,gap:"0",border:"1px solid #E5E7EB",borderRadius:8,overflow:"hidden",marginBottom:20}}>
                    {[{label:"Client Name",val:data.clientName},{label:"Project Name",val:data.projectName},{label:"Proposal Type",val:data.proposalType},{label:"Concerned Person",val:data.concernedPerson},{label:"Mobile Number",val:data.mobileNumber||"—"},{label:"Team Leader",val:data.teamLeader},{label:"Assistant",val:data.assistant}].map((item,i)=>(
                      <div key={item.label} style={{padding:isMob?"9px 12px":"10px 14px",borderRight:cellBR(i),borderBottom:cellBB(i,6),background:"#fff",minWidth:0}}>
                        <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.4px",marginBottom:3}}>{item.label}</div>
                        <div style={{fontSize:12,fontWeight:700,color:C.text,wordBreak:"break-word"}}>{item.val||"—"}</div>
                      </div>
                    ))}
                  </div>

                  {/* Bank-wise Details */}
                  <div style={{fontSize:10,fontWeight:700,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:12}}>BANK-WISE DETAILS ({banks.length} BANKS)</div>
                  <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"repeat("+Math.min(banks.length,3)+",1fr)",gap:12,marginBottom:20}}>
                    {banks.map((bank,bi)=>{
                      const bd=(data.bankFms2&&data.bankFms2[bi])||initSteps(fms2Steps);
                      const bp=calcPct(bd,fms2Steps);
                      const markedDel=editingResponse&&(respDraft?.delBanks||[]).includes(bi);
                      const _dr=bankDropInfo(data,bi);const _d=_dr.dropped;
                      return(
                        <div key={bi} title={_d?"Bank Drop: "+_dr.why:undefined} style={{border:"1.5px solid "+(markedDel?"#FCA5A5":_d?"#FCA5A5":"#BFDBFE"),borderRadius:12,overflow:"hidden",opacity:markedDel?0.6:1,position:"relative"}}>
                          {editingResponse&&(
                            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"6px 10px",background:markedDel?"#FEE2E2":"#FEF2F2",borderBottom:"1px solid #FECACA"}}>
                              <span style={{fontSize:10,fontWeight:700,color:"#B91C1C"}}>{markedDel?"Will be deleted on Save":""}</span>
                              <button type="button" onClick={()=>toggleDelBank(bi)} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"3px 10px",borderRadius:7,border:"1px solid "+(markedDel?"#94A3B8":"#FCA5A5"),background:"#fff",color:markedDel?"#475569":"#B91C1C",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
                                {markedDel?"Undo":<><Ic n="trash" s={11} c="#B91C1C"/> Delete Bank</>}
                              </button>
                            </div>
                          )}
                          {/* Bank card header */}
                          <div style={{background:_d?"linear-gradient(135deg,#FEF2F2,#FEE2E2)":"linear-gradient(135deg,#EFF6FF,#DBEAFE)",padding:"10px 14px",borderBottom:"1px solid "+(_d?"#FECACA":"#BFDBFE"),display:"flex",alignItems:"center",gap:8}}>
                            <div style={{width:24,height:24,borderRadius:6,background:_d?"#EF4444":"#3B82F6",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{_d?<span style={{color:"#fff",fontWeight:900,fontSize:13,lineHeight:1}}>✕</span>:<Ic n="bank" s={12} c="#fff"/>}</div>
                            {!editingResponse?(
                              <div style={{fontWeight:800,fontSize:12,color:_d?"#B91C1C":"#1E40AF",textDecoration:_d?"line-through":"none",flex:1,minWidth:0}}>{bank.bank}</div>
                            ):(
                              <input style={{...inp,fontSize:12,fontWeight:800,padding:"5px 8px",background:"#fff"}} value={respDraft.banks[bi]?.bank||""} onChange={e=>updRespBank(bi,"bank",e.target.value)} placeholder="Bank Name"/>
                            )}
                            <DropTag info={_dr}/>
                          </div>
                          {/* Bank card body */}
                          <div style={{padding:"12px 14px",background:"#fff"}}>
                            {!editingResponse?(
                            <div style={{display:"flex",flexDirection:"column",gap:5,marginBottom:10}}>
                              <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span style={{fontSize:10,color:"#9CA3AF",fontWeight:600,flexShrink:0}}>Branch</span><span style={{fontSize:11,fontWeight:600,color:C.text,textAlign:"right",wordBreak:"break-word"}}>{bank.branch}</span></div>
                              <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span style={{fontSize:10,color:"#9CA3AF",fontWeight:600,flexShrink:0}}>RM Name</span><span style={{fontSize:11,fontWeight:600,color:C.text,textAlign:"right",wordBreak:"break-word"}}>{bank.rm}</span></div>
                              <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>Loan Amount</span><span style={{fontSize:11,fontWeight:700,color:"#7C3AED"}}>&#8377; {bank.amount} Cr</span></div>
                            </div>
                            ):(
                            <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:10}}>
                              <div><label style={{...lbl,fontSize:9,marginBottom:2}}>Branch</label><input style={{...inp,fontSize:11,padding:"5px 8px"}} value={respDraft.banks[bi]?.branch||""} onChange={e=>updRespBank(bi,"branch",e.target.value)}/></div>
                              <div><label style={{...lbl,fontSize:9,marginBottom:2}}>RM Name</label><input style={{...inp,fontSize:11,padding:"5px 8px"}} value={respDraft.banks[bi]?.rm||""} onChange={e=>updRespBank(bi,"rm",e.target.value)}/></div>
                              <div><label style={{...lbl,fontSize:9,marginBottom:2}}>Loan Amount (Rs. Cr)</label><input style={{...inp,fontSize:11,padding:"5px 8px"}} type="number" step="0.01" value={respDraft.banks[bi]?.amount||""} onChange={e=>updRespBank(bi,"amount",e.target.value)}/></div>
                            </div>
                            )}
                            <div style={{height:5,background:"#E5E7EB",borderRadius:3,overflow:"hidden",marginBottom:5}}><div style={{width:bp+"%",height:"100%",background:bp>=75?"#22C55E":bp>=40?"#3B82F6":"#F59E0B",borderRadius:3,transition:"width 0.4s"}}/></div>
                            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                              <span style={{fontSize:9,fontWeight:700,color:_d?"#B91C1C":"#3B82F6",textTransform:"uppercase",letterSpacing:"0.5px"}}>BANK {bi+1} OF {banks.length}{_d?" · DROPPED":""}</span>
                              <span style={{fontSize:11,fontWeight:800,color:bp>=75?"#166534":bp>=40?"#1D4ED8":"#92650A"}}>{bp}%</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add More Banks */}
                  <div style={{display:"flex",justifyContent:"flex-end",alignItems:"center",paddingTop:14,borderTop:"1px solid #E5E7EB"}}>
                    <div style={{display:"flex",alignItems:"center",gap:16,width:isMob?"100%":"auto"}}>
                      <button style={{...btn("outline"),padding:"7px 14px",fontSize:12,borderColor:C.accent,color:C.accent,...(isMob?{width:"100%",justifyContent:"center"}:{})}} onClick={()=>setShowForm2(true)}><Ic n="plus" s={12} c={C.accent}/> Add More Banks to this Project</button>
                    </div>
                  </div>
                </div>
              </div>
            ):(
              <div style={{border:"1.5px solid #FCD34D",borderRadius:14,overflow:"hidden"}}>
                <div style={{background:"#FFFBEB",padding:isMob?"12px 14px":"14px 20px",display:"flex",alignItems:"center",gap:10,flexWrap:isMob?"wrap":"nowrap"}}>
                  <div style={{width:28,height:28,borderRadius:"50%",background:"#F59E0B",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="info" s={14} c="#fff"/></div>
                  <div>
                    <div style={{fontWeight:800,fontSize:14,color:"#92650A"}}>{fmsL("FMS2 Not Yet Activated")}</div>
                    <div style={{fontSize:11,color:"#B45309",marginTop:1}}>{fmsL("Submit Form 2 — Set to Bank to activate FMS2 bank-wise processing.")}</div>
                  </div>
                  <button style={{...btn("warning"),marginLeft:isMob?0:"auto",padding:"7px 16px",fontSize:12,...(isMob?{width:"100%",justifyContent:"center"}:{})}} onClick={()=>setShowForm2(true)}><Ic n="bank" s={12} c="#fff"/> Submit Set to Bank</button>
                </div>
              </div>
            )}
          </div>
        )}
        {!clientView&&(tab==="fms1"||tab==="fms2")&&renderGroupTrackers(tab,null,true)}
        {/* Extra FMS tabs — read-only step tracker using project's fms1 data as placeholder (or custom data if added later) */}
        {!clientView&&tab.startsWith("extra_")&&(()=>{
          const fmsId=tab.replace("extra_","");
          const fmsData=(extraFms||[]).find(f=>f.id===fmsId);
          if(!fmsData) return <div style={{padding:24,color:C.muted}}>FMS not found</div>;
          const fmsSteps=fmsData.steps||[];
          const fmsColor=fmsData.color||"#8B5CF6";
          // Use data.extraFmsData[fmsId] if available, else init empty
          const fmsStepData=(data.extraFmsData&&data.extraFmsData[fmsId])||initSteps(fmsSteps);
          const updExtraFms=(stepId,field,val)=>setData(p=>{
            const prev=(p.extraFmsData&&p.extraFmsData[fmsId])||initSteps(fmsSteps);
            const updStep={...prev[stepId],[field]:val};
            if(field==="status"&&val==="Completed"&&!updStep.actual)updStep.actual=todayStr();
            let newData={...prev,[stepId]:updStep};
            if(field!=="subStepsDone"){
              const autoActual=field==="actual"?val:(field==="status"&&val==="Completed"?todayStr():null);
              if(autoActual){const allIds=fmsSteps.map(s=>s.id);const idx=allIds.indexOf(stepId);if(idx>=0&&idx<allIds.length-1){const nextId=allIds[idx+1];if(!newData[nextId]||!newData[nextId].planned)newData={...newData,[nextId]:{...(newData[nextId]||{}),planned:autoActual}};}}
            }
            return {...p,extraFmsData:{...(p.extraFmsData||{}),[fmsId]:newData}};
          });
          return(
            <div>
              <div style={{padding:"12px 20px",background:fmsColor+"11",borderBottom:"1px solid "+fmsColor+"33",display:"flex",alignItems:"center",gap:10}}>
                <div style={{width:10,height:10,borderRadius:"50%",background:fmsColor}}/>
                <span style={{fontWeight:700,fontSize:13,color:fmsColor}}>{fmsData.name}</span>
                <span style={{fontSize:11,color:C.muted}}>{showRange()?"· "+stepsRange(fmsSteps)+" ":""}· {fmsSteps.length} steps</span>
              </div>
              <StepTracker stepDef={fmsSteps} stepData={fmsStepData} color={fmsColor} onChange={updExtraFms} canEdit={canEdit} currentUser={currentUser} isAdmin={isAdmin}/>
              {renderGroupTrackers("extra_"+fmsId,fmsColor,false)}
            </div>
          );
        })()}
        {tab==="reports"&&<ReportLinksTab data={data} isClient={clientView||currentUser?.role==="client"}/>}
        {tab==="timeline"&&(
          <div style={{padding:isMob?"14px":"24px"}}>
            <div style={{fontWeight:800,fontSize:14,color:C.text,marginBottom:16}}>Activity Timeline</div>
            {[...fms1Steps,...fms2Steps].map((step,_si)=>{
              const _isBankStep=_si>=fms1Steps.length;
              if(_isBankStep&&!data.form2Submitted) return null;
              if(_isBankStep) return banks.map((bank,bi)=>{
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
                  <div style={{fontWeight:700,fontSize:12,color:C.text}}>Step {step.id} — {groupName(stepGroup(step,"fms1"),extraFms)}</div>
                  <div style={{fontSize:11,color:C.muted,marginTop:2}}>{step.name}</div>
                  <div style={{display:"flex",gap:8,marginTop:4,alignItems:"center"}}><Badge status={d.status||"Pending"}/>{d.planned&&<span style={{fontSize:10,color:C.muted}}>Plan: {d.planned}</span>}{d.actual&&<span style={{fontSize:10,color:C.success}}>Done: {d.actual}</span>}<DaysBadge planned={d.planned} status={d.status||"Pending"}/></div>
                </div>
              </div>);
            })}

            {/* -- Activity Log: sub-step check/uncheck + step Completed events -- */}
            {(()=>{
              const logEntries=(activityLog||[]).filter(e=>e.caseId===data.id||(data.clientJobCode&&e.clientJobCode===data.clientJobCode));
              if(!logEntries.length) return null;
              return(
                <div style={{marginTop:24,paddingTop:20,borderTop:"2px solid "+C.border}}>
                  <div style={{fontWeight:800,fontSize:14,color:C.text,marginBottom:14,display:"flex",alignItems:"center",gap:8}}>
                    <Ic n="clock" s={15} c={C.primary}/> Activity Log <span style={{fontSize:11,fontWeight:500,color:C.muted}}>({logEntries.length} events)</span>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {logEntries.map(e=>{
                      const isCompleted=e.action==="Step Completed";
                      const isChecked=e.action==="Sub-step Checked";
                      const isUnchecked=e.action==="Sub-step Unchecked";
                      const color=isCompleted?"#16A34A":isChecked?"#2196F3":isUnchecked?"#F59E0B":C.muted;
                      const bg=isCompleted?"#F0FDF4":isChecked?"#EFF6FF":isUnchecked?"#FFFBEB":"#F8FAFC";
                      const icon=isCompleted?"check":isChecked?"check":"back";
                      return(
                        <div key={e.id} style={{display:"flex",gap:10,alignItems:"flex-start",padding:"10px 14px",background:bg,borderRadius:8,border:"1px solid "+color+"33"}}>
                          <div style={{width:26,height:26,borderRadius:"50%",background:color+"22",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:1}}>
                            <Ic n={icon} s={12} c={color}/>
                          </div>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontSize:12,fontWeight:700,color:C.text}}>
                              {e.action}
                              {e.fmsStage&&<span style={{fontSize:10,fontWeight:700,color:color,background:color+"18",padding:"1px 7px",borderRadius:20,marginLeft:7}}>{e.fmsStage}</span>}
                            </div>
                            <div style={{fontSize:11,color:C.muted,marginTop:2}}>
                              {e.stepName}{e.subStepName?" → "+e.subStepName:""}{e.bankLabel?" · "+e.bankLabel:""}
                            </div>
                            <div style={{fontSize:10,color:C.muted,marginTop:3,display:"flex",gap:6,alignItems:"center"}}>
                              <span style={{fontWeight:700,color:color}}>{e.user}</span>
                              <span>·</span>
                              <span>{e.timestamp}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
        {tab==="stepdash"&&<StepDashboard data={data} fms1Steps={fms1Steps} fms2Steps={fms2Steps}/>}
        {tab==="pstatus"&&!clientView&&<div style={{padding:isMob?"12px":"20px"}}><ProjectStatusPanel c={data} onUpdate={onUpdateProjectStatus} canEdit={canEdit}/></div>}
        {tab==="info"&&(
          <div style={{padding:isMob?"14px":"24px"}}>
            <div style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":"repeat(3,1fr)",gap:isMob?10:14,marginBottom:20}}>
              {[{label:"Project ID",val:data.id},{label:"Client Name",val:data.clientName},{label:"Project Name",val:data.projectName},{label:"Proposal Type",val:data.proposalType},{label:"Concerned Person",val:data.concernedPerson},{label:"Mobile Number",val:data.mobileNumber||"—"},{label:"Team Leader",val:data.teamLeader},{label:"Assistant",val:data.assistant},{label:"Registered Date",val:data.createdDate},{label:fmsL("FMS2 Status"),val:data.form2Submitted?"Activated ("+banks.length+" banks)":"Pending"}].map(it=>(<div key={it.label} style={{background:"#F8FAFC",borderRadius:8,padding:isMob?"10px 12px":"12px 16px",minWidth:0}}><div style={{fontSize:isMob?10:11,fontWeight:700,color:C.muted,textTransform:"uppercase",marginBottom:4}}>{it.label}</div><div style={{fontSize:isMob?13:14,fontWeight:700,color:C.text,wordBreak:"break-word"}}>{it.val||"—"}</div></div>))}
            </div>
            {data.loanAmounts&&Object.values(data.loanAmounts).some(v=>v)&&(<div style={{marginBottom:20}}><div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>Loan Amounts (Rs. Crores)</div><div style={{display:"flex",flexWrap:"wrap",gap:8}}>{Object.entries(data.loanAmounts).filter(([,v])=>v).map(([k,v])=>(<span key={k} style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:20,padding:"5px 14px",fontSize:13,fontWeight:700,color:C.primary}}>{LOAN_LABELS[k]||k}: Rs.{v} Cr</span>))}</div></div>)}
            {data.form2Submitted&&banks.length>0&&(
              <div>
                <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>Banks ({banks.length})</div>
                <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"repeat(3,1fr)",gap:10}}>
                  {banks.map((b,i)=>{const _dr=bankDropInfo(data,i);const _d=_dr.dropped;return(<div key={i} title={_d?"Bank Drop: "+_dr.why:undefined} style={{background:_d?"#FEF2F2":"#EFF6FF",border:"1px solid "+(_d?"#FCA5A5":"#BFDBFE"),borderRadius:10,padding:"10px 14px"}}><div style={{fontWeight:800,fontSize:12,color:_d?"#B91C1C":C.primary,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}><span style={{textDecoration:_d?"line-through":"none"}}>{b.bank}</span><DropTag info={_dr}/></div><div style={{fontSize:11,color:C.muted,marginTop:2}}>{b.branch} | RM: {b.rm}</div><div style={{fontSize:11,fontWeight:700,color:"#7C3AED",marginTop:3}}>Rs. {b.amount} Cr</div></div>);})}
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
function Dashboard({cases,onNavigate,canEdit=true,fms1Steps:f1s,fms2Steps:f2s,projectStatusCfg:psCfg,dashSections:dsCfg}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const isTab=bp==="tablet";
  const [searchQ,setSearchQ]=useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const psc=psCfg||getProjectStatusCfg();
  const ds={...DEFAULT_DASH_SECTIONS,...(dsCfg||{})};
  const rc=getReportsCfg();
  const sec5Pills=(rc.sec5?.pills||[{id:"total",label:"Total Projects",color:"#1557A0",visible:true},{id:"fms2",label:"FMS2 Active",color:"#2196F3",visible:true},{id:"overdue",label:"Overdue Steps",color:"#EF4444",visible:true},{id:"completed",label:"Completed",color:"#16A34A",visible:true},{id:"loan",label:"Total Loan",color:"#7C3AED",visible:true}]);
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
      if(diff!==null&&diff>=-14&&diff<=7&&(SHOW_OVERDUE||diff<=0)) upcoming.push({caseId:c.id,client:c.clientName,stepId:step.id,bank:groupName(stepGroup(step,"fms1"),_extraList),planned:d.planned,diff,overdue:diff>0});
    });
    if(c.form2Submitted){
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      banks.forEach((bank,bi)=>{
        const bd=(c.bankFms2&&c.bankFms2[bi])||{};
        fms2Steps.forEach(step=>{
          const d=bd[step.id]||{};
          if(!d.planned||d.status==="Completed"||d.status==="N/A") return;
          const diff=daysDiff(d.planned);
          if(diff!==null&&diff>=-14&&diff<=7&&(SHOW_OVERDUE||diff<=0)) upcoming.push({caseId:c.id,client:c.clientName,stepId:step.id,bank:bank.bank,planned:d.planned,diff,overdue:diff>0});
        });
      });
    }
  });
  upcoming.sort((a,b)=>a.diff-b.diff);
  const totalOverdue=upcoming.filter(u=>u.overdue).length;
  // Responsive grid cols
  const statCols = isMob ? "1fr 1fr" : isTab ? "repeat(3,1fr)" : "repeat(5,1fr)";
  const chartCols = isMob ? "1fr" : isTab ? "1fr 1fr" : "1fr 1fr 1fr";
  const psCounts=statusCountsSheetAware(cases,psc);
  const psAnySet=psCounts.running+psCounts.completed+psCounts.drop+psCounts.postSanction+(psCounts.withdraw||0)>0;
  const psMeta=[
    {key:"running",color:psc.colors?.running||"#2196F3",label:psc.labels?.running||"Running"},
    {key:"completed",color:psc.colors?.completed||"#16A34A",label:psc.labels?.completed||"Completed"},
    {key:"drop",color:psc.colors?.drop||"#EF4444",label:psc.labels?.drop||"Drop"},
    {key:"postSanction",color:psc.colors?.postSanction||"#7C3AED",label:psc.labels?.postSanction||"Post Sanction"},
    {key:"withdraw",color:psc.colors?.withdraw||"#64748B",label:psc.labels?.withdraw||"Withdraw"},
  ];

  // -- Quick Search — Project ID ya Client Name se match --
  const searchResults=(()=>{
    const q=searchQ.trim().toLowerCase();
    if(!q) return [];
    return cases.filter(c=>c.id.toLowerCase().includes(q)||c.clientName.toLowerCase().includes(q)).slice(0,8);
  })();

  // -- Recent Activity Feed — cases ke andar embedded doneBy/at se banta hai
  // (FMS1 step completion, FMS2 step completion, sub-step check/uncheck) —
  // koi extra data-fetch nahi chahiye, jo already app me load hai wahi use hota hai
  const recentActivity=(()=>{
    const events=[];
    const pushEvt=(c,fmsStage,bankLabel,stepName,subStepName,by,atRaw,kind)=>{
      if(!by||!atRaw) return;
      const atDate=new Date(atRaw);
      if(isNaN(atDate.getTime())) return;
      events.push({caseId:c.id,clientName:c.clientName,fmsStage,bankLabel,stepName,subStepName,by,at:atRaw,atDate,kind});
    };
    cases.forEach(c=>{
      fms1Steps.forEach(step=>{
        const d=c.fms1[step.id]||{};
        if(d.locked&&d.doneBy) pushEvt(c,"FMS1",null,step.name,null,d.doneBy,d.lockedAt,"Step Completed");
        Object.entries(d.subStepsDone||{}).forEach(([ssId,entry])=>{
          if(entry&&entry!==true&&entry.done&&entry.by&&entry.at){
            const ss=(step.subSteps||[]).find(s=>String(s.id)===String(ssId));
            pushEvt(c,"FMS1",null,step.name,ss?.name||"Sub-step",entry.by,entry.at,"Sub-step Checked");
          }
        });
      });
      if(c.form2Submitted){
        const banks=(c.form2Data&&c.form2Data.banks)||[];
        banks.forEach((bank,bi)=>{
          const bd=(c.bankFms2&&c.bankFms2[bi])||{};
          const bl=bank.bank+(bank.branch?(" – "+bank.branch):"");
          fms2Steps.forEach(step=>{
            const d=bd[step.id]||{};
            if(d.locked&&d.doneBy) pushEvt(c,"FMS2",bl,step.name,null,d.doneBy,d.lockedAt,"Step Completed");
            Object.entries(d.subStepsDone||{}).forEach(([ssId,entry])=>{
              if(entry&&entry!==true&&entry.done&&entry.by&&entry.at){
                const ss=(step.subSteps||[]).find(s=>String(s.id)===String(ssId));
                pushEvt(c,"FMS2",bl,step.name,ss?.name||"Sub-step",entry.by,entry.at,"Sub-step Checked");
              }
            });
          });
        });
      }
    });
    events.sort((a,b)=>b.atDate-a.atDate);
    return events.slice(0,12);
  })();

  // -- Turnaround Time (avg days: creation -> FMS1 100% complete) --
  const tatDays=(()=>{
    const durations=[];
    cases.forEach(c=>{
      if(!c.createdDate) return;
      const p1=calcPct(c.fms1,fms1Steps);
      if(p1!==100) return;
      const lastActual=fms1Steps.reduce((max,step)=>{
        const d=c.fms1[step.id]||{};
        if(d.actual){const dt=new Date(d.actual);if(!isNaN(dt.getTime())&&(!max||dt>max))return dt;}
        return max;
      },null);
      if(!lastActual) return;
      const created=new Date(c.createdDate);
      const diff=Math.round((lastActual-created)/(1000*60*60*24));
      if(diff>=0) durations.push(diff);
    });
    if(!durations.length) return null;
    return Math.round(durations.reduce((a,b)=>a+b,0)/durations.length);
  })();

  // -- Bank-wise Performance — average FMS2 completion % per bank name --
  const bankPerf=(()=>{
    const map={};
    cases.forEach(c=>{
      if(!c.form2Submitted) return;
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      banks.forEach((bank,bi)=>{
        const bd=(c.bankFms2&&c.bankFms2[bi])||{};
        const pct=calcPct(bd,fms2Steps);
        const name=bank.bank||"Unknown";
        if(!map[name]) map[name]={name,count:0,sum:0};
        map[name].count++;
        map[name].sum+=pct;
      });
    });
    return Object.values(map).map(b=>({name:b.name,count:b.count,avgPct:Math.round(b.sum/b.count)})).sort((a,b)=>b.count-a.count).slice(0,6);
  })();

  // -- This Month vs Last Month --
  const monthCompare=(()=>{
    const now=new Date();
    const thisM=now.getMonth(), thisY=now.getFullYear();
    const lastDate=new Date(thisY,thisM-1,1);
    const lastM=lastDate.getMonth(), lastY=lastDate.getFullYear();
    const inMonth=(dateStr,m,y)=>{if(!dateStr)return false;const d=new Date(dateStr);return !isNaN(d.getTime())&&d.getMonth()===m&&d.getFullYear()===y;};
    const newThis=cases.filter(c=>inMonth(c.createdDate,thisM,thisY)).length;
    const newLast=cases.filter(c=>inMonth(c.createdDate,lastM,lastY)).length;
    const completedInMonth=(m,y)=>cases.filter(c=>{
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks,fms2Steps):0;
      if(p2!==100) return false;
      let maxActual=null;
      banks.forEach((_,bi)=>{
        const bd=(c.bankFms2&&c.bankFms2[bi])||{};
        fms2Steps.forEach(step=>{
          const d=bd[step.id]||{};
          if(d.actual){const dt=new Date(d.actual);if(!isNaN(dt.getTime())&&(!maxActual||dt>maxActual))maxActual=dt;}
        });
      });
      return maxActual&&maxActual.getMonth()===m&&maxActual.getFullYear()===y;
    }).length;
    return {newThis,newLast,compThis:completedInMonth(thisM,thisY),compLast:completedInMonth(lastM,lastY),thisLabel:MONTHS[thisM],lastLabel:MONTHS[lastM]};
  })();

  // -- Print / Export --
  const exportCsv=()=>{
    const headers=["Project ID","Client Name","Proposal Type","Team Leader",fmsL("FMS1%"),fmsL("FMS2%"),"Banks","Total Loan (Cr)"];
    const rows=cases.map(c=>{
      const p1=calcPct(c.fms1,fms1Steps);
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks,fms2Steps):0;
      return [c.id,c.clientName,c.proposalType,c.teamLeader,p1,p2,banks.length,fmtAmt(totalLoan(c.loanAmounts||{}))];
    });
    const csvLines=[headers,...rows].map(r=>r.map(v=>{
      const s=String(v??"");
      return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
    }).join(","));
    const blob=new Blob([csvLines.join("\n")],{type:"text/csv;charset=utf-8;"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download="FMS_Projects_"+todayStr()+".csv";a.click();
    URL.revokeObjectURL(url);
  };

  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:isMob?16:24,flexWrap:"wrap",gap:10}}>
        <div><div style={{fontSize:isMob?20:27,fontWeight:900,color:C.text,letterSpacing:"-0.5px"}}>Dashboard</div><div style={{fontSize:13,color:C.muted,marginTop:3}}>File Management System Overview</div></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}} className="no-print">
          {/* Quick Search */}
          <div style={{position:"relative",width:isMob?"100%":220}}>
            <div style={{position:"relative"}}>
              <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)"}}><Ic n="search" s={13} c={C.muted}/></span>
              <input style={{...inp,paddingLeft:30,fontSize:12,padding:"8px 10px 8px 30px"}} placeholder="Search Project ID or Client..." value={searchQ}
                onChange={e=>{setSearchQ(e.target.value);setSearchOpen(true);}} onFocus={()=>setSearchOpen(true)}
                onBlur={()=>setTimeout(()=>setSearchOpen(false),150)}/>
            </div>
            {searchOpen&&searchQ.trim()&&(
              <div style={{position:"absolute",top:"calc(100% + 4px)",left:0,right:0,background:"#fff",border:"1px solid "+C.border,borderRadius:8,boxShadow:"0 8px 24px rgba(0,0,0,0.12)",zIndex:50,maxHeight:260,overflowY:"auto"}}>
                {searchResults.length===0&&<div style={{padding:"10px 14px",fontSize:12,color:C.muted}}>No match found</div>}
                {searchResults.map(c=>(
                  <div key={c.id} onMouseDown={()=>{onNavigate("detail",c.id);setSearchQ("");setSearchOpen(false);}} style={{padding:"8px 14px",cursor:"pointer",borderBottom:"1px solid "+C.border}}>
                    <div style={{fontSize:11,fontWeight:800,color:C.primary,fontFamily:"monospace"}}>{c.id}</div>
                    <div style={{fontSize:12,fontWeight:700,color:C.text}}>{c.clientName}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button style={{...btn("outline"),padding:"9px 14px",fontSize:12}} onClick={()=>window.print()}>🖨️ Print</button>
          <button style={{...btn("outline"),padding:"9px 14px",fontSize:12}} onClick={exportCsv}>⬇️ Export CSV</button>
          {canEdit&&<button style={btn("primary")} onClick={()=>onNavigate("form1")}><Ic n="plus" s={15} c="#fff"/> New Project</button>}
        </div>
      </div>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #printable-dashboard, #printable-dashboard * {
            visibility: visible;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #printable-dashboard { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>
      <div id="printable-dashboard">
      {ds.showStatPills!==false&&(()=>{
        // pill values mapped by id
        const statValMap={total:total,fms1:fms1Only,fms2:fms2On,overdue:totalOverdue,completed:done,loan:"Rs."+fmtAmt(totalLoanAmt)+"Cr"};
        const statSubMap={total:"All registered",fms1:"Document collection",fms2:"Bank processing",overdue:"Steps past due date",completed:"Disbursed loans",loan:"Across all cases"};
        const visiblePills=sec5Pills.filter(p=>p.visible!==false&&ds["showPill_"+p.id]!==false&&(SHOW_OVERDUE||p.id!=="overdue"));
        if(!visiblePills.length) return null;
        return(
          <div style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":isTab?"repeat(3,1fr)":"repeat("+Math.min(visiblePills.length,5)+",1fr)",gap:isMob?10:14,marginBottom:isMob?14:22}}>
            {visiblePills.map(p=>(
              <div key={p.id} style={{background:"#fff",borderRadius:12,padding:isMob?"12px 14px":"18px 20px",boxShadow:"0 2px 10px rgba(21,87,160,0.07)",borderLeft:"4px solid "+p.color}}>
                <div style={{fontSize:p.id==="loan"?(isMob?14:20):(isMob?24:34),fontWeight:900,color:p.color}}>{statValMap[p.id]??0}</div>
                <div style={{fontWeight:700,color:C.text,fontSize:isMob?11:13}}>{fmsL(p.label)}</div>
                {!isMob&&<div style={{fontSize:11,color:C.muted,marginTop:2}}>{statSubMap[p.id]||""}</div>}
              </div>
            ))}
          </div>
        );
      })()}
      {/* Project Status Summary — stat cards */}
      {ds.showProjectStatus!==false&&psc.showInDashboard!==false&&psAnySet&&(
        <div style={{marginBottom:isMob?14:18}}>
          <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>Project Status Overview</div>
          {(()=>{
            const visPsMeta=psMeta.filter(sm=>ds["showPS_"+sm.key]!==false);
            if(!visPsMeta.length) return null;
            return(
              <div style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":"repeat("+Math.min(visPsMeta.length,4)+",1fr)",gap:isMob?8:12}}>
                {visPsMeta.map(sm=>{
                  const cnt=psCounts[sm.key]||0;
                  return(
                    <div key={sm.key} style={{background:"#fff",borderRadius:12,padding:isMob?"12px 14px":"16px 18px",boxShadow:"0 2px 10px rgba(21,87,160,0.07)",borderLeft:"4px solid "+sm.color}}>
                      <div style={{fontSize:isMob?22:30,fontWeight:900,color:sm.color,lineHeight:1}}>{cnt}</div>
                      <div style={{fontWeight:700,color:C.text,fontSize:isMob?11:13,marginTop:2}}>{sm.label}</div>
                      {!isMob&&<div style={{fontSize:11,color:C.muted,marginTop:1}}>{sm.key==="running"?"Ongoing projects":sm.key==="completed"?"Fully disbursed":sm.key==="drop"?"Dropped files":"Post sanction stage"}</div>}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}
      <div style={{display:"grid",gridTemplateColumns:chartCols,gap:16,marginBottom:isMob?14:22}}>
        {ds.showTeamLeaderChart!==false&&<Card>
          <CardHead title="Projects by Team Leader" sub="Active distribution"/>
          <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
            {tlData.map(d=>{
              // Get project status counts for this CA
              const caProjs=cases.filter(c=>c.teamLeader==="CA "+d.name||c.teamLeader===d.name);
              const psL=psc.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
              const psC=psc.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
              const psSt=[
                {key:"running",color:psC.running||"#2196F3",label:psL.running||"Running"},
                {key:"completed",color:psC.completed||"#16A34A",label:psL.completed||"Completed"},
                {key:"drop",color:psC.drop||"#EF4444",label:psL.drop||"Drop"},
                {key:"postSanction",color:psC.postSanction||"#7C3AED",label:psL.postSanction||"Post Sanction"},
                {key:"withdraw",color:psC.withdraw||"#64748B",label:psL.withdraw||"Withdraw"},
              ];
              const psCntTL=statusCountsSheetAware(caProjs,psc,d.name);
              const psHasAny=psSt.some(sm=>psCntTL[sm.key]>0);
              return(
                <div key={d.name}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:5}}>
                    <span style={{fontSize:12,fontWeight:600,color:C.text}}>{d.name}</span>
                    <span style={{fontSize:12,fontWeight:800,color:d.color}}>{d.count} project{d.count!==1?"s":""}</span>
                  </div>
                  <div style={{height:10,background:"#EDF0F7",borderRadius:6,overflow:"hidden",marginBottom:psHasAny?8:0}}>
                    <div style={{width:(d.count/maxTL)*100+"%",height:"100%",background:d.color,borderRadius:6,transition:"width 0.5s"}}/>
                  </div>
                  {psHasAny&&(
                    <div style={{display:"flex",gap:6,flexWrap:"wrap",paddingLeft:2}}>
                      {psSt.map(sm=>{
                        const cnt=psCntTL[sm.key]||0;
                        if(!cnt) return null;
                        return(
                          <div key={sm.key} style={{display:"flex",alignItems:"center",gap:4}}>
                            <div style={{width:8,height:8,borderRadius:2,background:sm.color,flexShrink:0}}/>
                            <span style={{fontSize:10,fontWeight:700,color:sm.color}}>{cnt}</span>
                            <span style={{fontSize:10,color:C.muted,fontWeight:500}}>{sm.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>}
        {ds.showMonthlyChart!==false&&<Card>
          <CardHead title="Monthly New Projects" sub="Current year"/>
          <div style={{padding:"16px 20px"}}>
            <div style={{display:"flex",alignItems:"flex-end",gap:4,height:90}}>
              {MONTHS.map((m,i)=>{const h=monthCounts[i]===0?4:Math.max(8,(monthCounts[i]/maxMonth)*80);return(<div key={m} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:3}}><div style={{fontSize:9,fontWeight:700,color:C.primary}}>{monthCounts[i]||""}</div><div style={{width:"100%",height:h,background:monthCounts[i]>0?"linear-gradient(180deg,"+C.accent+","+C.primary+")":"#EDF0F7",borderRadius:"3px 3px 0 0",transition:"height 0.4s"}}/><div style={{fontSize:8,color:C.muted,fontWeight:600}}>{m}</div></div>);})}
            </div>
          </div>
        </Card>}
        {ds.showLoanChart!==false&&<Card>
          <CardHead title="Loan Amount Summary" sub="Rs. Crores"/>
          <div style={{padding:"16px 20px"}}>
            {Object.keys(LOAN_LABELS).map(k=>{const sum=cases.reduce((s,c)=>s+(parseFloat((c.loanAmounts&&c.loanAmounts[k])||0)),0);if(sum===0)return null;const pct=totalLoanAmt?Math.round((sum/totalLoanAmt)*100):0;return(<div key={k} style={{marginBottom:10}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:C.text,fontWeight:500}}>{LOAN_LABELS[k]}</span><span style={{fontSize:12,fontWeight:800,color:C.primary}}>Rs.{fmtAmt(sum)} Cr</span></div><Bar val={pct} color={C.accent}/></div>);})}
          </div>
        </Card>}
      </div>

      {/* -- This Month vs Last Month + Turnaround Time -- */}
      <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:16,marginBottom:isMob?14:22}}>
        <Card>
          <CardHead title="This Month vs Last Month"/>
          <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:14}}>
            {[
              {label:"New Projects",thisV:monthCompare.newThis,lastV:monthCompare.newLast,color:C.primary},
              {label:"Completed",thisV:monthCompare.compThis,lastV:monthCompare.compLast,color:C.success},
            ].map(row=>{
              const delta=row.thisV-row.lastV;
              return(
                <div key={row.label}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4}}>
                    <span style={{fontSize:12,fontWeight:600,color:C.text}}>{row.label}</span>
                    {delta!==0&&<span style={{fontSize:11,fontWeight:700,color:delta>0?"#166534":"#B91C1C"}}>{delta>0?"↑":"↓"} {Math.abs(delta)}</span>}
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:10}}>
                    <div style={{flex:1}}>
                      <div style={{fontSize:9,color:C.muted,marginBottom:2}}>{monthCompare.thisLabel} (this)</div>
                      <div style={{fontSize:20,fontWeight:900,color:row.color}}>{row.thisV}</div>
                    </div>
                    <div style={{flex:1}}>
                      <div style={{fontSize:9,color:C.muted,marginBottom:2}}>{monthCompare.lastLabel} (last)</div>
                      <div style={{fontSize:16,fontWeight:700,color:C.muted}}>{row.lastV}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card>
          <CardHead title="Turnaround Time & Bank Performance" sub={fmsL("FMS1 avg TAT — Bank-wise FMS2 completion")}/>
          <div style={{padding:"16px 20px"}}>
            <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14,padding:"10px 14px",background:"#EFF6FF",borderRadius:8,border:"1px solid #BFDBFE"}}>
              <Ic n="clock" s={20} c={C.accent}/>
              <div>
                <div style={{fontSize:18,fontWeight:900,color:C.accent}}>{tatDays!=null?tatDays+" days":"—"}</div>
                <div style={{fontSize:11,color:C.muted}}>{fmsL("Average FMS1 turnaround time (creation → 100%)")}</div>
              </div>
            </div>
            {bankPerf.length>0?(
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {bankPerf.map(b=>(
                  <div key={b.name}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                      <span style={{fontSize:11,color:C.text,fontWeight:600}}>{b.name} <span style={{color:C.muted,fontWeight:400}}>({b.count})</span></span>
                      <span style={{fontSize:11,fontWeight:700,color:b.avgPct>=75?"#166534":b.avgPct>=40?C.accent:C.warning}}>{b.avgPct}%</span>
                    </div>
                    <Bar val={b.avgPct} color={b.avgPct>=75?"#22C55E":b.avgPct>=40?C.accent:C.warning}/>
                  </div>
                ))}
              </div>
            ):(<div style={{fontSize:12,color:C.muted,textAlign:"center",padding:"10px 0"}}>No bank data yet</div>)}
          </div>
        </Card>
      </div>

      {/* -- Recent Activity Feed -- */}
      {recentActivity.length>0&&(
        <Card style={{marginBottom:isMob?14:22}}>
          <CardHead title="Recent Activity" sub="Sub-step checks and step completions — newest first"/>
          <div style={{padding:"8px 0",maxHeight:340,overflowY:"auto"}}>
            {recentActivity.map((ev,i)=>(
              <div key={i} onClick={()=>onNavigate("detail",ev.caseId)} style={{display:"flex",gap:10,alignItems:"flex-start",padding:"9px 20px",cursor:"pointer",borderBottom:i<recentActivity.length-1?"1px solid "+C.border:"none"}}>
                <div style={{width:26,height:26,borderRadius:"50%",background:ev.kind==="Step Completed"?"#DCFCE7":"#EFF6FF",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:2}}>
                  <Ic n={ev.kind==="Step Completed"?"check":"sub"} s={12} c={ev.kind==="Step Completed"?"#166534":C.accent}/>
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:12,color:C.text}}>
                    <strong>{ev.by}</strong> <strong>{ev.kind==="Step Completed"?"completed":"checked"}</strong>: {ev.subStepName?ev.subStepName:ev.stepName}
                    {ev.subStepName&&<span style={{color:C.muted}}> ({ev.stepName})</span>}
                  </div>
                  <div style={{display:"flex",gap:6,marginTop:2,alignItems:"center",flexWrap:"wrap"}}>
                    <span style={{fontFamily:"monospace",fontSize:10,fontWeight:700,color:C.primary}}>{ev.caseId}</span>
                    <span style={{fontSize:10,color:C.muted}}>{ev.clientName}</span>
                    <span style={{fontSize:9,fontWeight:700,padding:"1px 6px",borderRadius:10,background:ev.fmsStage==="FMS1"?"#FFF8E7":"#EFF6FF",color:ev.fmsStage==="FMS1"?"#92650A":C.accent}}>{fmsL(ev.fmsStage)}</span>
                    {ev.bankLabel&&<span style={{fontSize:9,color:C.muted}}>{ev.bankLabel}</span>}
                    <span style={{fontSize:9,color:C.muted,marginLeft:"auto"}}>{ev.at}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {ds.showUpcomingDeadlines!==false&&upcoming.length>0&&(
        <Card style={{marginBottom:isMob?14:22}}>
          <CardHead title={totalOverdue>0?"Upcoming Deadlines ("+totalOverdue+" overdue)":"Upcoming Deadlines"} sub="Next 14 days — Bank-wise"/>
          <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse",minWidth:isMob?500:"auto"}}>
              <thead><tr><Th>Project ID</Th><Th>Client</Th><Th>Step</Th><Th>Bank</Th><Th>Planned Date</Th><Th>Status</Th></tr></thead>
              <tbody>
                {upcoming.slice(0,10).map((u,i)=>(<tr key={i} style={{background:u.overdue?"#FEF2F2":"#fff",cursor:"pointer"}} onClick={()=>onNavigate("detail",u.caseId)}><Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{u.caseId}</span></Td><Td style={{fontWeight:600,fontSize:12}}>{u.client}</Td><Td style={{fontSize:12,color:C.muted}}>Step {u.stepId}</Td><Td style={{fontSize:11}}>{u.bank}</Td><Td style={{fontSize:12}}>{u.planned}</Td><Td><DaysBadge planned={u.planned} status="Pending"/></Td></tr>))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {ds.showRecentProjects!==false&&<Card>
        <CardHead title="Recent Projects" right={<button style={btn("ghost")} onClick={()=>onNavigate("cases")}>View All</button>}/>
        {isMob ? (
          /* Mobile: card list view */
          <div style={{display:"flex",flexDirection:"column",gap:10,padding:"12px"}}>
            {cases.slice(0,6).map(c=>{
              const p1=calcPct(c.fms1,fms1Steps);
              const banks=(c.form2Data&&c.form2Data.banks)||[];
              const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks):0;
              const projSt=getProjStatus(psc,c.id);
              const caCol=CA_COLORS[c.teamLeader]||{dot:"#6366F1",light:"#EEF2FF",text:"#3730A3"};
              const ovdFms1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
              const ovd=ovdFms1+(c.form2Submitted?banks.reduce((sum,_,bi)=>sum+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0);
              return(
                <div key={c.id} onClick={()=>onNavigate("detail",c.id)}
                  style={{background:"#fff",borderRadius:12,padding:"13px 14px",boxShadow:"0 2px 8px rgba(21,87,160,0.07)",cursor:"pointer",border:"1.5px solid "+C.border}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                    <div>
                      <div style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</div>
                      <div style={{fontWeight:700,color:C.text,fontSize:14,marginTop:2}}>{c.clientName}</div>
                      <div style={{fontSize:11,color:C.muted,marginTop:1}}>{c.proposalType}</div>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4}}>
                      <div style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 9px",borderRadius:20,background:caCol.light,border:"1px solid "+caCol.dot+"33"}}>
                        <div style={{width:6,height:6,borderRadius:"50%",background:caCol.dot}}/>
                        <span style={{fontSize:10,fontWeight:700,color:caCol.text}}>{c.teamLeader.replace("CA ","")}</span>
                      </div>
                      {ovd>0&&<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:20,fontSize:10,fontWeight:700,background:"#FEE2E2",color:"#B91C1C"}}>⚠ {ovd} overdue</span>}
                      {psc.showInDashboard!==false&&projSt&&<ProjectStatusBadge status={projSt} cfg={psc} small/>}
                    </div>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                    <div>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                        <span style={{fontSize:10,fontWeight:700,color:"#92650A"}}>{fmsL("FMS1")}</span>
                        <span style={{fontSize:10,fontWeight:800,color:"#92650A"}}>{p1}%</span>
                      </div>
                      <Bar val={p1} color={C.warning}/>
                    </div>
                    <div>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                        <span style={{fontSize:10,fontWeight:700,color:"#1E40AF"}}>{c.form2Submitted?fmsL("FMS2"):fmsL("FMS2")}</span>
                        <span style={{fontSize:10,fontWeight:800,color:"#1E40AF"}}>{p2}%</span>
                      </div>
                      <Bar val={p2} color={C.accent}/>
                    </div>
                  </div>
                  {banks.length>0&&<div style={{marginTop:6,fontSize:10,color:C.muted}}>{banks.length} bank{banks.length>1?"s":""} · ₹{banks.reduce((s,b)=>s+(parseFloat(b.amount)||0),0).toFixed(2)} Cr</div>}
                </div>
              );
            })}
          </div>
        ) : (
          /* Desktop: table view */
          <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead><tr><Th>Project ID</Th><Th>Client Name</Th><Th>Type</Th><Th>Team Leader</Th><Th>{fmsL("FMS1 %")}</Th><Th>{fmsL("FMS2 %")}</Th><Th>Banks</Th><Th>Stage</Th>{psc.showInDashboard!==false&&<Th>Status</Th>}</tr></thead>
            <tbody>
              {cases.slice(0,6).map(c=>{
                const p1=calcPct(c.fms1,fms1Steps);
                const banks=(c.form2Data&&c.form2Data.banks)||[];
                const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks):0;
                const projSt=getProjStatus(psc,c.id);
                return(<tr key={c.id} style={{cursor:"pointer"}} onClick={()=>onNavigate("detail",c.id)}><Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</span></Td><Td style={{fontWeight:600}}>{c.clientName}</Td><Td style={{color:C.muted}}>{c.proposalType}</Td><Td style={{fontSize:12}}>{c.teamLeader}</Td><Td style={{minWidth:110}}><div style={{display:"flex",alignItems:"center",gap:8}}><div style={{flex:1}}><Bar val={p1} color={C.warning}/></div><span style={{fontSize:11,fontWeight:700,color:C.warning,width:28}}>{p1}%</span></div></Td><Td style={{minWidth:110}}><div style={{display:"flex",alignItems:"center",gap:8}}><div style={{flex:1}}><Bar val={p2} color={C.accent}/></div><span style={{fontSize:11,fontWeight:700,color:C.accent,width:28}}>{p2}%</span></div></Td><Td style={{fontSize:11,color:C.muted}}>{banks.length>0?banks.length+" bank"+(banks.length>1?"s":""):"—"}</Td><Td><Badge status={c.form2Submitted?"In Progress":"Pending"}/></Td>{psc.showInDashboard!==false&&<Td><ProjectStatusBadge status={projSt} cfg={psc} small/></Td>}</tr>);
              })}
            </tbody>
          </table>
          </div>
        )}
      </Card>}
      </div>
    </div>
  );
}

// ALL CASES
function CasesList({cases,onNavigate,canEdit=true,isAdmin=false,fms1Steps:f1s,fms2Steps:f2s,projectStatusCfg:psCfg,onDeleteCase}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const psc=psCfg||getProjectStatusCfg();
  const [q,setQ]=useState("");
  const [filterType,setFilterType]=useState("");
  const [filterLeader,setFilterLeader]=useState("");
  const [filterStage,setFilterStage]=useState("");
  const [selectedIds,setSelectedIds]=useState(()=>new Set());
  const [deleteConfirmOpen,setDeleteConfirmOpen]=useState(false);
  const [deleting,setDeleting]=useState(false);
  const filtered=useMemo(()=>cases.filter(c=>{
    if(q&&!c.id.toLowerCase().includes(q.toLowerCase())&&!c.clientName.toLowerCase().includes(q.toLowerCase())) return false;
    if(filterType&&c.proposalType!==filterType) return false;
    if(filterLeader&&c.teamLeader!==filterLeader) return false;
    if(filterStage==="fms1") return !c.form2Submitted;
    if(filterStage==="fms2") return c.form2Submitted;
    if(filterStage==="done") return calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[])===100;
    if(filterStage&&filterStage.startsWith("ps_")){const st=filterStage.replace("ps_","");return getProjStatus(psc,c.id)===st;}
    return true;
  }),[cases,q,filterType,filterLeader,filterStage,psc]);
  const allFilteredSelected=filtered.length>0&&filtered.every(c=>selectedIds.has(c.id));
  const toggleSelectAll=()=>{
    setSelectedIds(prev=>{
      if(allFilteredSelected){
        const next=new Set(prev);
        filtered.forEach(c=>next.delete(c.id));
        return next;
      }
      const next=new Set(prev);
      filtered.forEach(c=>next.add(c.id));
      return next;
    });
  };
  const toggleSelectOne=(id)=>{
    setSelectedIds(prev=>{
      const next=new Set(prev);
      if(next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const clearSelection=()=>setSelectedIds(new Set());
  const doBulkDelete=async()=>{
    if(!onDeleteCase) return;
    setDeleting(true);
    const ids=[...selectedIds];
    for(const id of ids){
      try{ await onDeleteCase(id); }catch(e){ console.error("Delete failed for",id,e); }
    }
    setDeleting(false);
    setDeleteConfirmOpen(false);
    setSelectedIds(new Set());
  };
  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",marginBottom:isMob?14:20,flexWrap:"wrap",gap:10}}>
        <div><div style={{fontSize:isMob?20:27,fontWeight:900,color:C.text}}>All Projects</div><div style={{fontSize:13,color:C.muted,marginTop:3}}>{filtered.length} of {cases.length} projects</div></div>
        {canEdit&&<button style={btn("primary")} onClick={()=>onNavigate("form1")}><Ic n="plus" s={15} c="#fff"/> New Project</button>}
      </div>
      <Card style={{marginBottom:16}}>
        <div style={{padding:isMob?"10px 14px":"14px 20px",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
          <div style={{display:"flex",alignItems:"center",gap:6,color:C.muted,fontSize:13,fontWeight:600}}><Ic n="filter" s={14} c={C.muted}/> Filters:</div>
          <div style={{position:"relative",flex:1,minWidth:isMob?200:220}}><span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)"}}><Ic n="search" s={13} c={C.muted}/></span><input style={{...inp,paddingLeft:32,fontSize:12}} placeholder="Search Project ID or Client..." value={q} onChange={e=>setQ(e.target.value)}/></div>
          {!isMob&&<select style={{...sel,width:160,fontSize:12}} value={filterType} onChange={e=>setFilterType(e.target.value)}><option value="">All Types</option>{PROPOSAL_TYPES.map(t=><option key={t}>{t}</option>)}</select>}
          <select style={{...sel,width:isMob?150:180,fontSize:12}} value={filterLeader} onChange={e=>setFilterLeader(e.target.value)}><option value="">All Leaders</option>{TEAM_LEADERS.map(t=><option key={t}>{t}</option>)}</select>
          <select style={{...sel,width:isMob?130:140,fontSize:12}} value={filterStage} onChange={e=>setFilterStage(e.target.value)}>
            <option value="">All Stages</option>
            <option value="fms1">{fmsL("FMS1 Active")}</option>
            <option value="fms2">{fmsL("FMS2 Active")}</option>
            <option value="done">Completed</option>
            {(()=>{const psCfgF=psc||getProjectStatusCfg();const psL=psCfgF.labels||DEFAULT_PROJECT_STATUS_CFG.labels;return[{v:"running",l:psL.running||"Running"},{v:"drop",l:psL.drop||"Drop"},{v:"postSanction",l:psL.postSanction||"Post Sanction"},{v:"withdraw",l:psL.withdraw||"Withdraw"}].map(f=>(<option key={f.v} value={"ps_"+f.v}>{f.l}</option>));})()}
          </select>
          {(filterType||filterLeader||filterStage)&&<button style={{...btn("ghost"),fontSize:12,padding:"6px 12px",color:C.danger}} onClick={()=>{setFilterType("");setFilterLeader("");setFilterStage("");}}>Clear</button>}
        </div>
      </Card>
      {/* Bulk selection action bar */}
      {canEdit&&onDeleteCase&&selectedIds.size>0&&(
        <div style={{display:"flex",alignItems:"center",gap:12,background:"#FEF2F2",border:"1.5px solid #FECACA",borderRadius:10,padding:"10px 16px",marginBottom:16,flexWrap:"wrap"}}>
          <span style={{fontSize:13,fontWeight:700,color:"#B91C1C"}}>{selectedIds.size} project{selectedIds.size>1?"s":""} selected</span>
          <button style={{...btn("danger"),padding:"6px 14px",fontSize:12}} onClick={()=>setDeleteConfirmOpen(true)}><Ic n="trash" s={12} c="#B91C1C"/> Delete Selected</button>
          <button style={{...btn("ghost"),padding:"6px 14px",fontSize:12}} onClick={clearSelection}>Clear Selection</button>
        </div>
      )}
      {/* Mobile: card list view */}
      {isMob ? (
        <div style={{display:"flex",flexDirection:"column",gap:10}}>
          {filtered.length===0&&<div style={{textAlign:"center",color:C.muted,padding:"30px",background:"#fff",borderRadius:12}}>No projects match your filters</div>}
          {filtered.map(c=>{
            const p1=calcPct(c.fms1,fms1Steps);
            const banks=(c.form2Data&&c.form2Data.banks)||[];
            const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks,fms2Steps):0;
            const ovdFms1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
            const ovd=ovdFms1+(c.form2Submitted?banks.reduce((sum,_,bi)=>sum+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0);
            const caCol=CA_COLORS[c.teamLeader]||{dot:"#6366F1",light:"#EEF2FF",text:"#3730A3"};
            return(
              <div key={c.id} onClick={()=>onNavigate("detail",c.id)} style={{background:"#fff",borderRadius:12,padding:"14px 16px",boxShadow:"0 2px 8px rgba(21,87,160,0.07)",cursor:"pointer",border:"1.5px solid "+C.border}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                  <div>
                    <div style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</div>
                    <div style={{fontWeight:700,color:C.text,fontSize:14,marginTop:2}}>{c.clientName}</div>
                    <div style={{fontSize:11,color:C.muted,marginTop:1}}>{c.proposalType}</div>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4}}>
                    <div style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 9px",borderRadius:20,background:caCol.light,border:"1px solid "+caCol.dot+"33"}}>
                      <div style={{width:6,height:6,borderRadius:"50%",background:caCol.dot}}/>
                      <span style={{fontSize:10,fontWeight:700,color:caCol.text}}>{c.teamLeader.replace("CA ","")}</span>
                    </div>
                    {ovd>0&&<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:20,fontSize:10,fontWeight:700,background:"#FEE2E2",color:"#B91C1C"}}><Ic n="alert" s={9} c="#B91C1C"/> {ovd} overdue</span>}
                  {psc.showInAllProjects!==false&&getProjStatus(psc,c.id)&&<ProjectStatusBadge status={getProjStatus(psc,c.id)} cfg={psc} small/>}
                  </div>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  <div><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:10,fontWeight:700,color:"#92650A"}}>{fmsL("FMS1")}</span><span style={{fontSize:10,fontWeight:800,color:"#92650A"}}>{p1}%</span></div><Bar val={p1} color={C.warning}/></div>
                  <div><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:10,fontWeight:700,color:"#1E40AF"}}>{c.form2Submitted?fmsL("FMS2"):fmsL("FMS2")}</span><span style={{fontSize:10,fontWeight:800,color:"#1E40AF"}}>{p2}%</span></div><Bar val={p2} color={C.accent}/></div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
      <Card>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:900}}>
            <thead><tr>{canEdit&&onDeleteCase&&<Th style={{width:36}}><input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAll} style={{cursor:"pointer",width:15,height:15}}/></Th>}<Th>Project ID</Th><Th>Client Name</Th><Th>Team Leader</Th><Th>{fmsL("FMS1 Progress")}</Th><Th>{fmsL("FMS2 Progress")}</Th>{SHOW_OVERDUE&&<Th>Overdue</Th>}{psc.showInAllProjects!==false&&<Th>Status</Th>}<Th>Action</Th></tr></thead>
            <tbody>
              {filtered.length===0&&<tr><Td colSpan={8} style={{textAlign:"center",color:C.muted,padding:"30px"}}>No projects match your filters</Td></tr>}
              {filtered.map(c=>{
                const p1=calcPct(c.fms1,fms1Steps);
                const banks=(c.form2Data&&c.form2Data.banks)||[];
                const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks,fms2Steps):0;
                const ovdFms1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
                const ovdFms2=c.form2Submitted?banks.reduce((sum,_,bi)=>sum+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
                const ovd=ovdFms1+ovdFms2;
                const caCol=CA_COLORS[c.teamLeader]||{dot:"#6366F1",light:"#EEF2FF",text:"#3730A3"};
                // Segmented step dots for FMS1
                const f1done=fms1Steps.filter(s=>(c.fms1[s.id]&&c.fms1[s.id].status)==="Completed").length;
                const f1prog=fms1Steps.filter(s=>(c.fms1[s.id]&&c.fms1[s.id].status)==="In Progress").length;
                const f1ovd=fms1Steps.filter(s=>isOverdue((c.fms1[s.id]||{}).planned,(c.fms1[s.id]||{}).status)).length;
                return(
                  <tr key={c.id} style={{cursor:"pointer",transition:"background 0.15s",background:selectedIds.has(c.id)?"#FEF2F2":undefined}} onClick={()=>onNavigate("detail",c.id)}>
                    {canEdit&&onDeleteCase&&<Td><input type="checkbox" checked={selectedIds.has(c.id)} onClick={e=>e.stopPropagation()} onChange={()=>toggleSelectOne(c.id)} style={{cursor:"pointer",width:15,height:15}}/></Td>}
                    <Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</span></Td>
                    <Td>
                      <div style={{fontWeight:700,color:C.text,fontSize:13}}>{c.clientName}</div>
                      <div style={{fontSize:10,color:C.muted,marginTop:1}}>{c.proposalType}</div>
                    </Td>
                    <Td>
                      <div style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 9px",borderRadius:20,background:caCol.light,border:"1px solid "+caCol.dot+"33"}}>
                        <div style={{width:6,height:6,borderRadius:"50%",background:caCol.dot}}/>
                        <span style={{fontSize:11,fontWeight:700,color:caCol.text}}>{c.teamLeader.replace("CA ","")}</span>
                      </div>
                    </Td>
                    <Td style={{minWidth:160}}>
                      {/* FMS1 segmented bar */}
                      <div style={{marginBottom:4}}>
                        <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                          <span style={{fontSize:10,fontWeight:700,color:"#92650A"}}>{fmsL("FMS1")}</span>
                          <span style={{fontSize:10,fontWeight:800,color:p1===100?"#166534":"#92650A"}}>{p1}%</span>
                        </div>
                        <div style={{display:"flex",gap:1.5,height:6,borderRadius:4,overflow:"hidden"}}>
                          {fms1Steps.map(s=>{
                            const st=(c.fms1[s.id]&&c.fms1[s.id].status)||"Pending";
                            const ov=isOverdue((c.fms1[s.id]||{}).planned,st);
                            const bg=st==="Completed"?"#22C55E":st==="In Progress"?"#F59E0B":ov?"#EF4444":"#E5E7EB";
                            return <div key={s.id} style={{flex:1,background:bg,borderRadius:1,transition:"background 0.2s"}} title={"S"+s.id+": "+st}/>;
                          })}
                        </div>
                        <div style={{display:"flex",gap:4,marginTop:3,flexWrap:"wrap"}}>
                          {f1done>0&&<span style={{fontSize:9,color:"#166534",fontWeight:700}}>✓{f1done}</span>}
                          {f1prog>0&&<span style={{fontSize:9,color:"#92650A",fontWeight:700}}>●{f1prog}</span>}
                          {f1ovd>0&&<span style={{fontSize:9,color:"#B91C1C",fontWeight:700}}>⚠{f1ovd}</span>}
                        </div>
                      </div>
                    </Td>
                    <Td style={{minWidth:160}}>
                      {c.form2Submitted?(
                        <div>
                          <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                            <span style={{fontSize:10,fontWeight:700,color:"#1E40AF"}}>{fmsL("FMS2")}</span>
                            <span style={{fontSize:10,fontWeight:800,color:p2===100?"#166534":"#1E40AF"}}>{p2}%</span>
                          </div>
                          {/* Per-bank mini rings */}
                          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                            {banks.map((_,bi)=>{
                              const bp=calcPct((c.bankFms2&&c.bankFms2[bi])||{},fms2Steps);
                              const bname=banks[bi].bank.replace(/State Bank of |Punjab National |Bank of /,"").slice(0,6);
                              return(
                                <div key={bi} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
                                  <svg width="28" height="28" viewBox="0 0 28 28">
                                    <circle cx="14" cy="14" r="11" fill="none" stroke="#E5E7EB" strokeWidth="3"/>
                                    <circle cx="14" cy="14" r="11" fill="none" stroke={bp===100?"#22C55E":bp>=50?C.accent:"#F59E0B"} strokeWidth="3"
                                      strokeDasharray={2*Math.PI*11} strokeDashoffset={2*Math.PI*11*(1-bp/100)}
                                      strokeLinecap="round" transform="rotate(-90 14 14)"/>
                                    <text x="14" y="17" textAnchor="middle" fontSize="7" fontWeight="800" fill={bp===100?"#166534":"#1E40AF"}>{bp}%</text>
                                  </svg>
                                  <span style={{fontSize:7,color:C.muted,fontWeight:600,textAlign:"center",maxWidth:30}}>{bname}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ):(
                        <span style={{fontSize:10,color:C.muted,fontStyle:"italic",padding:"4px 8px",background:"#F8FAFC",borderRadius:6,display:"inline-block"}}>Not started</span>
                      )}
                    </Td>
                    {SHOW_OVERDUE&&<Td>
                      {ovd>0
                        ?<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"3px 8px",borderRadius:20,fontSize:11,fontWeight:700,background:"#FEE2E2",color:"#B91C1C",border:"1px solid #FCA5A5"}}><Ic n="alert" s={10} c="#B91C1C"/> {ovd}</span>
                        :<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"3px 8px",borderRadius:20,fontSize:11,fontWeight:700,background:"#F0FDF4",color:"#166534",border:"1px solid #86EFAC"}}>✓ OK</span>
                      }
                    </Td>}
                    {psc.showInAllProjects!==false&&<Td><ProjectStatusBadge status={getProjStatus(psc,c.id)} cfg={psc} small/></Td>}
                    <Td>
                      <button style={{...btn("primary"),padding:"6px 14px",fontSize:11}} onClick={e=>{e.stopPropagation();onNavigate("detail",c.id);}}>
                        Open →
                      </button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      )}
      {/* Bulk delete confirmation modal */}
      {deleteConfirmOpen&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center"}} onClick={()=>!deleting&&setDeleteConfirmOpen(false)}>
          <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,padding:24,width:400,maxWidth:"90vw",boxShadow:"0 20px 60px rgba(0,0,0,0.3)"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
              <div style={{width:36,height:36,borderRadius:"50%",background:"#FEE2E2",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="alert" s={18} c="#B91C1C"/></div>
              <div style={{fontSize:16,fontWeight:800,color:C.text}}>Delete {selectedIds.size} Project{selectedIds.size>1?"s":""}?</div>
            </div>
            <div style={{fontSize:13,color:C.muted,marginBottom:20}}><strong>{selectedIds.size} project{selectedIds.size>1?"s":""}</strong> will be permanently deleted — this action cannot be undone.</div>
            <div style={{display:"flex",gap:10}}>
              <button style={{...btn("danger"),minWidth:120}} disabled={deleting} onClick={doBulkDelete}>
                {deleting?"Deleting...":<><Ic n="trash" s={13} c="#B91C1C"/> Delete</>}
              </button>
              <button style={btn("outline")} disabled={deleting} onClick={()=>setDeleteConfirmOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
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
  if(st==="Completed") return {v:d.actual||d.planned||"Done",type:"done",actual:d.actual||"",planned:d.planned||""};
  if(st==="N/A") return {v:"NA",type:"na"};
  if(st==="In Progress") return {v:d.planned||"Prog.",type:"inprog"};
  if(SHOW_OVERDUE&&d.planned){const diff=daysDiff(d.planned);if(diff!==null&&diff>0)return {v:d.planned,type:"overdue"};}
  if(SHOW_PLANNED_IN_DASH&&d.planned) return {v:d.planned,type:"planned"};
  return {v:"—",type:"empty"};
}

// Render a single cell value based on cellDoneMode
function renderCellVal(cell,cellDoneMode){
  if(cell.type==="done"){
    const mode=cellDoneMode||"checkmark";
    if(mode==="checkmark") return <div style={{fontSize:13,fontWeight:900}}>✓</div>;
    if(mode==="date"){
      const d=cell.actual||cell.planned||cell.v||"";
      // Show date as DD/MM or full YYYY-MM-DD
      const parts=d.split("-");
      const disp=parts.length===3?parts[2]+"/"+parts[1]:d;
      return <div style={{fontSize:8,fontWeight:700,lineHeight:1.2}}>{disp||"Done"}</div>;
    }
    if(mode==="done_check") return <div style={{fontSize:10,fontWeight:800}}>Done</div>;
    return <div style={{fontSize:13}}>✓</div>;
  }
  if(cell.type==="na") return <span>NA</span>;
  if(cell.type==="locked") return <span>🔒</span>;
  if(cell.type==="inprog") return <div style={{fontSize:8}}>Prog.</div>;
  if(cell.type==="overdue") return <div style={{fontSize:8}}>⚠{cell.v.slice(-5)}</div>;
  if(cell.type==="planned") return <div style={{fontSize:8}}>{cell.v.slice(-5)}</div>;
  return <span>—</span>;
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
        {cell.type==="done"?<div style={{fontSize:12}}>✓</div>:cell.type==="na"?<span>NA</span>:cell.type==="locked"?<span>🔒</span>:cell.type==="inprog"?<div style={{fontSize:8}}>Prog.</div>:cell.type==="overdue"?<div style={{fontSize:8}}>?{cell.v.slice(-5)}</div>:cell.type==="planned"?<div style={{fontSize:8}}>{cell.v.slice(-5)}</div>:<span>—</span>}
      </td>
    );
  });
  return cells;
}

function AllProjectsDashboard({cases,onNavigate,fms1Steps:f1s,fms2Steps:f2s,sec6cfg,projectStatusCfg:psCfg}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const s6=sec6cfg||{};
  const fms1CellMode=s6.fms1CellDoneMode||"checkmark";
  const fms2CellMode=s6.fms2CellDoneMode||"checkmark";

  // Apply step visibility filters
  const vis1Ids=s6.visibleFms1Steps||fms1Steps.map(s=>s.id);
  const vis2Ids=s6.visibleFms2Steps||fms2Steps.map(s=>s.id);
  const shownF1=fms1Steps.filter(s=>vis1Ids.includes(s.id));
  const shownF2=fms2Steps.filter(s=>vis2Ids.includes(s.id));
  const f1Labels=s6.fms1StepLabels||{};
  const f2Labels=s6.fms2StepLabels||{};
  const tHdrs=s6.tableHeaders||{};

  // Dynamic step columns — custom label used as column ID text
  const DASH_FMS1=shownF1.map(s=>({id:s.id,colId:f1Labels[s.id]||("S"+s.id),fullName:s.name}));
  const DASH_FMS2=shownF2.map(s=>({id:s.id,colId:f2Labels[s.id]||("S"+s.id),fullName:s.name}));
  const [selCA,setSelCA]=useState("");
  const [selFMS,setSelFMS]=useState("all");
  const [selPS,setSelPS]=useState([]); // multi-select project status filter

  const togglePS=(key)=>setSelPS(prev=>prev.includes(key)?prev.filter(x=>x!==key):[...prev,key]);

  // Team Leader match — "CA Danesh Sahu" / "Danesh Sahu" / extra space / "Mohd Mustaqueem" sab ek hi TL
  const tlOf=(c)=>_dsTLKey(c.teamLeader||"");
  // Project ke status + uske banks ke status (dashboards bank-wise group karte hain)
  const stAllOf=(c)=>{const psCfgF=psCfg||getProjectStatusCfg();const out=[...getProjStatusArr(psCfgF,c.id)];const banks=(c.form2Data&&c.form2Data.banks)||[];if(c.form2Submitted)banks.forEach((_,bi)=>getBankStatusArr(psCfgF,c.id,bi).forEach(k=>{if(!out.includes(k))out.push(k);}));return out;};
  // TL + FMS filter (status chips ke counts isi base pe)
  const baseFiltered=cases.filter(c=>{
    if(selCA&&tlOf(c)!==selCA) return false;
    if(selFMS==="fms1"&&c.form2Submitted) return false;
    if(selFMS==="fms2"&&!c.form2Submitted) return false;
    return true;
  });
  const filtered=baseFiltered.filter(c=>{
    if(selPS.length>0){
      const stArr=stAllOf(c);
      if(!selPS.some(s=>stArr.includes(s))) return false;
    }
    return true;
  });

  const caStats=TEAM_LEADERS.map((tl,i)=>{
    const proj=cases.filter(c=>tlOf(c)===tl);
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

  // -- 3 Status Dashboards: Running / Post Sanction / Completed --
  // Bank ka apna status set hai to bank-wise (har bank row apne status wale dashboard me),
  // warna project ka status (fallback) — countByStatusBankAware jaisa hi logic.
  const psc3=psCfg||getProjectStatusCfg();
  const groupFor=(key)=>{
    const out=[];
    filtered.forEach(c=>{
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      let anyBankSt=false;const bis=[];
      if(c.form2Submitted) banks.forEach((_,bi)=>{const arr=getBankStatusArr(psc3,c.id,bi);if(arr.length){anyBankSt=true;if(arr.includes(key))bis.push(bi);}});
      if(anyBankSt){ if(bis.length) out.push({c,bis}); }
      else if(getProjStatusArr(psc3,c.id).includes(key)) out.push({c,bis:null});
    });
    return out;
  };
  const psL3=psc3.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
  const psC3=psc3.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
  const STATUS_DASHES=[
    {key:"running",label:psL3.running||"Running",color:psC3.running||"#2196F3"},
    {key:"postSanction",label:psL3.postSanction||"Post Sanction",color:psC3.postSanction||"#7C3AED"},
    {key:"completed",label:psL3.completed||"Completed",color:psC3.completed||"#16A34A"},
  ].map(d=>({...d,list:groupFor(d.key)}));

  // Build table rows using imperative approach (avoid block-form map with JSX)
  const buildRows=(list)=>{
  var rows=[];
  if(list.length===0){
    rows.push(<tr key="empty"><td colSpan={60} style={{textAlign:"center",padding:"28px",color:C.muted,fontSize:13}}>No projects in this status</td></tr>);
  } else {
    for(let ci=0;ci<list.length;ci++){
      let c=list[ci].c;
      let bisSel=list[ci].bis;
      let p1=calcPct(c.fms1,fms1Steps);
      let banks=(c.form2Data&&c.form2Data.banks)||[];
      let overallP2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks):0;
      let caCol=CA_COLORS[tlOf(c)]||CA_COLORS[c.teamLeader]||{dot:"#6366F1",light:"#EEF2FF",text:"#3730A3"};
      let loanAmt=totalLoan(c.loanAmounts||{});
      let allBis=c.form2Submitted&&banks.length>0?banks.map((_,i)=>i):[0];
      let showBis=(bisSel&&c.form2Submitted&&banks.length>0)?bisSel:allBis;
      let bankRows=showBis.length;
      let rowBg=ci%2===0?"#fff":"#FAFBFE";

      for(let ri2=0;ri2<bankRows;ri2++){
        let bi=showBis[ri2];
        let isFirst=ri2===0;
        let bankData=c.form2Submitted&&banks.length>0?(c.bankFms2&&c.bankFms2[bi])||initSteps(fms2Steps):null;
        let bankName=c.form2Submitted&&banks.length>0?banks[bi].bank:"—";
        let bankBranch=c.form2Submitted&&banks.length>0?banks[bi].branch:"";
        let bankAmt=c.form2Submitted&&banks.length>0?banks[bi].amount:"";
        let bankPct=bankData?calcPct(bankData,fms2Steps):0;

        // FMS1 cells (only first bank row)
        let fms1Cells=[];
        if(isFirst&&(selFMS==="all"||selFMS==="fms1")){
          for(let si=0;si<DASH_FMS1.length;si++){
            let s1=DASH_FMS1[si];
            let cv1=getDCell(c.fms1,s1.id,false);
            let cs1=DC[cv1.type];
            fms1Cells.push(
              <td key={s1.id} rowSpan={bankRows} title={s1.fullName} style={{...tdBase,background:cs1.bg,color:cs1.tc,fontWeight:cs1.fw,border:"1px solid "+cs1.border}}>
                {renderCellVal(cv1,fms1CellMode)}
              </td>
            );
          }
          fms1Cells.push(
            <td key="fms1pct" rowSpan={bankRows} style={{...tdBase,background:"#FEF3C7",fontWeight:800,fontSize:11,color:p1>=75?"#166534":p1>=40?"#92650A":"#B91C1C"}}>
              {p1}%
            </td>
          );
        }

        // FMS2 cells (per bank)
        let fms2Cells=[];
        if(selFMS==="all"||selFMS==="fms2"){
          if(!c.form2Submitted){
            if(isFirst){
              for(let s2i=0;s2i<DASH_FMS2.length;s2i++){
                fms2Cells.push(<td key={DASH_FMS2[s2i].id} rowSpan={1} style={{...tdBase,background:"#F8FAFC",color:"#CBD5E1"}}>🔒</td>);
              }
              fms2Cells.push(<td key="fms2pct" style={{...tdBase,background:"#F8FAFC",color:"#CBD5E1",fontSize:9}}>N/A</td>);
            }
          } else {
            for(let s2j=0;s2j<DASH_FMS2.length;s2j++){
              let s2=DASH_FMS2[s2j];
              let cv2=getDCell(bankData,s2.id,false);
              let cs2=DC[cv2.type];
              fms2Cells.push(
                <td key={s2.id} title={s2.fullName} style={{...tdBase,background:cs2.bg,color:cs2.tc,fontWeight:cs2.fw,border:"1px solid "+cs2.border}}>
                  {renderCellVal(cv2,fms2CellMode)}
                </td>
              );
            }
            fms2Cells.push(
              <td key="fms2pct" style={{...tdBase,background:"#DBEAFE",fontWeight:800,fontSize:11,color:bankPct>=75?"#166534":bankPct>=40?"#1D4ED8":"#B91C1C"}}>
                {bankPct}%
              </td>
            );
          }
        }

        rows.push(
          <tr key={c.id+"-"+bi} style={{background:rowBg,cursor:"pointer"}} onClick={()=>onNavigate("detail",c.id)}>
            {isFirst&&(
              <td rowSpan={bankRows} style={{...tdBase,textAlign:"center",fontWeight:600,color:C.muted,fontSize:10,background:rowBg}}>{ci+1}</td>
            )}
            {isFirst&&(
              <td rowSpan={bankRows} style={{...tdBase,padding:"8px 8px",textAlign:"left"}}>
                <span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:10}}>{c.id}</span>
              </td>
            )}
            {isFirst&&(
              <td rowSpan={bankRows} style={{...tdBase,textAlign:"left",padding:"8px 8px"}}>
                <div style={{fontWeight:700,fontSize:11,color:C.text}}>{c.clientName}</div>
                <div style={{fontSize:9,color:C.muted,marginTop:1}}>{c.proposalType}</div>
              </td>
            )}
            {isFirst&&(
              <td rowSpan={bankRows} style={{...tdBase,padding:"7px 8px"}}>
                <div style={{display:"inline-flex",alignItems:"center",gap:4,background:caCol.light,borderRadius:20,padding:"2px 7px"}}>
                  <div style={{width:6,height:6,borderRadius:"50%",background:caCol.dot}}/>
                  <span style={{fontSize:9,fontWeight:700,color:caCol.text,whiteSpace:"nowrap"}}>{c.teamLeader.replace("CA ","")}</span>
                </div>
              </td>
            )}
            <td style={{...tdBase,textAlign:"left",padding:"6px 8px",fontWeight:600,fontSize:10,color:C.text,background:"#F8FAFC",borderRight:"2px solid "+C.border}}>
              {bankName}{bankBranch&&<div style={{fontSize:8,color:C.muted,fontWeight:400}}>{bankBranch}</div>}
              {bankAmt&&<div style={{fontSize:9,fontWeight:700,color:"#7C3AED"}}>Rs.{bankAmt}</div>}
            </td>
            {fms1Cells}
            {fms2Cells}
          </tr>
        );
      }
    }
  }
  return rows;
  };

  return(
    <div>
      {/* Print-only CSS — sirf is report ke content ko print karta hai, baaki sab (sidebar/topbar/filters) chhupa deta hai */}
      <style>{`
        @media print {
          @page { size: landscape; margin: 10mm; }
          body * { visibility: hidden; }
          #printable-caReport, #printable-caReport * {
            visibility: visible;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          #printable-caReport { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
          table { page-break-inside: auto; }
          tr { page-break-inside: avoid; page-break-after: auto; }
          thead { display: table-header-group; }
        }
      `}</style>
      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:12}} className="no-print">
        <button onClick={()=>window.print()} style={{...btn("outline"),padding:"8px 16px",fontSize:12,borderColor:C.primary,color:C.primary}}>
          🖨️ Print Report
        </button>
      </div>
      <div id="printable-caReport">
      <div style={{background:"linear-gradient(135deg,#0D2137 0%,#1557A0 60%,#2196F3 100%)",borderRadius:16,padding:"24px 28px",marginBottom:20,position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",top:-30,right:-30,width:160,height:160,borderRadius:"50%",background:"rgba(255,255,255,0.05)"}}/>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.55)",fontWeight:700,textTransform:"uppercase",letterSpacing:"1.5px",marginBottom:6}}>All Projects</div>
        <div style={{fontSize:24,fontWeight:900,color:"#fff",marginBottom:4}}>Bank-wise Step Dashboard</div>
        <div style={{fontSize:12,color:"rgba(255,255,255,0.65)"}}>{fmsL("CA-wise project tracking with per-bank FMS2 step status")}</div>
        <div style={{display:"flex",gap:10,marginTop:14,flexWrap:"wrap"}}>
          {(()=>{
            const hs=sec6cfg?.headerStats||{};
            const fixedCards=[
              {key:"showHdr_total",label:"Total Projects",val:cases.length,bg:"rgba(255,255,255,0.12)"},
              {key:"showHdr_fms2",label:fmsL("FMS2 Active"),val:cases.filter(c=>c.form2Submitted).length,bg:"rgba(33,150,243,0.3)"},
              {key:"showHdr_overdue",label:"Overdue Steps",val:totalOverdue,bg:totalOverdue>0?"rgba(239,68,68,0.3)":"rgba(34,197,94,0.2)"},
            ].filter(x=>SHOW_OVERDUE||x.key!=="showHdr_overdue");
            return fixedCards.map(stat=>hs[stat.key]!==false&&(
              <div key={stat.label} style={{background:stat.bg,borderRadius:10,padding:"10px 16px",minWidth:110}}>
                <div style={{fontSize:20,fontWeight:900,color:"#fff"}}>{stat.val}</div>
                <div style={{fontSize:11,color:"rgba(255,255,255,0.7)",marginTop:2}}>{stat.label}</div>
              </div>
            ));
          })()}
          {/* Project Status Overview */}
          {(()=>{
            const hs=sec6cfg?.headerStats||{};
            const psCfgH=getProjectStatusCfg();
            const psL=psCfgH.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
            const psC=psCfgH.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
            const psMeta=[
              {key:"running",hdrKey:"showHdr_running",color:psC.running||"#2196F3",label:psL.running||"Running"},
              {key:"completed",hdrKey:"showHdr_completed",color:psC.completed||"#16A34A",label:psL.completed||"Completed"},
              {key:"drop",hdrKey:"showHdr_drop",color:psC.drop||"#EF4444",label:psL.drop||"Drop"},
              {key:"postSanction",hdrKey:"showHdr_postSanction",color:psC.postSanction||"#7C3AED",label:psL.postSanction||"Post Sanction"},
              {key:"withdraw",hdrKey:"showHdr_withdraw",color:psC.withdraw||"#64748B",label:psL.withdraw||"Withdraw"},
            ];
            const statusCounts=statusCountsSheetAware(cases,psCfgH);
            const hasSt=psMeta.some(sm=>statusCounts[sm.key]>0);
            if(!hasSt) return null;
            return psMeta.map(sm=>{
              if(hs[sm.hdrKey]===false) return null;
              const cnt=statusCounts[sm.key]||0;
              if(!cnt) return null;
              return(
                <div key={sm.key} style={{background:sm.color+"33",border:"1px solid "+sm.color+"66",borderRadius:10,padding:"10px 16px",minWidth:90}}>
                  <div style={{fontSize:20,fontWeight:900,color:"#fff"}}>{cnt}</div>
                  <div style={{fontSize:11,color:"rgba(255,255,255,0.85)",marginTop:2,display:"flex",alignItems:"center",gap:4}}>
                    <span style={{width:6,height:6,borderRadius:"50%",background:sm.color,display:"inline-block",flexShrink:0}}/>
                    {sm.label}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* CA Summary */}
      <div style={{display:"grid",gridTemplateColumns:isMob?"1fr 1fr":"repeat(4,1fr)",gap:isMob?8:12,marginBottom:20}}>
        {caStats.map(ca=>(
          <div key={ca.tl} onClick={()=>setSelCA(selCA===ca.tl?"":ca.tl)} style={{background:"#fff",borderRadius:14,overflow:"hidden",boxShadow:selCA===ca.tl?"0 0 0 2.5px "+ca.col.dot+",0 4px 20px rgba(0,0,0,0.1)":"0 2px 12px rgba(21,87,160,0.07)",cursor:"pointer",transition:"all 0.2s",border:selCA===ca.tl?"2px solid "+ca.col.dot:"2px solid transparent"}}>
            <div style={{background:ca.col.grad,padding:"12px 14px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <div><div style={{fontSize:10,color:"rgba(255,255,255,0.75)",fontWeight:600,textTransform:"uppercase"}}>Team Leader</div><div style={{fontSize:14,fontWeight:900,color:"#fff",marginTop:2}}>{ca.shortName}</div></div>
                <div style={{textAlign:"right"}}><div style={{fontSize:24,fontWeight:900,color:"#fff"}}>{ca.total}</div><div style={{fontSize:9,color:"rgba(255,255,255,0.75)"}}>Projects</div></div>
              </div>
            </div>
            <div style={{padding:"10px 14px"}}>
              <div style={{marginBottom:6}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:10,fontWeight:700,color:C.muted}}>{fmsL("FMS1")}</span><span style={{fontSize:10,fontWeight:800,color:C.warning}}>{ca.avgFms1}%</span></div><div style={{height:5,background:"#F1F5F9",borderRadius:3,overflow:"hidden"}}><div style={{width:ca.avgFms1+"%",height:"100%",background:"linear-gradient(90deg,#B45309,#F59E0B)",borderRadius:3}}/></div></div>
              <div style={{marginBottom:8}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:10,fontWeight:700,color:C.muted}}>{fmsL("FMS2 (")}{ca.fms2Count} active)</span><span style={{fontSize:10,fontWeight:800,color:C.accent}}>{ca.avgFms2}%</span></div><div style={{height:5,background:"#F1F5F9",borderRadius:3,overflow:"hidden"}}><div style={{width:ca.avgFms2+"%",height:"100%",background:"linear-gradient(90deg,#1557A0,#2196F3)",borderRadius:3}}/></div></div>
              <div style={{display:"flex",justifyContent:"space-between",paddingTop:6,borderTop:"1px solid #F1F5F9"}}>
                <span style={{fontSize:10,color:C.muted}}>Overall: <strong style={{color:ca.col.text}}>{ca.overall}%</strong></span>
              </div>
              {(()=>{
                if(sec6cfg?.showTLStatusBreakdown===false) return null;
                const psCfgLive=getProjectStatusCfg();
                const psLabels=psCfgLive.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
                const psColors=psCfgLive.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
                const psMeta=[{key:"running",color:psColors.running||"#2196F3",label:psLabels.running||"Running"},{key:"completed",color:psColors.completed||"#16A34A",label:psLabels.completed||"Completed"},{key:"drop",color:psColors.drop||"#EF4444",label:psLabels.drop||"Drop"},{key:"postSanction",color:psColors.postSanction||"#7C3AED",label:psLabels.postSanction||"Post Sanction"},{key:"withdraw",color:psColors.withdraw||"#64748B",label:psLabels.withdraw||"Withdraw"}];
                const counts=statusCountsSheetAware(ca.proj,psCfgLive,ca.tl);
                const hasAny=Object.values(counts).some(v=>v>0);
                if(!hasAny) return null;
                return(<div style={{padding:"8px 14px",borderTop:"1px solid #F1F5F9",display:"flex",gap:4,flexWrap:"wrap"}}>{psMeta.map(sm=>counts[sm.key]>0&&(<span key={sm.key} style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 7px",borderRadius:12,fontSize:9,fontWeight:700,background:sm.color+"18",color:sm.color,border:"1px solid "+sm.color+"33"}}><span style={{width:4,height:4,borderRadius:"50%",background:sm.color,display:"inline-block"}}/>{counts[sm.key]} {sm.label}</span>))}</div>);
              })()}
            </div>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="no-print" style={{background:"#fff",borderRadius:12,padding:"10px 16px",marginBottom:14,display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",boxShadow:"0 1px 4px rgba(21,87,160,0.06)",border:"1px solid "+C.border}}>
        <span style={{fontSize:12,fontWeight:700,color:C.muted}}>Filter:</span>
        {[{v:"all",l:"All"},{v:"fms1",l:fmsL("FMS1 Only")},{v:"fms2",l:fmsL("FMS2 Only")}].map(f=>(<button key={f.v} onClick={()=>setSelFMS(f.v)} style={{padding:"4px 12px",borderRadius:20,border:"none",cursor:"pointer",fontWeight:700,fontSize:11,fontFamily:"inherit",background:selFMS===f.v?(f.v==="fms1"?"linear-gradient(135deg,#B45309,#F59E0B)":f.v==="fms2"?"linear-gradient(135deg,#1557A0,#2196F3)":"linear-gradient(135deg,#0D2137,#1557A0)"):"#F1F5F9",color:selFMS===f.v?"#fff":C.muted}}>{f.l}</button>))}
        <div style={{width:1,height:18,background:C.border,margin:"0 4px"}}/>
        {/* Project Status multi-select */}
        {(()=>{
          const psCfgF=getProjectStatusCfg();
          const psL=psCfgF.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
          const psC=psCfgF.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
          const psMeta=[
            {key:"running",color:psC.running||"#2196F3",label:psL.running||"Running"},
            {key:"completed",color:psC.completed||"#16A34A",label:psL.completed||"Completed"},
            {key:"drop",color:psC.drop||"#EF4444",label:psL.drop||"Drop"},
            {key:"postSanction",color:psC.postSanction||"#7C3AED",label:psL.postSanction||"Post Sanction"},
            {key:"withdraw",color:psC.withdraw||"#64748B",label:psL.withdraw||"Withdraw"},
          ];
          const anySet=psMeta.some(sm=>cases.some(c=>stAllOf(c).includes(sm.key)));
          if(!anySet) return null;
          return(<>
            {psMeta.map(sm=>{
              const isOn=selPS.includes(sm.key);
              const cnt=baseFiltered.filter(c=>stAllOf(c).includes(sm.key)).length;
              if(!cnt&&!isOn) return null;
              return(
                <button key={sm.key} onClick={()=>togglePS(sm.key)}
                  style={{display:"inline-flex",alignItems:"center",gap:5,padding:"4px 11px",borderRadius:20,
                    border:"1.5px solid "+(isOn?sm.color:sm.color+"55"),
                    background:isOn?sm.color:"#fff",
                    color:isOn?"#fff":sm.color,
                    cursor:"pointer",fontWeight:700,fontSize:11,fontFamily:"inherit",transition:"all 0.15s",
                    boxShadow:isOn?"0 2px 6px "+sm.color+"44":"none"}}>
                  <div style={{width:isOn?10:7,height:isOn?10:7,borderRadius:isOn?2:"50%",
                    border:isOn?"none":"1.5px solid "+sm.color,
                    background:isOn?"#fff":"transparent",
                    display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.15s",flexShrink:0}}>
                    {isOn&&<svg width="7" height="7" viewBox="0 0 24 24" fill="none" stroke={sm.color} strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                  </div>
                  {sm.label}
                  <span style={{fontSize:9,fontWeight:800,opacity:0.8}}>({cnt})</span>
                </button>
              );
            })}
            {selPS.length>0&&<div style={{width:1,height:18,background:C.border}}/>}
          </>);
        })()}
        <div style={{width:1,height:18,background:C.border,margin:"0 4px"}}/>
        {TEAM_LEADERS.map(tl=>{const col=CA_COLORS[tl]||{dot:"#6366F1",light:"#EEF2FF"};return(<button key={tl} onClick={()=>setSelCA(selCA===tl?"":tl)} style={{padding:"4px 10px",borderRadius:20,border:"1.5px solid "+(selCA===tl?col.dot:C.border),cursor:"pointer",fontWeight:selCA===tl?700:500,fontSize:10,fontFamily:"inherit",background:selCA===tl?col.light:"#fff",color:selCA===tl?(col.text||C.muted):C.muted,transition:"all 0.15s"}}>{tl.replace("CA ","")}</button>);})}
        {(selCA||selFMS!=="all"||selPS.length>0)&&<button onClick={()=>{setSelCA("");setSelFMS("all");setSelPS([]);}} style={{padding:"4px 10px",borderRadius:20,border:"none",cursor:"pointer",fontWeight:700,fontSize:11,fontFamily:"inherit",background:"#FEE2E2",color:"#B91C1C"}}>Clear All</button>}
        <span style={{marginLeft:"auto",fontSize:11,color:C.muted,fontWeight:600}}>{filtered.length} projects</span>
      </div>

      {/* 3 Tables — Running / Post Sanction / Completed */}
      {STATUS_DASHES.map(sd=>{
        const bankRowCount=sd.list.reduce((n,x)=>{const b=(x.c.form2Data&&x.c.form2Data.banks)||[];return n+(x.bis?x.bis.length:(x.c.form2Submitted&&b.length?b.length:1));},0);
        return(
      <div key={sd.key} style={{marginBottom:22}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10,flexWrap:"wrap"}}>
        <span style={{width:12,height:12,borderRadius:3,background:sd.color,display:"inline-block"}}/>
        <span style={{fontSize:16,fontWeight:900,color:C.text}}>{sd.label} Dashboard</span>
        <span style={{fontSize:11,fontWeight:700,color:sd.color,background:sd.color+"15",border:"1px solid "+sd.color+"40",padding:"2px 10px",borderRadius:20}}>{sd.list.length} project{sd.list.length!==1?"s":""} · {bankRowCount} bank row{bankRowCount!==1?"s":""}</span>
      </div>
      <div style={{background:"#fff",borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",overflow:"hidden",border:"1px solid "+C.border,borderTop:"4px solid "+sd.color}}>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:1000}}>
            <thead>
              <tr>
                <th colSpan={4} style={{...thS,background:"#0D2137",color:"rgba(255,255,255,0.7)",textAlign:"left",padding:"8px 10px",borderRight:"1px solid rgba(255,255,255,0.1)"}}>{tHdrs.projectDetails||"Project Details"}</th>
                <th style={{...thS,background:"#374151",color:"rgba(255,255,255,0.6)",padding:"8px 8px",minWidth:100,borderRight:"2px solid rgba(255,255,255,0.15)"}}>Bank / Branch</th>
                {(selFMS==="all"||selFMS==="fms1")&&<th colSpan={DASH_FMS1.length+1} style={{...thS,background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff",borderRight:"2px solid #fff"}}>{fmsL(tHdrs.fms1Header||"FMS1 — Document Collection")}</th>}
                {(selFMS==="all"||selFMS==="fms2")&&<th colSpan={DASH_FMS2.length+1} style={{...thS,background:"linear-gradient(135deg,#1557A0,#2196F3)",color:"#fff"}}>{fmsL(tHdrs.fms2Header||"FMS2 — Bank Processing")}</th>}
              </tr>
              <tr style={{background:"#F8FAFC"}}>
                {[{l:"#",w:30},{l:"Project ID",w:90},{l:"Client",w:140},{l:"CA",w:110}].map(h=>(<th key={h.l} style={{...thS,textAlign:"left",minWidth:h.w,background:"#F8FAFC",color:C.muted,padding:"7px 8px"}}>{h.l}</th>))}
                <th style={{...thS,background:"#F1F5F9",color:C.muted,minWidth:100,textAlign:"left",padding:"7px 8px",borderRight:"2px solid "+C.border}}>Bank / Branch</th>
                {(selFMS==="all"||selFMS==="fms1")&&DASH_FMS1.map(s=>(<th key={s.id} title={s.fullName} style={{...thS,background:"#FFFBEB",color:"#92650A",minWidth:72,maxWidth:96,whiteSpace:"normal",verticalAlign:"top"}}><div style={{fontSize:9,fontWeight:800,lineHeight:1.2}}>{s.colId}</div><div style={{fontSize:8,fontWeight:600,lineHeight:1.25,marginTop:2,color:"#B45309"}}>{s.fullName}</div></th>))}
                {(selFMS==="all"||selFMS==="fms1")&&<th style={{...thS,background:"#FEF3C7",color:"#92650A",minWidth:44,borderRight:"2px solid #CBD5E1"}}>{fmsL(tHdrs.fms1Pct||"FMS1%")}</th>}
                {(selFMS==="all"||selFMS==="fms2")&&DASH_FMS2.map(s=>(<th key={s.id} title={s.fullName} style={{...thS,background:"#EFF6FF",color:"#1E40AF",minWidth:72,maxWidth:96,whiteSpace:"normal",verticalAlign:"top"}}><div style={{fontSize:9,fontWeight:800,lineHeight:1.2}}>{s.colId}</div><div style={{fontSize:8,fontWeight:600,lineHeight:1.25,marginTop:2,color:"#2563EB"}}>{s.fullName}</div></th>))}
                {(selFMS==="all"||selFMS==="fms2")&&<th style={{...thS,background:"#DBEAFE",color:"#1E40AF",minWidth:44}}>{fmsL(tHdrs.fms2Pct||"FMS2%")}</th>}
              </tr>
            </thead>
            <tbody>{buildRows(sd.list)}</tbody>
          </table>
        </div>
      </div>
      </div>
        );
      })}
      <div style={{background:"#fff",borderRadius:14,overflow:"hidden",border:"1px solid "+C.border}}>
        {/* Legend */}
        <div style={{padding:"10px 16px",background:"#F8FAFC",display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
          <span style={{fontSize:11,fontWeight:700,color:C.muted}}>Legend:</span>
          {[{bg:"#DCFCE7",tc:"#15803D",label:"✓ Done"},{bg:"#FEF9C3",tc:"#92650A",label:"In Progress"},{bg:"#EFF6FF",tc:"#1D4ED8",label:"Planned"},{bg:"#FEE2E2",tc:"#B91C1C",label:"? Overdue"},{bg:"#F1F5F9",tc:"#64748B",label:"NA"},{bg:"#FAFAFA",tc:"#D1D5DB",label:"— Empty"},{bg:"#F8FAFC",tc:"#CBD5E1",label:fmsL("?? FMS2 Locked")}].filter(l=>SHOW_OVERDUE||!/Overdue/.test(l.label)).map(l=>(<span key={l.label} style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:10,color:l.tc}}><span style={{width:12,height:12,borderRadius:2,background:l.bg,border:"1px solid "+C.border,display:"inline-block"}}/>{l.label}</span>))}
        </div>
      </div>
    </div>
      </div>
  );
}

// REPORTS
function Reports({cases,fms1Steps:f1s,fms2Steps:f2s,reportsCfg:rcfg,onNavigate,extraFms:ef,projectStatusCfg:psCfg}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const extraFms=ef||getExtraFms();
  const rc=rcfg||getReportsCfg();
  const s1=rc.sec1||{};const s2=rc.sec2||{};const s3=rc.sec3||{};
  const s4=rc.sec4||{};const s5=rc.sec5||{};const s6=rc.sec6||{};const s7=rc.sec7||{};
  const colLabels=s1.colLabels||{};
  const showCols=s1.showCols||{};

  // Local filter state — overrides config default
  const [localFilter,setLocalFilter]=useState(s1.filter||"all");
  const activeFilter=localFilter;
  // Filter cases for sec1 (includes project status filters)
  const filteredCases=cases.filter(c=>{
    const psCfgF=psCfg||getProjectStatusCfg();
    if(activeFilter==="fms1") return !c.form2Submitted;
    if(activeFilter==="fms2") return c.form2Submitted;
    if(activeFilter==="completed") return calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[],fms2Steps)===100;
    if(activeFilter==="running"||activeFilter==="drop"||activeFilter==="postSanction"||activeFilter==="withdraw") return getProjStatus(psCfgF,c.id)===activeFilter;
    return true;
  });

  // Sec5 stats
  const totalLoanAmt=cases.reduce((s,c)=>s+totalLoan(c.loanAmounts||{}),0);
  const overdueTotal=cases.reduce((sum,c)=>{
    const o1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const o2=c.form2Submitted?banks.reduce((s,_,bi)=>s+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
    return sum+o1+o2;
  },0);
  const psCfgLiveR=psCfg||getProjectStatusCfg();
  const psLabelsR=psCfgLiveR.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
  const psColorsR=psCfgLiveR.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
  const psCountsR=statusCountsSheetAware(cases,psCfgLiveR);
  const statVals={total:cases.length,fms1:cases.filter(c=>!c.form2Submitted).length,fms2:cases.filter(c=>c.form2Submitted).length,overdue:overdueTotal,completed:cases.filter(c=>calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[],fms2Steps)===100).length,loan:"Rs."+fmtAmt(totalLoanAmt)+"Cr"};

  // CA stats for sec4
  const caStats=TEAM_LEADERS.map(tl=>{
    const proj=cases.filter(c=>c.teamLeader===tl);
    if(!proj.length) return null;
    const avgF1=Math.round(proj.reduce((s,c)=>s+calcPct(c.fms1,fms1Steps),0)/proj.length);
    const f2proj=proj.filter(c=>c.form2Submitted);
    const avgF2=f2proj.length?Math.round(f2proj.reduce((s,c)=>s+calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[],fms2Steps),0)/f2proj.length):0;
    const overall=Math.round((avgF1+avgF2)/2);
    const ovd=proj.reduce((s,c)=>{
      const o1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      const o2=c.form2Submitted?banks.reduce((s2,_,bi)=>s2+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
      return s+o1+o2;
    },0);
    const color=(s4.colors&&s4.colors[tl])||CA_COLORS[tl]?.dot||"#6366F1";
    return {tl,proj,avgF1,avgF2,overall,ovd,color};
  }).filter(Boolean);

  return(
    <div>
      {/* Page Header */}
      <div style={{display:"flex",alignItems:"flex-end",justifyContent:"space-between",marginBottom:20}}>
        <div>
          <div style={{fontSize:27,fontWeight:900,color:C.text,letterSpacing:"-0.5px"}}>{rc.pageTitle||"Reports & Analytics"}</div>
          <div style={{fontSize:14,color:C.muted,marginTop:3}}>{rc.pageSubtitle||"Bank-wise step completion and overall case progress"}</div>
        </div>
        {onNavigate&&<button style={{...btn("outline"),fontSize:12,padding:"7px 14px",borderColor:C.accent,color:C.accent}} onClick={()=>onNavigate("dashbuilder")}>
          <Ic n="settings" s={13} c={C.accent}/> Configure Reports
        </button>}
      </div>

      {/* Sec5 — Stats pills */}
      {s5.visible!==false&&(
        <div style={{display:"flex",gap:12,flexWrap:"wrap",marginBottom:22}}>
          {(s5.pills||[]).filter(p=>p.visible!==false&&(SHOW_OVERDUE||p.id!=="overdue")).map(p=>(
            <div key={p.id} style={{background:"#fff",borderRadius:12,padding:"14px 20px",boxShadow:"0 2px 10px rgba(21,87,160,0.07)",borderLeft:"4px solid "+p.color,minWidth:140}}>
              <div style={{fontSize:28,fontWeight:900,color:p.color}}>{statVals[p.id]||0}</div>
              <div style={{fontWeight:700,color:C.text,fontSize:12}}>{fmsL(p.label)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Project Status Cards — show in Reports if enabled */}
      {psCfgLiveR.showInReports!==false&&(psCountsR.running+psCountsR.completed+psCountsR.drop+psCountsR.postSanction+(psCountsR.withdraw||0))>0&&(
        <div style={{marginBottom:22}}>
          <div style={{fontSize:14,fontWeight:800,color:C.text,marginBottom:10}}>Project Status Overview</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))",gap:12}}>
            {[
              {key:"running",color:psColorsR.running||"#2196F3",label:psLabelsR.running||"Running",desc:"Ongoing projects"},
              {key:"completed",color:psColorsR.completed||"#16A34A",label:psLabelsR.completed||"Completed",desc:"Fully disbursed"},
              {key:"drop",color:psColorsR.drop||"#EF4444",label:psLabelsR.drop||"Drop",desc:"Dropped files"},
              {key:"postSanction",color:psColorsR.postSanction||"#7C3AED",label:psLabelsR.postSanction||"Post Sanction",desc:"Post sanction stage"},
              {key:"withdraw",color:psColorsR.withdraw||"#64748B",label:psLabelsR.withdraw||"Withdraw",desc:"Withdrawn projects"},
            ].map(sm=>(
              <div key={sm.key} style={{background:"#fff",borderRadius:12,padding:"16px 18px",boxShadow:"0 2px 10px rgba(21,87,160,0.07)",borderLeft:"4px solid "+sm.color}}>
                <div style={{fontSize:30,fontWeight:900,color:sm.color,lineHeight:1}}>{psCountsR[sm.key]||0}</div>
                <div style={{fontWeight:700,color:C.text,fontSize:13,marginTop:2}}>{sm.label}</div>
                <div style={{fontSize:11,color:C.muted,marginTop:1}}>{sm.desc}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sec4 — CA Team Cards */}
      {s4.visible!==false&&(
        <div style={{marginBottom:22}}>
          {s4.title&&<div style={{fontSize:16,fontWeight:800,color:C.text,marginBottom:12}}>{fmsL(s4.title)}</div>}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))",gap:12}}>
            {caStats.map(ca=>{
              const isGrad=s4.cardStyle==="gradient"||!s4.cardStyle;
              const isFlat=s4.cardStyle==="flat";
              const color=ca.color;
              const hexToRgb=(h)=>{const r=parseInt(h.slice(1,3),16),g=parseInt(h.slice(3,5),16),b=parseInt(h.slice(5,7),16);return r+","+g+","+b;};
              const rgbStr=hexToRgb(color.length===7?color:"#6366F1");
              return(
                <div key={ca.tl} style={{background:"#fff",borderRadius:14,overflow:"hidden",boxShadow:"0 2px 12px rgba(21,87,160,0.08)",border:"1px solid "+C.border}}>
                  <div style={{padding:"14px 16px",background:isGrad?"linear-gradient(135deg,"+color+","+color+"CC)":isFlat?"rgba("+rgbStr+",0.1)":"#fff",borderBottom:"1px solid rgba("+rgbStr+",0.15)"}}>
                    <div style={{fontWeight:800,fontSize:14,color:isGrad||isFlat?"#fff":color}}>{ca.tl.replace("CA ","")}</div>
                    {s4.showProjectCount&&<div style={{fontSize:11,color:isGrad?"rgba(255,255,255,0.75)":"rgba("+rgbStr+",0.8)",marginTop:2}}>{ca.proj.length} project{ca.proj.length!==1?"s":""}</div>}
                  </div>
                  <div style={{padding:"12px 16px",display:"flex",gap:10,justifyContent:"space-between",alignItems:"center"}}>
                    {s4.showFms1Avg&&<div style={{textAlign:"center"}}><div style={{fontSize:18,fontWeight:900,color:color}}>{ca.avgF1}%</div><div style={{fontSize:10,color:C.muted,fontWeight:600}}>{fmsL("FMS1")}</div></div>}
                    {s4.showFms2Avg&&<div style={{textAlign:"center"}}><div style={{fontSize:18,fontWeight:900,color:color}}>{ca.avgF2}%</div><div style={{fontSize:10,color:C.muted,fontWeight:600}}>{fmsL("FMS2")}</div></div>}
                    {s4.showOverall&&<div style={{textAlign:"center"}}>
                      <svg width="52" height="52" viewBox="0 0 52 52"><circle cx="26" cy="26" r="20" fill="none" stroke="#EDF0F7" strokeWidth="5"/><circle cx="26" cy="26" r="20" fill="none" stroke={color} strokeWidth="5" strokeDasharray={2*Math.PI*20} strokeDashoffset={2*Math.PI*20*(1-ca.overall/100)} strokeLinecap="round" transform="rotate(-90 26 26)"/><text x="26" y="30" textAnchor="middle" fontSize="11" fontWeight="800" fill={color}>{ca.overall}%</text></svg>
                    </div>}
                    {ca.ovd>0&&<div style={{fontSize:10,color:"#B91C1C",fontWeight:700,background:"#FEE2E2",padding:"2px 7px",borderRadius:8}}>⚠{ca.ovd}</div>}
                  </div>
                  {/* Project Status breakdown per CA */}
                  {(()=>{
                    const psCfgLive=psCfg||getProjectStatusCfg();
                    if(psCfgLive.showInReports===false) return null;
                    const psLabels=psCfgLive.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
                    const psColors=psCfgLive.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
                    const psMeta=[
                      {key:"running",color:psColors.running||"#2196F3",label:psLabels.running||"Running"},
                      {key:"completed",color:psColors.completed||"#16A34A",label:psLabels.completed||"Completed"},
                      {key:"drop",color:psColors.drop||"#EF4444",label:psLabels.drop||"Drop"},
                      {key:"postSanction",color:psColors.postSanction||"#7C3AED",label:psLabels.postSanction||"Post Sanction"},
                      {key:"withdraw",color:psColors.withdraw||"#64748B",label:psLabels.withdraw||"Withdraw"},
                    ];
                    const counts={};
                    const _sc=statusCountsSheetAware(ca.proj,psCfgLive,ca.tl);
                    psMeta.forEach(sm=>{counts[sm.key]=_sc[sm.key]||0;});
                    const hasAny=Object.values(counts).some(v=>v>0);
                    if(!hasAny) return null;
                    const total=ca.proj.length||1;
                    return(
                      <div style={{padding:"10px 16px 14px",borderTop:"1px solid "+C.border,background:"#FAFBFF"}}>
                        <div style={{fontSize:9,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>Project Status</div>
                        {/* Mini bar */}
                        <div style={{height:6,borderRadius:4,overflow:"hidden",display:"flex",marginBottom:8}}>
                          {psMeta.map(sm=>counts[sm.key]>0&&(
                            <div key={sm.key} style={{width:(counts[sm.key]/total*100)+"%",background:sm.color,transition:"width 0.4s"}} title={sm.label+": "+counts[sm.key]}/>
                          ))}
                          {(()=>{const unset=ca.proj.filter(c=>getProjStatusArr(psCfgLive,c.id).length===0).length;return unset>0&&<div style={{flex:1,background:"#E5E7EB"}} title={"Not set: "+unset}/>;})()}
                        </div>
                        {/* Count badges */}
                        <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                          {psMeta.map(sm=>counts[sm.key]>0&&(
                            <div key={sm.key} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"3px 9px",borderRadius:20,fontSize:10,fontWeight:700,background:sm.color+"15",color:sm.color,border:"1px solid "+sm.color+"33"}}>
                              <span style={{width:5,height:5,borderRadius:"50%",background:sm.color,display:"inline-block",flexShrink:0}}/>
                              {counts[sm.key]} {sm.label}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sec1 — Progress Summary Table */}
      {s1.visible!==false&&(
        <Card style={{marginBottom:22}}>
          <div style={{padding:"14px 20px",borderBottom:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10}}>
            <div>
              <div style={{fontWeight:800,fontSize:15,color:C.text}}>{s1.title||"All Projects — Progress Summary"}</div>
              <div style={{fontSize:12,color:C.muted,marginTop:2}}>{filteredCases.length} projects</div>
            </div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
              {["all","fms1","fms2","completed"].map(f=>(
                <button key={f} onClick={()=>setLocalFilter(f)} style={{padding:"4px 10px",borderRadius:6,border:"1.5px solid "+(activeFilter===f?C.primary:C.border),background:activeFilter===f?"#EFF6FF":"#fff",color:activeFilter===f?C.primary:C.muted,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s"}}>
                  {f==="all"?"All":f==="fms1"?fmsL("FMS1 Active"):f==="fms2"?fmsL("FMS2 Active"):"Completed"}
                </button>
              ))}
              {(()=>{const psCfgF=psCfg||getProjectStatusCfg();const psL=psCfgF.labels||DEFAULT_PROJECT_STATUS_CFG.labels;const psC=psCfgF.colors||DEFAULT_PROJECT_STATUS_CFG.colors;return[{v:"running",l:psL.running||"Running",c:psC.running||"#2196F3"},{v:"drop",l:psL.drop||"Drop",c:psC.drop||"#EF4444"},{v:"postSanction",l:psL.postSanction||"Post Sanction",c:psC.postSanction||"#7C3AED"},{v:"withdraw",l:psL.withdraw||"Withdraw",c:psC.withdraw||"#64748B"}].map(f=>{const cnt=cases.filter(c=>getProjStatus(psCfgF,c.id)===f.v).length;if(!cnt)return null;return(<button key={f.v} onClick={()=>setLocalFilter(f.v)} style={{padding:"4px 10px",borderRadius:6,border:"1.5px solid "+(activeFilter===f.v?f.c:f.c+"55"),background:activeFilter===f.v?f.c:f.c+"12",color:activeFilter===f.v?"#fff":f.c,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"inline-flex",alignItems:"center",gap:4}}><span style={{width:5,height:5,borderRadius:"50%",background:activeFilter===f.v?"#fff":f.c,display:"inline-block"}}/>{f.l}({cnt})</button>);});})()}
            </div>
          </div>
          <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse",minWidth:700}}>
              <thead><tr>
                {showCols.projectId!==false&&<Th>{colLabels.projectId||"Project ID"}</Th>}
                {showCols.clientName!==false&&<Th>{colLabels.clientName||"Client Name"}</Th>}
                {showCols.proposalType!==false&&<Th>{colLabels.proposalType||"Proposal Type"}</Th>}
                {showCols.teamLeader!==false&&<Th>{colLabels.teamLeader||"Team Leader"}</Th>}
                {showCols.banks!==false&&<Th>{colLabels.banks||"Banks"}</Th>}
                {showCols.fms1pct!==false&&<Th>{colLabels.fms1pct||"FMS1 %"}</Th>}
                {showCols.fms2pct!==false&&<Th>{colLabels.fms2pct||"FMS2 %"}</Th>}
                {SHOW_OVERDUE&&showCols.overdue!==false&&<Th>{colLabels.overdue||"Overdue"}</Th>}
                {showCols.stage!==false&&<Th>{colLabels.stage||"Stage"}</Th>}
                {(psCfg||getProjectStatusCfg()).showInReports!==false&&<Th>Status</Th>}
              </tr></thead>
              <tbody>
                {filteredCases.map(c=>{
                  const p1=calcPct(c.fms1,fms1Steps);
                  const banks=(c.form2Data&&c.form2Data.banks)||[];
                  const p2=c.form2Submitted?calcBankFms2Pct(c.bankFms2,banks,fms2Steps):0;
                  const ovd=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length+(c.form2Submitted?banks.reduce((s,_,bi)=>s+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0);
                  return(<tr key={c.id} style={{cursor:"pointer"}} onClick={()=>onNavigate&&onNavigate("detail",c.id)}>
                    {showCols.projectId!==false&&<Td><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</span></Td>}
                    {showCols.clientName!==false&&<Td style={{fontWeight:600}}>{c.clientName}</Td>}
                    {showCols.proposalType!==false&&<Td style={{color:C.muted,fontSize:12}}>{c.proposalType}</Td>}
                    {showCols.teamLeader!==false&&<Td style={{fontSize:12}}>{c.teamLeader}</Td>}
                    {showCols.banks!==false&&<Td style={{fontSize:11,color:C.muted}}>{banks.length>0?banks.length+" bank"+(banks.length>1?"s":""):"—"}</Td>}
                    {showCols.fms1pct!==false&&<Td><div style={{display:"flex",alignItems:"center",gap:6}}><div style={{width:60}}><Bar val={p1} color={s2.color||C.warning}/></div><span style={{fontSize:12,fontWeight:700,color:s2.color||C.warning}}>{p1}%</span></div></Td>}
                    {showCols.fms2pct!==false&&<Td>{c.form2Submitted?<div style={{display:"flex",alignItems:"center",gap:6}}><div style={{width:60}}><Bar val={p2} color={s3.color||C.accent}/></div><span style={{fontSize:12,fontWeight:700,color:s3.color||C.accent}}>{p2}%</span></div>:<span style={{fontSize:11,color:C.muted,fontStyle:"italic"}}>Not started</span>}</Td>}
                    {SHOW_OVERDUE&&showCols.overdue!==false&&<Td>{ovd>0?<span style={{display:"inline-flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:12,fontSize:11,fontWeight:700,background:"#FEE2E2",color:"#B91C1C"}}><Ic n="alert" s={10} c="#B91C1C"/> {ovd}</span>:<span style={{color:"#22C55E",fontWeight:700,fontSize:12}}>✓</span>}</Td>}
                    {showCols.stage!==false&&<Td><Badge status={c.form2Submitted?"In Progress":"Pending"}/></Td>}
                    {(psCfg||getProjectStatusCfg()).showInReports!==false&&<Td>
                      <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                        {getProjStatusArr(psCfg||getProjectStatusCfg(),c.id).map(st=>(
                          <ProjectStatusBadge key={st} status={st} cfg={psCfg||getProjectStatusCfg()} small/>
                        ))}
                      </div>
                    </Td>}
                  </tr>);
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Sec2+Sec3 — Step bars */}
      {(s2.visible!==false||s3.visible!==false)&&(
        <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:20,marginBottom:22}}>
          {s2.visible!==false&&(()=>{
            const visIds=s2.visibleSteps||fms1Steps.map(s=>s.id);
            const shownSteps=fms1Steps.filter(s=>visIds.includes(s.id));
            const sLabels=s2.stepLabels||{};
            return(
            <Card>
              <CardHead title={s2.title||"FMS1 — Step-wise Completion"}/>
              <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:10}}>
                {shownSteps.map(step=>{
                  const total=cases.filter(c=>!(c.fms1[step.id]&&c.fms1[step.id].status==="N/A")).length;
                  const done=cases.filter(c=>c.fms1[step.id]&&c.fms1[step.id].status==="Completed").length;
                  const pct=total?Math.round((done/total)*100):0;
                  const color=s2.color||C.warning;
                  const label=sLabels[step.id]||step.name;
                  return(<div key={step.id}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:C.text}}>{s2.showStepIds!==false&&<strong>S{step.id} — </strong>}<span style={{color:C.muted}}>{label.length>40?label.slice(0,40)+"...":label}</span></span><span style={{fontSize:12,fontWeight:800,color,marginLeft:8}}>{done}/{total}</span></div><Bar val={pct} color={color}/></div>);
                })}
              </div>
            </Card>
            );
          })()}
          {s3.visible!==false&&(()=>{
            const visIds=s3.visibleSteps||fms2Steps.map(s=>s.id);
            const shownSteps=fms2Steps.filter(s=>visIds.includes(s.id));
            const sLabels=s3.stepLabels||{};
            return(
            <Card>
              <CardHead title={s3.title||"FMS2 — Bank-wise Step Completion"}/>
              <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:10}}>
                {shownSteps.map(step=>{
                  const fms2cases=cases.filter(c=>c.form2Submitted);
                  const totalBS=fms2cases.reduce((s,c)=>{const banks=(c.form2Data&&c.form2Data.banks)||[];return s+banks.filter((_,bi)=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};return (bd[step.id]&&bd[step.id].status)!=="N/A";}).length;},0);
                  const done=fms2cases.reduce((s,c)=>{const banks=(c.form2Data&&c.form2Data.banks)||[];return s+banks.filter((_,bi)=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};return (bd[step.id]&&bd[step.id].status)==="Completed";}).length;},0);
                  const pct=totalBS?Math.round((done/totalBS)*100):0;
                  const color=s3.color||C.accent;
                  const label=sLabels[step.id]||step.name;
                  return(<div key={step.id}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:C.text}}>{s3.showStepIds!==false&&<strong>S{step.id} — </strong>}<span style={{color:C.muted}}>{label.length>40?label.slice(0,40)+"...":label}</span></span><span style={{fontSize:12,fontWeight:800,color,marginLeft:8}}>{done}/{totalBS}</span></div><Bar val={pct} color={color}/></div>);
                })}
              </div>
            </Card>
            );
          })()}
        </div>
      )}

      {/* Sec6 — Bank-wise Step Dashboard */}
      {s6.visible!==false&&(
        <div style={{marginBottom:22}}>
          <div style={{fontSize:22,fontWeight:900,color:C.text,marginBottom:4}}>{s6.title||"All Projects — Bank-wise Step Dashboard"}</div>
          <div style={{fontSize:13,color:C.muted,marginBottom:20}}>{fmsL(s6.subtitle||"CA-wise project tracking — per-bank FMS2 step completion")}</div>
          <AllProjectsDashboard cases={cases} onNavigate={onNavigate||(() =>{})} fms1Steps={fms1Steps} fms2Steps={fms2Steps} sec6cfg={s6} projectStatusCfg={psCfg||getProjectStatusCfg()}/>
        </div>
      )}

      {/* Sec7 — Extra FMS groups step bars */}
      {s7.visible!==false&&extraFms.length>0&&(
        <div style={{marginBottom:8}}>
          {extraFms.map(fms=>{
            const fmsCfg=(s7.fmsConfig||{})[fms.id]||{};
            if(fmsCfg.visible===false) return null;
            const color=fmsCfg.color||fms.color||"#8B5CF6";
            const title=fmsCfg.title||fms.name+" — Step Completion";
            const visIds=fmsCfg.visibleSteps||fms.steps.map(s=>s.id);
            const sLabels=fmsCfg.stepLabels||{};
            const showIds=fmsCfg.showStepIds!==false;
            const shownSteps=fms.steps.filter(s=>visIds.includes(s.id));
            if(!shownSteps.length) return null;
            return(
              <Card key={fms.id} style={{marginBottom:16}}>
                <CardHead title={title} sub={shownSteps.length+" steps visible"}/>
                <div style={{padding:"16px 20px",display:"flex",flexDirection:"column",gap:10}}>
                  {shownSteps.map(step=>{
                    const total=cases.filter(c=>((c.extraFmsData&&c.extraFmsData[fms.id]&&c.extraFmsData[fms.id][step.id])||{}).status!=="N/A").length;
                    // Extra FMS steps stored in c.extraFmsData[fms.id][step.id]
                    const done=cases.filter(c=>{
                      const d=(c.extraFmsData&&c.extraFmsData[fms.id]&&c.extraFmsData[fms.id][step.id])||{};
                      return d.status==="Completed";
                    }).length;
                    const pct=total?Math.round((done/total)*100):0;
                    const label=sLabels[step.id]||step.name;
                    return(<div key={step.id}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:C.text}}>{showIds&&<strong>S{step.id} — </strong>}<span style={{color:C.muted}}>{label.length>40?label.slice(0,40)+"...":label}</span></span><span style={{fontSize:12,fontWeight:800,color,marginLeft:8}}>{done}/{total}</span></div><Bar val={pct} color={color}/></div>);
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}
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


// -- USER INBOX ------------------------------------------------
function UserInbox({messages,currentUser,onMarkRead,onMarkAllRead,onDeleteMsg,onBack,cases,onNavigate}){
  const myMsgs=(messages||[]).filter(m=>m.toId===currentUser.id).sort((a,b)=>b.id.localeCompare(a.id));
  const unread=myMsgs.filter(m=>!m.read).length;
  return(
    <div>
      <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:24}}>
        <button style={btn("ghost")} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>
        <div style={{flex:1}}>
          <div style={{fontSize:22,fontWeight:900,color:C.text}}>My Messages</div>
          <div style={{fontSize:13,color:C.muted,marginTop:2}}>{myMsgs.length} message{myMsgs.length!==1?"s":""}{unread>0?<span style={{marginLeft:8,fontWeight:700,color:"#B91C1C"}}>— {unread} unread</span>:""}</div>
        </div>
        {unread>0&&<button style={{...btn("outline"),fontSize:12,padding:"7px 14px"}} onClick={()=>onMarkAllRead(currentUser.id)}>Mark All Read</button>}
      </div>
      {myMsgs.length===0?(
        <div style={{textAlign:"center",padding:"60px 20px",background:"#fff",borderRadius:14,border:"1px solid "+C.border}}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="1.5" style={{margin:"0 auto 16px",display:"block"}}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <div style={{fontSize:14,fontWeight:700,color:C.muted}}>No messages yet</div>
        </div>
      ):(
        <div style={{display:"flex",flexDirection:"column",gap:10}}>
          {myMsgs.map(msg=>(
            <div key={msg.id} style={{background:"#fff",borderRadius:12,border:"1.5px solid "+(msg.read?C.border:"#BFDBFE"),boxShadow:msg.read?"none":"0 2px 12px rgba(33,150,243,0.08)",overflow:"hidden",transition:"all 0.2s"}}>
              <div style={{padding:"14px 18px",display:"flex",gap:12,alignItems:"flex-start"}}>
                {/* Unread dot */}
                <div style={{width:8,height:8,borderRadius:"50%",background:msg.read?"#E5E7EB":"#2196F3",flexShrink:0,marginTop:6}}/>
                <div style={{flex:1}}>
                  {/* Header */}
                  <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap"}}>
                    <span style={{fontSize:11,fontWeight:700,color:"#1E40AF",background:"#EFF6FF",padding:"2px 8px",borderRadius:20,border:"1px solid #BFDBFE"}}>
                      From: {msg.fromName}
                    </span>
                    {msg.projectId&&<span style={{fontSize:11,fontWeight:600,color:C.primary,background:"#F8FAFC",padding:"2px 8px",borderRadius:20,border:"1px solid "+C.border,cursor:"pointer",textDecoration:"underline"}}
                      onClick={()=>{onMarkRead(msg.id);onNavigate("detail",msg.projectId);}}>
                      ?? {msg.projectId}
                    </span>}
                    {msg.fmsLabel&&<span style={{fontSize:10,fontWeight:700,color:"#92650A",background:"#FFF8E7",padding:"2px 7px",borderRadius:20,border:"1px solid #FCD34D"}}>{msg.fmsLabel}</span>}
                    {msg.stepId&&<span style={{fontSize:10,fontWeight:700,color:"#166534",background:"#F0FDF4",padding:"2px 7px",borderRadius:20,border:"1px solid #86EFAC"}}>Step {msg.stepId}</span>}
                    <span style={{fontSize:10,color:C.muted,marginLeft:"auto"}}>{msg.createdAt}</span>
                  </div>
                  {/* Step name if available */}
                  {msg.stepName&&<div style={{fontSize:11,color:C.muted,marginBottom:6,fontStyle:"italic"}}>"{msg.stepName}"</div>}
                  {/* Message body */}
                  <div style={{fontSize:13,color:C.text,lineHeight:1.6,background:msg.read?"#F8FAFC":"#EFF6FF",padding:"10px 14px",borderRadius:8,border:"1px solid "+(msg.read?C.border:"#BFDBFE")}}>
                    {msg.text}
                  </div>
                </div>
                {/* Actions */}
                <div style={{display:"flex",flexDirection:"column",gap:4,flexShrink:0}}>
                  {!msg.read&&<button style={{...btn("outline"),padding:"4px 8px",fontSize:10,borderColor:"#2196F3",color:"#1E40AF"}} onClick={()=>onMarkRead(msg.id)}>Read ?</button>}
                  {msg.projectId&&<button style={{...btn("primary"),padding:"4px 8px",fontSize:10}} onClick={()=>{onMarkRead(msg.id);onNavigate("detail",msg.projectId);}}>Open →</button>}
                  <button style={{...btn("danger"),padding:"4px 8px",fontSize:10}} onClick={()=>onDeleteMsg(msg.id)}><Ic n="trash" s={10} c="#B91C1C"/></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


// -- SETTINGS PANEL --------------------------------------------
function SettingsPanel({fms1Steps,fms2Steps,extraFms,onUpdateFms1,onUpdateFms2,onUpdateExtraFms,onRenameFms,onToggleRange,onToggleBankBar,onBack}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const [activeTab,setActiveTab]=useState("fms1");
  const [saved,setSaved]=useState(false);
  const [nextId,setNextId]=useState(200);
  const [idErrors,setIdErrors]=useState({});
  const [expandedSteps,setExpandedSteps]=useState({});
  const [showNewFms,setShowNewFms]=useState(false);
  const [newFmsName,setNewFmsName]=useState("");
  const [newFmsColor,setNewFmsColor]=useState("#8B5CF6");
  // FMS1/FMS2 rename — local draft, blur/Enter par save (har keystroke par Firestore write nahi)
  const [nameDraft,setNameDraft]=useState({});

  // Compute dynamic step range label for any steps array
  const getStepRange=(stepsArr)=>{
    if(!stepsArr||stepsArr.length===0) return "No Steps";
    const ids=stepsArr.map(s=>s.id).sort((a,b)=>a-b);
    const min=ids[0],max=ids[ids.length-1];
    return min===max?"Step "+min:"Steps "+min+"-"+max;
  };

  // Origin lists — step ka asli ghar (kaam karne ka tarika isi se tay hota hai)
  const ORIGINS={
    fms1:{key:"fms1",arr:fms1Steps||[],upd:onUpdateFms1,mode:"Project-level"},
    fms2:{key:"fms2",arr:fms2Steps||[],upd:onUpdateFms2,mode:"Bank-wise"},
  };
  // Is tab (group) me dikhne wali rows: tab ke apne steps + doosre FMS se move kiye gaye steps
  const rowsFor=(tabKey,ownArr,ownUpd)=>{
    const rows=[];
    const pushOrigin=(o)=>{
      const vis=o.arr.filter(s=>stepGroup(s,o.key)===tabKey);
      vis.forEach((s,i)=>rows.push({step:s,origin:o.key,arr:o.arr,upd:o.upd,mode:o.mode,pos:i,cnt:vis.length,foreign:o.key!==tabKey}));
    };
    if(tabKey==="fms1"){pushOrigin(ORIGINS.fms1);pushOrigin(ORIGINS.fms2);}
    else if(tabKey==="fms2"){pushOrigin(ORIGINS.fms2);pushOrigin(ORIGINS.fms1);}
    else{
      (ownArr||[]).forEach((s,i,a)=>rows.push({step:s,origin:"extra",arr:a,upd:ownUpd,mode:"",pos:i,cnt:a.length,foreign:false}));
      pushOrigin(ORIGINS.fms1);pushOrigin(ORIGINS.fms2);
    }
    return rows;
  };

  // Build tab list dynamically: FMS1, FMS2, + extra FMS groups
  const _tabBase=[
    {key:"fms1",label:FN("fms1"),color:"#F59E0B",ownSteps:fms1Steps,onUpd:onUpdateFms1,isBuiltin:true},
    {key:"fms2",label:FN("fms2"),color:"#2196F3",ownSteps:fms2Steps,onUpd:onUpdateFms2,isBuiltin:true},
    ...(extraFms||[]).map(fms=>({
      key:"extra_"+fms.id,
      label:fms.name,
      color:fms.color||"#8B5CF6",
      ownSteps:fms.steps||[],
      isExtra:true,
      fmsId:fms.id,
      onUpd:(fn)=>onUpdateExtraFms&&onUpdateExtraFms(prev=>prev.map(f=>f.id===fms.id?{...f,steps:fn(f.steps||[])}:f)),
    })),
  ];
  const allTabs=_tabBase.map(t=>{const rows=rowsFor(t.key,t.ownSteps,t.onUpd);return {...t,rows,steps:rows.map(r=>r.step)};});
  const moveTargets=allTabs.map(t=>({key:t.key,label:t.label}));

  const activeTabObj=allTabs.find(t=>t.key===activeTab)||allTabs[0];
  const rows=activeTabObj?.rows||[];
  const steps=activeTabObj?.steps||[];
  const onUpdate=activeTabObj?.onUpd||(()=>{});
  const accentColor=activeTabObj?.color||"#6366F1";
  const accentLight=accentColor+"18";
  const accentBorder=accentColor+"55";
  const accentText=accentColor;

  const toggleExpand=(k)=>setExpandedSteps(p=>({...p,[k]:!p[k]}));
  const handleSave=()=>{setSaved(true);setTimeout(()=>setSaved(false),2000);};

  // -- Step ID edit (duplicate check step ki apni origin list me)
  const editStepId=(row,newIdStr)=>{
    const oldId=row.step.id;const ek=row.origin+":"+oldId;
    const newId=parseInt(newIdStr,10);
    if(isNaN(newId)||newId<=0){setIdErrors(p=>({...p,[ek]:"Positive number only"}));return;}
    if(row.arr.some(s=>s.id!==oldId&&s.id===newId)){setIdErrors(p=>({...p,[ek]:"No."+newId+" already used"}));return;}
    setIdErrors(p=>({...p,[ek]:""}));
    const o=row.origin;
    // apni list: same-list links update (cross link wale nahi — wo doosri list ke step ko point karte hain)
    row.upd(prev=>prev.map(s=>{const u={...s};if(s.id===oldId)u.id=newId;if(s.nextLink===oldId&&(o==="extra"||linkTarget(s,o).fms===o))u.nextLink=newId;return u;}));
    // doosri list ke jo steps is step se cross-linked hain
    if(o==="fms1"||o==="fms2"){
      const other=o==="fms1"?ORIGINS.fms2:ORIGINS.fms1;
      if(other.arr.some(s=>s.nextLinkFms===o&&s.nextLink===oldId)) other.upd(prev=>prev.map(s=>s.nextLinkFms===o&&s.nextLink===oldId?{...s,nextLink:newId}:s));
    }
  };
  const editStepName=(row,name)=>row.upd(prev=>prev.map(s=>s.id===row.step.id?{...s,name}:s));
  // value: "" (no link) | "12" (same list) | "fms2:9" (cross-FMS link)
  const editNextLink=(row,val)=>{
    let linkId=null,linkFms=null;
    if(val!==""){if(String(val).includes(":")){const [f,i]=String(val).split(":");linkFms=f;linkId=parseInt(i,10);}else linkId=parseInt(val,10);}
    row.upd(prev=>prev.map(s=>{
      if(s.id!==row.step.id) return s;
      const {nextLinkFms,...rest}=s;
      return (linkFms&&linkFms!==row.origin)?{...rest,nextLink:linkId,nextLinkFms:linkFms}:{...rest,nextLink:linkId};
    }));
  };

  // -- "Sabhi banks me ek saath" (bank-wise steps) — ek bank ka status sab banks me
  const toggleAllBanks=(row,on)=>row.upd(prev=>prev.map(s=>{
    if(s.id!==row.step.id) return s;
    const {allBanks,...rest}=s;
    return on?{...rest,allBanks:true}:rest;
  }));
  // -- Step ko doosre FMS me MOVE karo — sirf "group" badalta hai, origin list/data/sheet-sync same
  const moveToFms=(row,target)=>{
    if(row.origin==="extra") return;
    row.upd(prev=>prev.map(s=>{
      if(s.id!==row.step.id) return s;
      const {group,...rest}=s;
      return target===row.origin?rest:{...rest,group:target};
    }));
  };

  const addStep=()=>{
    const id=nextId;setNextId(p=>p+1);
    const label=activeTabObj?.label+" Step "+(steps.length+1);
    onUpdate(prev=>{
      const arr=[...prev,{id,name:label,subSteps:[],nextLink:null}];
      if(arr.length>=2){const pl=arr[arr.length-2];if(pl.nextLink==null)arr[arr.length-2]={...pl,nextLink:id};}
      return arr;
    });
  };
  const deleteStep=(row)=>{
    const stepId=row.step.id;const o=row.origin;
    const unlink=(s)=>{const {nextLinkFms,...rest}=s;return {...rest,nextLink:null};};
    row.upd(prev=>prev.filter(s=>s.id!==stepId).map(s=>s.nextLink===stepId&&(o==="extra"||linkTarget(s,o).fms===o)?unlink(s):s));
    if(o==="fms1"||o==="fms2"){
      const other=o==="fms1"?ORIGINS.fms2:ORIGINS.fms1;
      if(other.arr.some(s=>s.nextLinkFms===o&&s.nextLink===stepId)) other.upd(prev=>prev.map(s=>s.nextLinkFms===o&&s.nextLink===stepId?unlink(s):s));
    }
  };
  // Up/Down — isi tab me dikh rahe same-origin steps ke beech swap (hidden/moved steps skip)
  const moveStep=(row,dir)=>row.upd(prev=>{
    const g=activeTabObj.key;
    const visIdx=prev.map((s,i)=>({s,i})).filter(x=>row.origin==="extra"||stepGroup(x.s,row.origin)===g).map(x=>x.i);
    const at=visIdx.findIndex(i=>prev[i].id===row.step.id);
    const to=dir==="up"?at-1:at+1;
    if(at<0||to<0||to>=visIdx.length) return prev;
    const arr=[...prev];const a=visIdx[at],b=visIdx[to];[arr[a],arr[b]]=[arr[b],arr[a]];return arr;
  });
  const addSubStep=(row)=>{const subId="sub_"+Date.now();row.upd(prev=>prev.map(s=>s.id===row.step.id?{...s,subSteps:[...(s.subSteps||[]),{id:subId,name:"New Sub-step"}]}:s));};
  const editSubStep=(row,subId,name)=>row.upd(prev=>prev.map(s=>s.id===row.step.id?{...s,subSteps:(s.subSteps||[]).map(ss=>ss.id===subId?{...ss,name}:ss)}:s));
  const deleteSubStep=(row,subId)=>row.upd(prev=>prev.map(s=>s.id===row.step.id?{...s,subSteps:(s.subSteps||[]).filter(ss=>ss.id!==subId)}:s));
  const moveSubStep=(row,subId,dir)=>row.upd(prev=>prev.map(s=>{
    if(s.id!==row.step.id) return s;
    const arr=[...(s.subSteps||[])];const idx=arr.findIndex(ss=>ss.id===subId);
    if(dir==="up"&&idx===0||dir==="down"&&idx===arr.length-1) return s;
    const swap=dir==="up"?idx-1:idx+1;[arr[idx],arr[swap]]=[arr[swap],arr[idx]];return {...s,subSteps:arr};
  }));

  // FMS1/FMS2 naam save — poore portal me (project tabs, dashboards, reports...) reflect hota hai
  const commitName=(key)=>{
    const v=(nameDraft[key]??"").trim();
    setNameDraft(p=>{const n={...p};delete n[key];return n;});
    if(nameDraft[key]===undefined) return;
    const finalName=v||(key==="fms1"?"FMS1":"FMS2");
    if(finalName===FN(key)) return;
    onRenameFms&&onRenameFms(key,finalName);
  };

  // -- Create new extra FMS
  const createExtraFms=()=>{
    if(!newFmsName.trim()) return;
    const id="fms_"+Date.now();
    const startId=nextId;
    setNextId(p=>p+1);
    onUpdateExtraFms&&onUpdateExtraFms(prev=>[...prev,{id,name:newFmsName.trim(),color:newFmsColor,steps:[{id:startId,name:newFmsName.trim()+" Step 1",subSteps:[],nextLink:null}]}]);
    setActiveTab("extra_"+id);
    setNewFmsName("");setShowNewFms(false);
  };
  const deleteExtraFms=(fmsId)=>{
    const gk="extra_"+fmsId;
    const ungroup=(prev)=>prev.some(s=>s.group===gk)?prev.map(s=>{if(s.group!==gk)return s;const {group,...rest}=s;return rest;}):prev;
    if((fms1Steps||[]).some(s=>s.group===gk)) onUpdateFms1&&onUpdateFms1(ungroup);
    if((fms2Steps||[]).some(s=>s.group===gk)) onUpdateFms2&&onUpdateFms2(ungroup);
    onUpdateExtraFms&&onUpdateExtraFms(prev=>prev.filter(f=>f.id!==fmsId));
    setActiveTab("fms1");
  };
  const renameExtraFms=(fmsId,name)=>onUpdateExtraFms&&onUpdateExtraFms(prev=>prev.map(f=>f.id===fmsId?{...f,name}:f));
  const recolorExtraFms=(fmsId,color)=>onUpdateExtraFms&&onUpdateExtraFms(prev=>prev.map(f=>f.id===fmsId?{...f,color}:f));

  const FMS_COLORS=["#8B5CF6","#6366F1","#F59E0B","#EC4899","#10B981","#EF4444","#0EA5E9","#F97316","#14B8A6","#64748B"];
  const numInp={width:56,padding:"7px 8px",border:"1.5px solid "+accentBorder,borderRadius:7,fontSize:13,fontWeight:700,color:accentText,background:accentLight,outline:"none",textAlign:"center",fontFamily:"inherit"};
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

      {/* -- FMS TABS -- */}
      <div style={{display:"flex",gap:6,marginBottom:16,flexWrap:"wrap",alignItems:"center"}}>
        {/* FMS1 + FMS2 + Extra FMS tabs */}
        <div style={{display:"flex",gap:4,background:"#F1F5F9",borderRadius:12,padding:4,flexWrap:"wrap"}}>
          {allTabs.map(t=>{
            const range=getStepRange(t.steps);
            const isAct=activeTab===t.key;
            return(
              <button key={t.key} onClick={()=>{setActiveTab(t.key);setIdErrors({});}}
                style={{padding:"7px 16px",borderRadius:9,border:"none",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit",transition:"all 0.2s",
                  background:isAct?"#fff":"transparent",
                  color:isAct?t.color:C.muted,
                  boxShadow:isAct?"0 2px 8px rgba(0,0,0,0.1)":"none"
                }}>
                <span style={{display:"block",lineHeight:1.2}}>{t.label}</span>
                {/* Dynamic step range — auto-computed */}
                <span style={{display:"block",fontSize:9,fontWeight:isAct?700:500,color:isAct?t.color:C.muted,opacity:0.8,marginTop:1}}>
                  {showRange()?range+" — ":""}{t.steps.length} step{t.steps.length!==1?"s":""}
                </span>
              </button>
            );
          })}
        </div>

        {/* -- Create new FMS button -- */}
        <button onClick={()=>setShowNewFms(p=>!p)}
          style={{...btn("outline"),padding:"6px 14px",fontSize:12,color:"#8B5CF6",borderColor:"#8B5CF6",borderStyle:"dashed",borderRadius:10}}>
          <Ic n="plus" s={12} c="#8B5CF6"/> New FMS
        </button>

        {/* Delete extra FMS button */}
        {activeTabObj?.isExtra&&(
          <button onClick={()=>deleteExtraFms(activeTabObj.fmsId)}
            style={{...btn("danger"),padding:"6px 12px",fontSize:12}}>
            <Ic n="trash" s={12} c="#B91C1C"/> Delete {activeTabObj.label}
          </button>
        )}
      </div>

      {/* -- Create New FMS Panel -- */}
      {showNewFms&&(
        <div style={{background:"#fff",border:"2px solid #8B5CF6",borderRadius:12,padding:"16px 20px",marginBottom:16,boxShadow:"0 4px 16px rgba(139,92,246,0.12)"}}>
          <div style={{fontWeight:800,fontSize:13,color:"#7C3AED",marginBottom:12,display:"flex",alignItems:"center",gap:7}}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8B5CF6" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            Create New FMS Group
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr auto auto",gap:10,alignItems:"start"}}>
            <div>
              <label style={lbl}>FMS Name</label>
              <input style={inp} value={newFmsName} onChange={e=>setNewFmsName(e.target.value)} placeholder="e.g. FMS3 — Processing — Post-Sanction"
                onKeyDown={e=>e.key==="Enter"&&createExtraFms()} autoFocus/>
            </div>
            <div>
              <label style={lbl}>Color</label>
              <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:2}}>
                {FMS_COLORS.map(c=>(
                  <div key={c} onClick={()=>setNewFmsColor(c)} style={{width:24,height:24,borderRadius:"50%",background:c,cursor:"pointer",border:newFmsColor===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box",transition:"all 0.15s"}}/>
                ))}
              </div>
            </div>
            <div style={{paddingTop:20,display:"flex",gap:6}}>
              <button style={{...btn("primary"),padding:"8px 16px",fontSize:12,background:"linear-gradient(135deg,#7C3AED,#8B5CF6)"}} onClick={createExtraFms}>
                <Ic n="plus" s={12} c="#fff"/> Create
              </button>
              <button style={{...btn("outline"),padding:"8px 12px",fontSize:12}} onClick={()=>setShowNewFms(false)}>Cancel</button>
            </div>
          </div>
          <div style={{fontSize:11,color:C.muted,marginTop:8}}>A new FMS group will appear as a tab. Add steps, link them, and use in Dashboard Builder.</div>
        </div>
      )}

      {/* -- "Steps 1-8" range label ON/OFF (poore portal me) -- */}
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12,padding:"8px 14px",background:"#F8FAFC",borderRadius:10,border:"1px solid "+C.border,flexWrap:"wrap"}}>
        <span style={{fontSize:12,fontWeight:700,color:C.text}}>Step range label dikhana hai?</span>
        <span style={{fontSize:11,color:C.muted}}>(jaise "{FN("fms1")} — Steps 1-8")</span>
        <button onClick={()=>onToggleRange&&onToggleRange(!showRange())}
          style={{marginLeft:"auto",display:"inline-flex",alignItems:"center",gap:8,padding:"5px 12px",borderRadius:20,border:"1.5px solid "+(showRange()?"#16A34A":"#CBD5E1"),background:showRange()?"#DCFCE7":"#fff",color:showRange()?"#166534":C.muted,fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>
          <span style={{width:28,height:16,borderRadius:10,background:showRange()?"#16A34A":"#CBD5E1",position:"relative",display:"inline-block",transition:"all .15s"}}>
            <span style={{position:"absolute",top:2,left:showRange()?14:2,width:12,height:12,borderRadius:"50%",background:"#fff",transition:"all .15s"}}/>
          </span>
          {showRange()?"ON — dikh raha hai":"OFF — chhupa hua"}
        </button>
      </div>

      {/* -- Move kiye gaye bank-wise steps: Bank list + bank header ON/OFF -- */}
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12,padding:"8px 14px",background:"#F8FAFC",borderRadius:10,border:"1px solid "+C.border,flexWrap:"wrap"}}>
        <span style={{fontSize:12,fontWeight:700,color:C.text}}>Bank list + bank header dikhana hai?</span>
        <span style={{fontSize:11,color:C.muted}}>(jab bank-wise steps {FN("fms2")} ke alawa kisi aur FMS me move kiye ho)</span>
        <button onClick={()=>onToggleBankBar&&onToggleBankBar(!hideBankBar())}
          style={{marginLeft:"auto",display:"inline-flex",alignItems:"center",gap:8,padding:"5px 12px",borderRadius:20,border:"1.5px solid "+(!hideBankBar()?"#16A34A":"#CBD5E1"),background:!hideBankBar()?"#DCFCE7":"#fff",color:!hideBankBar()?"#166534":C.muted,fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>
          <span style={{width:28,height:16,borderRadius:10,background:!hideBankBar()?"#16A34A":"#CBD5E1",position:"relative",display:"inline-block",transition:"all .15s"}}>
            <span style={{position:"absolute",top:2,left:!hideBankBar()?14:2,width:12,height:12,borderRadius:"50%",background:"#fff",transition:"all .15s"}}/>
          </span>
          {!hideBankBar()?"ON — dikh raha hai":"OFF — chhupa hua"}
        </button>
      </div>

      {/* -- FMS1 / FMS2 naam edit (rename) -- */}
      {activeTabObj?.isBuiltin&&(
        <div style={{display:"flex",gap:10,marginBottom:14,padding:"10px 14px",background:accentLight,borderRadius:10,border:"1px solid "+accentBorder,alignItems:"center",flexWrap:"wrap"}}>
          <span style={{fontSize:11,fontWeight:700,color:accentText,flexShrink:0}}>FMS Name</span>
          <input style={{flex:1,minWidth:160,padding:"6px 10px",border:"1px solid "+accentBorder,borderRadius:7,fontSize:13,fontWeight:700,color:accentText,background:"#fff",outline:"none",fontFamily:"inherit"}}
            value={nameDraft[activeTabObj.key]??activeTabObj.label}
            onChange={e=>{const v=e.target.value;const k=activeTabObj.key;setNameDraft(p=>({...p,[k]:v}));}}
            onBlur={()=>commitName(activeTabObj.key)}
            onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}
            placeholder={activeTabObj.key==="fms1"?"FMS1":"FMS2"}/>
          <span style={{fontSize:11,color:C.muted,flexShrink:0}}>Naya naam project tabs, dashboards, reports — sab jagah dikhega. Sheet sync / data same rehta hai.</span>
        </div>
      )}

      {/* -- Extra FMS name/color edit -- */}
      {activeTabObj?.isExtra&&(
        <div style={{display:"flex",gap:10,marginBottom:14,padding:"10px 14px",background:accentLight,borderRadius:10,border:"1px solid "+accentBorder,alignItems:"center"}}>
          <input style={{flex:1,padding:"6px 10px",border:"1px solid "+accentBorder,borderRadius:7,fontSize:13,fontWeight:700,color:accentText,background:"#fff",outline:"none",fontFamily:"inherit"}}
            value={activeTabObj.label} onChange={e=>renameExtraFms(activeTabObj.fmsId,e.target.value)} placeholder="FMS name..."/>
          <div style={{display:"flex",gap:4,flexShrink:0}}>
            {FMS_COLORS.map(c=>(
              <div key={c} onClick={()=>recolorExtraFms(activeTabObj.fmsId,c)} style={{width:20,height:20,borderRadius:"50%",background:c,cursor:"pointer",border:accentColor===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box",transition:"all 0.15s"}}/>
            ))}
          </div>
          <span style={{fontSize:11,color:accentText,fontWeight:600,flexShrink:0}}>{steps.length} step{steps.length!==1?"s":""}</span>
        </div>
      )}

      {/* -- Info banner -- */}
      <div style={{background:accentLight,border:"1px solid "+accentBorder,borderRadius:10,padding:"9px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:10,fontSize:12,color:accentText}}>
        <Ic n="info" s={14} c={accentColor}/>
        <span>
          <strong>{activeTabObj?.label}</strong> — {steps.length} step{steps.length!==1?"s":""}{rng(getStepRange(steps)," — ")} — Changes apply everywhere instantly
        </span>
      </div>

      {/* Column headers */}
      {!isMob&&<div style={{display:"grid",gridTemplateColumns:"64px 1fr 180px 120px 110px",gap:8,padding:"6px 16px",marginBottom:4}}>
        {["No.","Step Name","Next Step Link","Sub-steps","Actions"].map((h,i)=>(
          <div key={h} style={{fontSize:10,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",textAlign:i===0||i===3||i===4?"center":"left",display:i===2?"flex":"block",alignItems:"center",gap:4}}>
            {i===2&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/></svg>}
            {h}
          </div>
        ))}
      </div>
      }
      {/* Steps list */}
      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
        {steps.length===0&&(
          <div style={{textAlign:"center",padding:"32px 20px",background:"#F8FAFC",borderRadius:12,border:"2px dashed "+C.border}}>
            <div style={{fontSize:13,color:C.muted,marginBottom:12}}>No steps yet. Add your first step below.</div>
            <button onClick={addStep} style={{...btn("outline"),fontSize:12,color:accentColor,borderColor:accentColor}}>
              <Ic n="plus" s={12} c={accentColor}/> Add First Step
            </button>
          </div>
        )}
        {rows.map((row)=>{
          const step=row.step;
          const rk=row.origin+":"+step.id;
          const isExp=expandedSteps[rk];
          const subCount=(step.subSteps||[]).length;
          const idErr=idErrors[rk];
          const otherSteps=row.arr.filter(s=>s.id!==step.id);
          return(
            <div key={rk} style={{background:"#fff",borderRadius:12,border:"1.5px solid "+(isExp?accentColor:idErr?"#FCA5A5":C.border),overflow:"hidden",transition:"border-color 0.2s"}}>
              <div style={{display:"grid",gridTemplateColumns:isMob?"48px 1fr auto":"64px 1fr 180px 120px 110px",gap:8,padding:"10px 16px",alignItems:"center",background:isExp?accentLight:"#fff"}}>
                {/* Step Number */}
                <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:2}}>
                  <input type="number" style={{...numInp,borderColor:idErr?"#EF4444":accentBorder,background:idErr?"#FEF2F2":accentLight,color:idErr?"#B91C1C":accentText}}
                    value={step.id} min={1} onChange={e=>editStepId(row,e.target.value)} title="Step Number"/>
                  {idErr&&<div style={{fontSize:9,color:"#B91C1C",textAlign:"center",lineHeight:1.2}}>{idErr}</div>}
                </div>
                {/* Step Name */}
                <div style={{flex:1,display:"flex",flexDirection:"column",gap:4,minWidth:0}}>
                  <input style={nameInp} value={step.name} onChange={e=>editStepName(row,e.target.value)} placeholder="Step name..."/>
                  {row.origin!=="extra"&&(
                    <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                      <span style={{fontSize:10,color:C.muted,fontWeight:600}}>Move to</span>
                      <select value={activeTabObj.key} onChange={e=>moveToFms(row,e.target.value)}
                        style={{fontSize:11,padding:"2px 6px",border:"1px solid "+C.border,borderRadius:6,background:"#fff",color:C.text,fontFamily:"inherit",outline:"none",cursor:"pointer"}}>
                        {moveTargets.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}
                      </select>
                      <span title="Kaam karne ka tarika + sheet sync isi se chalta hai" style={{fontSize:9,fontWeight:700,padding:"2px 7px",borderRadius:10,background:row.origin==="fms2"?"#EFF6FF":"#FFF8E7",color:row.origin==="fms2"?"#1E40AF":"#92650A",border:"1px solid "+(row.origin==="fms2"?"#BFDBFE":"#FCD34D")}}>
                        {row.mode}{row.foreign?" · from "+FN(row.origin):""} · sheet {row.origin==="fms2"?"FMS2":"FMS1"}
                      </span>
                      {row.origin==="fms2"&&(
                        <label title="Kisi ek bank me status / date / remarks set karo to project ke SAARE banks me set ho (har bank ka sheet sync bhi)"
                          style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:10,fontWeight:700,color:step.allBanks?"#166534":C.muted,background:step.allBanks?"#DCFCE7":"#F8FAFC",border:"1px solid "+(step.allBanks?"#86EFAC":C.border),padding:"2px 8px",borderRadius:10,cursor:"pointer"}}>
                          <input type="checkbox" checked={!!step.allBanks} onChange={e=>toggleAllBanks(row,e.target.checked)} style={{width:12,height:12,margin:0,cursor:"pointer"}}/>
                          Sabhi banks me ek saath
                        </label>
                      )}
                    </div>
                  )}
                </div>
                {/* Next Link */}
                {!isMob&&<div style={{display:"flex",flexDirection:"column",gap:2}}>
                  {(()=>{
                    const lt=row.origin==="extra"?(step.nextLink!=null?{fms:"extra",id:step.nextLink}:null):linkTarget(step,row.origin);
                    const cross=lt&&row.origin!=="extra"&&lt.fms!==row.origin;
                    const curVal=step.nextLink==null?"":(cross?lt.fms+":"+step.nextLink:String(step.nextLink));
                    const crossO=row.origin==="fms1"?ORIGINS.fms2:row.origin==="fms2"?ORIGINS.fms1:null;
                    const optTxt=(s)=>"Step "+s.id+": "+s.name.slice(0,26)+(s.name.length>26?"...":"");
                    return(<>
                      <select style={{...sel,fontSize:12,padding:"6px 8px",borderColor:step.nextLink?accentColor:C.border,background:step.nextLink?accentLight:"#FAFBFF",color:step.nextLink?accentText:C.muted,fontWeight:step.nextLink?700:400}}
                        value={curVal} onChange={e=>editNextLink(row,e.target.value)}>
                        <option value="">— No link</option>
                        {crossO?(<>
                          <optgroup label={FN(row.origin)+" steps"}>{otherSteps.map(s=><option key={"o"+s.id} value={String(s.id)}>{optTxt(s)}</option>)}</optgroup>
                          <optgroup label={FN(crossO.key)+" steps"}>{crossO.arr.map(s=><option key={"x"+s.id} value={crossO.key+":"+s.id}>{optTxt(s)}</option>)}</optgroup>
                        </>):otherSteps.map(s=><option key={s.id} value={s.id}>{optTxt(s)}</option>)}
                      </select>
                      {step.nextLink&&<div style={{fontSize:9,color:accentText,paddingLeft:2}}>✓ Actual → Step {step.nextLink}{cross?" ("+FN(lt.fms)+(lt.fms==="fms2"?", har bank":"")+")":""} Planned</div>}
                    </>);
                  })()}
                </div>}
                {/* Sub-steps toggle */}
                {!isMob && (
  <div style={{textAlign:"center"}}>
    <button
      onClick={() => toggleExpand(rk)}
      style={{
        ...btn(isExp ? "outline" : "ghost"),
        padding: "5px 10px",
        fontSize: 11,
        color: isExp ? accentColor : C.muted,
        borderColor: isExp ? accentColor : C.border,
        borderWidth: "1.5px",
        background: isExp ? accentLight : "transparent"
      }}
    >
      {subCount > 0 ? (
        <>
          <Ic n="sub" s={11} c={isExp ? accentColor : C.muted} /> {subCount}
        </>
      ) : (
        <>
          <Ic n="plus" s={11} c={isExp ? accentColor : C.muted} /> Add
        </>
      )}
    </button>
  </div>
)}
                {/* Actions */}
                <div style={{display:"flex",gap:3,justifyContent:"center"}}>
                  {!isMob&&<button onClick={()=>moveStep(row,"up")} disabled={row.pos===0} style={{...btn("ghost"),padding:"5px 7px",opacity:row.pos===0?0.3:1}}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg>
                  </button>}
                  {!isMob&&<button onClick={()=>moveStep(row,"down")} disabled={row.pos===row.cnt-1} style={{...btn("ghost"),padding:"5px 7px",opacity:row.pos===row.cnt-1?0.3:1}}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>}
                  <button onClick={()=>deleteStep(row)} style={{...btn("danger"),padding:"5px 8px"}}><Ic n="trash" s={12} c="#B91C1C"/></button>
                </div>
              </div>
              {/* Sub-steps */}
              {isExp&&(
                <div style={{borderTop:"1px solid "+accentBorder,background:"#FAFCFF",padding:"12px 16px 12px 80px"}}>
                  <div style={{fontSize:11,fontWeight:700,color:accentText,marginBottom:8}}>Sub-steps for Step {step.id}: <span style={{fontWeight:500,color:C.muted}}>{step.name.slice(0,45)}{step.name.length>45?"...":""}</span></div>
                  {(step.subSteps||[]).length===0&&<div style={{fontSize:12,color:C.muted,fontStyle:"italic",padding:"7px 12px",background:"#F1F5F9",borderRadius:7,marginBottom:8}}>No sub-steps yet.</div>}
                  {(step.subSteps||[]).map((ss,si)=>(
                    <div key={ss.id} style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
                      <div style={{width:5,height:5,borderRadius:"50%",background:accentColor,flexShrink:0}}/>
                      <input style={{flex:1,padding:"6px 10px",border:"1px solid "+C.border,borderRadius:6,fontSize:12,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit"}} value={ss.name} onChange={e=>editSubStep(row,ss.id,e.target.value)} placeholder="Sub-step name..."/>
                      <button onClick={()=>moveSubStep(row,ss.id,"up")} disabled={si===0} style={{...btn("ghost"),padding:"4px 5px",opacity:si===0?0.3:1}}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg></button>
                      <button onClick={()=>moveSubStep(row,ss.id,"down")} disabled={si===(step.subSteps||[]).length-1} style={{...btn("ghost"),padding:"4px 5px",opacity:si===(step.subSteps||[]).length-1?0.3:1}}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg></button>
                      <button onClick={()=>deleteSubStep(row,ss.id)} style={{...btn("danger"),padding:"4px 7px"}}><Ic n="trash" s={11} c="#B91C1C"/></button>
                    </div>
                  ))}
                  <button onClick={()=>addSubStep(row)} style={{...btn("outline"),fontSize:11,padding:"5px 12px",marginTop:4,color:accentColor,borderColor:accentColor}}>
                    <Ic n="plus" s={11} c={accentColor}/> Add Sub-step
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add step */}
      <button onClick={addStep} style={{...btn("outline"),width:"100%",justifyContent:"center",padding:"11px",fontSize:13,color:accentColor,borderColor:accentColor,borderStyle:"dashed",borderRadius:10}}>
        <Ic n="plus" s={14} c={accentColor}/> Add New Step to {activeTabObj?.label}
      </button>

      {/* Chain preview */}
      <div style={{marginTop:20,background:"#F8FAFC",border:"1px solid "+C.border,borderRadius:12,padding:"16px 20px"}}>
        <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>Auto-date Chain Preview — {activeTabObj?.label}{rng(getStepRange(steps)," — ")}</div>
        <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:4}}>
          {rows.map(row=>{
            const step=row.step;
            const lt=row.origin==="extra"?(step.nextLink!=null?{fms:"extra",id:step.nextLink}:null):linkTarget(step,row.origin);
            const tArr=!lt?[]:lt.fms==="extra"?row.arr:ORIGINS[lt.fms].arr;
            const linked=lt?tArr.find(s=>s.id===lt.id):null;
            const crossTxt=lt&&row.origin!=="extra"&&lt.fms!==row.origin?" ("+FN(lt.fms)+")":"";
            return(
              <div key={row.origin+":"+step.id} style={{display:"flex",alignItems:"center",gap:4}}>
                <div style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"6px 10px",background:accentLight,border:"1.5px solid "+accentBorder,borderRadius:8,minWidth:60,textAlign:"center"}}>
                  <span style={{fontSize:10,fontWeight:800,color:accentText}}>S{step.id}</span>
                  <span style={{fontSize:9,color:C.muted,marginTop:1}}>{step.name.split(" ").slice(0,2).join(" ").slice(0,12)}</span>
                  {(step.subSteps||[]).length>0&&<span style={{fontSize:8,color:"#166534",background:"#DCFCE7",padding:"1px 4px",borderRadius:4,marginTop:2}}>{(step.subSteps||[]).length} sub</span>}
                </div>
                {step.nextLink!=null&&linked?(
                  <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
                    <svg width="20" height="16" viewBox="0 0 24 24" fill="none" stroke={accentColor} strokeWidth="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                    <span style={{fontSize:8,color:accentText,fontWeight:600,whiteSpace:"nowrap"}}>→S{step.nextLink}{crossTxt}</span>
                  </div>
                ):(
                  <div style={{width:16,display:"flex",alignItems:"center",justifyContent:"center"}}>
                    <div style={{width:6,height:6,borderRadius:"50%",background:"#E5E7EB"}}/>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div style={{fontSize:11,color:C.muted,marginTop:10}}>Arrow (?) = Actual Date fills ? next step Planned Date auto-sets.</div>
      </div>
    </div>
  );
}


// -- CUSTOM DASH VIEW — renders any configured dashboard --------
function CustomDashView({dash,cases,onNavigate,fms1Steps,fms2Steps,extraFms,isAdmin}){
  const cfg=dash.config||{};
  const stepsRange=(arr)=>{if(!arr||arr.length===0)return"";const ids=arr.map(s=>s.id).sort((a,b)=>a-b);return ids.length===1?"Step "+ids[0]:"Steps "+ids[0]+"-"+ids[ids.length-1];};
  const visF1=cfg.visibleFms1||fms1Steps.map(s=>s.id);
  const visF2=cfg.visibleFms2||fms2Steps.map(s=>s.id);
  const hdrs=cfg.colHeaders||{};
  const showF1=cfg.showFms1!==false;
  const showF2=cfg.showFms2!==false;
  const detCols=cfg.projectDetailCols||["#","projectId","clientName","teamLeader","bank"];

  // Widget config
  const showStatPills=cfg.showStatPills!==false;
  const statPills=cfg.statPills||(DEFAULT_DASH_WIDGETS.statPills||[]);
  const showCaCards=cfg.showCaCards!==false;
  const caCardStyle=cfg.caCardStyle||"gradient";
  const caColors=cfg.caColors||{};
  const showCaPillBar=cfg.showCaPillBar!==false;
  const visibleCAs=cfg.visibleCAs||TEAM_LEADERS;
  const caCustomNames=cfg.caCustomNames||{};
  const projectFilter=cfg.projectFilter||"all";
  const projectFilterLeaders=cfg.projectFilterLeaders||[];

  // Get project status config
  const psc=getProjectStatusCfg();
  // Project status filter options (from projectStatusCfg)
  const psStatuses=cfg.projectFilterStatuses||[]; // [] = all, else filter by status keys

  // Apply project filter to table rows (stage + leader + status)
  const filteredCases=cases.filter(c=>{
    if(projectFilter==="fms1"&&c.form2Submitted) return false;
    if(projectFilter==="fms2"&&!c.form2Submitted) return false;
    if(projectFilter==="completed"){
      const fms1Done=calcPct(c.fms1,fms1Steps)===100;
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      const anyBankDone=c.form2Submitted&&banks.length>0&&banks.some((_,bi)=>calcPct((c.bankFms2&&c.bankFms2[bi])||{},fms2Steps)===100);
      const fullDone=calcBankFms2Pct(c.bankFms2,banks,fms2Steps)===100;
      if(!fms1Done&&!anyBankDone&&!fullDone) return false;
    }
    // Project Status filter (Running/Completed/Drop/Post Sanction) — array-aware
    if(psStatuses.length>0){
      const cStArr=getProjStatusArr(psc,c.id);
      if(!psStatuses.some(s=>cStArr.includes(s))) return false;
    }
    if(projectFilterLeaders.length>0&&!projectFilterLeaders.includes(c.teamLeader)) return false;
    return true;
  });

  // Stat values (always from all cases)
  const totalLoanAmt=cases.reduce((s,c)=>s+totalLoan(c.loanAmounts||{}),0);
  const overdueTotal=cases.reduce((sum,c)=>{
    const o1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const o2=c.form2Submitted?banks.reduce((s2,_,bi)=>s2+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
    return sum+o1+o2;
  },0);
  const statVals={total:cases.length,fms2:cases.filter(c=>c.form2Submitted).length,overdue:overdueTotal,completed:cases.filter(c=>calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[],fms2Steps)===100).length,loan:"Rs."+fmtAmt(totalLoanAmt)+"Cr"};

  // CA stats — only for visibleCAs
  const caStats=TEAM_LEADERS.filter(tl=>visibleCAs.includes(tl)).map(tl=>{
    const proj=cases.filter(c=>c.teamLeader===tl);
    if(!proj.length) return null;
    const avgF1=Math.round(proj.reduce((s,c)=>s+calcPct(c.fms1,fms1Steps),0)/proj.length);
    const f2proj=proj.filter(c=>c.form2Submitted);
    const avgF2=f2proj.length?Math.round(f2proj.reduce((s,c)=>s+calcBankFms2Pct(c.bankFms2,(c.form2Data&&c.form2Data.banks)||[],fms2Steps),0)/f2proj.length):0;
    const overall=Math.round((avgF1+avgF2)/2);
    const ovd=proj.reduce((s,c)=>{
      const b=(c.form2Data&&c.form2Data.banks)||[];
      return s+fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length+(c.form2Submitted?b.reduce((s2,_,bi)=>s2+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};return isOverdue(bd[step.id]?.planned,bd[step.id]?.status);}).length,0):0);
    },0);
    const fallbackColor=(CA_COLORS[tl]||{}).dot||"#6366F1";
    const color=caColors[tl]||fallbackColor;
    const displayName=caCustomNames[tl]||tl.replace("CA ",""); // use custom name if set
    return {tl,displayName,proj,avgF1,avgF2,overall,ovd,color};
  }).filter(Boolean);

  // Steps to show
  const f1cols=showF1?fms1Steps.filter(s=>visF1.includes(s.id)):[];
  const f2cols=showF2?fms2Steps.filter(s=>visF2.includes(s.id)):[];

  const CS={done:{bg:"#DCFCE7",tc:"#166534",fw:700},na:{bg:"#F1F5F9",tc:"#64748B",fw:700},inprog:{bg:"#FEF9C3",tc:"#92650A",fw:700},pending:{bg:"#EFF6FF",tc:"#1D4ED8",fw:500},overdue:{bg:"#FEE2E2",tc:"#B91C1C",fw:700},empty:{bg:"#FAFAFA",tc:"#D1D5DB",fw:400},locked:{bg:"#F8FAFC",tc:"#CBD5E1",fw:400}};

  const getCell=(stepData,sid,locked)=>{
    if(locked) return {v:"—",type:"locked"};
    const d=(stepData&&stepData[sid])||{};
    const st=d.status||"Pending";
    if(st==="Completed") return {v:d.actual||"✓",type:"done"};
    if(st==="N/A") return {v:"NA",type:"na"};
    if(st==="In Progress") return {v:"Prog.",type:"inprog"};
    if(SHOW_OVERDUE&&d.planned){const diff=daysDiff(d.planned);if(diff!==null&&diff>0)return {v:"⚠"+d.planned.slice(-5),type:"overdue"};}
    if(SHOW_PLANNED_IN_DASH&&d.planned) return {v:d.planned.slice(-5),type:"pending"};
    return {v:"—",type:"empty"};
  };

  const thS={padding:"7px 6px",textAlign:"center",fontSize:9,fontWeight:800,border:"1px solid #E2E8F0",whiteSpace:"nowrap",background:"#F8FAFC"};
  const tdS={padding:"6px 5px",textAlign:"center",fontSize:9,border:"1px solid #E5E7EB"};

  // Build rows
  const rows=[];
  let ri=0;
  for(const c of filteredCases){
    ri++;
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const bankCount=c.form2Submitted&&banks.length>0?banks.length:1;
    const p1=calcPct(c.fms1,fms1Steps);
    const caCol=CA_COLORS[c.teamLeader]||{dot:"#6366F1",light:"#EEF2FF",text:"#3730A3"};

    for(let bi=0;bi<bankCount;bi++){
      const isFirst=bi===0;
      const bankName=c.form2Submitted&&banks.length>0?banks[bi].bank:"—";
      const bankAmt=c.form2Submitted&&banks.length>0?banks[bi].amount:"";
      const bankData=c.form2Submitted&&banks.length>0?(c.bankFms2&&c.bankFms2[bi])||{}:null;
      const bankPct=bankData?calcPct(bankData,fms2Steps):0;
      const rowBg=ri%2===0?"#fff":"#FAFBFE";

      rows.push(
        <tr key={c.id+"-"+bi} style={{background:rowBg,cursor:"pointer"}} onClick={()=>onNavigate("detail",c.id)}>
          {isFirst&&detCols.includes("#")&&<td rowSpan={bankCount} style={{...tdS,color:C.muted,fontSize:10}}>{ri}</td>}
          {isFirst&&detCols.includes("projectId")&&<td rowSpan={bankCount} style={{...tdS,textAlign:"left",padding:"6px 8px"}}><span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:10}}>{c.id}</span></td>}
          {isFirst&&detCols.includes("clientName")&&<td rowSpan={bankCount} style={{...tdS,textAlign:"left",padding:"6px 8px"}}><div style={{fontWeight:700,fontSize:11,color:C.text}}>{c.clientName}</div><div style={{fontSize:9,color:C.muted}}>{c.proposalType}</div></td>}
          {isFirst&&detCols.includes("teamLeader")&&<td rowSpan={bankCount} style={{...tdS,padding:"6px 8px"}}><div style={{display:"inline-flex",alignItems:"center",gap:4,background:caCol.light,borderRadius:20,padding:"2px 7px"}}><div style={{width:5,height:5,borderRadius:"50%",background:caCol.dot}}/><span style={{fontSize:9,fontWeight:700,color:caCol.text,whiteSpace:"nowrap"}}>{c.teamLeader.replace("CA ","")}</span></div></td>}
          {detCols.includes("bank")&&<td style={{...tdS,textAlign:"left",padding:"6px 8px",fontWeight:600,fontSize:10,borderRight:"2px solid "+C.border}}>{bankName}{bankAmt&&<div style={{fontSize:9,color:"#7C3AED",fontWeight:700}}>Rs.{bankAmt}</div>}{getProjectStatusCfg()?.showInBankWise!==false&&isFirst&&getProjStatus(getProjectStatusCfg(),c.id)&&<div style={{marginTop:3}}><ProjectStatusBadge status={getProjStatus(getProjectStatusCfg(),c.id)} cfg={getProjectStatusCfg()} small/></div>}{getProjectStatusCfg()?.showInBankWise!==false&&c.form2Submitted&&banks.length>0&&<div style={{marginTop:2}}><BankStatusBadge status={getBankStatus(getProjectStatusCfg(),c.id,bi)} cfg={getProjectStatusCfg()}/></div>}</td>}
          {showF1&&isFirst&&f1cols.map(s=>{const cv=getCell(c.fms1,s.id,false);const cs=CS[cv.type];return(<td key={s.id} rowSpan={bankCount} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{cv.v}</td>);})}
          {showF1&&isFirst&&<td rowSpan={bankCount} style={{...tdS,background:"#FEF3C7",fontWeight:800,color:p1>=75?"#166534":p1>=40?"#92650A":"#B91C1C"}}>{p1}%</td>}
          {showF2&&f2cols.map(s=>{const locked=!c.form2Submitted;const cv=getCell(bankData,s.id,locked);const cs=CS[cv.type];return(<td key={s.id} style={{...tdS,background:cs.bg,color:cs.tc,fontWeight:cs.fw}}>{locked?"??":cv.v}</td>);})}
          {showF2&&<td style={{...tdS,background:"#DBEAFE",fontWeight:800,color:bankPct>=75?"#166534":bankPct>=40?"#1D4ED8":"#B91C1C"}}>{c.form2Submitted?bankPct+"%":"N/A"}</td>}
        </tr>
      );
    }
  }

  const f1colCount=showF1?(f1cols.length+1):0;
  const f2colCount=showF2?(f2cols.length+1):0;
  const detColCount=detCols.length;

  return(
    <div>
      {/* Header */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:20}}>
        <div>
          <div style={{fontSize:24,fontWeight:900,color:C.text}}>{dash.name}</div>
          <div style={{fontSize:13,color:C.muted,marginTop:2}}>{filteredCases.length}{filteredCases.length!==cases.length?" of "+cases.length:""} projects — {f1cols.length}{fmsL(" FMS1 cols — ")}{f2cols.length}{fmsL(" FMS2 cols")}{projectFilter!=="all"?" — Filter: "+{fms1:fmsL("FMS1 Active"),fms2:fmsL("FMS2 Active"),completed:"Completed"}[projectFilter]:""}</div>
        </div>
        {isAdmin&&<button style={{...btn("outline"),fontSize:12,padding:"7px 14px",borderColor:C.accent,color:C.accent}} onClick={()=>onNavigate("dashbuilder")}>
          <Ic n="settings" s={13} c={C.accent}/> Edit Dashboards
        </button>}
      </div>

      {/* -- Stat Pills -- */}
      {showStatPills&&(
        <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:18}}>
          {statPills.filter(p=>p.visible!==false&&(SHOW_OVERDUE||p.id!=="overdue")).map(p=>(
            <div key={p.id} style={{background:"#fff",borderRadius:10,padding:"12px 18px",boxShadow:"0 2px 8px rgba(21,87,160,0.07)",borderLeft:"4px solid "+p.color,minWidth:120,flex:"0 0 auto"}}>
              <div style={{fontSize:24,fontWeight:900,color:p.color}}>{statVals[p.id]??0}</div>
              <div style={{fontWeight:700,color:C.text,fontSize:12,marginTop:2}}>{fmsL(p.label)}</div>
            </div>
          ))}
        </div>
      )}

      {/* -- CA Performance Cards -- */}
      {showCaCards&&caStats.length>0&&(
        <div style={{marginBottom:20}}>
          {/* Compact summary bar */}
          {showCaPillBar&&(
            <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>
              {caStats.map(ca=>(
                <div key={ca.tl} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 14px",background:"#fff",border:"1.5px solid "+ca.color+"44",borderRadius:20,boxShadow:"0 1px 4px rgba(0,0,0,0.04)"}}>
                  <div style={{width:8,height:8,borderRadius:"50%",background:ca.color,flexShrink:0}}/>
                  <span style={{fontSize:12,fontWeight:700,color:ca.color}}>{ca.displayName}</span>
                  <span style={{fontSize:11,color:C.muted}}>{ca.proj.length}P</span>
                  {cfg.caShowFms1!==false&&<span style={{fontSize:10,fontWeight:700,color:"#92650A",background:"#FFF8E7",padding:"1px 6px",borderRadius:6}}>F1:{ca.avgF1}%</span>}
                  {cfg.caShowFms2!==false&&<span style={{fontSize:10,fontWeight:700,color:"#1E40AF",background:"#EFF6FF",padding:"1px 6px",borderRadius:6}}>F2:{ca.avgF2}%</span>}
                  {ca.ovd>0&&<span style={{fontSize:10,fontWeight:700,color:"#B91C1C",background:"#FEE2E2",padding:"1px 6px",borderRadius:6}}>⚠{ca.ovd}</span>}
                  {(()=>{
                    const psCfgLive=getProjectStatusCfg();
                    const psLabels=psCfgLive.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
                    const psColors=psCfgLive.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
                    const psMeta=[{key:"running",color:psColors.running||"#2196F3",label:psLabels.running||"Running"},{key:"completed",color:psColors.completed||"#16A34A",label:psLabels.completed||"Completed"},{key:"drop",color:psColors.drop||"#EF4444",label:psLabels.drop||"Drop"},{key:"postSanction",color:psColors.postSanction||"#7C3AED",label:psLabels.postSanction||"Post Sanction"},{key:"withdraw",color:psColors.withdraw||"#64748B",label:psLabels.withdraw||"Withdraw"}];
                    const _sc=statusCountsSheetAware(ca.proj,psCfgLive,ca.tl);return psMeta.map(sm=>{const cnt=_sc[sm.key]||0;return cnt>0&&<span key={sm.key} style={{fontSize:10,fontWeight:700,color:sm.color,background:sm.color+"18",padding:"1px 7px",borderRadius:6,border:"1px solid "+sm.color+"33"}}>{cnt} {sm.label.slice(0,4)}</span>;});
                  })()}
                </div>
              ))}
            </div>
          )}
          {/* Professional cards */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(230px,1fr))",gap:14}}>
            {caStats.map(ca=>{
              const isGrad=caCardStyle==="gradient";
              const isFlat=caCardStyle==="flat";
              const h2r=(h)=>{try{return parseInt(h.slice(1,3),16)+","+parseInt(h.slice(3,5),16)+","+parseInt(h.slice(5,7),16);}catch{return "99,99,99";}};
              const rgb=h2r(ca.color);
              const f2done=ca.proj.filter(c=>c.form2Submitted).length;
              const f1done=ca.proj.filter(c=>calcPct(c.fms1,fms1Steps)===100).length;
              return(
                <div key={ca.tl} style={{background:"#fff",borderRadius:16,overflow:"hidden",boxShadow:"0 4px 20px rgba(0,0,0,0.08)",border:"1px solid rgba("+rgb+",0.15)",transition:"box-shadow 0.2s"}}>
                  {/* Card header */}
                  <div style={{padding:"16px 18px 14px",background:isGrad?"linear-gradient(135deg,"+ca.color+" 0%,"+ca.color+"BB 100%)":isFlat?"rgba("+rgb+",0.08)":"#fff",position:"relative",overflow:"hidden"}}>
                    {/* Decorative circle */}
                    <div style={{position:"absolute",top:-20,right:-20,width:80,height:80,borderRadius:"50%",background:isGrad?"rgba(255,255,255,0.08)":"rgba("+rgb+",0.06)",pointerEvents:"none"}}/>
                    <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between"}}>
                      <div>
                        {/* Avatar circle */}
                        <div style={{width:38,height:38,borderRadius:"50%",background:isGrad?"rgba(255,255,255,0.2)":"rgba("+rgb+",0.15)",border:"2px solid "+(isGrad?"rgba(255,255,255,0.4)":"rgba("+rgb+",0.3)"),display:"flex",alignItems:"center",justifyContent:"center",marginBottom:8}}>
                          <span style={{fontSize:13,fontWeight:900,color:isGrad?"#fff":ca.color}}>
                            {ca.displayName.split(" ").map(w=>w[0]).join("").toUpperCase().slice(0,2)}
                          </span>
                        </div>
                        <div style={{fontWeight:800,fontSize:15,color:isGrad?"#fff":C.text,letterSpacing:"-0.3px"}}>{ca.displayName}</div>
                        {cfg.caShowCount!==false&&(
                          <div style={{fontSize:11,color:isGrad?"rgba(255,255,255,0.75)":"rgba("+rgb+",0.8)",marginTop:2,fontWeight:500}}>
                            {ca.proj.length} project{ca.proj.length!==1?"s":""}
                            {f2done>0&&<span style={{marginLeft:6,opacity:0.85}}>— {f2done} in bank</span>}
                          </div>
                        )}
                      </div>
                      {/* Overall ring — top right */}
                      {cfg.caShowOverall!==false&&(
                        <div style={{flexShrink:0}}>
                          <svg width="52" height="52" viewBox="0 0 52 52">
                            <circle cx="26" cy="26" r="21" fill="none" stroke={isGrad?"rgba(255,255,255,0.2)":"rgba("+rgb+",0.15)"} strokeWidth="5"/>
                            <circle cx="26" cy="26" r="21" fill="none" stroke={isGrad?"rgba(255,255,255,0.9)":ca.color} strokeWidth="5"
                              strokeDasharray={2*Math.PI*21} strokeDashoffset={2*Math.PI*21*(1-ca.overall/100)}
                              strokeLinecap="round" transform="rotate(-90 26 26)"/>
                            <text x="26" y="30" textAnchor="middle" fontSize="11" fontWeight="900" fill={isGrad?"#fff":ca.color}>{ca.overall}%</text>
                          </svg>
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Stats row */}
                  <div style={{padding:"12px 18px",display:"flex",alignItems:"center",gap:0,borderBottom:ca.ovd>0?"1px solid #FEE2E2":"none"}}>
                    {cfg.caShowFms1!==false&&(
                      <div style={{flex:1,textAlign:"center",borderRight:"1px solid "+C.border}}>
                        <div style={{fontSize:20,fontWeight:900,color:ca.color,lineHeight:1}}>{ca.avgF1}%</div>
                        <div style={{fontSize:10,color:C.muted,fontWeight:700,marginTop:3,textTransform:"uppercase",letterSpacing:"0.5px"}}>{fmsL("FMS1")}</div>
                        {/* Mini bar */}
                        <div style={{height:3,background:"#EDF0F7",borderRadius:2,margin:"5px 8px 0",overflow:"hidden"}}>
                          <div style={{height:"100%",width:ca.avgF1+"%",background:ca.color,borderRadius:2,transition:"width 0.5s"}}/>
                        </div>
                      </div>
                    )}
                    {cfg.caShowFms2!==false&&(
                      <div style={{flex:1,textAlign:"center",paddingLeft:cfg.caShowFms1!==false?0:0,borderRight:cfg.caShowOverall!==false?"1px solid "+C.border:"none"}}>
                        <div style={{fontSize:20,fontWeight:900,color:ca.color,lineHeight:1}}>{ca.avgF2}%</div>
                        <div style={{fontSize:10,color:C.muted,fontWeight:700,marginTop:3,textTransform:"uppercase",letterSpacing:"0.5px"}}>{fmsL("FMS2")}</div>
                        <div style={{height:3,background:"#EDF0F7",borderRadius:2,margin:"5px 8px 0",overflow:"hidden"}}>
                          <div style={{height:"100%",width:ca.avgF2+"%",background:ca.color,borderRadius:2,transition:"width 0.5s"}}/>
                        </div>
                      </div>
                    )}
                    {cfg.caShowOverall!==false&&f2done>0&&(
                      <div style={{flex:"0 0 56px",textAlign:"center"}}>
                        <div style={{fontSize:11,color:C.muted,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:3}}>Bank</div>
                        <div style={{fontSize:13,fontWeight:800,color:"#1E40AF"}}>{f2done}/{ca.proj.length}</div>
                      </div>
                    )}
                  </div>
                  {/* Overdue warning */}
                  {ca.ovd>0&&(
                    <div style={{padding:"7px 18px",background:"#FEF2F2",display:"flex",alignItems:"center",gap:6}}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#B91C1C" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/></svg>
                      <span style={{fontSize:11,fontWeight:700,color:"#B91C1C"}}>{ca.ovd} overdue step{ca.ovd!==1?"s":""}</span>
                    </div>
                  )}
                  {/* Project Status breakdown */}
                  {(()=>{
                    const psCfgLive=getProjectStatusCfg();
                    const psL=psCfgLive.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
                    const psC=psCfgLive.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
                    const psMeta=[
                      {key:"running",color:psC.running||"#2196F3",label:psL.running||"Running"},
                      {key:"completed",color:psC.completed||"#16A34A",label:psL.completed||"Completed"},
                      {key:"drop",color:psC.drop||"#EF4444",label:psL.drop||"Drop"},
                      {key:"postSanction",color:psC.postSanction||"#7C3AED",label:psL.postSanction||"Post Sanction"},
                      {key:"withdraw",color:psC.withdraw||"#64748B",label:psL.withdraw||"Withdraw"},
                    ];
                    const counts={};
                    const _sc=statusCountsSheetAware(ca.proj,psCfgLive,ca.tl);
                    psMeta.forEach(sm=>{counts[sm.key]=_sc[sm.key]||0;});
                    const hasAny=Object.values(counts).some(v=>v>0);
                    if(!hasAny) return null;
                    const total=ca.proj.length||1;
                    return(
                      <div style={{padding:"10px 18px 13px",borderTop:"1px solid rgba(0,0,0,0.06)",background:"#FAFBFF"}}>
                        <div style={{fontSize:9,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:7}}>Project Status</div>
                        <div style={{height:5,borderRadius:3,overflow:"hidden",display:"flex",marginBottom:8}}>
                          {psMeta.map(sm=>counts[sm.key]>0&&(
                            <div key={sm.key} style={{width:(counts[sm.key]/total*100)+"%",background:sm.color,transition:"width 0.4s"}} title={sm.label+": "+counts[sm.key]}/>
                          ))}
                          {(()=>{const unset=ca.proj.filter(c=>getProjStatusArr(psCfgLive,c.id).length===0).length;return unset>0&&<div style={{flex:1,background:"#E5E7EB"}}/>;})()}
                        </div>
                        <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                          {psMeta.map(sm=>counts[sm.key]>0&&(
                            <div key={sm.key} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:700,background:sm.color+"15",color:sm.color,border:"1px solid "+sm.color+"33"}}>
                              <span style={{width:5,height:5,borderRadius:"50%",background:sm.color,display:"inline-block"}}/>
                              {counts[sm.key]} {sm.label}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Table */}
      <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,overflow:"hidden"}}>
        <div style={{overflowX:"auto"}}>
          <table style={{borderCollapse:"collapse",minWidth:700,width:"100%"}}>
            <thead>
              <tr>
                <th colSpan={detColCount} style={{...thS,background:"#0D2137",color:"rgba(255,255,255,0.7)",textAlign:"left",padding:"7px 10px"}}>Project Details</th>
                {showF1&&<th colSpan={f1colCount} style={{...thS,background:"linear-gradient(135deg,#B45309,#F59E0B)",color:"#fff"}}>{fmsL("FMS1")}</th>}
                {showF2&&<th colSpan={f2colCount} style={{...thS,background:"linear-gradient(135deg,#1557A0,#2196F3)",color:"#fff"}}>{fmsL("FMS2 — Bank Wise")}</th>}
              </tr>
              <tr>
                {detCols.includes("#")&&<th style={{...thS,minWidth:28}}>#</th>}
                {detCols.includes("projectId")&&<th style={{...thS,minWidth:80,textAlign:"left",padding:"6px 8px"}}>ID</th>}
                {detCols.includes("clientName")&&<th style={{...thS,minWidth:120,textAlign:"left",padding:"6px 8px"}}>Client</th>}
                {detCols.includes("teamLeader")&&<th style={{...thS,minWidth:90}}>CA Leader</th>}
                {detCols.includes("bank")&&<th style={{...thS,minWidth:90,textAlign:"left",padding:"6px 8px",borderRight:"2px solid "+C.border}}>Bank</th>}
                {showF1&&f1cols.map(s=><th key={s.id} style={{...thS,background:"#FFFBEB",color:"#92650A",minWidth:44}}>{hdrs[s.id]||("S"+s.id)}<div style={{fontSize:8,fontWeight:400,color:"#B45309",marginTop:1}}>{(s.name||"").split(" ").slice(0,2).join(" ").slice(0,10)}</div></th>)}
                {showF1&&<th style={{...thS,background:"#FEF3C7",color:"#92650A",minWidth:42}}>{fmsL("FMS1%")}</th>}
                {showF2&&f2cols.map(s=><th key={s.id} style={{...thS,background:"#EFF6FF",color:"#1E40AF",minWidth:40}}>{hdrs[s.id]||("S"+s.id)}<div style={{fontSize:8,fontWeight:400,color:"#3B82F6",marginTop:1}}>{(s.name||"").split(" ").slice(0,2).join(" ").slice(0,10)}</div></th>)}
                {showF2&&<th style={{...thS,background:"#DBEAFE",color:"#1E40AF",minWidth:42}}>{fmsL("FMS2%")}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.length===0?<tr><td colSpan={detColCount+f1colCount+f2colCount} style={{textAlign:"center",padding:"32px",color:C.muted,fontSize:14}}>No projects yet</td></tr>:rows}
            </tbody>
          </table>
        </div>
        {/* Legend */}
        <div style={{padding:"8px 14px",borderTop:"1px solid "+C.border,background:"#F8FAFC",display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
          <span style={{fontSize:10,fontWeight:700,color:C.muted}}>Legend:</span>
          {[{bg:"#DCFCE7",tc:"#166534",l:"✓ Done"},{bg:"#FEF9C3",tc:"#92650A",l:"In Prog."},{bg:"#EFF6FF",tc:"#1D4ED8",l:"Planned"},...(SHOW_OVERDUE?[{bg:"#FEE2E2",tc:"#B91C1C",l:"? Overdue"}]:[]),{bg:"#F1F5F9",tc:"#64748B",l:"NA"},{bg:"#FAFAFA",tc:"#D1D5DB",l:"— Empty"}].map(l=>(<span key={l.l} style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:10,color:l.tc}}><span style={{width:10,height:10,borderRadius:2,background:l.bg,border:"1px solid "+C.border,display:"inline-block"}}/>{l.l}</span>))}
        </div>
      </div>
    </div>
  );
}

// -- PROJECT STATUS → SHEET (FMS1 "Project Status" col K / FMS2 "Project Status" col CG) --
// Portal ka status sheet ke dropdown value me: Completed=DONE, Drop=DROP, Post Sanction, Withdraw.
// Running = khaali (sheet me running ke liye koi value nahi). Kai status ho to aakhri chuna hua.
const PS_SHEET_VAL={completed:"DONE",drop:"DROP",postSanction:"Post Sanction",withdraw:"Withdraw",running:""};
const PS_MANUAL_HOLD_MS=30*60*1000; // portal se set hone ke 30 min tak Dash Sync purani (cached) sheet se na palte
const psToArr=(v)=>Array.isArray(v)?v:(v?[v]:[]);
const psSheetVal=(v)=>{const a=psToArr(v);for(let i=a.length-1;i>=0;i--){if(Object.prototype.hasOwnProperty.call(PS_SHEET_VAL,a[i]))return PS_SHEET_VAL[a[i]];}return "";};
const psBankLabel=(c,bi)=>{const b=(((c&&c.form2Data&&c.form2Data.banks)||[])[bi])||{};return (b.bank||"")+(b.branch?(" – "+b.branch):"");};
const psSheetWriteOn=(cfg)=>!(cfg&&cfg.sheetWrite===false);
let _psSheetQueue=Promise.resolve();
// Ek-ek karke webhook ko (lock busy ho to sendToRawDataSheet khud retry karta hai)
function psSendToSheet(c,scope,bi,value){
  const job=async()=>{
    if(!getSheetWebhookUrl()) return {ok:false,error:"Sheet Webhook URL set nahi hai"};
    const code=String((c&&c.clientJobCode)||"").trim();
    if(!code) return {ok:false,error:"Client Job Code nahi hai"};
    const r=await sendToRawDataSheet("PROJECT_STATUS_UPDATE",{clientJobCode:code,scope,bankLabel:scope==="fms2"?psBankLabel(c,bi):"",value:value||""});
    if(!r) return {ok:false,error:"Webhook se response nahi mila"};
    if(r.success===false) return {ok:false,error:r.error||"Sheet update failed"};
    return {ok:true,cell:r.cell||""};
  };
  const p=_psSheetQueue.then(job,job);
  _psSheetQueue=p.catch(()=>{});
  return p.catch(e=>({ok:false,error:(e&&e.message)||"failed"}));
}
const psStamp=(entry,scope,bi)=>{
  const ma={...((entry&&entry.manualAt)||{})};const now=Date.now();
  if(scope==="fms1") ma.p=now; else ma.banks={...(ma.banks||{}),[bi]:now};
  return ma;
};

// Bank Drop hai ya nahi — (1) FMS2 ke kisi step ka status "Drop Project", ya (2) Project Status me bank = Drop
// Sirf dikhane ke liye (✕ Drop mark) — koi data / logic nahi badalta.
function bankDropInfo(c,bi){
  const bd=((c&&c.bankFms2)||{})[bi]||{};
  const hit=Object.entries(bd).find(([,x])=>x&&x.status==="Drop Project");
  if(hit) return {dropped:true,why:"Step "+hit[0]+" — Drop Project"};
  const st=(((getProjectStatusCfg()||{}).statuses||{})[c&&c.id])||{};
  if(psToArr((st.banks||{})[bi]).includes("drop")) return {dropped:true,why:"Project Status — Drop"};
  return {dropped:false,why:""};
}
const DropTag=({info,small})=>info&&info.dropped?<span title={"Bank Drop: "+info.why} style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:small?9:10,fontWeight:800,padding:small?"0 5px":"2px 8px",borderRadius:20,background:"#EF4444",color:"#fff",letterSpacing:"0.3px",whiteSpace:"nowrap",flexShrink:0}}>✕ DROP</span>:null;

// Project ke andar — Project Status (project + har bank), sheet me bhi
function ProjectStatusPanel({c,onUpdate,canEdit=true}){
  const [busy,setBusy]=useState("");
  const [msg,setMsg]=useState(null);
  const cfg=getProjectStatusCfg()||DEFAULT_PROJECT_STATUS_CFG;
  const labels={...DEFAULT_PROJECT_STATUS_CFG.labels,...(cfg.labels||{})};
  const colors={...DEFAULT_PROJECT_STATUS_CFG.colors,...(cfg.colors||{})};
  const keys=["running","completed","drop","postSanction","withdraw"];
  const st=(cfg.statuses||{})[c.id]||{};
  const banks=(c.form2Data&&c.form2Data.banks)||[];
  const sheetOn=psSheetWriteOn(cfg);
  const canSet=!!onUpdate&&canEdit;
  const apply=async(scope,bi,key)=>{
    if(!canSet||busy) return;
    const latest=getProjectStatusCfg()||DEFAULT_PROJECT_STATUS_CFG;
    const cur=(latest.statuses||{})[c.id]||{};
    const curArr=psToArr(scope==="fms1"?cur.projectStatus:((cur.banks||{})[bi]));
    const turnOff=curArr.length===1&&curArr[0]===key;
    const nextVal=turnOff?"":key;
    const sv=psSheetVal(nextVal);
    const where=scope==="fms1"?"Project":psBankLabel(c,bi)||("Bank "+(bi+1));
    const txt=turnOff?"\""+labels[key]+"\" hataein":"\""+labels[key]+"\" set karein";
    if(!window.confirm(where+" — "+txt+"?"+(sheetOn?"\n\nSheet ("+(scope==="fms1"?"FMS1":"FMS2")+" → Project Status): "+(sv?"\""+sv+"\"":"khaali"):""))) return;
    // Password protection — admin ho ya user, status badalne ke liye Admin password (10 min unlock)
    if(!(await requireAdminPassword("Project Status change karne"))) return;
    const bk=scope+"|"+bi;setBusy(bk);setMsg(null);
    try{
      const entry={...cur};
      if(scope==="fms1") entry.projectStatus=nextVal;
      else entry.banks={...(cur.banks||{}),[bi]:nextVal};
      if(sheetOn) entry.manualAt=psStamp(cur,scope,bi);
      onUpdate({...latest,statuses:{...(latest.statuses||{}),[c.id]:entry}});
      if(!sheetOn){setMsg({ok:true,t:"✓ Portal me save · Sheet likhna OFF hai (Dashboard Builder → Project Status)"});return;}
      const r=await psSendToSheet(c,scope,bi,sv);
      setMsg(r.ok?{ok:true,t:"✓ Saved · Sheet "+(scope==="fms1"?"FMS1":"FMS2")+" Project Status = "+(sv?"\""+sv+"\"":"khaali")+(r.cell?" ("+r.cell+")":"")}:{ok:false,t:"⚠ Portal me save hua, sheet nahi: "+r.error});
    }finally{setBusy("");}
  };
  const Pills=({scope,bi,val})=>{const arr=psToArr(val);return(
    <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
      {keys.map(k=>{const on=arr.includes(k);const col=colors[k]||"#64748B";const b=busy===scope+"|"+bi;return(
        <button key={k} type="button" disabled={!!busy||!canSet} onClick={()=>apply(scope,bi,k)} title={PS_SHEET_VAL[k]?"Sheet: "+PS_SHEET_VAL[k]:"Sheet: khaali"}
          style={{padding:"4px 11px",borderRadius:20,fontSize:11,fontWeight:700,cursor:busy?"wait":canSet?"pointer":"default",fontFamily:"inherit",border:"1.5px solid "+(on?col:"#E2E8F0"),background:on?col:"#fff",color:on?"#fff":col,opacity:b&&!on?0.5:1,transition:"all .15s"}}>
          {on?"✓ ":""}{labels[k]}
        </button>);})}
    </div>);};
  return(
    <div style={{background:"#fff",border:"1px solid "+C.border,borderRadius:12,padding:"12px 16px",marginBottom:14,boxShadow:"0 1px 6px rgba(21,87,160,0.05)"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:10}}>
        <span style={{fontSize:13,fontWeight:800,color:C.text}}>📌 Project Status</span>
        <span style={{fontSize:11,color:C.muted}}>{!canSet?"View only":sheetOn?"Click karke badlein (Admin password) — portal + sheet (FMS1 / FMS2 → Project Status) dono me":"Click karke badlein (Admin password) — sirf portal me (sheet likhna OFF)"}</span>
        {busy&&<span style={{fontSize:11,color:C.primary,fontWeight:700}}>Saving…</span>}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"minmax(140px,280px) 1fr",gap:"8px 12px",alignItems:"center"}}>
        <div style={{fontSize:12,fontWeight:800,color:C.text}}>Project <span style={{fontSize:10,fontWeight:600,color:C.muted}}>(FMS1)</span></div>
        <Pills scope="fms1" bi={-1} val={st.projectStatus}/>
        {banks.map((b,bi)=>(<div key={bi} style={{display:"contents"}}>
          <div style={{fontSize:12,fontWeight:700,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={psBankLabel(c,bi)}>🏦 {b.bank||("Bank "+(bi+1))}{b.branch?<span style={{fontWeight:500,color:C.muted}}> – {b.branch}</span>:null}</div>
          <Pills scope="fms2" bi={bi} val={(st.banks||{})[bi]}/>
        </div>))}
      </div>
      {!banks.length&&<div style={{fontSize:11,color:C.muted,marginTop:6}}>Bank status Form 2 (Submit to Bank) ke baad.</div>}
      {msg&&<div style={{marginTop:10,fontSize:12,fontWeight:700,color:msg.ok?"#166534":"#B91C1C"}}>{msg.t}</div>}
    </div>
  );
}

// -- PROJECT STATUS SETTINGS COMPONENT -----------------------
function ProjectStatusSettings({cases,cfg,onUpdate}){
  const buildLocalCfg=(c)=>({
    ...DEFAULT_PROJECT_STATUS_CFG,...c,
    labels:{...DEFAULT_PROJECT_STATUS_CFG.labels,...(c?.labels||{})},
    colors:{...DEFAULT_PROJECT_STATUS_CFG.colors,...(c?.colors||{})},
    statuses:{...(c?.statuses||{})},
    dashSync:getDashSyncCfg(c),
  });
  const [localCfg,setLocalCfgRaw]=useState(()=>buildLocalCfg(cfg));
  const touchedRef=useRef(new Set()); // Save par sirf yahi (haath se badle) status sheet me jaate hain
  const [sheetMsg,setSheetMsg]=useState(null);
  // Unsaved manual edits track karo — taaki background auto-sync ka naya data
  // aane par sirf tab refresh ho jab user ne kuch edit karke save na kiya ho.
  const dirtyRef=useRef(false);
  const setLocalCfg=(fn)=>{dirtyRef.current=true;setLocalCfgRaw(fn);};
  useEffect(()=>{ if(!dirtyRef.current) setLocalCfgRaw(buildLocalCfg(cfg)); },[cfg]);
  const [dsSyncing,setDsSyncing]=useState(false);
  const [dsUnmatched,setDsUnmatched]=useState(null);
  const [dsShowUnmatched,setDsShowUnmatched]=useState(false);
  const updDash=(field,val)=>setLocalCfg(prev=>({...prev,dashSync:{...getDashSyncCfg(prev),[field]:val}}));
  const updDashUrl=(key,val)=>setLocalCfg(prev=>{const d=getDashSyncCfg(prev);return {...prev,dashSync:{...d,urls:{...d.urls,[key]:val}}};});
  const updDashCol=(key,val)=>setLocalCfg(prev=>{const d=getDashSyncCfg(prev);return {...prev,dashSync:{...d,cols:{...d.cols,[key]:Math.max(0,parseInt(val)||0)}}};});
  const runDashSyncNow=async()=>{
    setDsSyncing(true);
    try{
      const res=await runDashStatusSync(cases,localCfg);
      setDsUnmatched(res.unmatched);
      let outCfg=res.cfg;
      const _d=getDashSyncCfg(localCfg);
      if((_d.reportUrl||"").trim()||(_d.receivingUrl||"").trim()){
        try{
          const rr=await syncAllReportLinks(localCfg);
          const msg=`Reports: ${rr.reports} projects · Receiving: ${rr.receiving} projects`+(rr.errors.length?` · ⚠ ${rr.errors.join("; ")}`:"");
          outCfg={...outCfg,dashSync:{...outCfg.dashSync,reportResult:msg}};
        }catch(e){outCfg={...outCfg,dashSync:{...outCfg.dashSync,reportResult:"❌ "+e.message}};}
      }
      setLocalCfgRaw(outCfg);
      dirtyRef.current=false;
      onUpdate(outCfg);
    }catch(e){
      setLocalCfg(prev=>({...prev,dashSync:{...getDashSyncCfg(prev),lastResult:"❌ "+e.message}}));
    }finally{setDsSyncing(false);}
  };
  const [search,setSearch]=useState("");
  const [savedOk,setSavedOk]=useState(false);
  const [expandedCase,setExpanded]=useState(null);
  const [filterStatuses,setFilterStatuses]=useState([]); // multi-select: running/completed/drop/postSanction
  const [filterLeaders,setFilterLeaders]=useState([]);   // multi-select: TEAM_LEADERS
  const [statusDDOpen,setStatusDDOpen]=useState(false);
  const [leaderDDOpen,setLeaderDDOpen]=useState(false);
  const toggleFilterStatus=(key)=>setFilterStatuses(prev=>prev.includes(key)?prev.filter(x=>x!==key):[...prev,key]);
  const toggleFilterLeader=(tl)=>setFilterLeaders(prev=>prev.includes(tl)?prev.filter(x=>x!==tl):[...prev,tl]);

  const allSMeta=[
    {key:"running",  get label(){return localCfg.labels.running;},  get color(){return localCfg.colors.running;}},
    {key:"completed",get label(){return localCfg.labels.completed;},get color(){return localCfg.colors.completed;}},
    {key:"drop",     get label(){return localCfg.labels.drop;},     get color(){return localCfg.colors.drop;}},
    {key:"postSanction",get label(){return localCfg.labels.postSanction;},get color(){return localCfg.colors.postSanction;}},
    {key:"withdraw",get label(){return localCfg.labels.withdraw;},get color(){return localCfg.colors.withdraw;}},
  ];

  const updatePath=(path,val)=>setLocalCfg(prev=>{
    const next=JSON.parse(JSON.stringify(prev));
    const parts=path.split(".");let obj=next;
    for(let i=0;i<parts.length-1;i++) obj=obj[parts[i]];
    obj[parts[parts.length-1]]=val; return next;
  });
  const getProjStArr=(caseId)=>{
    const v=localCfg.statuses?.[caseId]?.projectStatus;
    if(!v) return [];
    return Array.isArray(v)?v:[v];
  };
  const setProjSt=(caseId,status)=>{touchedRef.current.add(caseId+"|p");setProjStRaw(caseId,status);};
  const setProjStRaw=(caseId,status)=>setLocalCfg(prev=>{
    const cur=prev.statuses?.[caseId]?.projectStatus;
    const arr=Array.isArray(cur)?[...cur]:cur?[cur]:[];
    const next=arr.includes(status)?arr.filter(x=>x!==status):[...arr,status];
    return({...prev,statuses:{...prev.statuses,[caseId]:{...(prev.statuses[caseId]||{}),projectStatus:next.length===1?next[0]:next.length===0?"":next}}});
  });
  const getBankStArr=(caseId,bi)=>{
    const v=localCfg.statuses?.[caseId]?.banks?.[bi];
    if(!v) return [];
    return Array.isArray(v)?v:[v];
  };
  const setBankSt=(caseId,bi,status)=>{touchedRef.current.add(caseId+"|"+bi);setBankStRaw(caseId,bi,status);};
  const setBankStRaw=(caseId,bi,status)=>setLocalCfg(prev=>{
    const cur=prev.statuses?.[caseId]?.banks?.[bi];
    const arr=Array.isArray(cur)?[...cur]:cur?[cur]:[];
    const next=arr.includes(status)?arr.filter(x=>x!==status):[...arr,status];
    const nextVal=next.length===1?next[0]:next.length===0?"":next;
    return({...prev,statuses:{...prev.statuses,[caseId]:{...(prev.statuses[caseId]||{}),banks:{...((prev.statuses[caseId]||{}).banks||{}),[bi]:nextVal}}}});
  });
  const save=()=>{
    // Sheet sync: sirf haath se badle status, jinki sheet value badli (purana live cfg vs naya)
    const jobs=[];
    const outCfg=JSON.parse(JSON.stringify(localCfg));
    if(psSheetWriteOn(localCfg)){
      touchedRef.current.forEach(k=>{
        const [cid,part]=[k.slice(0,k.lastIndexOf("|")),k.slice(k.lastIndexOf("|")+1)];
        const c=(cases||[]).find(x=>x.id===cid);if(!c) return;
        const oldE=((cfg&&cfg.statuses)||{})[cid]||{};const newE=(outCfg.statuses||{})[cid]||{};
        const scope=part==="p"?"fms1":"fms2";const bi=part==="p"?-1:Number(part);
        const ov=psSheetVal(scope==="fms1"?oldE.projectStatus:(oldE.banks||{})[bi]);
        const nv=psSheetVal(scope==="fms1"?newE.projectStatus:(newE.banks||{})[bi]);
        if(ov===nv) return;
        outCfg.statuses[cid]={...newE,manualAt:psStamp(newE,scope,bi)};
        jobs.push({c,scope,bi,nv});
      });
    }
    touchedRef.current=new Set();
    onUpdate(outCfg);setLocalCfgRaw(outCfg);dirtyRef.current=false;setSavedOk(true);setTimeout(()=>setSavedOk(false),2200);
    if(!jobs.length){setSheetMsg(null);return;}
    setSheetMsg({ok:true,t:"Sheet me likh rahe hain… 0 / "+jobs.length});
    (async()=>{let ok=0;const errs=[];
      for(const j of jobs){const r=await psSendToSheet(j.c,j.scope,j.bi,j.nv);if(r.ok)ok++;else errs.push((j.c.clientJobCode||j.c.clientName)+(j.scope==="fms2"?" · "+psBankLabel(j.c,j.bi):"")+": "+r.error);setSheetMsg({ok:!errs.length,t:"Sheet me likh rahe hain… "+(ok+errs.length)+" / "+jobs.length});}
      setSheetMsg(errs.length?{ok:false,t:"Sheet: "+ok+" updated · ⚠ "+errs.length+" failed — "+errs.slice(0,3).join(" | ")}:{ok:true,t:"✓ Sheet: "+ok+" Project Status updated (FMS1 / FMS2)"});
    })();
  };

  const filtered=cases.filter(c=>{
    if(search&&!(c.clientName?.toLowerCase().includes(search.toLowerCase())||c.id?.toLowerCase().includes(search.toLowerCase()))) return false;
    if(filterLeaders.length>0&&!filterLeaders.includes(c.teamLeader)) return false;
    if(filterStatuses.length>0){
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      const projMatch=getProjStArr(c.id).some(st=>filterStatuses.includes(st));
      const bankMatch=banks.some((_,bi)=>getBankStArr(c.id,bi).some(bs=>filterStatuses.includes(bs)));
      if(!projMatch&&!bankMatch) return false;
    }
    return true;
  });
  const counts=countByStatus(cases,localCfg);
  const anyFilterActive=filterStatuses.length>0||filterLeaders.length>0;

  const Toggle=({label,checked,onToggle})=>(
    <label style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",padding:"5px 10px",borderRadius:8,background:checked?"#F0FDF4":"#F8FAFC",border:"1px solid "+(checked?"#86EFAC":C.border),transition:"all 0.15s"}}>
      <div style={{position:"relative",width:32,height:18,background:checked?"#22C55E":"#D1D5DB",borderRadius:9,transition:"background 0.2s"}} onClick={()=>onToggle(!checked)}>
        <div style={{position:"absolute",top:2,left:checked?16:2,width:14,height:14,borderRadius:"50%",background:"#fff",transition:"left 0.2s",boxShadow:"0 1px 3px rgba(0,0,0,0.2)"}}/>
      </div>
      <span style={{fontSize:12,fontWeight:600,color:checked?"#166534":C.muted}}>{label}</span>
    </label>
  );

  return(
    <div style={{display:"flex",flexDirection:"column",gap:18}}>
      {/* Header */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:14}}>
        <div>
          <div style={{fontSize:15,fontWeight:800,color:C.text}}>Project Status Settings</div>
          <div style={{fontSize:12,color:C.muted,marginTop:2}}>Set the status of each project and its banks — auto-saved to Firebase</div>
          <label style={{display:"inline-flex",alignItems:"center",gap:6,marginTop:8,fontSize:12,fontWeight:700,color:C.text,cursor:"pointer"}}>
            <input type="checkbox" checked={psSheetWriteOn(localCfg)} onChange={e=>setLocalCfg(prev=>({...prev,sheetWrite:e.target.checked}))}/>
            Save par Sheet me bhi likhein <span style={{fontWeight:500,color:C.muted}}>(FMS1 → Project Status = project · FMS2 → Project Status = bank · Completed=DONE, Drop=DROP, Post Sanction, Withdraw, Running=khaali)</span>
          </label>
          {sheetMsg&&<div style={{marginTop:6,fontSize:12,fontWeight:700,color:sheetMsg.ok?"#166534":"#B91C1C"}}>{sheetMsg.t}</div>}
        </div>
        <button onClick={save} style={{...btn(savedOk?"success":"primary"),padding:"9px 22px",flexShrink:0}}>
          {savedOk?<><Ic n="check" s={14} c="#fff"/> Saved!</>:<><Ic n="save" s={14} c="#fff"/> Save to Firebase</>}
        </button>
      </div>

      {/* Summary Pills */}
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        <div style={{padding:"8px 16px",borderRadius:10,background:"#F1F5F9",border:"1px solid "+C.border}}>
          <div style={{fontSize:10,color:C.muted,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.4px"}}>Total</div>
          <div style={{fontSize:22,fontWeight:900,color:C.text}}>{cases.length}</div>
        </div>
        {allSMeta.map(sm=>(
          <div key={sm.key} style={{padding:"8px 16px",borderRadius:10,background:sm.color+"15",border:"1px solid "+sm.color+"44"}}>
            <div style={{fontSize:10,color:sm.color,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.4px"}}>{sm.label}</div>
            <div style={{fontSize:22,fontWeight:900,color:sm.color}}>{counts[sm.key]||0}</div>
          </div>
        ))}
        {counts.unset>0&&<div style={{padding:"8px 16px",borderRadius:10,background:"#F8FAFC",border:"1px solid "+C.border}}><div style={{fontSize:10,color:C.muted,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.4px"}}>Not Set</div><div style={{fontSize:22,fontWeight:900,color:C.muted}}>{counts.unset}</div></div>}
      </div>

      {/* Show/Hide toggles */}
      <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
        <div style={{fontSize:12,fontWeight:800,color:C.text,marginBottom:12,textTransform:"uppercase",letterSpacing:"0.5px"}}>Where to Show?</div>
        <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
          <Toggle label="Main Dashboard"      checked={localCfg.showInDashboard!==false}    onToggle={v=>updatePath("showInDashboard",v)}/>
          <Toggle label="Reports & Analytics" checked={localCfg.showInReports!==false}       onToggle={v=>updatePath("showInReports",v)}/>
          <Toggle label="All Projects"        checked={localCfg.showInAllProjects!==false}   onToggle={v=>updatePath("showInAllProjects",v)}/>
          <Toggle label="Bank-wise Dashboard" checked={localCfg.showInBankWise!==false}      onToggle={v=>updatePath("showInBankWise",v)}/>
        </div>
      </div>

      {/* Label & Color editor */}
      <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
        <div style={{fontSize:12,fontWeight:800,color:C.text,marginBottom:12,textTransform:"uppercase",letterSpacing:"0.5px"}}>Customize Labels & Colors</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
          {allSMeta.map(sm=>(
            <div key={sm.key} style={{padding:"12px 14px",borderRadius:10,border:"1.5px solid "+sm.color+"55",background:sm.color+"08"}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}><div style={{width:10,height:10,borderRadius:"50%",background:sm.color}}/><span style={{fontSize:12,fontWeight:700,color:sm.color}}>{sm.label}</span></div>
              <div style={{marginBottom:8}}>
                <div style={{fontSize:10,fontWeight:600,color:C.muted,marginBottom:4}}>Label</div>
                <input style={{width:"100%",padding:"6px 10px",border:"1px solid "+sm.color+"66",borderRadius:6,fontSize:12,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit",boxSizing:"border-box"}} value={localCfg.labels[sm.key]||""} onChange={e=>updatePath("labels."+sm.key,e.target.value)}/>
              </div>
              <div>
                <div style={{fontSize:10,fontWeight:600,color:C.muted,marginBottom:4}}>Color</div>
                <div style={{display:"flex",gap:4,flexWrap:"wrap",alignItems:"center"}}>
                  {["#2196F3","#16A34A","#EF4444","#7C3AED","#F59E0B","#EC4899","#0EA5E9","#F97316","#1557A0","#64748B"].map(cl=>(
                    <div key={cl} onClick={()=>updatePath("colors."+sm.key,cl)} style={{width:20,height:20,borderRadius:"50%",background:cl,cursor:"pointer",border:localCfg.colors[sm.key]===cl?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box",transition:"all 0.15s"}}/>
                  ))}
                  <input type="color" value={localCfg.colors[sm.key]||sm.color} onChange={e=>updatePath("colors."+sm.key,e.target.value)} style={{width:20,height:20,padding:0,border:"none",borderRadius:"50%",cursor:"pointer"}} title="Custom color"/>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Dash Sheets → Status Auto Sync */}
      {(()=>{const ds=getDashSyncCfg(localCfg);return(
      <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:6}}>
          <div style={{fontSize:12,fontWeight:800,color:C.text,textTransform:"uppercase",letterSpacing:"0.5px"}}>📥 Status Auto Sync from Dash Sheets</div>
          <div style={{flex:1}}/>
          <Toggle label={ds.autoSync?"Auto Sync ON":"Auto Sync OFF"} checked={!!ds.autoSync} onToggle={v=>updDash("autoSync",v)}/>
          <select value={ds.intervalMin} onChange={e=>updDash("intervalMin",parseInt(e.target.value)||10)} style={{padding:"6px 8px",border:"1px solid "+C.border,borderRadius:7,fontSize:12,fontFamily:"inherit",background:"#FAFBFF",color:C.text}}>
            {[5,10,15,30,60].map(m=><option key={m} value={m}>Har {m} min</option>)}
          </select>
          <button onClick={runDashSyncNow} disabled={dsSyncing} style={{...btn("primary"),padding:"7px 16px",fontSize:12,opacity:dsSyncing?0.7:1}}>{dsSyncing?"⏳ Syncing...":"🔄 Sync Now"}</button>
        </div>
        <div style={{fontSize:11,color:C.muted,marginBottom:12,lineHeight:1.6}}>
          Paste the share link (with gid) of each dash sheet tab. Projects are matched by Client Code and banks by "Bank Name &amp; Branch".
          The sheet is the master — a status with a linked sheet stays only on the projects/banks present in that sheet (counts will match the sheet). After changing Auto Sync / URLs click <b>Save to Firebase</b> — Sync Now saves automatically.
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px 16px"}}>
          {DASH_SYNC_SHEETS.map(({key,sheet})=>{const sm=allSMeta.find(x=>x.key===key);return(
            <div key={key}>
              <div style={{fontSize:10,fontWeight:700,color:sm.color,marginBottom:4,textTransform:"uppercase",letterSpacing:"0.4px"}}>{sheet} → {sm.label}</div>
              <input value={ds.urls[key]||""} onChange={e=>updDashUrl(key,e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=..." style={{width:"100%",padding:"6px 10px",border:"1px solid "+sm.color+"66",borderRadius:6,fontSize:11,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit",boxSizing:"border-box"}}/>
            </div>
          );})}
          <div>
            <div style={{fontSize:10,fontWeight:700,color:"#0891B2",marginBottom:4,textTransform:"uppercase",letterSpacing:"0.4px"}}>Report Upload Form → Reports tab</div>
            <input value={ds.reportUrl||""} onChange={e=>updDash("reportUrl",e.target.value)} placeholder="Report Upload Form tab link (with gid)" style={{width:"100%",padding:"6px 10px",border:"1px solid #0891B266",borderRadius:6,fontSize:11,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit",boxSizing:"border-box"}}/>
          </div>
          <div>
            <div style={{fontSize:10,fontWeight:700,color:"#B45309",marginBottom:4,textTransform:"uppercase",letterSpacing:"0.4px"}}>FMS2 → Receiving Copy, column I (hidden from client)</div>
            <input value={ds.receivingUrl||""} onChange={e=>updDash("receivingUrl",e.target.value)} placeholder="FMS2 tab link (with gid)" style={{width:"100%",padding:"6px 10px",border:"1px solid #B4530966",borderRadius:6,fontSize:11,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit",boxSizing:"border-box"}}/>
          </div>
          <div>
            <div style={{fontSize:10,fontWeight:700,color:C.muted,marginBottom:4,textTransform:"uppercase",letterSpacing:"0.4px"}}>Column No. (0=A, 1=B ...)</div>
            <div style={{display:"flex",gap:8}}>
              {[["code","Client Code"],["name","Client Name"],["bank","Bank & Branch"]].map(([k,l])=>(
                <label key={k} style={{flex:1,fontSize:10,color:C.muted}}>{l}
                  <input type="number" min="0" value={ds.cols[k]} onChange={e=>updDashCol(k,e.target.value)} style={{width:"100%",padding:"5px 8px",border:"1px solid "+C.border,borderRadius:6,fontSize:11,boxSizing:"border-box",fontFamily:"inherit"}}/>
                </label>
              ))}
            </div>
          </div>
        </div>
        {(ds.lastSync||ds.lastResult)&&(
          <div style={{marginTop:12,padding:"8px 12px",borderRadius:8,background:"#F8FAFC",border:"1px solid "+C.border,fontSize:11,color:C.text,display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}>
            <span style={{fontWeight:700,color:C.muted}}>Last Sync:</span><span>{ds.lastSync||"—"}</span>
            <span style={{color:C.muted}}>·</span><span>{ds.lastResult}</span>
            {ds.reportResult&&<><span style={{color:C.muted}}>·</span><span>{ds.reportResult}</span></>}
            {dsUnmatched&&dsUnmatched.length>0&&<span onClick={()=>setDsShowUnmatched(v=>!v)} style={{marginLeft:"auto",color:C.primary,fontWeight:700,cursor:"pointer"}}>{dsShowUnmatched?"Hide":"Show"} unmatched ({dsUnmatched.length})</span>}
          </div>
        )}
        {Array.isArray(ds.lastStats)&&ds.lastStats.length>0&&(
          <div style={{marginTop:8,display:"flex",gap:8,flexWrap:"wrap"}}>
            {ds.lastStats.map(p=>{const sm=allSMeta.find(x=>x.key===p.key)||{color:C.muted,label:p.key};const ok=p.sheetCount===p.portalCount;return(
              <div key={p.key} style={{padding:"6px 12px",borderRadius:8,border:"1px solid "+(ok?"#86EFAC":"#FECACA"),background:ok?"#F0FDF4":"#FEF2F2",fontSize:11}}>
                <div style={{fontWeight:800,color:sm.color}}>{p.sheet} → {sm.label}</div>
                <div style={{color:C.text}}>Sheet codes: <b>{p.sheetCount}</b> · Portal cases: <b>{p.portalCount}</b> {ok?"✅":"⚠"}</div>
                {typeof p.nameCount==="number"&&<div style={{color:C.muted,marginTop:2}}>Dashboard count (sheet header jaisa): <b style={{color:C.text}}>{p.nameCount}</b>{p.byTL&&Object.keys(p.byTL).length>0&&<> · {Object.entries(p.byTL).map(([k,v])=>k.replace("CA ","").split(" ")[0]+" "+v).join(", ")}</>}</div>}
              </div>
            );})}
          </div>
        )}
        {dsShowUnmatched&&dsUnmatched&&dsUnmatched.length>0&&(
          <div style={{marginTop:8,maxHeight:200,overflowY:"auto",border:"1px solid #FECACA",borderRadius:8}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:10}}>
              <thead><tr style={{background:"#FEF2F2"}}>{["Sheet","Client Code","Client","Bank","Reason"].map(h=><th key={h} style={{padding:"5px 8px",textAlign:"left",color:"#B91C1C"}}>{h}</th>)}</tr></thead>
              <tbody>{dsUnmatched.map((u,i)=>(<tr key={i} style={{borderTop:"1px solid #FEE2E2"}}><td style={{padding:"4px 8px"}}>{u.sheet}</td><td style={{padding:"4px 8px",fontFamily:"monospace"}}>{u.code}</td><td style={{padding:"4px 8px"}}>{u.name}</td><td style={{padding:"4px 8px"}}>{u.bank}</td><td style={{padding:"4px 8px",color:C.muted}}>{u.why}</td></tr>))}</tbody>
            </table>
          </div>
        )}
      </div>);})()}

      {/* Project list */}
      <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,overflow:"hidden"}}>
        <div style={{padding:"14px 20px",borderBottom:"1px solid "+C.border,display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <div style={{fontSize:13,fontWeight:800,color:C.text}}>All Projects — Set Status</div>
          <div style={{flex:1}}/>

          {/* Status multi-select filter dropdown */}
          <div style={{position:"relative"}}>
            <button onClick={()=>{setStatusDDOpen(v=>!v);setLeaderDDOpen(false);}}
              style={{display:"inline-flex",alignItems:"center",gap:6,padding:"6px 12px",borderRadius:7,border:"1px solid "+(filterStatuses.length>0?C.primary:C.border),background:filterStatuses.length>0?C.primary+"12":"#FAFBFF",cursor:"pointer",fontFamily:"inherit"}}>
              <span style={{fontSize:12,fontWeight:700,color:filterStatuses.length>0?C.primary:C.text}}>Status</span>
              {filterStatuses.length>0&&<span style={{fontSize:10,fontWeight:800,color:"#fff",background:C.primary,borderRadius:10,padding:"1px 6px"}}>{filterStatuses.length}</span>}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={filterStatuses.length>0?C.primary:C.muted} strokeWidth="3" style={{transform:statusDDOpen?"rotate(180deg)":"none",transition:"transform 0.15s"}}><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            {statusDDOpen&&(<>
              <div onClick={()=>setStatusDDOpen(false)} style={{position:"fixed",inset:0,zIndex:998}}/>
              <div style={{position:"absolute",top:"calc(100% + 6px)",right:0,zIndex:999,background:"#fff",border:"1px solid "+C.border,borderRadius:10,boxShadow:"0 8px 24px rgba(0,0,0,0.15)",padding:8,minWidth:190}}>
                {allSMeta.map(sm=>{
                  const isSel=filterStatuses.includes(sm.key);
                  return(
                    <div key={sm.key} onClick={()=>toggleFilterStatus(sm.key)} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 8px",borderRadius:7,cursor:"pointer",background:isSel?sm.color+"12":"transparent"}}>
                      <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(isSel?sm.color:sm.color+"66"),background:isSel?sm.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        {isSel&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                      </div>
                      <span style={{fontSize:12,fontWeight:isSel?700:500,color:isSel?sm.color:C.text}}>{sm.label}</span>
                    </div>
                  );
                })}
                {filterStatuses.length>0&&(
                  <div onClick={()=>setFilterStatuses([])} style={{marginTop:4,paddingTop:6,borderTop:"1px solid "+C.border,textAlign:"center",fontSize:11,fontWeight:700,color:C.danger,cursor:"pointer"}}>Clear —</div>
                )}
                <div style={{marginTop:6,fontSize:9,color:C.muted,padding:"3px 4px"}}>Matches the status of the project or any of its banks</div>
              </div>
            </>)}
          </div>

          {/* Team Leader multi-select filter dropdown */}
          <div style={{position:"relative"}}>
            <button onClick={()=>{setLeaderDDOpen(v=>!v);setStatusDDOpen(false);}}
              style={{display:"inline-flex",alignItems:"center",gap:6,padding:"6px 12px",borderRadius:7,border:"1px solid "+(filterLeaders.length>0?C.primary:C.border),background:filterLeaders.length>0?C.primary+"12":"#FAFBFF",cursor:"pointer",fontFamily:"inherit"}}>
              <span style={{fontSize:12,fontWeight:700,color:filterLeaders.length>0?C.primary:C.text}}>Team Leader</span>
              {filterLeaders.length>0&&<span style={{fontSize:10,fontWeight:800,color:"#fff",background:C.primary,borderRadius:10,padding:"1px 6px"}}>{filterLeaders.length}</span>}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={filterLeaders.length>0?C.primary:C.muted} strokeWidth="3" style={{transform:leaderDDOpen?"rotate(180deg)":"none",transition:"transform 0.15s"}}><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            {leaderDDOpen&&(<>
              <div onClick={()=>setLeaderDDOpen(false)} style={{position:"fixed",inset:0,zIndex:998}}/>
              <div style={{position:"absolute",top:"calc(100% + 6px)",right:0,zIndex:999,background:"#fff",border:"1px solid "+C.border,borderRadius:10,boxShadow:"0 8px 24px rgba(0,0,0,0.15)",padding:8,minWidth:220}}>
                {TEAM_LEADERS.map(tl=>{
                  const isSel=filterLeaders.includes(tl);
                  const tlCol=(CA_COLORS[tl]||{}).dot||"#6366F1";
                  return(
                    <div key={tl} onClick={()=>toggleFilterLeader(tl)} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 8px",borderRadius:7,cursor:"pointer",background:isSel?tlCol+"12":"transparent"}}>
                      <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(isSel?tlCol:tlCol+"66"),background:isSel?tlCol:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        {isSel&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                      </div>
                      <span style={{fontSize:12,fontWeight:isSel?700:500,color:isSel?C.text:C.muted}}>{tl.replace("CA ","")}</span>
                    </div>
                  );
                })}
                {filterLeaders.length>0&&(
                  <div onClick={()=>setFilterLeaders([])} style={{marginTop:4,paddingTop:6,borderTop:"1px solid "+C.border,textAlign:"center",fontSize:11,fontWeight:700,color:C.danger,cursor:"pointer"}}>Clear —</div>
                )}
              </div>
            </>)}
          </div>

          {anyFilterActive&&(
            <button onClick={()=>{setFilterStatuses([]);setFilterLeaders([]);}} style={{fontSize:11,fontWeight:700,color:C.danger,background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:7,padding:"6px 10px",cursor:"pointer",fontFamily:"inherit"}}>Clear All</button>
          )}

          <input style={{padding:"6px 12px",border:"1px solid "+C.border,borderRadius:7,fontSize:12,color:C.text,background:"#FAFBFF",outline:"none",fontFamily:"inherit",width:200}} placeholder="Search Client or ID..." value={search} onChange={e=>setSearch(e.target.value)}/>
        </div>
        {/* Status key bar */}
        <div style={{padding:"8px 20px",background:"#F8FAFC",borderBottom:"1px solid "+C.border,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <span style={{fontSize:11,fontWeight:700,color:C.muted}}>Status:</span>
          {allSMeta.map(sm=>{
            const isSel=filterStatuses.includes(sm.key);
            return(
              <span key={sm.key} onClick={()=>toggleFilterStatus(sm.key)} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"2px 8px",borderRadius:12,fontSize:10,fontWeight:700,background:isSel?sm.color:sm.color+"18",color:isSel?"#fff":sm.color,border:"1px solid "+sm.color+"44",cursor:"pointer",userSelect:"none"}}>
                <span style={{width:5,height:5,borderRadius:"50%",background:isSel?"#fff":sm.color}}/>{sm.label}
              </span>
            );
          })}
          <span style={{fontSize:10,color:C.muted,marginLeft:4}}>· Click to filter · Click ▾ for bank rows</span>
          {filtered.length!==cases.length&&<span style={{fontSize:10,fontWeight:700,color:C.primary,marginLeft:"auto"}}>{filtered.length} / {cases.length} showing</span>}
        </div>
        {/* Rows */}
        <div style={{maxHeight:560,overflowY:"auto"}}>
          {filtered.length===0&&<div style={{padding:"30px",textAlign:"center",color:C.muted,fontSize:13}}>No projects found</div>}
          {filtered.map((c,ci)=>{
            const banks=(c.form2Data&&c.form2Data.banks)||[];
            const projSt=getProjStatus(localCfg,c.id);
            const isExp=expandedCase===c.id;
            const caCol=CA_COLORS[c.teamLeader]||{dot:"#6366F1",light:"#EEF2FF",text:"#3730A3"};
            const bCounts={completed:0,drop:0,running:0,postSanction:0,withdraw:0};
            banks.forEach((_,bi)=>{const bsArr=getBankStatusArr(localCfg,c.id,bi);bsArr.forEach(bs=>{if(bs&&bCounts[bs]!==undefined)bCounts[bs]++;});});
            return(
              <div key={c.id} style={{borderBottom:"1px solid "+C.border}}>
                {/* Project row */}
                <div style={{padding:"11px 20px",display:"flex",alignItems:"center",gap:10,background:ci%2===0?"#fff":"#FAFBFE"}}>
                  {banks.length>0?(
                    <button onClick={()=>setExpanded(isExp?null:c.id)} style={{width:22,height:22,borderRadius:"50%",border:"1.5px solid "+C.border,background:isExp?C.primary:"#fff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={isExp?"#fff":C.muted} strokeWidth="3">{isExp?<polyline points="18 15 12 9 6 15"/>:<polyline points="6 9 12 15 18 9"/>}</svg>
                    </button>
                  ):<div style={{width:22,flexShrink:0}}/>}
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
                      <span style={{fontFamily:"monospace",fontWeight:800,color:C.primary,fontSize:12}}>{c.id}</span>
                      <span style={{fontWeight:700,color:C.text,fontSize:13}}>{c.clientName}</span>
                      <span style={{display:"inline-flex",alignItems:"center",gap:4,padding:"2px 7px",borderRadius:12,background:caCol.light,fontSize:10,fontWeight:700,color:caCol.text}}>{c.teamLeader?.replace("CA ","")}</span>
                      {banks.length>0&&(
                        <span style={{fontSize:10,color:C.muted}}>
                          {banks.length} bank{banks.length>1?"s":""}
                          {allSMeta.map(sm=>{
                            const cnt=banks.filter((_,bi)=>getBankStatusArr(localCfg,c.id,bi).includes(sm.key)).length;
                            return cnt>0?<span key={sm.key} style={{color:sm.color,fontWeight:700}}> · {cnt} {sm.label}</span>:null;
                          })}
                        </span>
                      )}
                    </div>
                    <div style={{fontSize:11,color:C.muted,marginTop:1}}>{c.proposalType}</div>
                  </div>
                  <div style={{display:"flex",gap:6,flexShrink:0,flexWrap:"wrap",alignItems:"center"}}>
                    {allSMeta.map(sm=>{
                      const selArr=getProjStArr(c.id);
                      const isSelected=selArr.includes(sm.key);
                      return(
                        <div key={sm.key} onClick={()=>setProjSt(c.id,sm.key)}
                          style={{display:"inline-flex",alignItems:"center",gap:5,cursor:"pointer",userSelect:"none"}}>
                          <div style={{width:18,height:18,borderRadius:5,border:"2px solid "+(isSelected?sm.color:sm.color+"66"),background:isSelected?sm.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s",boxShadow:isSelected?"0 0 0 3px "+sm.color+"22":"none"}}>
                            {isSelected&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                          </div>
                          <span style={{fontSize:11,fontWeight:isSelected?700:500,color:isSelected?sm.color:C.muted,transition:"color 0.15s"}}>{sm.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {/* Bank sub-rows */}
                {isExp&&banks.length>0&&(
                  <div style={{background:"#F0F4FA",borderTop:"1px solid "+C.border}}>
                    {/* Bank-wise status count summary row */}
                    <div style={{padding:"8px 20px 8px 52px",borderBottom:"1px solid "+C.border,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                      <span style={{fontSize:10,fontWeight:700,color:C.muted}}>Bank Status Count:</span>
                      {allSMeta.map(sm=>{
                        const cnt=banks.filter((_,bi)=>getBankStatusArr(localCfg,c.id,bi).includes(sm.key)).length;
                        return cnt>0?(
                          <span key={sm.key} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"2px 9px",borderRadius:12,fontSize:10,fontWeight:800,background:sm.color+"20",color:sm.color,border:"1px solid "+sm.color+"55"}}>
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke={sm.color} strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                            {cnt} {sm.label}
                          </span>
                        ):null;
                      })}
                      {banks.filter((_,bi)=>getBankStatusArr(localCfg,c.id,bi).length===0).length>0&&(
                        <span style={{fontSize:10,color:C.muted,fontWeight:600}}>
                          {banks.filter((_,bi)=>getBankStatusArr(localCfg,c.id,bi).length===0).length} not set
                        </span>
                      )}
                    </div>
                    {banks.map((bank,bi)=>{
                      const bankSt=getBankStatus(localCfg,c.id,bi);
                      return(
                        <div key={bi} style={{padding:"10px 20px 10px 52px",display:"flex",alignItems:"center",gap:10,borderBottom:bi<banks.length-1?"1px solid "+C.border:"none",background:bankSt?allSMeta.find(s=>s.key===bankSt)?.color+"06":"transparent"}}>
                          <div style={{width:22,height:22,borderRadius:6,background:bankSt?allSMeta.find(s=>s.key===bankSt)?.color||"#3B82F6":"#3B82F6",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"background 0.2s"}}><Ic n="bank" s={10} c="#fff"/></div>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontWeight:700,fontSize:12,color:"#1E40AF"}}>{bank.bank}</div>
                            <div style={{fontSize:10,color:C.muted}}>{bank.branch} · ₹{bank.amount} Cr</div>
                          </div>
                          {/* Multi-select checkmark status buttons */}
                          <div style={{display:"flex",gap:6,flexShrink:0,flexWrap:"wrap",justifyContent:"flex-end",alignItems:"center"}}>
                            {allSMeta.map(sm=>{
                              const bankSelArr=getBankStArr(c.id,bi);
                              const isSelected=bankSelArr.includes(sm.key);
                              return(
                                <div key={sm.key} onClick={()=>setBankSt(c.id,bi,sm.key)}
                                  style={{display:"inline-flex",alignItems:"center",gap:5,cursor:"pointer",userSelect:"none"}}>
                                  <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(isSelected?sm.color:sm.color+"66"),background:isSelected?sm.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s",boxShadow:isSelected?"0 0 0 3px "+sm.color+"22":"none"}}>
                                    {isSelected&&<svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                                  </div>
                                  <span style={{fontSize:10,fontWeight:isSelected?700:500,color:isSelected?sm.color:C.muted,transition:"color 0.15s"}}>{sm.label}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {/* Footer */}
        <div style={{padding:"10px 20px",borderTop:"1px solid "+C.border,background:"#F8FAFC",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span style={{fontSize:11,color:C.muted}}>{filtered.length} projects · ▾ click to expand banks · saved to Firebase</span>
          <button onClick={save} style={{...btn("primary"),padding:"7px 18px",fontSize:12}}>{savedOk?<><Ic n="check" s={12} c="#fff"/> Saved!</>:<><Ic n="save" s={12} c="#fff"/> Save Changes</>}</button>
        </div>
      </div>
    </div>
  );
}

// -- DASHBOARD BUILDER -----------------------------------------
function DashboardBuilder({dashboards,onUpdate,fms1Steps,fms2Steps,extraFms,reportsCfg:rcfgProp,onUpdateReports,onBack,onNav,cases,projectStatusCfg:psCfgProp,onUpdateProjectStatus}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const [selId,setSelId]=useState(dashboards[0]?.id||null);
  const [saved,setSaved]=useState(false);
  // Sync selId when dashboards list changes (e.g. after Firebase load or new dash added)
  useEffect(()=>{
    if(selId && !dashboards.find(d=>d.id===selId) && dashboards.length>0){
      setSelId(dashboards[0].id);
    }
    if(!selId && dashboards.length>0){
      setSelId(dashboards[0].id);
    }
  },[dashboards]);
  const [addName,setAddName]=useState("");
  const [showAdd,setShowAdd]=useState(false);
  const [activeTab,setActiveTab]=useState("dashboards"); // "dashboards" | "reports" | "projectstatus"

  // Keep selId valid when dashboards list changes
  const selDash=dashboards.find(d=>d.id===selId)||(dashboards.length>0?dashboards[dashboards.length-1]:null);
  const cfg=selDash?.config||{};
  const rc=rcfgProp||getReportsCfg();

  const updateRc=(path,val)=>{
    if(!onUpdateReports) return;
    onUpdateReports(prev=>{
      const next={...prev};
      const parts=path.split(".");
      let obj=next;
      for(let i=0;i<parts.length-1;i++){obj[parts[i]]={...obj[parts[i]]};obj=obj[parts[i]];}
      obj[parts[parts.length-1]]=val;
      return next;
    });
  };
  const updateRcDeep=(updFn)=>{
    if(!onUpdateReports) return;
    onUpdateReports(updFn);
  };

  const COLORS_LIST=["#1557A0","#2196F3","#F59E0B","#10B981","#EF4444","#8B5CF6","#EC4899","#F97316","#06B6D4","#64748B"];
  const ColorPicker=({value,onChange})=>(<div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{COLORS_LIST.map(c=>(<div key={c} onClick={()=>onChange(c)} style={{width:22,height:22,borderRadius:"50%",background:c,cursor:"pointer",border:value===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box"}}/>))}</div>);

  const updateSelCfg=(patch)=>{
    onUpdate(prev=>prev.map(d=>d.id===selId?{...d,config:{...d.config,...patch}}:d));
  };
  const updateSelName=(name)=>{
    onUpdate(prev=>prev.map(d=>d.id===selId?{...d,name}:d));
  };
  const addDash=()=>{
    if(!addName.trim()) return;
    const id="d"+Date.now();
    const newDash={id,name:addName.trim(),type:"stepdash",showInNav:true,config:{
      showFms1:true,showFms2:true,
      visibleFms1:fms1Steps.map(s=>s.id),
      visibleFms2:fms2Steps.map(s=>s.id),
      colHeaders:{},
      projectDetailCols:["#","projectId","clientName","teamLeader","bank"],
      ...DEFAULT_DASH_WIDGETS
    }};
    onUpdate(prev=>[...prev,newDash]);
    setSelId(id);setAddName("");setShowAdd(false);
    // Navigate to new dashboard after a tick so state updates first
    if(onNav) setTimeout(()=>onNav("dash_"+id),300);
  };
  const deleteDash=(id)=>{
    if(dashboards.length<=1){alert("At least one dashboard must remain.");return;}
    onUpdate(prev=>prev.filter(d=>d.id!==id));
    setSelId(dashboards.find(d=>d.id!==id)?.id||null);
  };

  const toggleF1=(stepId)=>{
    const cur=cfg.visibleFms1||fms1Steps.map(s=>s.id);
    const next=cur.includes(stepId)?cur.filter(x=>x!==stepId):[...cur,stepId];
    updateSelCfg({visibleFms1:next});
  };
  const toggleF2=(stepId)=>{
    const cur=cfg.visibleFms2||fms2Steps.map(s=>s.id);
    const next=cur.includes(stepId)?cur.filter(x=>x!==stepId):[...cur,stepId];
    updateSelCfg({visibleFms2:next});
  };
  const toggleDetCol=(col)=>{
    const cur=cfg.projectDetailCols||["#","projectId","clientName","teamLeader","bank"];
    const next=cur.includes(col)?cur.filter(x=>x!==col):[...cur,col];
    updateSelCfg({projectDetailCols:next});
  };
  const setColHeader=(stepId,val)=>{
    updateSelCfg({colHeaders:{...(cfg.colHeaders||{}),[stepId]:val||undefined}});
  };

  const DET_COL_LABELS={"#":"Row #","projectId":"Project ID","clientName":"Client Name","teamLeader":"Team Leader","bank":"Bank"};
  const visF1=cfg.visibleFms1||fms1Steps.map(s=>s.id);
  const visF2=cfg.visibleFms2||fms2Steps.map(s=>s.id);
  const detCols=cfg.projectDetailCols||["#","projectId","clientName","teamLeader","bank"];
  const hdrs=cfg.colHeaders||{};

  const acC="#2196F3";
  const tglBtn=(active,onClick,label)=>(<button onClick={onClick} style={{padding:"4px 10px",borderRadius:6,border:"1.5px solid "+(active?acC:C.border),background:active?"#EFF6FF":"#fff",color:active?acC:C.muted,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s"}}>{active?"? "+label:label}</button>);

  // Inline sub-components for Reports config sections
  const SecToggle=({label,visible,onChange})=>(<div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}><span style={{fontSize:13,fontWeight:700,color:C.text}}>{label}</span><div style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}} onClick={()=>onChange(!visible)}><div style={{position:"relative",width:36,height:20,background:visible?"#22C55E":"#D1D5DB",borderRadius:10,transition:"background 0.2s"}}><div style={{position:"absolute",top:2,left:visible?18:2,width:16,height:16,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/></div><span style={{fontSize:12,fontWeight:700,color:visible?"#166534":C.muted}}>{visible?"Visible":"Hidden"}</span></div></div>);
  const ColToggle=({label,checked,onChange})=>(<button onClick={()=>onChange(!checked)} style={{padding:"4px 10px",borderRadius:6,border:"1.5px solid "+(checked?acC:C.border),background:checked?"#EFF6FF":"#fff",color:checked?acC:C.muted,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s"}}>{checked?"? "+label:label}</button>);

  return(
    <div>
      <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:20,flexWrap:"wrap"}}>
        <button style={btn("ghost")} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>
        <div style={{flex:1,minWidth:isMob?"100%":180,order:isMob?1:0}}><div style={{fontSize:isMob?17:22,fontWeight:900,color:C.text}}>Dashboard & Reports Builder</div><div style={{fontSize:12,color:C.muted,marginTop:2}}>Configure dashboards, reports, design, and columns from one place</div></div>
        <button style={btn(saved?"success":"primary")} onClick={()=>{setSaved(true);setTimeout(()=>setSaved(false),2000);}}><Ic n="save" s={14} c="#fff"/> {saved?"Saved!":"Save"}</button>
      </div>

      {/* Main tabs */}
      <div style={{display:"flex",gap:0,marginBottom:20,background:"#F1F5F9",borderRadius:12,padding:4,width:isMob?"100%":"fit-content",maxWidth:"100%",overflowX:"auto",WebkitOverflowScrolling:"touch"}}>
        {[{key:"dashboards",label:"Step Dashboards",icon:"timeline"},{key:"reports",label:"Reports & Analytics",icon:"chart"},{key:"projectstatus",label:"Project Status",icon:"filter"}].map(t=>(
          <button key={t.key} onClick={()=>setActiveTab(t.key)} style={{padding:isMob?"8px 14px":"8px 20px",borderRadius:9,border:"none",fontWeight:700,fontSize:13,cursor:"pointer",fontFamily:"inherit",transition:"all 0.2s",display:"flex",alignItems:"center",gap:7,whiteSpace:"nowrap",flexShrink:0,
            background:activeTab===t.key?"#fff":"transparent",
            color:activeTab===t.key?acC:C.muted,
            boxShadow:activeTab===t.key?"0 2px 8px rgba(0,0,0,0.1)":"none"
          }}><Ic n={t.icon} s={13} c={activeTab===t.key?acC:C.muted}/>{t.label}</button>
        ))}
      </div>

      {/* -- DASHBOARDS TAB -- */}
      {activeTab==="dashboards"&&<div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"220px 1fr",gap:16,alignItems:"start"}}>
        {/* Left: dashboard list */}
        <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,overflow:"hidden"}}>
          <div style={{padding:"12px 14px",borderBottom:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span style={{fontWeight:700,fontSize:13,color:C.text}}>Dashboards</span>
            <button style={{...btn("primary"),padding:"4px 10px",fontSize:11}} onClick={()=>setShowAdd(p=>!p)}><Ic n="plus" s={11} c="#fff"/> New</button>
          </div>
          {showAdd&&(
            <div style={{padding:"10px 12px",borderBottom:"1px solid "+C.border,background:"#F8FAFC",display:"flex",gap:6}}>
              <input style={{...inp,fontSize:12,padding:"6px 9px"}} placeholder="Dashboard name..." value={addName} onChange={e=>setAddName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addDash()} autoFocus/>
              <button style={{...btn("primary"),padding:"5px 10px",fontSize:11,flexShrink:0}} onClick={addDash}>Add</button>
            </div>
          )}
          {dashboards.map(d=>{
            const showInNav=d.showInNav!==false;
            return(
            <div key={d.id} style={{borderBottom:"1px solid "+C.border,background:d.id===selId?"#EFF6FF":"#fff",transition:"background 0.15s"}}>
              <div onClick={()=>setSelId(d.id)} style={{padding:"10px 14px",cursor:"pointer",display:"flex",alignItems:"center",gap:8}}>
                <Ic n="timeline" s={13} c={d.id===selId?acC:C.muted}/>
                <span style={{flex:1,fontSize:13,fontWeight:d.id===selId?700:500,color:d.id===selId?acC:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{d.name}</span>
                <button onClick={e=>{e.stopPropagation();deleteDash(d.id);}} style={{...btn("ghost"),padding:"2px 4px",opacity:0.5,color:C.danger}} title="Delete"><Ic n="trash" s={11} c={C.danger}/></button>
              </div>
              {/* Show in Navigation toggle */}
              <div style={{padding:"4px 14px 8px",display:"flex",alignItems:"center",gap:8}}
                onClick={e=>{e.stopPropagation();onUpdate(prev=>prev.map(x=>x.id===d.id?{...x,showInNav:!showInNav}:x));}}>
                <div style={{position:"relative",width:28,height:16,background:showInNav?"#22C55E":"#D1D5DB",borderRadius:8,cursor:"pointer",transition:"background 0.2s",flexShrink:0}}>
                  <div style={{position:"absolute",top:2,left:showInNav?14:2,width:12,height:12,borderRadius:"50%",background:"#fff",transition:"left 0.2s",boxShadow:"0 1px 3px rgba(0,0,0,0.2)"}}/>
                </div>
                <span style={{fontSize:10,fontWeight:600,color:showInNav?"#166534":C.muted,cursor:"pointer"}}>
                  {showInNav?"Visible in Nav":"Hidden from Nav"}
                </span>
              </div>
            </div>
            );
          })}
          <div style={{padding:"10px 14px"}}>
            <button style={{...btn("outline"),width:"100%",justifyContent:"center",fontSize:11,padding:"6px"}} onClick={()=>selDash&&onNav("dash_"+selDash.id)}>
              <Ic n="eye" s={11} c={C.muted}/> Preview Dashboard
            </button>
          </div>
        </div>

        {/* Right: config panel */}
        {selDash&&(
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            {/* Dashboard name */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
              <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>Dashboard Name</div>
              <input style={{...inp,fontSize:15,fontWeight:700}} value={selDash.name} onChange={e=>updateSelName(e.target.value)} placeholder="Dashboard name..."/>
            </div>

            {/* Project Detail Columns */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
              <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:10}}>Project Detail Columns</div>
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {Object.entries(DET_COL_LABELS).map(([col,label])=>tglBtn(detCols.includes(col),()=>toggleDetCol(col),label))}
              </div>
            </div>

            {/* FMS1 toggle + column selection */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px"}}>{fmsL("FMS1 Steps")}</div>
                <label style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}}>
                  <div style={{position:"relative",width:36,height:20,background:cfg.showFms1!==false?"#22C55E":"#D1D5DB",borderRadius:10,cursor:"pointer",transition:"background 0.2s"}} onClick={()=>updateSelCfg({showFms1:!cfg.showFms1})}>
                    <div style={{position:"absolute",top:2,left:cfg.showFms1!==false?18:2,width:16,height:16,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/>
                  </div>
                  <span style={{fontSize:12,fontWeight:700,color:cfg.showFms1!==false?"#166534":C.muted}}>{cfg.showFms1!==false?"Visible":"Hidden"}</span>
                </label>
              </div>
              {cfg.showFms1!==false&&(
                <div style={{display:"flex",flexDirection:"column",gap:8}}>
                  <div style={{fontSize:11,color:C.muted,marginBottom:4}}>{fmsL("Select which FMS1 steps to show as columns. Click header cell to rename.")}</div>
                  {fms1Steps.map(s=>(
                    <div key={s.id} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 10px",borderRadius:8,background:visF1.includes(s.id)?"#FFFBEB":"#F8FAFC",border:"1.5px solid "+(visF1.includes(s.id)?"#FCD34D":C.border),transition:"all 0.15s"}}>
                      <div onClick={()=>toggleF1(s.id)} style={{display:"flex",alignItems:"center",gap:8,flex:1,cursor:"pointer"}}>
                        <div style={{width:18,height:18,borderRadius:4,border:"2px solid "+(visF1.includes(s.id)?"#F59E0B":C.border),background:visF1.includes(s.id)?"#F59E0B":"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                          {visF1.includes(s.id)&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                        </div>
                        <div style={{fontWeight:600,fontSize:12,color:C.text}}>S{s.id} — {s.name.slice(0,48)}{s.name.length>48?"...":""}</div>
                      </div>
                      {visF1.includes(s.id)&&(
                        <input
                          style={{width:120,padding:"4px 8px",border:"1px solid #FCD34D",borderRadius:5,fontSize:11,color:"#92650A",background:"#fff",outline:"none",fontFamily:"inherit"}}
                          placeholder={"S"+s.id+" header..."}
                          value={hdrs[s.id]||""}
                          onChange={e=>setColHeader(s.id,e.target.value)}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* FMS2 toggle + column selection */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px"}}>{fmsL("FMS2 Steps")}</div>
                <label style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}}>
                  <div style={{position:"relative",width:36,height:20,background:cfg.showFms2!==false?"#22C55E":"#D1D5DB",borderRadius:10,cursor:"pointer",transition:"background 0.2s"}} onClick={()=>updateSelCfg({showFms2:!cfg.showFms2})}>
                    <div style={{position:"absolute",top:2,left:cfg.showFms2!==false?18:2,width:16,height:16,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/>
                  </div>
                  <span style={{fontSize:12,fontWeight:700,color:cfg.showFms2!==false?"#166534":C.muted}}>{cfg.showFms2!==false?"Visible":"Hidden"}</span>
                </label>
              </div>
              {cfg.showFms2!==false&&(
                <div style={{display:"flex",flexDirection:"column",gap:8}}>
                  <div style={{fontSize:11,color:C.muted,marginBottom:4}}>{fmsL("Select which FMS2 steps to show. Type custom column header name.")}</div>
                  {fms2Steps.map(s=>(
                    <div key={s.id} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 10px",borderRadius:8,background:visF2.includes(s.id)?"#EFF6FF":"#F8FAFC",border:"1.5px solid "+(visF2.includes(s.id)?"#BFDBFE":C.border),transition:"all 0.15s"}}>
                      <div onClick={()=>toggleF2(s.id)} style={{display:"flex",alignItems:"center",gap:8,flex:1,cursor:"pointer"}}>
                        <div style={{width:18,height:18,borderRadius:4,border:"2px solid "+(visF2.includes(s.id)?"#2196F3":C.border),background:visF2.includes(s.id)?"#2196F3":"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                          {visF2.includes(s.id)&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                        </div>
                        <div style={{fontWeight:600,fontSize:12,color:C.text}}>S{s.id} — {s.name.slice(0,48)}{s.name.length>48?"...":""}</div>
                      </div>
                      {visF2.includes(s.id)&&(
                        <input
                          style={{width:120,padding:"4px 8px",border:"1px solid #BFDBFE",borderRadius:5,fontSize:11,color:"#1E40AF",background:"#fff",outline:"none",fontFamily:"inherit"}}
                          placeholder={"S"+s.id+" header..."}
                          value={hdrs[s.id]||""}
                          onChange={e=>setColHeader(s.id,e.target.value)}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* -- WIDGETS SECTION -- */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 20px"}}>
              <div style={{fontSize:13,fontWeight:800,color:C.text,marginBottom:14,display:"flex",alignItems:"center",gap:8}}>
                <Ic n="chart" s={14} c={C.primary}/> Widgets
                <span style={{fontSize:11,fontWeight:500,color:C.muted}}>— Add Summary Stats & Team Leader Cards to this dashboard</span>
              </div>

              {/* -- Stat Pills widget -- */}
              <div style={{marginBottom:18,padding:"14px 16px",borderRadius:10,border:"1.5px solid "+(cfg.showStatPills!==false?C.accent:C.border),background:cfg.showStatPills!==false?"#F8FBFF":"#FAFAFA"}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:cfg.showStatPills!==false?12:0}}>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={cfg.showStatPills!==false?C.accent:C.muted} strokeWidth="2"><rect x="2" y="3" width="6" height="18"/><rect x="9" y="8" width="6" height="13"/><rect x="16" y="12" width="6" height="9"/></svg>
                    <span style={{fontSize:12,fontWeight:700,color:cfg.showStatPills!==false?C.accent:C.muted}}>Summary Stats Pills</span>
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}} onClick={()=>updateSelCfg({showStatPills:cfg.showStatPills===false})}>
                    <div style={{position:"relative",width:36,height:20,background:cfg.showStatPills!==false?"#22C55E":"#D1D5DB",borderRadius:10,transition:"background 0.2s"}}>
                      <div style={{position:"absolute",top:2,left:cfg.showStatPills!==false?18:2,width:16,height:16,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/>
                    </div>
                    <span style={{fontSize:11,fontWeight:700,color:cfg.showStatPills!==false?"#166534":C.muted}}>{cfg.showStatPills!==false?"On":"Off"}</span>
                  </div>
                </div>
                {cfg.showStatPills!==false&&(
                  <div style={{display:"flex",flexDirection:"column",gap:7}}>
                    {(cfg.statPills||DEFAULT_DASH_WIDGETS.statPills).map((p,pi)=>(
                      <div key={p.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",borderRadius:8,background:"#fff",border:"1px solid "+C.border}}>
                        {/* Visibility toggle */}
                        <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(p.visible!==false?p.color:C.border),background:p.visible!==false?p.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0,transition:"all 0.15s"}}
                          onClick={()=>updateSelCfg({statPills:(cfg.statPills||DEFAULT_DASH_WIDGETS.statPills).map((pp,i)=>i===pi?{...pp,visible:pp.visible===false}:pp)})}>
                          {p.visible!==false&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                        </div>
                        {/* Color dot */}
                        <div style={{width:10,height:22,borderRadius:2,background:p.color,flexShrink:0}}/>
                        {/* Label input */}
                        <input style={{flex:1,padding:"4px 8px",border:"1px solid "+C.border,borderRadius:5,fontSize:12,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit"}}
                          value={p.label} onChange={e=>updateSelCfg({statPills:(cfg.statPills||DEFAULT_DASH_WIDGETS.statPills).map((pp,i)=>i===pi?{...pp,label:e.target.value}:pp)})}
                          placeholder="Label..."/>
                        {/* Color picker */}
                        <div style={{display:"flex",gap:3,flexShrink:0}}>
                          {["#1557A0","#2196F3","#F59E0B","#10B981","#EF4444","#8B5CF6","#EC4899","#F97316"].map(c=>(
                            <div key={c} onClick={()=>updateSelCfg({statPills:(cfg.statPills||DEFAULT_DASH_WIDGETS.statPills).map((pp,i)=>i===pi?{...pp,color:c}:pp)})}
                              style={{width:15,height:15,borderRadius:"50%",background:c,cursor:"pointer",border:p.color===c?"2px solid "+C.text:"1px solid transparent",boxSizing:"border-box"}}/>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* -- CA Performance Cards widget -- */}
              <div style={{padding:"14px 16px",borderRadius:10,border:"1.5px solid "+(cfg.showCaCards!==false?"#F59E0B":C.border),background:cfg.showCaCards!==false?"#FFFDF5":"#FAFAFA"}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:cfg.showCaCards!==false?12:0}}>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <Ic n="user" s={14} c={cfg.showCaCards!==false?"#F59E0B":C.muted}/>
                    <span style={{fontSize:12,fontWeight:700,color:cfg.showCaCards!==false?"#92650A":C.muted}}>Team Leader Performance Cards</span>
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}} onClick={()=>updateSelCfg({showCaCards:cfg.showCaCards===false})}>
                    <div style={{position:"relative",width:36,height:20,background:cfg.showCaCards!==false?"#22C55E":"#D1D5DB",borderRadius:10,transition:"background 0.2s"}}>
                      <div style={{position:"absolute",top:2,left:cfg.showCaCards!==false?18:2,width:16,height:16,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/>
                    </div>
                    <span style={{fontSize:11,fontWeight:700,color:cfg.showCaCards!==false?"#166534":C.muted}}>{cfg.showCaCards!==false?"On":"Off"}</span>
                  </div>
                </div>
                {cfg.showCaCards!==false&&(
                  <div style={{display:"flex",flexDirection:"column",gap:10}}>
                    {/* Card style */}
                    <div>
                      <label style={{...lbl,marginBottom:6}}>Card Style</label>
                      <div style={{display:"flex",gap:6}}>
                        {["gradient","flat","minimal"].map(s=>(
                          <button key={s} onClick={()=>updateSelCfg({caCardStyle:s})} style={{padding:"4px 12px",borderRadius:7,border:"1.5px solid "+((cfg.caCardStyle||"gradient")===s?"#F59E0B":C.border),background:(cfg.caCardStyle||"gradient")===s?"#FFF8E7":"#fff",color:(cfg.caCardStyle||"gradient")===s?"#92650A":C.muted,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s",textTransform:"capitalize"}}>{s}</button>
                        ))}
                      </div>
                    </div>
                    {/* Show metrics */}
                    <div>
                      <label style={{...lbl,marginBottom:6}}>Show Metrics</label>
                      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                        {[{k:"caShowFms1",l:fmsL("FMS1%")},{k:"caShowFms2",l:fmsL("FMS2%")},{k:"caShowOverall",l:"Overall Ring"},{k:"caShowCount",l:"Project Count"},{k:"showCaPillBar",l:"Summary Bar"}].map(m=>(
                          <button key={m.k} onClick={()=>updateSelCfg({[m.k]:cfg[m.k]===false})}
                            style={{padding:"4px 10px",borderRadius:6,border:"1.5px solid "+(cfg[m.k]!==false?"#F59E0B":C.border),background:cfg[m.k]!==false?"#FFF8E7":"#fff",color:cfg[m.k]!==false?"#92650A":C.muted,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s"}}>
                            {cfg[m.k]!==false?"✓ "+m.l:m.l}
                          </button>
                        ))}
                      </div>
                    </div>
                    {/* CA card colors */}
                    {/* -- CA Visibility + Name Edit -- */}
                    <div style={{borderTop:"1px solid "+C.border,paddingTop:12}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                        <label style={{...lbl,marginBottom:0}}>Show / Hide & Rename Team Leaders</label>
                        <span style={{fontSize:10,color:C.muted,fontStyle:"italic"}}>Click row to toggle — Edit name in field</span>
                      </div>
                      <div style={{display:"flex",flexDirection:"column",gap:6}}>
                        {TEAM_LEADERS.map(tl=>{
                          const vis=(cfg.visibleCAs||TEAM_LEADERS).includes(tl);
                          const currentColor=(cfg.caColors||{})[tl]||(CA_COLORS[tl]||{}).dot||"#6366F1";
                          const caProj=(cases||[]).filter(c=>c.teamLeader===tl).length;
                          const customName=(cfg.caCustomNames||{})[tl]||"";
                          return(
                            <div key={tl} style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",borderRadius:10,border:"1.5px solid "+(vis?currentColor:C.border),background:vis?"#fff":"#F8FAFC",transition:"all 0.15s",boxShadow:vis?"0 1px 4px rgba(0,0,0,0.06)":"none"}}>
                              {/* Checkmark — click to toggle */}
                              <div style={{width:22,height:22,borderRadius:6,border:"2px solid "+(vis?currentColor:C.border),background:vis?currentColor:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,cursor:"pointer",transition:"all 0.2s"}}
                                onClick={()=>{const cur=cfg.visibleCAs||TEAM_LEADERS;const next=vis?cur.filter(x=>x!==tl):[...cur,tl];updateSelCfg({visibleCAs:next});}}>
                                {vis&&<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                              </div>
                              {/* Color dot */}
                              <div style={{width:10,height:10,borderRadius:"50%",background:currentColor,flexShrink:0,opacity:vis?1:0.35}}/>
                              {/* Original name (small, muted) + editable display name */}
                              <div style={{flex:1,minWidth:0}}>
                                <div style={{fontSize:9,color:C.muted,fontWeight:600,textTransform:"uppercase",letterSpacing:"0.3px",marginBottom:2}}>{tl}</div>
                                <input
                                  style={{width:"100%",padding:"4px 8px",border:"1px solid "+(vis?currentColor+"55":C.border),borderRadius:6,fontSize:12,fontWeight:700,color:vis?C.text:C.muted,background:vis?"#FAFBFF":"#F1F5F9",outline:"none",fontFamily:"inherit",transition:"all 0.15s"}}
                                  value={customName}
                                  onChange={e=>updateSelCfg({caCustomNames:{...(cfg.caCustomNames||{}),[tl]:e.target.value}})}
                                  placeholder={tl.replace("CA ","")}
                                  disabled={!vis}
                                  onClick={e=>e.stopPropagation()}
                                />
                              </div>
                              {/* Project count */}
                              <span style={{fontSize:11,fontWeight:700,padding:"2px 9px",borderRadius:20,background:vis?currentColor+"18":"#F1F5F9",color:vis?currentColor:C.muted,border:"1px solid "+(vis?currentColor+"33":C.border),flexShrink:0}}>{caProj}P</span>
                            </div>
                          );
                        })}
                      </div>
                      <div style={{fontSize:10,color:C.muted,marginTop:8,padding:"6px 10px",background:"#F8FAFC",borderRadius:7,display:"flex",gap:6,alignItems:"center"}}>
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                        Check/uncheck = show in cards — Name field = display name on card — Leave blank for default
                      </div>
                    </div>

                    {/* -- CA Card Colors -- */}
                    <div>
                      <label style={{...lbl,marginBottom:6}}>Card Colors per CA</label>
                      <div style={{display:"flex",flexDirection:"column",gap:7}}>
                        {TEAM_LEADERS.filter(tl=>(cfg.visibleCAs||TEAM_LEADERS).includes(tl)).map(tl=>{
                          const currentColor=(cfg.caColors||{})[tl]||(CA_COLORS[tl]||{}).dot||"#6366F1";
                          return(
                            <div key={tl} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",borderRadius:8,background:"#fff",border:"1px solid "+C.border}}>
                              <div style={{width:10,height:10,borderRadius:"50%",background:currentColor,flexShrink:0}}/>
                              <span style={{fontSize:12,fontWeight:600,color:C.text,minWidth:130}}>{tl.replace("CA ","")}</span>
                              <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                                {["#6366F1","#F59E0B","#EC4899","#10B981","#8B5CF6","#EF4444","#0EA5E9","#F97316","#1557A0","#64748B"].map(c=>(
                                  <div key={c} onClick={()=>updateSelCfg({caColors:{...(cfg.caColors||{}),[tl]:c}})}
                                    style={{width:18,height:18,borderRadius:"50%",background:c,cursor:"pointer",border:currentColor===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box",transition:"all 0.15s"}}/>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* -- PROJECT FILTER SECTION -- */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 20px"}}>
              <div style={{fontSize:13,fontWeight:800,color:C.text,marginBottom:14,display:"flex",alignItems:"center",gap:8}}>
                <Ic n="filter" s={14} c={C.primary}/> Project Filter
                <span style={{fontSize:11,fontWeight:500,color:C.muted}}>— Which projects appear in the table</span>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {[
                  {val:"all",label:"All Projects",desc:"Show all registered projects",icon:"folder",color:"#1557A0"},
                  {val:"fms1",label:fmsL("FMS1 Active"),desc:"Only projects in document collection stage",icon:"edit",color:"#F59E0B"},
                  {val:"fms2",label:fmsL("FMS2 Active"),desc:"Only projects submitted to bank",icon:"bank",color:"#2196F3"},
                  {val:"completed",label:"Completed Only ✓",desc:fmsL("FMS1 100% done — OR — Any bank's FMS2 100% complete — OR — Full project disbursed"),icon:"check",color:"#16A34A"},
                ].map(opt=>{
                  const active=(cfg.projectFilter||"all")===opt.val;
                  return(
                    <div key={opt.val} onClick={()=>updateSelCfg({projectFilter:opt.val})}
                      style={{display:"flex",alignItems:"center",gap:12,padding:"10px 14px",borderRadius:10,border:"2px solid "+(active?opt.color:C.border),background:active?opt.color+"0D":"#fff",cursor:"pointer",transition:"all 0.15s"}}>
                      <div style={{width:20,height:20,borderRadius:"50%",border:"2px solid "+(active?opt.color:C.border),background:active?opt.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.2s"}}>
                        {active&&<div style={{width:8,height:8,borderRadius:"50%",background:"#fff"}}/>}
                      </div>
                      <Ic n={opt.icon} s={15} c={active?opt.color:C.muted}/>
                      <div style={{flex:1}}>
                        <div style={{fontSize:13,fontWeight:active?700:500,color:active?opt.color:C.text}}>{opt.label}</div>
                        <div style={{fontSize:11,color:C.muted,marginTop:1}}>{opt.desc}</div>
                      </div>
                      {active&&<span style={{fontSize:10,fontWeight:700,color:opt.color,background:opt.color+"22",padding:"2px 8px",borderRadius:20}}>Active</span>}
                    </div>
                  );
                })}
              </div>

              {/* -- Team Leader Filter -- */}
              <div style={{marginTop:16,borderTop:"1px solid "+C.border,paddingTop:14}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                  <label style={{...lbl,marginBottom:0}}>Filter by Team Leader</label>
                  {(cfg.projectFilterLeaders||[]).length>0&&(
                    <button onClick={()=>updateSelCfg({projectFilterLeaders:[]})} style={{fontSize:10,color:C.danger,background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:6,padding:"2px 8px",cursor:"pointer",fontFamily:"inherit",fontWeight:700}}>
                      Clear —
                    </button>
                  )}
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {TEAM_LEADERS.map(tl=>{
                    const selLeaders=cfg.projectFilterLeaders||[];
                    const isActive=selLeaders.includes(tl);
                    const currentColor=(cfg.caColors||{})[tl]||(CA_COLORS[tl]||{}).dot||"#6366F1";
                    const displayName=(cfg.caCustomNames||{})[tl]||tl;
                    const caProj=(cases||[]).filter(c=>c.teamLeader===tl).length;
                    return(
                      <div key={tl} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:9,border:"1.5px solid "+(isActive?currentColor:C.border),background:isActive?currentColor+"0A":"#fff",cursor:"pointer",transition:"all 0.15s"}}
                        onClick={()=>{
                          const next=isActive?selLeaders.filter(x=>x!==tl):[...selLeaders,tl];
                          updateSelCfg({projectFilterLeaders:next});
                        }}>
                        <div style={{width:20,height:20,borderRadius:5,border:"2px solid "+(isActive?currentColor:C.border),background:isActive?currentColor:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.2s"}}>
                          {isActive&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                        </div>
                        <div style={{width:8,height:8,borderRadius:"50%",background:currentColor,flexShrink:0}}/>
                        <span style={{flex:1,fontSize:12,fontWeight:isActive?700:500,color:isActive?C.text:C.muted}}>{displayName}</span>
                        <span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,background:isActive?currentColor+"20":"#F1F5F9",color:isActive?currentColor:C.muted,border:"1px solid "+(isActive?currentColor+"44":C.border)}}>{caProj} proj</span>
                      </div>
                    );
                  })}
                </div>
                <div style={{marginTop:8,fontSize:10,color:C.muted,padding:"5px 10px",background:"#F8FAFC",borderRadius:6}}>
                  {(cfg.projectFilterLeaders||[]).length===0
                    ?"Select one or more leaders to show only their projects in the table"
                    :"Showing projects from: "+(cfg.projectFilterLeaders||[]).map(tl=>(cfg.caCustomNames||{})[tl]||tl.replace("CA ","")).join(", ")
                  }
                </div>
              </div>

              {/* -- Project Status Filter (Running/Completed/Drop/Post Sanction) -- */}
              {(()=>{
                const psCfgLive=getProjectStatusCfg();
                const psLabels=psCfgLive.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
                const psColors=psCfgLive.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
                const selStatuses=cfg.projectFilterStatuses||[];
                const psMeta=[
                  {key:"running",color:psColors.running||"#2196F3",label:psLabels.running||"Running"},
                  {key:"completed",color:psColors.completed||"#16A34A",label:psLabels.completed||"Completed"},
                  {key:"drop",color:psColors.drop||"#EF4444",label:psLabels.drop||"Drop"},
                  {key:"postSanction",color:psColors.postSanction||"#7C3AED",label:psLabels.postSanction||"Post Sanction"},
                  {key:"withdraw",color:psColors.withdraw||"#64748B",label:psLabels.withdraw||"Withdraw"},
                ];
                const _scAll=statusCountsSheetAware(cases||[],psCfgLive);
                const countByKey=(key)=>_scAll[key]||0;
                return(
                  <div style={{marginTop:14,borderTop:"1px solid "+C.border,paddingTop:14}}>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                      <label style={{...lbl,marginBottom:0}}>Filter by Project Status</label>
                      {selStatuses.length>0&&(
                        <button onClick={()=>updateSelCfg({projectFilterStatuses:[]})} style={{fontSize:10,color:C.danger,background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:6,padding:"2px 8px",cursor:"pointer",fontFamily:"inherit",fontWeight:700}}>
                          Clear —
                        </button>
                      )}
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {psMeta.map(sm=>{
                        const cnt=countByKey(sm.key);
                        const isActive=selStatuses.includes(sm.key);
                        return(
                          <div key={sm.key} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:9,border:"1.5px solid "+(isActive?sm.color:C.border),background:isActive?sm.color+"0A":"#fff",cursor:"pointer",transition:"all 0.15s"}}
                            onClick={()=>{
                              const next=isActive?selStatuses.filter(x=>x!==sm.key):[...selStatuses,sm.key];
                              updateSelCfg({projectFilterStatuses:next});
                            }}>
                            <div style={{width:20,height:20,borderRadius:5,border:"2px solid "+(isActive?sm.color:C.border),background:isActive?sm.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.2s"}}>
                              {isActive&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            <span style={{width:8,height:8,borderRadius:"50%",background:sm.color,display:"inline-block",flexShrink:0}}/>
                            <span style={{flex:1,fontSize:12,fontWeight:isActive?700:500,color:isActive?C.text:C.muted}}>{sm.label}</span>
                            <span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,background:isActive?sm.color+"20":"#F1F5F9",color:isActive?sm.color:C.muted,border:"1px solid "+(isActive?sm.color+"44":C.border)}}>{cnt} proj</span>
                          </div>
                        );
                      })}
                    </div>
                    <div style={{marginTop:8,fontSize:10,color:C.muted,padding:"5px 10px",background:"#F8FAFC",borderRadius:6}}>
                      {selStatuses.length===0
                        ?"Multiple select — check one or more statuses to filter the table. To set a status, go to the Project Status tab."
                        :"Showing: "+selStatuses.map(k=>psLabels[k]||k).join(" + ")}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* -- EXTRA FMS COLUMN GROUPS -- */}
            {(extraFms||[]).length>0&&(
              <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"16px 20px"}}>
                <div style={{fontSize:13,fontWeight:800,color:C.text,marginBottom:12,display:"flex",alignItems:"center",gap:8}}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8B5CF6" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  Custom FMS Groups
                  <span style={{fontSize:11,fontWeight:500,color:C.muted}}>— from Step Settings</span>
                </div>
                {(extraFms||[]).map(fms=>{
                  const fmsKey="extraFms_"+fms.id;
                  const cfgKey="visibleExtra_"+fms.id;
                  const colKey="extraHdrs_"+fms.id;
                  const showKey="showExtra_"+fms.id;
                  const isShown=cfg[showKey]!==false;
                  const visIds=cfg[cfgKey]||(fms.steps||[]).map(s=>s.id);
                  const hdrsExtra=cfg[colKey]||{};
                  return(
                    <div key={fms.id} style={{marginBottom:14,padding:"12px 14px",borderRadius:10,border:"1.5px solid "+(isShown?(fms.color||"#8B5CF6"):C.border),background:isShown?(fms.color+"10")||"#F5F3FF":"#FAFAFA"}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:isShown?10:0}}>
                        <div style={{display:"flex",alignItems:"center",gap:8}}>
                          <div style={{width:8,height:8,borderRadius:"50%",background:fms.color||"#8B5CF6"}}/>
                          <span style={{fontSize:12,fontWeight:700,color:isShown?(fms.color||"#8B5CF6"):C.muted}}>{fms.name}</span>
                          <span style={{fontSize:10,color:C.muted}}>({(fms.steps||[]).length} steps)</span>
                        </div>
                        <div style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}} onClick={()=>updateSelCfg({[showKey]:!isShown})}>
                          <div style={{position:"relative",width:36,height:20,background:isShown?"#22C55E":"#D1D5DB",borderRadius:10,transition:"background 0.2s"}}>
                            <div style={{position:"absolute",top:2,left:isShown?18:2,width:16,height:16,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/>
                          </div>
                          <span style={{fontSize:11,fontWeight:700,color:isShown?"#166534":C.muted}}>{isShown?"Visible":"Hidden"}</span>
                        </div>
                      </div>
                      {isShown&&(
                        <div style={{display:"flex",flexDirection:"column",gap:6}}>
                          {(fms.steps||[]).map(s=>(
                            <div key={s.id} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 8px",borderRadius:7,background:visIds.includes(s.id)?"#fff":"#F8FAFC",border:"1px solid "+(visIds.includes(s.id)?(fms.color||"#8B5CF6")+"44":C.border)}}>
                              <div onClick={()=>{const next=visIds.includes(s.id)?visIds.filter(x=>x!==s.id):[...visIds,s.id];updateSelCfg({[cfgKey]:next});}}
                                style={{width:16,height:16,borderRadius:4,border:"2px solid "+(visIds.includes(s.id)?(fms.color||"#8B5CF6"):C.border),background:visIds.includes(s.id)?(fms.color||"#8B5CF6"):"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                                {visIds.includes(s.id)&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                              </div>
                              <span style={{flex:1,fontSize:11,color:C.text}}>S{s.id} — {s.name.slice(0,40)}{s.name.length>40?"...":""}</span>
                              {visIds.includes(s.id)&&(
                                <input style={{width:110,padding:"3px 7px",border:"1px solid "+(fms.color||"#8B5CF6")+"44",borderRadius:5,fontSize:10,color:fms.color||"#8B5CF6",background:"#fff",outline:"none",fontFamily:"inherit"}}
                                  placeholder={"S"+s.id+" header..."} value={hdrsExtra[s.id]||""} onChange={e=>updateSelCfg({[colKey]:{...hdrsExtra,[s.id]:e.target.value}})}/>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Preview button */}
            <button style={{...btn("primary"),justifyContent:"center",padding:"11px"}} onClick={()=>onNav("dash_"+selDash.id)}>
              <Ic n="eye" s={14} c="#fff"/> Preview "{selDash.name}"
            </button>
          </div>
        )}
      </div>}

      {/* -- REPORTS TAB -- */}
      {activeTab==="reports"&&(
        <div style={{display:"flex",flexDirection:"column",gap:16}}>
          {/* Page title + subtitle */}
          <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
            <div style={{fontSize:12,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:12}}>Page Header</div>
            <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:12}}>
              <div><label style={lbl}>Page Title</label><input style={inp} value={rc.pageTitle||""} onChange={e=>updateRc("pageTitle",e.target.value)} placeholder="Reports & Analytics"/></div>
              <div><label style={lbl}>Subtitle</label><input style={inp} value={rc.pageSubtitle||""} onChange={e=>updateRc("pageSubtitle",e.target.value)} placeholder="Subtitle..."/></div>
            </div>
          </div>

          {/* Dashboard Sections Visibility */}
          <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
            <div style={{fontSize:14,fontWeight:800,color:C.text,marginBottom:4,display:"flex",alignItems:"center",gap:8}}>
              <Ic n="home" s={15} c={C.primary}/> Main Dashboard Sections
            </div>
            <div style={{fontSize:12,color:C.muted,marginBottom:14}}>Choose which sections appear on the Dashboard page — toggle</div>
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              {[
                {key:"showStatPills",label:"Stat Pills",sub:fmsL("Total Projects, FMS1 Active, FMS2 Active, Completed, Total Loan"),icon:"chart",color:"#1557A0"},
                {key:"showPill_total",label:"↳  Total Projects",sub:"All registered projects count",icon:"folder",color:"#1557A0"},
                {key:"showPill_fms1",label:fmsL("↳  FMS1 Active"),sub:"Document collection stage projects",icon:"edit",color:"#F59E0B"},
                {key:"showPill_fms2",label:fmsL("↳  FMS2 Active"),sub:"Bank processing stage projects",icon:"bank",color:"#2196F3"},
                ...(SHOW_OVERDUE?[{key:"showPill_overdue",label:"↳  Overdue Steps",sub:"Steps past their planned date",icon:"alert",color:"#EF4444"}]:[]),
                {key:"showPill_completed",label:"↳  Completed",sub:"Fully disbursed loans",icon:"check",color:"#16A34A"},
                {key:"showPill_loan",label:"↳  Total Loan",sub:"Total loan amount across all cases",icon:"chart",color:"#7C3AED"},
                {key:"showProjectStatus",label:"Project Status Overview",sub:"Running / Completed / Drop / Post Sanction / Withdraw cards",icon:"folder",color:"#7C3AED"},
                {key:"showPS_running",label:"↳  Running",sub:"Ongoing projects card",icon:"folder",color:"#2196F3"},
                {key:"showPS_completed",label:"↳  Completed",sub:"Fully disbursed projects card",icon:"check",color:"#16A34A"},
                {key:"showPS_drop",label:"↳  Drop",sub:"Dropped files card",icon:"trash",color:"#EF4444"},
                {key:"showPS_postSanction",label:"↳  Post Sanction",sub:"Post sanction stage card",icon:"bank",color:"#7C3AED"},
                {key:"showPS_withdraw",label:"↳  Withdraw",sub:"Withdrawn projects card",icon:"back",color:"#64748B"},
                {key:"showTeamLeaderChart",label:"Projects by Team Leader",sub:"Bar chart — CA-wise project count",icon:"user",color:"#F59E0B"},
                {key:"showMonthlyChart",label:"Monthly New Projects",sub:"Bar chart — month-wise new project count",icon:"chart",color:"#2196F3"},
                {key:"showLoanChart",label:"Loan Amount Summary",sub:"Category-wise loan breakdown (desktop only)",icon:"bank",color:"#10B981"},
                {key:"showUpcomingDeadlines",label:"Upcoming Deadlines",sub:SHOW_OVERDUE?"Next 14 days — overdue & upcoming step dates":"Next 14 days — upcoming step dates",icon:"clock",color:"#EF4444"},
                {key:"showRecentProjects",label:"Recent Projects",sub:fmsL("Last 6 projects table with FMS1/FMS2 progress"),icon:"timeline",color:"#6366F1"},
              ].map(sec=>{
                const ds=rc.dashSections||{};
                const isOn=ds[sec.key]!==false;
                const isSubPS=sec.key.startsWith("showPS_");
                const isSubPill=sec.key.startsWith("showPill_");
                const isSub=isSubPS||isSubPill;
                // Sub-items disabled if parent is off
                const parentOff=(isSubPS&&ds.showProjectStatus===false)||(isSubPill&&ds.showStatPills===false);
                const effectiveOn=isOn&&!parentOff;
                return(
                  <div key={sec.key} style={{display:"flex",alignItems:"center",gap:12,padding:isSub?"8px 14px 8px 28px":"10px 14px",borderRadius:10,border:"1.5px solid "+(effectiveOn?sec.color+"44":C.border),background:effectiveOn?sec.color+"08":"#fff",transition:"all 0.15s",cursor:parentOff?"not-allowed":"pointer",opacity:parentOff?0.45:1,marginLeft:isSub?8:0}}
                    onClick={()=>{if(parentOff)return;updateRcDeep(prev=>{const ds2={...DEFAULT_DASH_SECTIONS,...(prev.dashSections||{})};return{...prev,dashSections:{...ds2,[sec.key]:!isOn}};});}}>
                    <div style={{width:isSub?28:36,height:isSub?28:36,borderRadius:isSub?8:10,background:effectiveOn?sec.color:"#F1F5F9",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.2s"}}>
                      <Ic n={sec.icon} s={isSub?13:16} c={effectiveOn?"#fff":C.muted}/>
                    </div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:isSub?12:13,fontWeight:700,color:effectiveOn?C.text:C.muted}}>{sec.label}</div>
                      <div style={{fontSize:11,color:C.muted,marginTop:1}}>{sec.sub}</div>
                    </div>
                    <div style={{position:"relative",width:36,height:20,background:effectiveOn?sec.color:"#D1D5DB",borderRadius:10,transition:"background 0.2s",flexShrink:0}}>
                      <div style={{position:"absolute",top:2,left:effectiveOn?18:2,width:16,height:16,borderRadius:"50%",background:"#fff",transition:"left 0.2s",boxShadow:"0 1px 4px rgba(0,0,0,0.2)"}}/>
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{marginTop:10,fontSize:10,color:C.muted,padding:"6px 10px",background:"#F8FAFC",borderRadius:6}}>
              Changes are saved to Firebase — reflected on all devices
            </div>
          </div>

          {/* Sec5 — Stats Pills */}
          <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
            <SecToggle label="Summary Stats Pills" visible={rc.sec5?.visible!==false} onChange={v=>updateRc("sec5.visible",v)}/>
            {rc.sec5?.visible!==false&&(
              <div>
                <div style={{fontSize:12,color:C.muted,marginBottom:10}}>✓ Checked = shown on Dashboard · Unchecked = hidden · Labels can be renamed too</div>
                <div style={{display:"flex",flexDirection:"column",gap:8}}>
                  {(rc.sec5?.pills||[]).map((p,pi)=>(
                    <div key={p.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:8,background:"#F8FAFC",border:"1px solid "+C.border}}>
                      <div style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",flexShrink:0}} onClick={()=>updateRcDeep(prev=>{const next={...prev,sec5:{...prev.sec5,pills:prev.sec5.pills.map((pp,i)=>i===pi?{...pp,visible:!pp.visible}:pp)}};return next;})}>
                        <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(p.visible!==false?p.color:C.border),background:p.visible!==false?p.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center"}}>{p.visible!==false&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}</div>
                        <div style={{width:28,height:14,borderRadius:2,background:p.color,flexShrink:0}}/>
                      </div>
                      <input style={{flex:1,padding:"5px 9px",border:"1px solid "+C.border,borderRadius:6,fontSize:12,color:C.text,background:"#fff",outline:"none",fontFamily:"inherit"}} value={p.label} onChange={e=>updateRcDeep(prev=>{const next={...prev,sec5:{...prev.sec5,pills:prev.sec5.pills.map((pp,i)=>i===pi?{...pp,label:e.target.value}:pp)}};return next;})} placeholder="Label..."/>
                      <div style={{display:"flex",gap:3,flexShrink:0}}>
                        {["#1557A0","#2196F3","#F59E0B","#10B981","#EF4444","#8B5CF6","#EC4899","#F97316"].map(c=>(<div key={c} onClick={()=>updateRcDeep(prev=>({...prev,sec5:{...prev.sec5,pills:prev.sec5.pills.map((pp,i)=>i===pi?{...pp,color:c}:pp)}}))} style={{width:16,height:16,borderRadius:"50%",background:c,cursor:"pointer",border:p.color===c?"2px solid "+C.text:"1px solid transparent"}}/>))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sec4 — Team Leader Cards */}
          <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
            <SecToggle label="Team Leader Performance Cards" visible={rc.sec4?.visible!==false} onChange={v=>updateRc("sec4.visible",v)}/>
            {rc.sec4?.visible!==false&&(
              <div>
                <div style={{marginBottom:12}}>
                  <label style={lbl}>Section Title</label>
                  <input style={inp} value={rc.sec4?.title||""} onChange={e=>updateRc("sec4.title",e.target.value)} placeholder="Team Leader Performance"/>
                </div>
                <div style={{marginBottom:12}}>
                  <label style={lbl}>Card Style</label>
                  <div style={{display:"flex",gap:8}}>
                    {["gradient","flat","minimal"].map(s=>(<button key={s} onClick={()=>updateRc("sec4.cardStyle",s)} style={{padding:"5px 14px",borderRadius:7,border:"1.5px solid "+(rc.sec4?.cardStyle===s||(!rc.sec4?.cardStyle&&s==="gradient")?acC:C.border),background:rc.sec4?.cardStyle===s||(!rc.sec4?.cardStyle&&s==="gradient")?"#EFF6FF":"#fff",color:rc.sec4?.cardStyle===s||(!rc.sec4?.cardStyle&&s==="gradient")?acC:C.muted,fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>{s}</button>))}
                  </div>
                </div>
                <div style={{marginBottom:12}}>
                  <label style={lbl}>Show Metrics</label>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    {[{k:"showFms1Avg",l:fmsL("FMS1 Avg")},{k:"showFms2Avg",l:fmsL("FMS2 Avg")},{k:"showOverall",l:"Overall Ring"},{k:"showProjectCount",l:"Project Count"}].map(m=>(
                      <ColToggle key={m.k} label={m.l} checked={rc.sec4?.[m.k]!==false} onChange={v=>updateRc("sec4."+m.k,v)}/>
                    ))}
                  </div>
                </div>
                <div>
                  <label style={lbl}>Team Leader Card Colors</label>
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {TEAM_LEADERS.map(tl=>(
                      <div key={tl} style={{display:"flex",alignItems:"center",gap:10}}>
                        <span style={{fontSize:12,fontWeight:600,color:C.text,minWidth:160}}>{tl.replace("CA ","")}</span>
                        <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                          {["#6366F1","#F59E0B","#EC4899","#10B981","#8B5CF6","#EF4444","#0EA5E9","#F97316","#1557A0","#64748B"].map(c=>(
                            <div key={c} onClick={()=>updateRcDeep(prev=>({...prev,sec4:{...prev.sec4,colors:{...(prev.sec4?.colors||{}),[tl]:c}}}))} style={{width:20,height:20,borderRadius:"50%",background:c,cursor:"pointer",border:(rc.sec4?.colors?.[tl]||CA_COLORS[tl]?.dot)===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box"}}/>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sec1 — Progress Summary */}
          <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
            <SecToggle label="All Projects — Progress Summary Table" visible={rc.sec1?.visible!==false} onChange={v=>updateRc("sec1.visible",v)}/>
            {rc.sec1?.visible!==false&&(
              <div>
                <div style={{marginBottom:12,display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:10}}>
                  <div><label style={lbl}>Section Title</label><input style={inp} value={rc.sec1?.title||""} onChange={e=>updateRc("sec1.title",e.target.value)} placeholder="All Projects — Progress Summary"/></div>
                  <div><label style={lbl}>Default Filter</label><select style={sel} value={rc.sec1?.filter||"all"} onChange={e=>updateRc("sec1.filter",e.target.value)}><option value="all">All Projects</option><option value="fms1">{fmsL("FMS1 Active")}</option><option value="fms2">{fmsL("FMS2 Active")}</option><option value="completed">Completed</option></select></div>
                </div>
                <div>
                  <label style={lbl}>Visible Columns + Column Labels</label>
                  <div style={{display:"flex",flexDirection:"column",gap:6}}>
                    {[{k:"projectId",l:"Project ID"},{k:"clientName",l:"Client Name"},{k:"proposalType",l:"Proposal Type"},{k:"teamLeader",l:"Team Leader"},{k:"banks",l:"Banks"},{k:"fms1pct",l:fmsL("FMS1 %")},{k:"fms2pct",l:fmsL("FMS2 %")},{k:"overdue",l:"Overdue"},{k:"stage",l:"Stage"}].filter(col=>SHOW_OVERDUE||col.k!=="overdue").map(col=>(
                      <div key={col.k} style={{display:"flex",alignItems:"center",gap:10,padding:"6px 10px",borderRadius:7,background:(rc.sec1?.showCols||{})[col.k]===false?"#F8FAFC":"#FFFBEB",border:"1px solid "+((rc.sec1?.showCols||{})[col.k]===false?C.border:"#FCD34D")}}>
                        <div style={{display:"flex",alignItems:"center",gap:7,cursor:"pointer",flexShrink:0}} onClick={()=>updateRcDeep(prev=>({...prev,sec1:{...prev.sec1,showCols:{...(prev.sec1?.showCols||{}),[col.k]:(prev.sec1?.showCols||{})[col.k]===false}}}))}>
                          <div style={{width:15,height:15,borderRadius:3,border:"2px solid "+((rc.sec1?.showCols||{})[col.k]===false?C.border:"#F59E0B"),background:(rc.sec1?.showCols||{})[col.k]===false?"#fff":"#F59E0B",display:"flex",alignItems:"center",justifyContent:"center"}}>{(rc.sec1?.showCols||{})[col.k]!==false&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}</div>
                        </div>
                        <span style={{fontSize:12,fontWeight:600,color:C.text,minWidth:110}}>{col.l}</span>
                        {(rc.sec1?.showCols||{})[col.k]!==false&&(
                          <input style={{flex:1,padding:"4px 8px",border:"1px solid #FCD34D",borderRadius:5,fontSize:11,color:"#92650A",background:"#fff",outline:"none",fontFamily:"inherit"}} value={(rc.sec1?.colLabels||{})[col.k]||""} onChange={e=>updateRcDeep(prev=>({...prev,sec1:{...prev.sec1,colLabels:{...(prev.sec1?.colLabels||{}),[col.k]:e.target.value||col.l}}}))} placeholder={col.l+" (rename)..."}/>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sec2+3 — Step Bars */}
          <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:14}}>
            {/* -- SEC2: FMS1 Step Bars -- */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
              <SecToggle label={fmsL("FMS1 Step Bars")} visible={rc.sec2?.visible!==false} onChange={v=>updateRc("sec2.visible",v)}/>
              {rc.sec2?.visible!==false&&(
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <div><label style={lbl}>Section Title</label><input style={inp} value={rc.sec2?.title||""} onChange={e=>updateRc("sec2.title",e.target.value)} placeholder={fmsL("FMS1 Step-wise Completion")}/></div>
                  <div><label style={lbl}>Bar Color</label><div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:4}}>{["#F59E0B","#2196F3","#10B981","#EF4444","#8B5CF6","#EC4899","#F97316","#1557A0"].map(c=>(<div key={c} onClick={()=>updateRc("sec2.color",c)} style={{width:22,height:22,borderRadius:"50%",background:c,cursor:"pointer",border:(rc.sec2?.color||"#F59E0B")===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box"}}/>))}</div></div>
                  <ColToggle label="Show Step IDs" checked={rc.sec2?.showStepIds!==false} onChange={v=>updateRc("sec2.showStepIds",v)}/>
                  {/* Step select + editable names */}
                  <div>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
                      <label style={{...lbl,marginBottom:0}}>Select Steps to Show</label>
                      <div style={{display:"flex",gap:6}}>
                        <button onClick={()=>updateRcDeep(prev=>({...prev,sec2:{...prev.sec2,visibleSteps:fms1Steps.map(s=>s.id)}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>All</button>
                        <button onClick={()=>updateRcDeep(prev=>({...prev,sec2:{...prev.sec2,visibleSteps:[]}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>None</button>
                      </div>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:5}}>
                      {fms1Steps.map(step=>{
                        const visIds=rc.sec2?.visibleSteps||fms1Steps.map(s=>s.id);
                        const isVis=visIds.includes(step.id);
                        const customLabel=(rc.sec2?.stepLabels||{})[step.id]||"";
                        return(
                          <div key={step.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 8px",borderRadius:7,background:isVis?"#FFFBEB":"#F8FAFC",border:"1px solid "+(isVis?"#FCD34D":C.border),transition:"all 0.15s"}}>
                            {/* Checkbox */}
                            <div onClick={()=>updateRcDeep(prev=>{const cur=prev.sec2?.visibleSteps||fms1Steps.map(s=>s.id);const next=cur.includes(step.id)?cur.filter(x=>x!==step.id):[...cur,step.id];return{...prev,sec2:{...prev.sec2,visibleSteps:next}};})}
                              style={{width:16,height:16,borderRadius:4,border:"2px solid "+(isVis?"#F59E0B":C.border),background:isVis?"#F59E0B":"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                              {isVis&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            {/* Step ID badge */}
                            <span style={{fontSize:10,fontWeight:800,color:"#92650A",background:"#FEF3C7",padding:"1px 6px",borderRadius:4,flexShrink:0,minWidth:24,textAlign:"center"}}>S{step.id}</span>
                            {/* Step name (fixed) */}
                            <span style={{fontSize:11,color:C.muted,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={step.name}>{step.name.slice(0,32)}{step.name.length>32?"...":""}</span>
                            {/* Editable display label */}
                            {isVis&&(
                              <input
                                style={{width:120,padding:"3px 7px",border:"1px solid #FCD34D",borderRadius:5,fontSize:10,color:"#92650A",background:"#fff",outline:"none",fontFamily:"inherit",flexShrink:0}}
                                placeholder={"Display name..."}
                                value={customLabel}
                                onChange={e=>updateRcDeep(prev=>({...prev,sec2:{...prev.sec2,stepLabels:{...(prev.sec2?.stepLabels||{}),[step.id]:e.target.value}}}))}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* -- SEC3: FMS2 Step Bars -- */}
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
              <SecToggle label={fmsL("FMS2 Step Bars")} visible={rc.sec3?.visible!==false} onChange={v=>updateRc("sec3.visible",v)}/>
              {rc.sec3?.visible!==false&&(
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <div><label style={lbl}>Section Title</label><input style={inp} value={rc.sec3?.title||""} onChange={e=>updateRc("sec3.title",e.target.value)} placeholder={fmsL("FMS2 Bank-wise Completion")}/></div>
                  <div><label style={lbl}>Bar Color</label><div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:4}}>{["#2196F3","#F59E0B","#10B981","#EF4444","#8B5CF6","#EC4899","#F97316","#1557A0"].map(c=>(<div key={c} onClick={()=>updateRc("sec3.color",c)} style={{width:22,height:22,borderRadius:"50%",background:c,cursor:"pointer",border:(rc.sec3?.color||"#2196F3")===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box"}}/>))}</div></div>
                  <ColToggle label="Show Step IDs" checked={rc.sec3?.showStepIds!==false} onChange={v=>updateRc("sec3.showStepIds",v)}/>
                  {/* Step select + editable names */}
                  <div>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
                      <label style={{...lbl,marginBottom:0}}>Select Steps to Show</label>
                      <div style={{display:"flex",gap:6}}>
                        <button onClick={()=>updateRcDeep(prev=>({...prev,sec3:{...prev.sec3,visibleSteps:fms2Steps.map(s=>s.id)}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>All</button>
                        <button onClick={()=>updateRcDeep(prev=>({...prev,sec3:{...prev.sec3,visibleSteps:[]}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>None</button>
                      </div>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:5}}>
                      {fms2Steps.map(step=>{
                        const visIds=rc.sec3?.visibleSteps||fms2Steps.map(s=>s.id);
                        const isVis=visIds.includes(step.id);
                        const customLabel=(rc.sec3?.stepLabels||{})[step.id]||"";
                        return(
                          <div key={step.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 8px",borderRadius:7,background:isVis?"#EFF6FF":"#F8FAFC",border:"1px solid "+(isVis?"#BFDBFE":C.border),transition:"all 0.15s"}}>
                            {/* Checkbox */}
                            <div onClick={()=>updateRcDeep(prev=>{const cur=prev.sec3?.visibleSteps||fms2Steps.map(s=>s.id);const next=cur.includes(step.id)?cur.filter(x=>x!==step.id):[...cur,step.id];return{...prev,sec3:{...prev.sec3,visibleSteps:next}};})}
                              style={{width:16,height:16,borderRadius:4,border:"2px solid "+(isVis?"#2196F3":C.border),background:isVis?"#2196F3":"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                              {isVis&&<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            {/* Step ID badge */}
                            <span style={{fontSize:10,fontWeight:800,color:"#1E40AF",background:"#DBEAFE",padding:"1px 6px",borderRadius:4,flexShrink:0,minWidth:24,textAlign:"center"}}>S{step.id}</span>
                            {/* Step name (fixed) */}
                            <span style={{fontSize:11,color:C.muted,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={step.name}>{step.name.slice(0,32)}{step.name.length>32?"...":""}</span>
                            {/* Editable display label */}
                            {isVis&&(
                              <input
                                style={{width:120,padding:"3px 7px",border:"1px solid #BFDBFE",borderRadius:5,fontSize:10,color:"#1E40AF",background:"#fff",outline:"none",fontFamily:"inherit",flexShrink:0}}
                                placeholder={"Display name..."}
                                value={customLabel}
                                onChange={e=>updateRcDeep(prev=>({...prev,sec3:{...prev.sec3,stepLabels:{...(prev.sec3?.stepLabels||{}),[step.id]:e.target.value}}}))}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sec6 — Bank-wise Step Dashboard */}
          <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
            <SecToggle label="All Projects — Bank-wise Step Dashboard" visible={rc.sec6?.visible!==false} onChange={v=>updateRc("sec6.visible",v)}/>
            {rc.sec6?.visible!==false&&(
              <div style={{display:"flex",flexDirection:"column",gap:16}}>

                {/* -- Header Stats Visibility -- */}
                <div style={{background:"#fff",borderRadius:10,border:"1px solid "+C.border,padding:"14px 16px"}}>
                  <div style={{fontSize:12,fontWeight:800,color:C.text,marginBottom:4,display:"flex",alignItems:"center",gap:7}}>
                    <Ic n="chart" s={13} c={C.primary}/> Header Stats Cards
                  </div>
                  <div style={{fontSize:11,color:C.muted,marginBottom:12}}>Check which stat cards appear in the blue header</div>
                  <div style={{display:"flex",flexDirection:"column",gap:6}}>
                    {[
                      {key:"showHdr_total",label:"Total Projects",color:"#1557A0",sub:"All registered projects"},
                      {key:"showHdr_fms2",label:fmsL("FMS2 Active"),color:"#2196F3",sub:"Projects submitted to bank"},
                      ...(SHOW_OVERDUE?[{key:"showHdr_overdue",label:"Overdue Steps",color:"#EF4444",sub:"Steps past planned date"}]:[]),
                    ].map(item=>{
                      const isOn=(rc.sec6?.headerStats||{})[item.key]!==false;
                      return(
                        <div key={item.key} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:8,border:"1.5px solid "+(isOn?item.color+"44":C.border),background:isOn?item.color+"08":"#fff",cursor:"pointer",transition:"all 0.15s"}}
                          onClick={()=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,headerStats:{...(prev.sec6?.headerStats||{}),[item.key]:!isOn}}}))}>
                          <div style={{width:18,height:18,borderRadius:4,border:"2px solid "+(isOn?item.color:C.border),background:isOn?item.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                            {isOn&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                          </div>
                          <div style={{flex:1}}>
                            <div style={{fontSize:12,fontWeight:700,color:isOn?C.text:C.muted}}>{item.label}</div>
                            <div style={{fontSize:10,color:C.muted}}>{item.sub}</div>
                          </div>
                        </div>
                      );
                    })}
                    {/* Project Status cards */}
                    {(()=>{
                      const psCfgH=getProjectStatusCfg();
                      const psL=psCfgH.labels||DEFAULT_PROJECT_STATUS_CFG.labels;
                      const psC=psCfgH.colors||DEFAULT_PROJECT_STATUS_CFG.colors;
                      return[
                        {key:"showHdr_running",label:psL.running||"Running",color:psC.running||"#2196F3"},
                        {key:"showHdr_completed",label:psL.completed||"Completed",color:psC.completed||"#16A34A"},
                        {key:"showHdr_drop",label:psL.drop||"Drop",color:psC.drop||"#EF4444"},
                        {key:"showHdr_postSanction",label:psL.postSanction||"Post Sanction",color:psC.postSanction||"#7C3AED"},
                        {key:"showHdr_withdraw",label:psL.withdraw||"Withdraw",color:psC.withdraw||"#64748B"},
                      ].map(item=>{
                        const isOn=(rc.sec6?.headerStats||{})[item.key]!==false;
                        return(
                          <div key={item.key} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",marginLeft:8,borderRadius:8,border:"1.5px solid "+(isOn?item.color+"44":C.border),background:isOn?item.color+"08":"#fff",cursor:"pointer",transition:"all 0.15s"}}
                            onClick={()=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,headerStats:{...(prev.sec6?.headerStats||{}),[item.key]:!isOn}}}))}>
                            <div style={{width:18,height:18,borderRadius:4,border:"2px solid "+(isOn?item.color:C.border),background:isOn?item.color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                              {isOn&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                            </div>
                            <div style={{flex:1}}>
                              <div style={{fontSize:12,fontWeight:700,color:isOn?item.color:C.muted}}>↳ {item.label}</div>
                              <div style={{fontSize:10,color:C.muted}}>Project status count card</div>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>

                {/* -- Team Leader Cards: Status Breakdown Toggle -- */}
                <div style={{background:"#fff",borderRadius:10,border:"1px solid "+C.border,padding:"14px 16px"}}>
                  <div style={{fontSize:12,fontWeight:800,color:C.text,marginBottom:4,display:"flex",alignItems:"center",gap:7}}>
                    <Ic n="user" s={13} c={C.primary}/> Team Leader Cards
                  </div>
                  <div style={{fontSize:11,color:C.muted,marginBottom:12}}>Whether to show the Running/Completed/Drop/Post Sanction/Withdraw status breakdown at the bottom of each CA card</div>
                  {(()=>{
                    const isOn=rc.sec6?.showTLStatusBreakdown!==false;
                    return(
                      <div style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:8,border:"1.5px solid "+(isOn?C.primary+"44":C.border),background:isOn?C.primary+"08":"#fff",cursor:"pointer",transition:"all 0.15s"}}
                        onClick={()=>updateRc("sec6.showTLStatusBreakdown",!isOn)}>
                        <div style={{width:18,height:18,borderRadius:4,border:"2px solid "+(isOn?C.primary:C.border),background:isOn?C.primary:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}}>
                          {isOn&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                        </div>
                        <div style={{flex:1}}>
                          <div style={{fontSize:12,fontWeight:700,color:isOn?C.text:C.muted}}>Status Breakdown Badges</div>
                          <div style={{fontSize:10,color:C.muted}}>Status count chips at the bottom of the team leader card</div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:12}}>
                  <div><label style={lbl}>Section Title</label><input style={inp} value={rc.sec6?.title||""} onChange={e=>updateRc("sec6.title",e.target.value)} placeholder="All Projects — Bank-wise Step Dashboard"/></div>
                  <div><label style={lbl}>Subtitle</label><input style={inp} value={rc.sec6?.subtitle||""} onChange={e=>updateRc("sec6.subtitle",e.target.value)} placeholder="CA-wise project tracking..."/></div>
                </div>

                {/* -- Editable Group Column Headers -- */}
                <div style={{background:"#F8FAFC",borderRadius:10,padding:"14px 16px",border:"1px solid "+C.border}}>
                  <label style={{...lbl,marginBottom:10,color:C.primary}}>Table Group Headers (Editable)</label>
                  <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:10}}>
                    <div>
                      <label style={{...lbl,fontSize:10}}>Project Details Header</label>
                      <input style={{...inp,fontSize:12}} value={(rc.sec6?.tableHeaders||{}).projectDetails||""} onChange={e=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,tableHeaders:{...(prev.sec6?.tableHeaders||{DEFAULT_HDRS:1}),projectDetails:e.target.value}}}))} placeholder="Project Details"/>
                    </div>
                    <div>
                      <label style={{...lbl,fontSize:10}}>{fmsL("FMS1 Group Header")}</label>
                      <input style={{...inp,fontSize:12,borderColor:"#FCD34D"}} value={(rc.sec6?.tableHeaders||{}).fms1Header||""} onChange={e=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,tableHeaders:{...(prev.sec6?.tableHeaders||{}),fms1Header:e.target.value}}}))} placeholder={fmsL("FMS1 — Document Collection")}/>
                    </div>
                    <div>
                      <label style={{...lbl,fontSize:10}}>{fmsL("FMS2 Group Header")}</label>
                      <input style={{...inp,fontSize:12,borderColor:"#BFDBFE"}} value={(rc.sec6?.tableHeaders||{}).fms2Header||""} onChange={e=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,tableHeaders:{...(prev.sec6?.tableHeaders||{}),fms2Header:e.target.value}}}))} placeholder={fmsL("FMS2 — Bank Processing")}/>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:8}}>
                      <div>
                        <label style={{...lbl,fontSize:10}}>{fmsL("FMS1% Label")}</label>
                        <input style={{...inp,fontSize:12,borderColor:"#FCD34D"}} value={(rc.sec6?.tableHeaders||{}).fms1Pct||""} onChange={e=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,tableHeaders:{...(prev.sec6?.tableHeaders||{}),fms1Pct:e.target.value}}}))} placeholder={fmsL("FMS1%")}/>
                      </div>
                      <div>
                        <label style={{...lbl,fontSize:10}}>{fmsL("FMS2% Label")}</label>
                        <input style={{...inp,fontSize:12,borderColor:"#BFDBFE"}} value={(rc.sec6?.tableHeaders||{}).fms2Pct||""} onChange={e=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,tableHeaders:{...(prev.sec6?.tableHeaders||{}),fms2Pct:e.target.value}}}))} placeholder={fmsL("FMS2%")}/>
                      </div>
                    </div>
                  </div>
                </div>

                {/* -- FMS1 Steps + Cell Mode -- */}
                <div style={{background:"#FFFBEB",borderRadius:10,padding:"14px 16px",border:"1.5px solid #FCD34D"}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                    <label style={{...lbl,marginBottom:0,color:"#92650A",fontSize:12}}>{fmsL("FMS1 — Steps to Show + Column Names")}</label>
                    <div style={{display:"flex",gap:6}}>
                      <button onClick={()=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,visibleFms1Steps:fms1Steps.map(s=>s.id)}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid #FCD34D",background:"#fff",cursor:"pointer",fontFamily:"inherit",color:"#92650A"}}>All</button>
                      <button onClick={()=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,visibleFms1Steps:[]}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>None</button>
                    </div>
                  </div>
                  {/* FMS1 Cell Done Mode */}
                  <div style={{marginBottom:10}}>
                    <label style={{...lbl,fontSize:10,marginBottom:6}}>{fmsL("Completed Cell Display (FMS1)")}</label>
                    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                      {[{val:"checkmark",l:"✓ Checkmark"},{val:"date",l:"📅 Date"},{val:"done_check",l:"Done✓"}].map(opt=>{
                        const active=(rc.sec6?.fms1CellDoneMode||"checkmark")===opt.val;
                        return(<button key={opt.val} onClick={()=>updateRc("sec6.fms1CellDoneMode",opt.val)} style={{padding:"4px 12px",borderRadius:7,border:"1.5px solid "+(active?"#F59E0B":C.border),background:active?"#FEF3C7":"#fff",color:active?"#92650A":C.muted,fontSize:11,fontWeight:active?700:500,cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s"}}>{opt.l}</button>);
                      })}
                    </div>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",gap:4}}>
                    {fms1Steps.map(step=>{
                      const visIds=rc.sec6?.visibleFms1Steps||fms1Steps.map(s=>s.id);
                      const isVis=visIds.includes(step.id);
                      const customLabel=(rc.sec6?.fms1StepLabels||{})[step.id]||"";
                      return(
                        <div key={step.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 8px",borderRadius:7,background:isVis?"#fff":"#FEF9E7",border:"1px solid "+(isVis?"#FCD34D":"#FEF3C7"),transition:"all 0.15s"}}>
                          <div onClick={()=>updateRcDeep(prev=>{const cur=prev.sec6?.visibleFms1Steps||fms1Steps.map(s=>s.id);const next=cur.includes(step.id)?cur.filter(x=>x!==step.id):[...cur,step.id];return{...prev,sec6:{...prev.sec6,visibleFms1Steps:next}};})}
                            style={{width:15,height:15,borderRadius:3,border:"2px solid "+(isVis?"#F59E0B":C.border),background:isVis?"#F59E0B":"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                            {isVis&&<svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                          </div>
                          {/* Original step name (read-only reference) */}
                          <span style={{fontSize:10,color:"#B45309",flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={step.name}>S{step.id} — {step.name.slice(0,28)}{step.name.length>28?"...":""}</span>
                          {/* Editable column name — replaces "S1","S2" in table header */}
                          {isVis&&(
                            <input
                              style={{width:120,padding:"3px 7px",border:"1.5px solid #F59E0B",borderRadius:5,fontSize:11,color:"#92650A",background:"#FFFBEB",outline:"none",fontFamily:"inherit",flexShrink:0,fontWeight:600}}
                              placeholder={"S"+step.id+" (col name)"}
                              value={customLabel}
                              onChange={e=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,fms1StepLabels:{...(prev.sec6?.fms1StepLabels||{}),[step.id]:e.target.value}}}))}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* -- FMS2 Steps + Cell Mode -- */}
                <div style={{background:"#EFF6FF",borderRadius:10,padding:"14px 16px",border:"1.5px solid #BFDBFE"}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                    <label style={{...lbl,marginBottom:0,color:"#1E40AF",fontSize:12}}>{fmsL("FMS2 — Steps to Show + Column Names")}</label>
                    <div style={{display:"flex",gap:6}}>
                      <button onClick={()=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,visibleFms2Steps:fms2Steps.map(s=>s.id)}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid #BFDBFE",background:"#fff",cursor:"pointer",fontFamily:"inherit",color:"#1E40AF"}}>All</button>
                      <button onClick={()=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,visibleFms2Steps:[]}}))} style={{fontSize:10,padding:"2px 8px",borderRadius:5,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>None</button>
                    </div>
                  </div>
                  {/* FMS2 Cell Done Mode */}
                  <div style={{marginBottom:10}}>
                    <label style={{...lbl,fontSize:10,marginBottom:6}}>{fmsL("Completed Cell Display (FMS2)")}</label>
                    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                      {[{val:"checkmark",l:"✓ Checkmark"},{val:"date",l:"📅 Date"},{val:"done_check",l:"Done✓"}].map(opt=>{
                        const active=(rc.sec6?.fms2CellDoneMode||"checkmark")===opt.val;
                        return(<button key={opt.val} onClick={()=>updateRc("sec6.fms2CellDoneMode",opt.val)} style={{padding:"4px 12px",borderRadius:7,border:"1.5px solid "+(active?"#2196F3":C.border),background:active?"#DBEAFE":"#fff",color:active?"#1E40AF":C.muted,fontSize:11,fontWeight:active?700:500,cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s"}}>{opt.l}</button>);
                      })}
                    </div>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",gap:4}}>
                    {fms2Steps.map(step=>{
                      const visIds=rc.sec6?.visibleFms2Steps||fms2Steps.map(s=>s.id);
                      const isVis=visIds.includes(step.id);
                      const customLabel=(rc.sec6?.fms2StepLabels||{})[step.id]||"";
                      return(
                        <div key={step.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 8px",borderRadius:7,background:isVis?"#fff":"#EBF4FF",border:"1px solid "+(isVis?"#BFDBFE":"#DBEAFE"),transition:"all 0.15s"}}>
                          <div onClick={()=>updateRcDeep(prev=>{const cur=prev.sec6?.visibleFms2Steps||fms2Steps.map(s=>s.id);const next=cur.includes(step.id)?cur.filter(x=>x!==step.id):[...cur,step.id];return{...prev,sec6:{...prev.sec6,visibleFms2Steps:next}};})}
                            style={{width:15,height:15,borderRadius:3,border:"2px solid "+(isVis?"#2196F3":C.border),background:isVis?"#2196F3":"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                            {isVis&&<svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                          </div>
                          <span style={{fontSize:10,color:"#1E40AF",flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={step.name}>S{step.id} — {step.name.slice(0,28)}{step.name.length>28?"...":""}</span>
                          {isVis&&(
                            <input
                              style={{width:120,padding:"3px 7px",border:"1.5px solid #2196F3",borderRadius:5,fontSize:11,color:"#1E40AF",background:"#EFF6FF",outline:"none",fontFamily:"inherit",flexShrink:0,fontWeight:600}}
                              placeholder={"S"+step.id+" (col name)"}
                              value={customLabel}
                              onChange={e=>updateRcDeep(prev=>({...prev,sec6:{...prev.sec6,fms2StepLabels:{...(prev.sec6?.fms2StepLabels||{}),[step.id]:e.target.value}}}))}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sec7 — Extra FMS Groups */}
          {(extraFms||[]).length>0&&(
            <div style={{background:"#fff",borderRadius:12,border:"1px solid "+C.border,padding:"18px 22px"}}>
              <SecToggle label="Extra FMS Groups — Step Completion" visible={rc.sec7?.visible!==false} onChange={v=>updateRc("sec7.visible",v)}/>
              {rc.sec7?.visible!==false&&(
                <div style={{display:"flex",flexDirection:"column",gap:14}}>
                  <div style={{fontSize:12,color:C.muted}}>Configure each custom FMS group — choose steps, bar color, cell display, and rename steps.</div>
                  {(extraFms||[]).map(fms=>{
                    const fmsCfg=(rc.sec7?.fmsConfig||{})[fms.id]||{};
                    const isOn=fmsCfg.visible!==false;
                    const fmsColor=fmsCfg.color||fms.color||"#8B5CF6";
                    const visIds=fmsCfg.visibleSteps||(fms.steps||[]).map(s=>s.id);
                    return(
                      <div key={fms.id} style={{border:"1.5px solid "+(isOn?(fms.color||"#8B5CF6"):C.border),borderRadius:10,padding:"14px 16px",background:isOn?"#FAFAFF":"#FAFAFA",transition:"all 0.15s"}}>
                        {/* FMS header toggle */}
                        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:isOn?12:0}}>
                          <div style={{display:"flex",alignItems:"center",gap:8}}>
                            <div style={{width:10,height:10,borderRadius:"50%",background:fms.color||"#8B5CF6"}}/>
                            <span style={{fontSize:13,fontWeight:700,color:C.text}}>{fms.name}</span>
                            <span style={{fontSize:10,color:C.muted}}>({(fms.steps||[]).length} steps)</span>
                          </div>
                          <div style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer"}} onClick={()=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,visible:!isOn}}}}))}>
                            <div style={{position:"relative",width:32,height:18,background:isOn?"#22C55E":"#D1D5DB",borderRadius:9,transition:"background 0.2s"}}><div style={{position:"absolute",top:2,left:isOn?16:2,width:14,height:14,borderRadius:"50%",background:"#fff",transition:"left 0.2s"}}/></div>
                            <span style={{fontSize:11,fontWeight:700,color:isOn?"#166534":C.muted}}>{isOn?"On":"Off"}</span>
                          </div>
                        </div>
                        {isOn&&(
                          <div style={{display:"flex",flexDirection:"column",gap:10}}>
                            {/* Title + Color */}
                            <div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:10,alignItems:"end"}}>
                              <div><label style={lbl}>Section Title</label><input style={inp} value={fmsCfg.title||""} onChange={e=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,title:e.target.value}}}}))} placeholder={fms.name+" — Step Completion"}/></div>
                              <div>
                                <label style={lbl}>Bar Color</label>
                                <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                                  {["#8B5CF6","#F59E0B","#2196F3","#10B981","#EF4444","#EC4899","#F97316","#1557A0"].map(c=>(
                                    <div key={c} onClick={()=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,color:c}}}}))}
                                      style={{width:20,height:20,borderRadius:"50%",background:c,cursor:"pointer",border:fmsColor===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box"}}/>
                                  ))}
                                </div>
                              </div>
                            </div>
                            {/* Show Step IDs + Cell Done Mode */}
                            <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                              <ColToggle label="Show Step IDs" checked={fmsCfg.showStepIds!==false} onChange={v=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,showStepIds:v}}}}))}/>
                              <span style={{fontSize:11,color:C.muted}}>Done Cell:</span>
                              {[{val:"checkmark",l:"✓"},{val:"date",l:"Date"},{val:"done_check",l:"Done✓"}].map(opt=>(
                                <button key={opt.val} onClick={()=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,cellDoneMode:opt.val}}}}))}
                                  style={{padding:"3px 10px",borderRadius:6,border:"1.5px solid "+((fmsCfg.cellDoneMode||"checkmark")===opt.val?(fms.color||"#8B5CF6"):C.border),background:(fmsCfg.cellDoneMode||"checkmark")===opt.val?"#F5F3FF":"#fff",color:(fmsCfg.cellDoneMode||"checkmark")===opt.val?(fms.color||"#8B5CF6"):C.muted,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>{opt.l}</button>
                              ))}
                            </div>
                            {/* Steps select */}
                            <div>
                              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6}}>
                                <label style={{...lbl,marginBottom:0}}>Steps to Show</label>
                                <div style={{display:"flex",gap:5}}>
                                  <button onClick={()=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,visibleSteps:(fms.steps||[]).map(s=>s.id)}}}}))} style={{fontSize:10,padding:"1px 7px",borderRadius:4,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>All</button>
                                  <button onClick={()=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,visibleSteps:[]}}}}))} style={{fontSize:10,padding:"1px 7px",borderRadius:4,border:"1px solid "+C.border,background:"#F8FAFC",cursor:"pointer",fontFamily:"inherit",color:C.muted}}>None</button>
                                </div>
                              </div>
                              <div style={{display:"flex",flexDirection:"column",gap:4}}>
                                {(fms.steps||[]).map(step=>{
                                  const isVis=visIds.includes(step.id);
                                  const customLabel=(fmsCfg.stepLabels||{})[step.id]||"";
                                  return(
                                    <div key={step.id} style={{display:"flex",alignItems:"center",gap:7,padding:"5px 7px",borderRadius:6,background:isVis?"#F5F3FF":"#F8FAFC",border:"1px solid "+(isVis?(fms.color||"#8B5CF6")+"55":C.border)}}>
                                      <div onClick={()=>updateRcDeep(prev=>{const cur=((prev.sec7?.fmsConfig||{})[fms.id]||{}).visibleSteps||(fms.steps||[]).map(s=>s.id);const next=cur.includes(step.id)?cur.filter(x=>x!==step.id):[...cur,step.id];return{...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,visibleSteps:next}}}};})}
                                        style={{width:14,height:14,borderRadius:3,border:"2px solid "+(isVis?(fms.color||"#8B5CF6"):C.border),background:isVis?(fms.color||"#8B5CF6"):"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                                        {isVis&&<svg width="7" height="7" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                                      </div>
                                      <span style={{fontSize:10,fontWeight:700,color:fms.color||"#8B5CF6",background:(fms.color||"#8B5CF6")+"22",padding:"1px 5px",borderRadius:3,flexShrink:0,minWidth:20,textAlign:"center"}}>S{step.id}</span>
                                      <span style={{fontSize:11,color:C.muted,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={step.name}>{step.name.slice(0,30)}{step.name.length>30?"...":""}</span>
                                      {isVis&&<input style={{width:100,padding:"2px 5px",border:"1px solid "+(fms.color||"#8B5CF6")+"44",borderRadius:4,fontSize:10,color:fms.color||"#8B5CF6",background:"#fff",outline:"none",fontFamily:"inherit",flexShrink:0}} placeholder="Display name..." value={customLabel} onChange={e=>updateRcDeep(prev=>({...prev,sec7:{...prev.sec7,fmsConfig:{...(prev.sec7?.fmsConfig||{}),[fms.id]:{...fmsCfg,stepLabels:{...(fmsCfg.stepLabels||{}),[step.id]:e.target.value}}}}}))}/>}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Preview */}
          <button style={{...btn("primary"),justifyContent:"center",padding:"11px"}} onClick={()=>onNav("reports")}>
            <Ic n="eye" s={14} c="#fff"/> Preview Reports & Analytics
          </button>
        </div>
      )}

      {/* -- PROJECT STATUS TAB -- */}
      {activeTab==="projectstatus"&&(
        <ProjectStatusSettings
          cases={cases}
          cfg={psCfgProp||getProjectStatusCfg()}
          onUpdate={onUpdateProjectStatus||(()=>{})}
        />
      )}
    </div>
  );
}


// -- LOGIN SCREEN ----------------------------------------------
function LoginScreen({onLogin, allUsers}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [showPwd,setShowPwd]=useState(false);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const handleLogin=()=>{
    if(!username.trim()||!password.trim()){setError("Please enter username and password.");return;}
    setBusy(true);setError("");
    setTimeout(()=>{
      const usersList = allUsers && allUsers.length > 0 ? allUsers : getUsersStore();
const user = usersList.find(u=>u.username.toLowerCase()===username.trim().toLowerCase()&&u.password===password.trim());
      if(user){onLogin(user);}else{setError("Invalid username or password.");setBusy(false);}
    },0);
  };
  return(
    <div style={{minHeight:"100vh",background:"linear-gradient(135deg,#0D2137 0%,#1557A0 55%,#2196F3 100%)",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'DM Sans','Segoe UI',sans-serif",padding:isMob?16:20}}>
      <div style={{position:"fixed",top:-120,right:-120,width:400,height:400,borderRadius:"50%",background:"rgba(255,255,255,0.04)",pointerEvents:"none"}}/>
      <div style={{position:"fixed",bottom:-100,left:-80,width:300,height:300,borderRadius:"50%",background:"rgba(255,255,255,0.03)",pointerEvents:"none"}}/>
      <div style={{position:"fixed",inset:0,backgroundImage:"radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",backgroundSize:"22px 22px",pointerEvents:"none"}}/>
      <div style={{width:"100%",maxWidth:420,position:"relative"}}>
        {/* RMA FINANCE brand */}
        <div style={{textAlign:"center",marginBottom:isMob?22:30}}>
          <img src={RMA_LOGO} alt="RMA FINANCE" style={{height:isMob?56:72,width:"auto",display:"block",margin:"0 auto",filter:"brightness(0) invert(1)"}}/>
          <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:10,margin:isMob?"14px auto 12px":"16px auto 14px"}}>
            <span style={{display:"block",flexShrink:0,height:1.5,width:isMob?18:40,borderRadius:2,background:"linear-gradient(90deg,rgba(251,191,36,0),#FBBF24)"}}/>
            <span style={{fontSize:isMob?9:10.5,fontWeight:800,letterSpacing:isMob?"1.5px":"3px",color:"#FBBF24",whiteSpace:"nowrap"}}>{BRAND_NAME}</span>
            <span style={{display:"block",flexShrink:0,height:1.5,width:isMob?18:40,borderRadius:2,background:"linear-gradient(90deg,#FBBF24,rgba(251,191,36,0))"}}/>
          </div>
          <div style={{fontSize:isMob?20:24,fontWeight:900,color:"#fff",letterSpacing:"-0.4px"}}>FMS Portal</div>
          <div style={{fontSize:11,color:"rgba(255,255,255,0.55)",marginTop:3,letterSpacing:"1.5px"}}>LOAN FILE MANAGEMENT SYSTEM</div>
        </div>
        <div style={{background:"#fff",borderRadius:20,padding:isMob?"24px 20px 20px":36,boxShadow:"0 24px 60px rgba(0,0,0,0.25)"}}>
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
        <div style={{textAlign:"center",marginTop:18,fontSize:11,color:"rgba(255,255,255,0.4)"}}>© {BRAND_NAME} · FMS v4.7</div>
      </div>
    </div>
  );
}
// -- BACKUP & RESTORE PANEL ----------------------------------
function BackupRestorePanel({cases,users,fms1Steps,fms2Steps,extraFms,dashboards,reportsCfg,onRestoreBackup}){
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const [status,setStatus]=useState(""); // "success"|"error"|""
  const [statusMsg,setStatusMsg]=useState("");
  const [restorePreview,setRestorePreview]=useState(null);
  const [confirmRestore,setConfirmRestore]=useState(false);
  const [dragOver,setDragOver]=useState(false);

  // -- EXPORT: saara data ek JSON file mein --
  const handleExport = () => {
    const backup = {
      version: "FMS_BACKUP_v1",
      exportedAt: new Date().toISOString(),
      exportedBy: "Admin",
      data: {
        cases: cases || [],
        users: users || [],
        fms1Steps: fms1Steps || [],
        fms2Steps: fms2Steps || [],
        extraFms: extraFms || [],
        dashboards: dashboards || [],
        reportsCfg: reportsCfg || {},
      }
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0,10);
    a.href = url;
    a.download = `FMS_Backup_${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus("success");
    setStatusMsg(`← Backup saved: FMS_Backup_${dateStr}.json`);
    setTimeout(()=>setStatus(""),4000);
  };

  // -- FILE READ --
  const readFile = (file) => {
    if(!file) return;
    if(!file.name.endsWith(".json")){
      setStatus("error"); setStatusMsg("? Upload a .json backup file only");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        if(parsed.version !== "FMS_BACKUP_v1") {
          setStatus("error"); setStatusMsg("? This is not an FMS backup file");
          return;
        }
        setRestorePreview(parsed);
        setConfirmRestore(true);
        setStatus(""); setStatusMsg("");
      } catch(err) {
        setStatus("error"); setStatusMsg("? File parse error: " + err.message);
      }
    };
    reader.readAsText(file);
  };

  const handleFileInput = (e) => readFile(e.target.files[0]);
  const handleDrop = (e) => {
    e.preventDefault(); setDragOver(false);
    readFile(e.dataTransfer.files[0]);
  };

  // -- RESTORE --
  const handleRestore = async () => {
    if(!restorePreview || !onRestoreBackup) return;
    try {
      await onRestoreBackup(restorePreview.data);
      setConfirmRestore(false);
      setRestorePreview(null);
      setStatus("success");
      setStatusMsg("? Restore complete! All data has been restored. Please refresh the page.");
    } catch(err) {
      setStatus("error"); setStatusMsg("? Restore failed: " + err.message);
    }
  };

  const stats = restorePreview?.data || {};

  return(
    <div style={{maxWidth:720}}>
      {/* Confirm Dialog */}
      {confirmRestore && restorePreview && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
          <div style={{background:"#fff",borderRadius:18,padding:"28px 32px",maxWidth:440,width:"100%",boxShadow:"0 24px 60px rgba(0,0,0,0.25)"}}>
            <div style={{width:52,height:52,background:"#FEF3C7",borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px"}}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            </div>
            <div style={{fontSize:17,fontWeight:800,color:"#1A2B45",textAlign:"center",marginBottom:8}}>Confirm Restore</div>
            <div style={{fontSize:13,color:"#6B7A99",textAlign:"center",marginBottom:18}}>
              This backup is from <strong style={{color:"#1557A0"}}>{restorePreview.exportedAt?.slice(0,10)}</strong>.<br/>
              Restoring will <strong style={{color:"#DC2626"}}>replace the current data</strong>.
            </div>
            <div style={{background:"#F8FAFC",borderRadius:10,padding:"12px 16px",marginBottom:20,display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
              {[
                {l:"Projects",v:stats.cases?.length||0,c:"#1557A0"},
                {l:"Users",v:stats.users?.length||0,c:"#6366F1"},
                {l:fmsL("FMS1 Steps"),v:stats.fms1Steps?.length||0,c:"#F59E0B"},
                {l:fmsL("FMS2 Steps"),v:stats.fms2Steps?.length||0,c:"#2196F3"},
                {l:"Extra FMS",v:stats.extraFms?.length||0,c:"#10B981"},
                {l:"Dashboards",v:stats.dashboards?.length||0,c:"#EC4899"},
              ].map(item=>(
                <div key={item.l} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",background:"#fff",borderRadius:7,border:"1px solid #E5E7EB"}}>
                  <div style={{width:8,height:8,borderRadius:"50%",background:item.c,flexShrink:0}}/>
                  <span style={{fontSize:12,color:"#374151",flex:1}}>{item.l}</span>
                  <span style={{fontSize:13,fontWeight:800,color:item.c}}>{item.v}</span>
                </div>
              ))}
            </div>
            <div style={{display:"flex",gap:10,justifyContent:"center"}}>
              <button onClick={()=>{setConfirmRestore(false);setRestorePreview(null);}} style={{padding:"10px 24px",borderRadius:9,border:"1.5px solid #DDE3EE",background:"#fff",color:"#1A2B45",fontWeight:700,fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>Cancel</button>
              <button onClick={handleRestore} style={{padding:"10px 24px",borderRadius:9,border:"none",background:"linear-gradient(135deg,#DC2626,#EF4444)",color:"#fff",fontWeight:800,fontSize:13,cursor:"pointer",fontFamily:"inherit",boxShadow:"0 4px 14px rgba(220,38,38,0.35)"}}>
                ? Yes, Restore
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{fontSize:20,fontWeight:900,color:"#1A2B45",marginBottom:4}}>Backup & Restore</div>
      <div style={{fontSize:13,color:"#6B7A99",marginBottom:24}}>Export the whole system's data or restore from a backup file</div>

      {status && (
        <div style={{padding:"12px 16px",borderRadius:10,marginBottom:20,fontSize:13,fontWeight:700,background:status==="success"?"#F0FDF4":"#FEF2F2",border:"1px solid "+(status==="success"?"#86EFAC":"#FECACA"),color:status==="success"?"#166534":"#B91C1C"}}>
          {statusMsg}
        </div>
      )}

      <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:18}}>
        {/* EXPORT CARD */}
        <div style={{background:"#fff",borderRadius:16,border:"1.5px solid #DDE3EE",padding:"24px",boxShadow:"0 4px 20px rgba(21,87,160,0.07)"}}>
          <div style={{width:44,height:44,background:"linear-gradient(135deg,#1557A0,#2196F3)",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",marginBottom:14}}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </div>
          <div style={{fontSize:15,fontWeight:800,color:"#1A2B45",marginBottom:6}}>Data Export (Backup)</div>
          <div style={{fontSize:12,color:"#6B7A99",marginBottom:16,lineHeight:1.6}}>
            All current data will be saved to a <code style={{background:"#F1F5F9",padding:"1px 5px",borderRadius:4}}>.json</code> file — projects, users, steps, dashboards, everything.
          </div>
          <div style={{background:"#F8FAFC",borderRadius:10,padding:"10px 14px",marginBottom:16}}>
            {[
              {l:"Projects",v:cases?.length||0},
              {l:"Users",v:users?.length||0},
              {l:fmsL("FMS1 Steps"),v:fms1Steps?.length||0},
              {l:fmsL("FMS2 Steps"),v:fms2Steps?.length||0},
            ].map(item=>(
              <div key={item.l} style={{display:"flex",justifyContent:"space-between",fontSize:12,color:"#374151",padding:"3px 0",borderBottom:"1px solid #F1F5F9"}}>
                <span>{item.l}</span><strong style={{color:"#1557A0"}}>{item.v} records</strong>
              </div>
            ))}
          </div>
          <button onClick={handleExport} style={{width:"100%",padding:"11px",borderRadius:9,border:"none",background:"linear-gradient(135deg,#1557A0,#2196F3)",color:"#fff",fontWeight:800,fontSize:14,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8,boxShadow:"0 4px 14px rgba(21,87,160,0.3)"}}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Download Backup
          </button>
        </div>

        {/* RESTORE CARD */}
        <div style={{background:"#fff",borderRadius:16,border:"1.5px solid #DDE3EE",padding:"24px",boxShadow:"0 4px 20px rgba(21,87,160,0.07)"}}>
          <div style={{width:44,height:44,background:"linear-gradient(135deg,#15803D,#22C55E)",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",marginBottom:14}}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          </div>
          <div style={{fontSize:15,fontWeight:800,color:"#1A2B45",marginBottom:6}}>Restore from Backup</div>
          <div style={{fontSize:12,color:"#6B7A99",marginBottom:16,lineHeight:1.6}}>
            Upload a previous backup <code style={{background:"#F1F5F9",padding:"1px 5px",borderRadius:4}}>.json</code> file — all data will be restored.
          </div>
          <div
            onDragOver={e=>{e.preventDefault();setDragOver(true);}}
            onDragLeave={()=>setDragOver(false)}
            onDrop={handleDrop}
            style={{border:"2px dashed "+(dragOver?"#2196F3":"#CBD5E1"),borderRadius:10,padding:"24px 16px",textAlign:"center",background:dragOver?"#EFF6FF":"#FAFBFF",transition:"all 0.2s",marginBottom:14,cursor:"pointer"}}
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={dragOver?"#2196F3":"#9CA3AF"} strokeWidth="1.5" style={{margin:"0 auto 8px",display:"block"}}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            <div style={{fontSize:12,color:dragOver?"#1557A0":"#6B7A99",fontWeight:600}}>
              {dragOver ? "Drop here!" : "Drag a file or select one below"}
            </div>
          </div>
          <label style={{display:"block",width:"100%",padding:"11px",borderRadius:9,border:"1.5px solid #DDE3EE",background:"#F8FAFC",color:"#374151",fontWeight:700,fontSize:13,cursor:"pointer",textAlign:"center",fontFamily:"inherit",boxSizing:"border-box"}}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{marginRight:6,verticalAlign:"middle"}}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            Select Backup File (.json)
            <input type="file" accept=".json" onChange={handleFileInput} style={{display:"none"}}/>
          </label>
        </div>
      </div>

      <div style={{marginTop:16,padding:"12px 16px",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:10,fontSize:12,color:"#92650A"}}>
        <strong>?? Important:</strong> Restoring will <strong>replace the current data</strong>. Export first, then restore. Always refresh the page after restoring.
      </div>
    </div>
  );
}
// -- ADMIN PANEL ----------------------------------------------
// Multiple Project / Case select — search + checkbox list (User Management)
function CaseMultiSelect({cases,value,onChange,error,height=190}){
  const [q,setQ]=useState("");
  const [tlF,setTlF]=useState("");      // Team Leader filter ("" = sab, "__none__" = TL khaali)
  const [onlySel,setOnlySel]=useState(false);
  const sel=Array.isArray(value)?value:[];
  const tlOf=(cs)=>String((cs&&cs.teamLeader)||"").trim();
  // TL list (naam ke saath kitne projects) — spelling/space alag ho to bhi ek hi group
  const tlOpts=useMemo(()=>{const m={};(cases||[]).forEach(cs=>{const t=tlOf(cs);if(!t)return;const k=_nk(t);if(!m[k])m[k]={label:t,n:0};m[k].n++;});return Object.entries(m).map(([k,v])=>({k,...v})).sort((a,b)=>a.label.localeCompare(b.label));},[cases]);
  const noTlN=(cases||[]).filter(cs=>!tlOf(cs)).length;
  const list=(cases||[]).filter(cs=>{
    if(tlF==="__none__"){if(tlOf(cs))return false;}
    else if(tlF&&_nk(tlOf(cs))!==tlF) return false;
    if(onlySel&&!sel.includes(cs.id)) return false;
    const t=q.trim().toLowerCase();
    return !t||(cs.clientName||"").toLowerCase().includes(t)||(cs.id||"").toLowerCase().includes(t)||(cs.clientJobCode||"").toLowerCase().includes(t)||tlOf(cs).toLowerCase().includes(t);
  });
  const toggle=(id)=>onChange(sel.includes(id)?sel.filter(x=>x!==id):[...sel,id]);
  const listIds=list.map(cs=>cs.id);
  const listSelN=listIds.filter(id=>sel.includes(id)).length;
  const allListOn=listIds.length>0&&listSelN===listIds.length;
  // Filtered list ko jodna / hatana — baaki (filter ke bahar) selection waisa hi rehta hai
  const selectList=()=>onChange([...sel,...listIds.filter(id=>!sel.includes(id))]);
  const unselectList=()=>{const set=new Set(listIds);onChange(sel.filter(id=>!set.has(id)));};
  const filtered=!!(tlF||q.trim()||onlySel);
  const chip=(on)=>({padding:"4px 10px",borderRadius:20,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",border:"1.5px solid "+(on?C.primary:C.border),background:on?C.primary:"#fff",color:on?"#fff":C.text,whiteSpace:"nowrap"});
  return(
    <div style={{border:"1.5px solid "+(error?"#EF4444":C.border),borderRadius:9,background:"#FAFBFF",overflow:"hidden"}}>
      <div style={{display:"flex",gap:8,alignItems:"center",padding:"8px 10px",borderBottom:"1px solid "+C.border,background:"#fff",flexWrap:"wrap"}}>
        <input style={{flex:1,minWidth:140,padding:"7px 10px",border:"1px solid "+C.border,borderRadius:7,fontSize:12,outline:"none",fontFamily:"inherit",boxSizing:"border-box"}} placeholder="Search client / project ID / job code / TL..." value={q} onChange={e=>setQ(e.target.value)}/>
        <select value={tlF} onChange={e=>setTlF(e.target.value)} title="Team Leader wise filter" style={{padding:"7px 8px",border:"1px solid "+(tlF?C.primary:C.border),borderRadius:7,fontSize:12,fontFamily:"inherit",color:C.text,background:tlF?"#EFF6FF":"#fff",maxWidth:220,fontWeight:tlF?700:500}}>
          <option value="">All Team Leaders ({(cases||[]).length})</option>
          {tlOpts.map(o=><option key={o.k} value={o.k}>{o.label} ({o.n})</option>)}
          {noTlN>0&&<option value="__none__">— TL set nahi — ({noTlN})</option>}
        </select>
        <span style={{fontSize:11,fontWeight:700,color:sel.length?C.primary:C.muted,whiteSpace:"nowrap"}}>{sel.length} selected</span>
        {sel.length>0&&<button type="button" onClick={()=>{if(window.confirm("Saare "+sel.length+" selected projects hata dein?"))onChange([]);}} style={{background:"none",border:"none",color:"#B91C1C",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",padding:"2px 4px"}}>Clear all</button>}
      </div>
      <div style={{display:"flex",gap:6,alignItems:"center",padding:"6px 10px",borderBottom:"1px solid "+C.border,background:"#F8FAFC",flexWrap:"wrap"}}>
        <label style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12,fontWeight:700,color:C.text,cursor:listIds.length?"pointer":"default"}}>
          <input type="checkbox" disabled={!listIds.length} checked={allListOn} ref={el=>{if(el)el.indeterminate=listSelN>0&&!allListOn;}} onChange={()=>allListOn?unselectList():selectList()} style={{width:15,height:15,cursor:"pointer"}}/>
          {allListOn?"Unselect":"Select all"} {filtered?"filtered":""} ({listIds.length})
        </label>
        <span style={{fontSize:11,color:C.muted}}>{listSelN} / {listIds.length} is list me selected</span>
        <button type="button" style={{...chip(onlySel),marginLeft:"auto"}} onClick={()=>setOnlySel(v=>!v)}>{onlySel?"✓ ":""}Sirf selected dikhao</button>
        {filtered&&<button type="button" style={chip(false)} onClick={()=>{setTlF("");setQ("");setOnlySel(false);}}>Filter hatao</button>}
      </div>
      <div style={{maxHeight:height,overflowY:"auto"}}>
        {list.length===0&&<div style={{padding:"12px",fontSize:12,color:C.muted,textAlign:"center"}}>No project found</div>}
        {list.map(cs=>{const on=sel.includes(cs.id);const tl=tlOf(cs);return(
          <label key={cs.id} style={{display:"flex",alignItems:"center",gap:9,padding:"7px 12px",cursor:"pointer",borderBottom:"1px solid #EEF1F6",background:on?"#EFF6FF":"transparent"}}>
            <input type="checkbox" checked={on} onChange={()=>toggle(cs.id)} style={{width:15,height:15,cursor:"pointer",flexShrink:0}}/>
            <span style={{fontSize:12,fontWeight:on?700:500,color:C.text,minWidth:0,wordBreak:"break-word",flex:1}}>{cs.clientName} <span style={{fontFamily:"monospace",fontSize:10,color:C.muted}}>({cs.id})</span></span>
            {tl&&<span style={{fontSize:10,fontWeight:700,color:"#5B21B6",background:"#F5F3FF",border:"1px solid #DDD6FE",borderRadius:20,padding:"1px 8px",whiteSpace:"nowrap",flexShrink:0}}>{tl}</span>}
          </label>
        );})}
      </div>
    </div>
  );
}

function AdminPanel({onBack,cases,fms1Steps:f1s,fms2Steps:f2s,extraFms,messages,onSendMessage,onMarkRead,onMarkAllRead,onDeleteMsg,currentUser,firestoreUsers,onAddUser,onUpdateUser,onDeleteUser,dashboards,reportsCfg,onRestoreBackup,isAdmin,onUpdateProjectStatus}){  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const users = firestoreUsers || getUsersStore();
  const [userQ,setUserQ]=useState("");
  const [userRoleF,setUserRoleF]=useState("");
  const [copiedId,setCopiedId]=useState(null);
  // Client ko bhejne ke liye: portal link + username + password
  const copyLogin=(u)=>{
    const txt="FMS Portal: "+window.location.origin+"\nUsername: "+u.username+"\nPassword: "+u.password+"\n(Sign in ke baad apna password badal sakte hain — Change Password)";
    const done=()=>{setCopiedId(u.id);setTimeout(()=>setCopiedId(null),1800);};
    try{navigator.clipboard.writeText(txt).then(done,()=>{window.prompt("Copy:",txt);});}catch(_){window.prompt("Copy:",txt);}
  };
  const [editId,setEditId]=useState(null);
  const [showAdd,setShowAdd]=useState(false);
  const [newUser,setNewUser]=useState({username:"",password:"",name:"",role:"user",canEdit:true,color:"#6366F1",clientCaseId:"",clientCaseIds:[]});
  // Existing user ke linked projects edit karne ke liye
  const [linkEditId,setLinkEditId]=useState(null);
  const [linkDraft,setLinkDraft]=useState([]);
  const [linkErr,setLinkErr]=useState("");
  const startLinkEdit=(u)=>{setLinkEditId(u.id);setLinkDraft(getLinkedCaseIds(u));setLinkErr("");};
  const saveLinkEdit=async(u)=>{
    if(u.role==="client"&&linkDraft.length===0){setLinkErr("Select at least one project");return;}
    const upd={...u,clientCaseIds:linkDraft,clientCaseId:u.role==="client"?(linkDraft[0]||""):(u.clientCaseId||"")};
    if(onUpdateUser) await onUpdateUser(upd);
    setLinkEditId(null);setLinkDraft([]);setLinkErr("");
  };
  const [addErr,setAddErr]=useState({});
  // -- Sheet Webhook settings (RAW DATA / RAW DATA2 auto-response) --
  const [webhookUrl,setWebhookUrl]=useState(getSheetWebhookUrl);
  const [webhookSaved,setWebhookSaved]=useState(false);
  const [webhookTesting,setWebhookTesting]=useState(false);
  const [webhookTestResult,setWebhookTestResult]=useState(null);
  const saveWebhookUrl=()=>{
    const trimmed=webhookUrl.trim();
    try{localStorage.setItem("fms_sheet_webhook_url",trimmed);}catch{} // instant local fallback
    if(saveWebhookCfg) saveWebhookCfg({url:trimmed}); // Firestore — sab Gmail/browser me shared
    setWebhookSaved(true);setTimeout(()=>setWebhookSaved(false),2000);
  };
  const testWebhook=async()=>{
    setWebhookTesting(true);setWebhookTestResult(null);
    try{
      const url=webhookUrl.trim();
      if(!url){setWebhookTestResult({ok:false,msg:"Save the URL first"});setWebhookTesting(false);return;}
      const res=await fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({type:"RAW_DATA",timestamp:new Date().toLocaleString("en-IN"),clientName:"TEST — ignore/delete this row",projectName:"Webhook Test",proposalType:"Fresh",concernedPerson:"Test",teamLeader:"",assistant:"",termLoan:"",cashCredit:"",bankGuarantee:"",letterOfCredit:"",overdraft:"",lap:"",sublimitCC:"",attachmentUrl:"",clientJobCode:""})});
      const text=await res.text();
      let data=null; try{data=JSON.parse(text);}catch{}
      if(data&&data.success){
        setWebhookTestResult({ok:true,msg:`Row added to RAW DATA — Job Code: ${data.clientJobCode||"(blank)"}`});
      }else if(data&&data.error){
        setWebhookTestResult({ok:false,msg:"Apps Script error: "+data.error});
      }else{
        setWebhookTestResult({ok:false,msg:"Unexpected response: "+text.slice(0,150)});
      }
    }catch(e){
      setWebhookTestResult({ok:false,msg:"Failed: "+e.message});
    }
    setWebhookTesting(false);
  };
  const [webhookTest2Result,setWebhookTest2Result]=useState(null);
  const [webhookTesting2,setWebhookTesting2]=useState(false);
  const testWebhookRawData2=async()=>{
    setWebhookTesting2(true);setWebhookTest2Result(null);
    try{
      const url=webhookUrl.trim();
      if(!url){setWebhookTest2Result({ok:false,msg:"Save the URL first"});setWebhookTesting2(false);return;}
      const res=await fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({type:"RAW_DATA2",timestamp:new Date().toLocaleString("en-IN"),clientJobCode:"TEST-CODE",clientName:"TEST — ignore/delete this row",projectName:"Webhook Test",banks:[{bank:"Test Bank",branch:"Test Branch",rm:"Test RM",amount:"1"},{bank:"Test Bank 2",branch:"Test Branch 2",rm:"Test RM 2",amount:"2"}]})});
      const text=await res.text();
      let data=null; try{data=JSON.parse(text);}catch{}
      if(data&&data.success){
        setWebhookTest2Result({ok:true,msg:`${data.rowsAdded} rows added to RAW DATA2 (2 test banks were sent)`});
      }else if(data&&data.error){
        setWebhookTest2Result({ok:false,msg:"Apps Script error: "+data.error});
      }else{
        setWebhookTest2Result({ok:false,msg:"Unexpected response: "+text.slice(0,150)});
      }
    }catch(e){
      setWebhookTest2Result({ok:false,msg:"Failed: "+e.message});
    }
    setWebhookTesting2(false);
  };
  // -- FMS1 step-sync test — REAL Job Code + Step chahiye (sheet me exact match hona chahiye)
  const [fms1TestJobCode,setFms1TestJobCode]=useState("");
  const [fms1TestStep,setFms1TestStep]=useState("");
  const [webhookTest3Result,setWebhookTest3Result]=useState(null);
  const [webhookTesting3,setWebhookTesting3]=useState(false);
  const testWebhookFms1=async()=>{
    setWebhookTesting3(true);setWebhookTest3Result(null);
    try{
      const url=webhookUrl.trim();
      if(!url){setWebhookTest3Result({ok:false,msg:"Save the URL first"});setWebhookTesting3(false);return;}
      if(!fms1TestJobCode.trim()||!fms1TestStep){setWebhookTest3Result({ok:false,msg:"Select both Job Code and Step"});setWebhookTesting3(false);return;}
      const stepObj=fms1Steps.find(s=>String(s.id)===String(fms1TestStep));
      const res=await fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({type:"FMS1_UPDATE",clientJobCode:fms1TestJobCode.trim(),stepName:stepObj?.name||"",stepNumber:stepObj?.id,doer:"TEST-DOER (verify then delete)",actual:new Date().toISOString().split("T")[0],remarks:"TEST — remove this remark manually"})});
      const text=await res.text();
      let data=null; try{data=JSON.parse(text);}catch{}
      if(data&&data.success){
        setWebhookTest3Result({ok:true,msg:`Written to row ${data.row} — Doer col ${data.doerCol}, Actual col ${data.actualCol}, Remark col ${data.remarkCol}. Check the sheet!`});
      }else if(data&&data.error){
        setWebhookTest3Result({ok:false,msg:"Apps Script error: "+data.error});
      }else{
        setWebhookTest3Result({ok:false,msg:"Unexpected response: "+text.slice(0,150)});
      }
    }catch(e){
      setWebhookTest3Result({ok:false,msg:"Failed: "+e.message});
    }
    setWebhookTesting3(false);
  };
  const [delConfirm,setDelConfirm]=useState(null);
  // -- FMS2 step-sync test — REAL Job Code + Bank Label + Step chahiye
  const [fms2TestJobCode,setFms2TestJobCode]=useState("");
  const [fms2TestBank,setFms2TestBank]=useState("");
  const [fms2TestStep,setFms2TestStep]=useState("");
  const [webhookTest4Result,setWebhookTest4Result]=useState(null);
  const [webhookTesting4,setWebhookTesting4]=useState(false);
  const testWebhookFms2=async()=>{
    setWebhookTesting4(true);setWebhookTest4Result(null);
    try{
      const url=webhookUrl.trim();
      if(!url){setWebhookTest4Result({ok:false,msg:"Save the URL first"});setWebhookTesting4(false);return;}
      if(!fms2TestJobCode.trim()||!fms2TestStep){setWebhookTest4Result({ok:false,msg:"Select both Job Code and Step (Bank is optional if there is only 1 bank)"});setWebhookTesting4(false);return;}
      const res=await fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({type:"FMS2_UPDATE",clientJobCode:fms2TestJobCode.trim(),bankLabel:fms2TestBank.trim(),stepNumber:Number(fms2TestStep),doer:"TEST-DOER (verify then delete)",actual:new Date().toISOString().split("T")[0],status:"NA",remarks:"TEST — remove this remark manually"})});
      const text=await res.text();
      let data=null; try{data=JSON.parse(text);}catch{}
      if(data&&data.success){
        setWebhookTest4Result({ok:true,msg:`Written to row ${data.row} — Doer col ${data.doerCol}, Actual col ${data.actualCol}, Status col ${data.statusCol}, Remark col ${data.remarkCol}. Check the sheet!`});
      }else if(data&&data.error){
        setWebhookTest4Result({ok:false,msg:"Apps Script error: "+data.error});
      }else{
        setWebhookTest4Result({ok:false,msg:"Unexpected response: "+text.slice(0,150)});
      }
    }catch(e){
      setWebhookTest4Result({ok:false,msg:"Failed: "+e.message});
    }
    setWebhookTesting4(false);
  };
  const [adminTab,setAdminTab]=useState("users"); // "users" | "messages"
  // Message compose state
  const [msgTo,setMsgTo]=useState("");
  const [msgProject,setMsgProject]=useState("");
  const [msgFms,setMsgFms]=useState("");
  const [msgStep,setMsgStep]=useState("");
  const [msgText,setMsgText]=useState("");
  const [msgSent,setMsgSent]=useState(false);
  const fms1Steps=f1s||getFms1Steps();
  const fms2Steps=f2s||getFms2Steps();
  const COLORS=["#6366F1","#F59E0B","#EC4899","#10B981","#8B5CF6","#EF4444","#0EA5E9","#F97316"];
  const { addCase: _fsAddCase, saveCase: _fsSaveCase, webhookCfg, saveWebhookCfg: _fsSaveWebhookCfg, sheetSyncCfg, saveSheetSyncCfg: _fsSaveSheetSyncCfg } = useFirestore();
  // 🔒 Import / webhook / sheet-sync ki saving admin password ke peeche (dekhna free)
  const addCase = useMemo(() => guardAdmin(_fsAddCase, "Project import karne", {throwOnCancel:true}), [_fsAddCase]);
  const saveCase = useMemo(() => guardAdmin(_fsSaveCase, "Project update karne", {throwOnCancel:true}), [_fsSaveCase]);
  const saveWebhookCfg = useMemo(() => guardAdmin(_fsSaveWebhookCfg, "Webhook URL save karne"), [_fsSaveWebhookCfg]);
  const saveSheetSyncCfg = useMemo(() => guardAdmin(_fsSaveSheetSyncCfg, "Sheet sync settings save karne"), [_fsSaveSheetSyncCfg]);
  // Firestore se webhookCfg aate hi local input state ko sync karo — ab URL
  // kisi bhi Gmail/browser me sign in karne par same dikhega (localStorage
  // sirf ek instant fallback hai, source of truth ab Firestore hai).
  useEffect(()=>{
    if(webhookCfg && typeof webhookCfg.url==="string"){
      setWebhookUrl(webhookCfg.url);
    }
  },[webhookCfg]);

  // Build all steps from all FMS for dropdown
  const allFmsGroups=[
    {id:"fms1",label:fmsL("FMS1"),steps:fms1Steps},
    {id:"fms2",label:fmsL("FMS2"),steps:fms2Steps},
    ...(extraFms||[]).map(f=>({id:"extra_"+f.id,label:f.name,steps:f.steps||[]})),
  ];
  const selFmsGroup=allFmsGroups.find(g=>g.id===msgFms)||allFmsGroups[0];

  const handleSendMsg=()=>{
    if(!msgTo||!msgText.trim()) return;
    const toUser=users.find(u=>u.id===msgTo);
    const proj=(cases||[]).find(c=>c.id===msgProject);
    const step=selFmsGroup?.steps.find(s=>String(s.id)===String(msgStep));
    onSendMessage&&onSendMessage({
      fromId:currentUser?.id||"admin",
      fromName:currentUser?.name||"Admin",
      toId:msgTo,
      toName:toUser?.name||"",
      projectId:msgProject||"",
      projectName:proj?.clientName||"",
      fmsLabel:selFmsGroup?.label||"",
      stepId:msgStep?Number(msgStep):"",
      stepName:step?.name||"",
      text:msgText.trim(),
    });
    setMsgSent(true);
    setMsgText("");setMsgStep("");
    setTimeout(()=>setMsgSent(false),2500);
  };
  const toggleEdit = async (uid, field, val) => {
    const user = users.find(u => u.id === uid);
    if (user && onUpdateUser) await onUpdateUser({...user, [field]: val});
  };
  const deleteUser = async (uid) => {
    if (onDeleteUser) await onDeleteUser(uid);
    setDelConfirm(null);
  };
  const validateNew=()=>{
    const e={};
    if(!newUser.username.trim())e.username="Required";
    else if(users.find(u=>u.username.toLowerCase()===newUser.username.toLowerCase()))e.username="Username taken";
    if(!newUser.password.trim())e.password="Required";
    if(!newUser.name.trim())e.name="Required";
    if(newUser.role==="client"&&!(newUser.clientCaseIds||[]).length)e.clientCaseId="Select at least one project";
    return e;
  };
  const addUser = async () => {
    const e = validateNew();
    if (Object.keys(e).length) { setAddErr(e); return; }
    const id = "u" + Date.now();
    const avatar = newUser.name.split(" ").map(w=>w[0]).join("").toUpperCase().slice(0,2);
    const _ids = newUser.clientCaseIds||[];
    const payload = newUser.role==="client"
      ? {...newUser, id, avatar, canEdit:false, clientCaseIds:_ids, clientCaseId:_ids[0]||""}
      : {...newUser, id, avatar, clientCaseId:"", clientCaseIds:newUser.role==="user"?_ids:[]};
    if (onAddUser) await onAddUser(payload);
    setShowAdd(false);
    setNewUser({username:"",password:"",name:"",role:"user",canEdit:true,color:"#6366F1",clientCaseId:"",clientCaseIds:[]});
    setAddErr({});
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
      <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:20,flexWrap:"wrap"}}>
        <button style={btn("ghost")} onClick={onBack}><Ic n="back" s={16} c={C.muted}/> Back</button>
        <div style={{flex:1,minWidth:isMob?"100%":180,order:isMob?1:0}}><div style={{fontSize:isMob?17:22,fontWeight:900,color:C.text}}>User Management</div><div style={{fontSize:12,color:C.muted,marginTop:2}}>Manage users — Send step messages</div></div>
        {adminTab==="users"&&<button style={btn("primary")} onClick={()=>{setShowAdd(true);setAddErr({});}}><Ic n="plus" s={14} c="#fff"/> Add User</button>}
      </div>
      {/* Admin tabs */}
<div style={{display:"flex",gap:0,marginBottom:20,background:"#F1F5F9",borderRadius:12,padding:4,width:isMob?"100%":"fit-content",maxWidth:"100%",overflowX:"auto",WebkitOverflowScrolling:"touch"}}>
  {[
    {k:"users",l:"Users",icon:"user"},
    {k:"messages",l:"Send Message",icon:"bell"},
    {k:"import",l:"Sheet Import",icon:"upload"},
    { k: "whatsapp", l: "WhatsApp", icon: "bell"},
    {k:"webhook",l:"Sheet Webhook",icon:"upload"},
    {k:"backup",l:"Backup & Restore",icon:"settings"}
  ].map(t=>(
    <button key={t.k} onClick={()=>setAdminTab(t.k)} style={{
      padding:isMob?"7px 12px":"7px 18px",
      borderRadius:9,
      border:"none",
      fontWeight:700,
      fontSize:13,
      cursor:"pointer",
      fontFamily:"inherit",
      transition:"all 0.2s",
      display:"flex",
      alignItems:"center",
      gap:6,
      whiteSpace:"nowrap",
      flexShrink:0,
      background:adminTab===t.k?"#fff":"transparent",
      color:adminTab===t.k?C.primary:C.muted,
      boxShadow:adminTab===t.k?"0 2px 8px rgba(0,0,0,0.1)":"none"
    }}>
      
      <Ic n={t.icon} s={13} c={adminTab===t.k?C.primary:C.muted}/>
      {t.l}

      {t.k==="messages" && (messages||[]).length>0 && (
        <span style={{
          fontSize:10,
          fontWeight:800,
          background:"#2196F3",
          color:"#fff",
          padding:"1px 6px",
          borderRadius:20
        }}>
          {(messages||[]).length}
        </span>
      )}
    </button>
  ))}
</div>
{/* IMPORT TAB */}
{adminTab === "import" && (
  <Suspense fallback={_LazyLoading}>
  <ImportFromSheet
    onImport={async (newCase) => {
      await addCase(newCase);
      ensureClientLogin(newCase, users, [...(cases||[]), newCase], onAddUser, onUpdateUser); // client login apne aap
    }}
    onUpdateExisting={async (updatedCase) => {
      await saveCase(updatedCase);
    }}
    onBack={() => setAdminTab("users")}
    fms1Steps={getFms1Steps()}
    fms2Steps={getFms2Steps()}
    existingCases={cases}
    sheetSyncCfg={sheetSyncCfg}
    onSaveSheetSyncCfg={saveSheetSyncCfg}
    onStatusSync={async (updates) => {
      // updates = { project: {caseId: status}, banks: {caseId: {bankIndex: status}} }
      // (Backward-compatible: agar seedha { caseId: status } bheja gaya ho — purana format —
      // to sirf project-level treat karo.)
      // Dash Sheets auto-sync ON ho to status wahi se aata hai — FMS step-completion
      // wala Running/Completed auto-status usko overwrite na kare.
      { const _pc=getProjectStatusCfg(); if(_pc?.dashSync?.autoSync&&dashSyncHasUrls(_pc)) return; }
      const isNewFormat = updates && (updates.project || updates.banks);
      const projectUpdates = isNewFormat ? (updates.project || {}) : (updates || {});
      const bankUpdates    = isNewFormat ? (updates.banks   || {}) : {};

      const currentCfg = getProjectStatusCfg();
      const newStatuses = { ...(currentCfg.statuses || {}) };

      Object.entries(projectUpdates).forEach(([caseId, status]) => {
        newStatuses[caseId] = {
          ...(newStatuses[caseId] || {}),
          projectStatus: status,
        };
      });

      Object.entries(bankUpdates).forEach(([caseId, bankMap]) => {
        newStatuses[caseId] = {
          ...(newStatuses[caseId] || {}),
          banks: {
            ...((newStatuses[caseId] || {}).banks || {}),
            ...bankMap,
          },
        };
      });

      const newCfg = { ...currentCfg, statuses: newStatuses };
      if (onUpdateProjectStatus) {
        onUpdateProjectStatus(newCfg);
      } else {
        console.error("onUpdateProjectStatus prop missing on AdminPanel — status update was not saved");
      }
    }}
  />
  </Suspense>
)}

{adminTab === "whatsapp" && (
  <Suspense fallback={_LazyLoading}>
  <WhatsAppSettings
    fms1Steps={fms1Steps}
    fms2Steps={fms2Steps}
    cases={cases}
    isAdmin={currentUser?.role === "admin"}
  />
  </Suspense>
)}
{adminTab === "webhook" && (
  <div style={{maxWidth:640}}>
    <div style={{fontSize:15,fontWeight:800,color:C.text,marginBottom:6}}>📤 Google Sheet Response Webhook</div>
    <div style={{fontSize:13,color:C.muted,marginBottom:20,lineHeight:1.7}}>
      On submitting "New Project" (Form1) the response is appended automatically to the <strong>RAW DATA</strong> sheet, and on submitting "Add More Banks" (Form2) to the <strong>RAW DATA2</strong> sheet — in the exact order of your existing sheet's column headers, always right after the last row (no overwrite). Adding multiple banks at once creates a separate row for each. The <strong>Client Job Code</strong> (e.g. "HOACPL-F25F-TL01") is generated automatically in the sheet and also saved in the FMS Portal — it stays the same in both places.
    </div>

    <div style={{background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:10,padding:"14px 18px",marginBottom:20}}>
      <div style={{fontSize:13,fontWeight:800,color:"#92650A",marginBottom:8}}>⚙️ Setup (one-time)</div>
      <div style={{fontSize:12,color:"#78350F",lineHeight:1.9}}>
        1. Open your Google Sheet (the one with RAW DATA and RAW DATA2 tabs) → <b>Extensions → Apps Script</b><br/>
        2. Paste the code given below (after removing all the old code) — it adds rows to the correct tab with the correct columns automatically<br/>
        3. <b>Deploy → New deployment → Web app</b> — "Execute as: Me", "Who has access: Anyone" → Deploy<br/>
        4. Paste the URL you get below and click "Save", then verify with "Test"
      </div>
    </div>

    <div style={{marginBottom:20}}>
      <label style={lbl}>Web App URL</label>
      <div style={{display:"flex",gap:10}}>
        <input style={{...inpA("webhook"),flex:1}} value={webhookUrl} onChange={e=>setWebhookUrl(e.target.value)} placeholder="https://script.google.com/macros/s/XXXXXXX/exec"/>
        <button style={btn(webhookSaved?"success":"primary")} onClick={saveWebhookUrl}>{webhookSaved?"Saved!":"Save"}</button>
      </div>
      <div style={{display:"flex",alignItems:"center",gap:10,marginTop:12,flexWrap:"wrap"}}>
        <button style={btn("outline")} onClick={testWebhook} disabled={webhookTesting}>{webhookTesting?"⏳ Testing...":"🧪 Test RAW DATA"}</button>
        {webhookTestResult&&(
          <span style={{fontSize:12,fontWeight:700,color:webhookTestResult.ok?"#166534":"#B91C1C"}}>{webhookTestResult.ok?"✅":"❌"} {webhookTestResult.msg}</span>
        )}
      </div>
      <div style={{display:"flex",alignItems:"center",gap:10,marginTop:8,flexWrap:"wrap"}}>
        <button style={btn("outline")} onClick={testWebhookRawData2} disabled={webhookTesting2}>{webhookTesting2?"⏳ Testing...":"🧪 Test RAW DATA2 (2 banks)"}</button>
        {webhookTest2Result&&(
          <span style={{fontSize:12,fontWeight:700,color:webhookTest2Result.ok?"#166534":"#B91C1C"}}>{webhookTest2Result.ok?"✅":"❌"} {webhookTest2Result.msg}</span>
        )}
      </div>
      <div style={{marginTop:16,padding:"12px 14px",background:"#F5F3FF",border:"1px solid #DDD6FE",borderRadius:8}}>
        <div style={{fontSize:12,fontWeight:800,color:"#5B21B6",marginBottom:8}}>🧪 Test FMS1 Step Sync — needs a REAL Job Code (must match the sheet exactly)</div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <input style={{...inpA("fms1test"),width:180,flexShrink:0}} value={fms1TestJobCode} onChange={e=>setFms1TestJobCode(e.target.value)} placeholder="e.g. HOACPL-F25F-TL01"/>
          <select style={{...sel,width:220,fontSize:12}} value={fms1TestStep} onChange={e=>setFms1TestStep(e.target.value)}>
            <option value="">-- Select step --</option>
            {fms1Steps.map(s=><option key={s.id} value={s.id}>S{s.id} — {s.name.slice(0,40)}</option>)}
          </select>
          <button style={btn("outline")} onClick={testWebhookFms1} disabled={webhookTesting3}>{webhookTesting3?"⏳ Testing...":"Test"}</button>
        </div>
        {webhookTest3Result&&(
          <div style={{marginTop:8,fontSize:12,fontWeight:700,color:webhookTest3Result.ok?"#166534":"#B91C1C"}}>{webhookTest3Result.ok?"✅":"❌"} {webhookTest3Result.msg}</div>
        )}
      </div>
      <div style={{marginTop:12,padding:"12px 14px",background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:8}}>
        <div style={{fontSize:12,fontWeight:800,color:"#1E40AF",marginBottom:8}}>🧪 Test FMS2 Step Sync — needs a REAL Job Code (must match the sheet exactly)</div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <input style={{...inpA("fms2testjc"),width:180,flexShrink:0}} value={fms2TestJobCode} onChange={e=>setFms2TestJobCode(e.target.value)} placeholder="e.g. GPL-F26F-TL102"/>
          <input style={{...inpA("fms2testbank"),width:180,flexShrink:0}} value={fms2TestBank} onChange={e=>setFms2TestBank(e.target.value)} placeholder="Bank Name (if 1+ banks)"/>
          <select style={{...sel,width:220,fontSize:12}} value={fms2TestStep} onChange={e=>setFms2TestStep(e.target.value)}>
            <option value="">-- Select step --</option>
            {fms2Steps.map(s=><option key={s.id} value={s.id}>S{s.id} — {s.name.slice(0,40)}</option>)}
          </select>
          <button style={btn("outline")} onClick={testWebhookFms2} disabled={webhookTesting4}>{webhookTesting4?"⏳ Testing...":"Test"}</button>
        </div>
        {webhookTest4Result&&(
          <div style={{marginTop:8,fontSize:12,fontWeight:700,color:webhookTest4Result.ok?"#166534":"#B91C1C"}}>{webhookTest4Result.ok?"✅":"❌"} {webhookTest4Result.msg}</div>
        )}
      </div>
    </div>

    <div style={{border:"1px solid "+C.border,borderRadius:10,overflow:"hidden"}}>
      <div style={{background:"#F8FAFC",padding:"10px 16px",fontWeight:700,fontSize:13,color:C.text}}>📋 Apps Script Code (copy-paste)</div>
      <pre style={{margin:0,padding:16,background:"#0D2137",color:"#CBD5E1",fontSize:11,fontFamily:"monospace",overflowX:"auto",lineHeight:1.6}}>{`/**
 * FMS Portal -> Google Sheet Response Webhook (STANDALONE + BATCHED + STRONG RETRY
 * + FMS1/FMS2 STEP SYNC + LOG + MAIL ON RAW DATA/RAW DATA2)
 * ------------------------------------------------------------------------------------
 * NEW: RAW DATA / RAW DATA2 me row likhne ke TURANT BAAD, isi script ke
 * andar seedha mail bhi bhej diya jata hai — Team Leader email lookup,
 * subject line, HTML formatting, Form2 ka multi-bank de-dupe (ek
 * submission = ek hi email) — sab EXACTLY wahi rules jo pehle wale mail
 * script me the, koi change nahi. Sirf TRIGGER MECHANISM badla hai:
 * pehle ek "onFormSubmitRouter" edit-trigger pe depend tha, jo kabhi
 * fire nahi hota jab data PROGRAMMATICALLY (appendRow/setValues se)
 * likha jata hai — yeh Google Apps Script ki apni limitation hai
 * (installable edit-triggers sirf HUMAN UI-edits pe fire hote hain,
 * kisi bhi script se programmatic write pe nahi, chahe same project
 * ho ya alag). Ab yeh dependency hata di gayi hai — mail seedha isi
 * webhook call ke andar bhejta hai, turant.
 *
 * Mail-log ("Mail Log" sheet) bhi ab SEEDHA sheet me likhta hai (pehle
 * CacheService buffer + alag flushMailLogs() trigger use hota tha —
 * lekin CacheService cache HAR SCRIPT PROJECT ke liye ALAG-ALAG hota
 * hai, isliye agar flushMailLogs() kisi doosre/purane script project
 * me chal raha ho, to woh humare is naye script ke logs kabhi dekh hi
 * nahi payega. Ab direct-write se yeh guarantee hai ki log turant
 * "Mail Log" sheet me chala jaye, koi separate trigger ki zaroorat nahi.)
 *
 * Mail sirf RAW DATA (Form1 — Project Initiation) aur RAW DATA2 (Form2 —
 * Submission to Bank) ke liye trigger hota hai, jaisa pehle tha. Mail
 * FAIL bhi ho jaye to bhi RAW_DATA/RAW_DATA2 webhook ka main response
 * (Job Code generation waala) kabhi break nahi hoga — mail try/catch me
 * wrapped hai.
 *
 * SETUP:
 * 1. https://script.google.com -> "FMS Portal Webhook" project kholo
 * 2. SPREADSHEET_ID confirm karo (neeche)
 * 3. Yeh poora code paste karo (purana pura hataake)
 * 4. Deploy -> Manage deployments -> pencil -> New version -> Deploy
 * 5. FMS Portal me test karo — ab RAW DATA/RAW DATA2 me row add hote hi
 *    Team Leader ko mail bhi jayega
 */

var SPREADSHEET_ID = "1wntVR5g-Allm2cuZDlX0Wteo3ggnYVuRwgnlFAHkWZ4"; // <-- confirm apna Sheet ID

/***** MAIL CONFIG (purana wala hi) *****/
var FORM1_SHEET_NAME = "RAW DATA";
var TEAM_MATRIX_SHEET = "TeamMatrix";
var STEP_MATRIX_SHEET = "StepMatrix";
var MAIL_LOG_SHEET = "Mail Log";
var FIXED_CC = "rmafinstatus@gmail.com";

function getClientInitials(name) {
  return String(name || "").trim().split(/\\s+/).filter(Boolean)
    .map(function (w) { return w[0]; }).join("").toUpperCase();
}

function withRetry(fn, maxAttempts, baseDelayMs) {
  maxAttempts = maxAttempts || 5;
  baseDelayMs = baseDelayMs || 2000;
  var lastErr;
  for (var attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return fn();
    } catch (err) {
      lastErr = err;
      var msg = String((err && err.message) || err);
      var isTransient =
        msg.indexOf("timed out") >= 0 ||
        msg.indexOf("Timed out") >= 0 ||
        msg.indexOf("Service invoked too many times") >= 0 ||
        msg.indexOf("Internal error") >= 0 ||
        msg.indexOf("try again") >= 0 ||
        msg.indexOf("Exception: Service error") >= 0;
      if (!isTransient || attempt === maxAttempts) throw err;
      var delay = baseDelayMs * Math.pow(2, attempt - 1);
      Utilities.sleep(delay);
    }
  }
  throw lastErr;
}

function openSheetSafely() {
  return withRetry(function () {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  });
}

function findSheet(ss, nameVariants) {
  return withRetry(function () {
    for (var i = 0; i < nameVariants.length; i++) {
      var sh = ss.getSheetByName(nameVariants[i]);
      if (sh) return sh;
    }
    var all = ss.getSheets();
    var normalize = function (s) { return String(s).replace(/\\s+/g, "").toLowerCase(); };
    var targets = nameVariants.map(normalize);
    for (var j = 0; j < all.length; j++) {
      if (targets.indexOf(normalize(all[j].getName())) >= 0) return all[j];
    }
    var availableNames = all.map(function (s) { return s.getName(); }).join(", ");
    throw new Error("Sheet tab nahi mili. Dhoonda: [" + nameVariants.join(", ") + "]. Available tabs: [" + availableNames + "].");
  });
}

function getLastRowSafely(sh) {
  return withRetry(function () {
    SpreadsheetApp.flush();
    return sh.getLastRow();
  });
}

function appendRowSafely(sh, row) {
  return withRetry(function () {
    sh.appendRow(row);
    SpreadsheetApp.flush();
  });
}

function setValuesSafely(sh, startRow, rows) {
  return withRetry(function () {
    sh.getRange(startRow, 1, rows.length, rows[0].length).setValues(rows);
    SpreadsheetApp.flush();
  });
}

function getAllValuesSafely(sh) {
  return withRetry(function () {
    SpreadsheetApp.flush();
    return sh.getDataRange().getValues();
  });
}

function setCellSafely(sh, row1, col1, value) {
  return withRetry(function () {
    var range = sh.getRange(row1, col1);
    range.setDataValidation(null);
    range.setValue(value);
    SpreadsheetApp.flush();
  });
}

// ============================================================
//  Shared: "Doer" header row + Client Job Code column finder
// ============================================================
function findHeaderRow(data) {
  for (var r = 0; r < Math.min(data.length, 20); r++) {
    var hasDoer = data[r].some(function (c) { return String(c).trim().toLowerCase() === "doer"; });
    if (hasDoer) return r;
  }
  return -1;
}

function findJobCodeCol(data, headerRowIdx) {
  for (var rr = Math.max(0, headerRowIdx - 2); rr <= Math.min(data.length - 1, headerRowIdx + 2); rr++) {
    for (var c = 0; c < data[rr].length; c++) {
      var v = String(data[rr][c] || "").trim().toLowerCase();
      if (v.indexOf("job code") >= 0 || v === "client job code") return c;
    }
  }
  return -1;
}

// "Step N" literal text dhoondo (row0 ke aas-paas, header row se upar) —
// phir wahan se FORWARD scan karke header row me agla "Doer" cell dhoondo.
function findDoerColByStepNumber(data, headerRowIdx, stepNumber) {
  var stepPattern = new RegExp("^step\\\\s*" + stepNumber + "\\\\s*$", "i");
  var labelCol = -1;
  var searchFrom = Math.max(0, headerRowIdx - 8);
  for (var r = searchFrom; r < headerRowIdx && labelCol < 0; r++) {
    for (var c = 0; c < data[r].length; c++) {
      if (stepPattern.test(String(data[r][c] || "").trim())) { labelCol = c; break; }
    }
  }
  if (labelCol < 0) {
    throw new Error("Sheet me 'Step " + stepNumber + "' label nahi mila.");
  }
  for (var c2 = labelCol; c2 < labelCol + 5 && c2 < data[headerRowIdx].length; c2++) {
    if (String(data[headerRowIdx][c2] || "").trim().toLowerCase() === "doer") return c2;
  }
  throw new Error("Step " + stepNumber + " ('Step " + stepNumber + "' column " + (labelCol + 1) + " par mila) ke aas-paas 'Doer' column nahi mila.");
}

// ============================================================
//  FMS1_UPDATE — Doer+2=Actual, Doer+4=Remark (fixed, CSV-verified)
// ============================================================
function findFms1WriteTarget(sh, clientJobCode, stepNumber) {
  var data = getAllValuesSafely(sh);
  var headerRowIdx = findHeaderRow(data);
  if (headerRowIdx < 0) throw new Error("FMS1 sheet me 'Doer' wala header row nahi mila.");
  var jobCodeCol = findJobCodeCol(data, headerRowIdx);
  if (jobCodeCol < 0) throw new Error("FMS1 sheet me 'Client Job Code' column nahi mila.");
  var targetRowIdx = -1;
  for (var r2 = headerRowIdx + 1; r2 < data.length; r2++) {
    if (String(data[r2][jobCodeCol] || "").trim() === String(clientJobCode || "").trim()) {
      targetRowIdx = r2;
      break;
    }
  }
  if (targetRowIdx < 0) throw new Error("FMS1 sheet me Job Code \\"" + clientJobCode + "\\" wali row nahi mili.");
  var doerCol = findDoerColByStepNumber(data, headerRowIdx, stepNumber);
  return {
    row1: targetRowIdx + 1,
    doerCol1: doerCol + 1,
    actualCol1: doerCol + 3,
    remarkCol1: doerCol + 5,
  };
}

// ============================================================
//  FMS2_UPDATE — Actual/Status/Remark label-search within group range
// ============================================================
function findFms2WriteTarget(sh, clientJobCode, bankLabel, stepNumber) {
  var data = getAllValuesSafely(sh);
  var headerRowIdx = findHeaderRow(data);
  if (headerRowIdx < 0) throw new Error("FMS2 sheet me 'Doer' wala header row nahi mila.");

  var jobCodeCol = -1, bankCol = -1;
  for (var rr = Math.max(0, headerRowIdx - 2); rr <= Math.min(data.length - 1, headerRowIdx + 2); rr++) {
    for (var c = 0; c < data[rr].length; c++) {
      var v = String(data[rr][c] || "").trim().toLowerCase();
      if (jobCodeCol < 0 && v.indexOf("job code") >= 0) jobCodeCol = c;
      if (bankCol < 0 && v.indexOf("bank") >= 0 && v.indexOf("name") >= 0) bankCol = c;
    }
  }
  if (jobCodeCol < 0) throw new Error("FMS2 sheet me 'Client Job Code' column nahi mila.");
  if (bankCol < 0) throw new Error("FMS2 sheet me 'Bank Name & Branch Name' column nahi mila.");

  var candidates = [];
  for (var r2 = headerRowIdx + 1; r2 < data.length; r2++) {
    if (String(data[r2][jobCodeCol] || "").trim() === String(clientJobCode || "").trim()) {
      candidates.push(r2);
    }
  }
  if (candidates.length === 0) throw new Error("FMS2 sheet me Job Code \\"" + clientJobCode + "\\" wali koi row nahi mili.");

  var normalize = function (s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); };
  var targetBankNorm = normalize(bankLabel);
  var targetRowIdx = -1;
  if (candidates.length === 1) {
    targetRowIdx = candidates[0];
  } else {
    var bestScore = -1;
    for (var i = 0; i < candidates.length; i++) {
      var rowBankNorm = normalize(data[candidates[i]][bankCol]);
      var score = 0;
      if (rowBankNorm === targetBankNorm) score = 100;
      else if (targetBankNorm && (rowBankNorm.indexOf(targetBankNorm) >= 0 || targetBankNorm.indexOf(rowBankNorm) >= 0)) score = 50;
      if (score > bestScore) { bestScore = score; targetRowIdx = candidates[i]; }
    }
    if (bestScore < 50) throw new Error("FMS2 sheet me Job Code \\"" + clientJobCode + "\\" ki " + candidates.length + " rows mili, lekin Bank \\"" + bankLabel + "\\" se koi achha match nahi mila.");
  }

  var groupStartCol = findDoerColByStepNumber(data, headerRowIdx, stepNumber);
  var groupEndColExclusive = data[headerRowIdx].length;
  for (var c3 = groupStartCol + 1; c3 < data[headerRowIdx].length; c3++) {
    if (String(data[headerRowIdx][c3] || "").trim().toLowerCase() === "doer") { groupEndColExclusive = c3; break; }
  }

  var actualCol = -1, statusCol = -1, remarkCol = -1;
  for (var cc2 = groupStartCol; cc2 < groupEndColExclusive; cc2++) {
    var label = String(data[headerRowIdx][cc2] || "").trim().toLowerCase();
    if (label === "actual" && actualCol < 0) actualCol = cc2;
    if (label === "status" && statusCol < 0) statusCol = cc2;
    if (label === "remark" && remarkCol < 0) remarkCol = cc2;
  }
  if (actualCol < 0) throw new Error("Step " + stepNumber + " ke group me 'Actual' column nahi mila.");
  if (statusCol < 0) throw new Error("Step " + stepNumber + " ke group me 'Status' column nahi mila.");
  if (remarkCol < 0) throw new Error("Step " + stepNumber + " ke group me 'Remark' column nahi mila.");

  return {
    row1: targetRowIdx + 1,
    doerCol1: groupStartCol + 1,
    actualCol1: actualCol + 1,
    statusCol1: statusCol + 1,
    remarkCol1: remarkCol + 1,
  };
}

/***** ================== MAIL LOGIC (purana wala, unchanged) ================== *****/

function getRowObject_(sheet, rowNumber) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var values  = sheet.getRange(rowNumber, 1, 1, lastCol).getDisplayValues()[0];
  var rowObj = {};
  headers.forEach(function (h, i) { rowObj[h] = values[i]; });
  return { headers: headers, rowObj: rowObj };
}

function findRowByCode_(sheet, codeHeader, codeValue) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var colIndex = headers.indexOf(codeHeader);
  if (colIndex === -1) return 0;
  var nRows = Math.max(sheet.getLastRow() - 1, 0);
  if (nRows === 0) return 0;
  var vals = sheet.getRange(2, colIndex + 1, nRows, 1).getDisplayValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === String(codeValue).trim()) return i + 2;
  }
  return 0;
}

function getTeamLeaderEmail_(leaderName) {
  if (!leaderName) return "";
  var ss = openSheetSafely();
  var sh = ss.getSheetByName(TEAM_MATRIX_SHEET);
  if (!sh) return "";
  var data = sh.getDataRange().getValues(); // A: Name, B: Email
  for (var i = 1; i < data.length; i++) {
    var name = (data[i][0] || "").toString().trim().toLowerCase();
    if (name && name === leaderName.toString().trim().toLowerCase()) {
      return (data[i][1] || "").toString().trim();
    }
  }
  return "";
}

function buildSummaryTable_(rowObj) {
  return "" +
    "<h3>Project Summary</h3>" +
    '<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;">' +
    "<tr><td><b>Client Name</b></td><td>" + escapeHtml_(rowObj["Client Name"] || "") + "</td></tr>" +
    "<tr><td><b>Project Name</b></td><td>" + escapeHtml_(rowObj["Project Name"] || "") + "</td></tr>" +
    "<tr><td><b>Proposal Type</b></td><td>" + escapeHtml_(rowObj["Proposal Type"] || "") + "</td></tr>" +
    "<tr><td><b>Concerned Person</b></td><td>" + escapeHtml_(rowObj["Concerned Person"] || "") + "</td></tr>" +
    "<tr><td><b>Team Leader</b></td><td>" + escapeHtml_(rowObj["Team Leader"] || "") + "</td></tr>" +
    "<tr><td><b>Team Engaged</b></td><td>" + escapeHtml_(rowObj["Team Engaged"] || "") + "</td></tr>" +
    "<tr><td><b>Total Loan Amount</b></td><td>" + escapeHtml_(rowObj["Total Loan Amount"] || "") + "</td></tr>" +
    "<tr><td><b>Sublimit of CC</b></td><td>" + escapeHtml_(rowObj["Sublimit of CC (LC/BG/WCDL) Amt (Cr)"] || "") + "</td></tr>" +
    "<tr><td><b>Attachment</b></td><td>" + (rowObj["Attachment URL"] ? '<a href="' + rowObj["Attachment URL"] + '">Open</a>' : "-") + "</td></tr>" +
    "<tr><td><b>Client Job Code</b></td><td>" + escapeHtml_(rowObj["Client Job Code"] || "") + "</td></tr>" +
    "</table>";
}

function footerHtml_() {
  return '<div style="margin-top:14px;padding-top:10px;border-top:1px solid #eee;font-size:12px;color:#555;line-height:1.6;">' +
    '<div style="font-weight:600;">RMA Finance Status Team</div>' +
    '<div>For queries, contact us at <a href="mailto:rmafinstatus@gmail.com">rmafinstatus@gmail.com</a></div>' +
    "</div>";
}

function escapeHtml_(s) {
  return String(s || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function findForm2SubmissionRows_(sheet, jobCode, ts) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var nRows = Math.max(sheet.getLastRow() - 1, 0);
  if (nRows === 0) return [];
  var all = sheet.getRange(2, 1, nRows, lastCol).getDisplayValues();

  var idx = function (h) { return headers.indexOf(h); };
  var codeCol = idx("Client Job Code");
  var tsCol = idx("Timestamp");
  if (codeCol === -1 || tsCol === -1) return [];

  var jc = String(jobCode).trim();
  var tsv = String(ts).trim();

  var matches = [];
  for (var i = 0; i < all.length; i++) {
    var r = all[i];
    if (String(r[codeCol]).trim() === jc && String(r[tsCol]).trim() === tsv) {
      var obj = {};
      headers.forEach(function (h, j) { obj[h] = r[j]; });
      matches.push(obj);
    }
  }
  return matches;
}

function alreadyMailed_(key) {
  var ss = openSheetSafely();
  var sh = ss.getSheetByName(MAIL_LOG_SHEET);
  if (!sh) return false;
  var vals = sh.getDataRange().getValues(); // [Timestamp, Row, To, CC, Subject, Status, Note]
  for (var i = 1; i < vals.length; i++) {
    var note = String(vals[i][6] || "").trim();
    var status = String(vals[i][5] || "").trim().toUpperCase();
    if (note === key && status === "SENT") return true;
  }
  return false;
}

// *** CHANGED: ab seedha "Mail Log" sheet me likhta hai (CacheService
// buffer + alag flush-trigger ki jagah), taaki alag script project me
// log turant reliably chala jaye — bina kisi separate flush trigger ke ***
function logMail_(row, to, cc, subject, status, note) {
  try {
    var ss = openSheetSafely();
    var sh = ss.getSheetByName(MAIL_LOG_SHEET);
    if (!sh) {
      sh = ss.insertSheet(MAIL_LOG_SHEET);
      sh.appendRow(["Timestamp", "Row", "To", "CC", "Subject", "Status", "Note"]);
    }
    appendRowSafely(sh, [new Date(), row, to, cc, subject, status, note]);
  } catch (e) {
    // Never let logging crash main execution
  }
}

function sendMail_(row, to, subject, html, plain, formName) {
  try {
    var recipient = to && to.trim() ? to.trim() : FIXED_CC;
    var cc = recipient === FIXED_CC ? "" : FIXED_CC;
    MailApp.sendEmail({ to: recipient, cc: cc, subject: subject, htmlBody: html, body: plain });
    logMail_(row, recipient, cc, subject, "SENT", formName);
  } catch (err) {
    logMail_(row, to || FIXED_CC, FIXED_CC, subject, "ERROR", String(err));
  }
}

function sendMailWithKey_(row, to, subject, html, plain, formName, key) {
  try {
    var recipient = to && to.trim() ? to.trim() : FIXED_CC;
    var cc = recipient === FIXED_CC ? "" : FIXED_CC;
    MailApp.sendEmail({ to: recipient, cc: cc, subject: subject, htmlBody: html, body: plain });
    logMail_(row, recipient, cc, subject, "SENT", key);
  } catch (err) {
    logMail_(row, to || FIXED_CC, FIXED_CC, subject, "ERROR", String(err));
  }
}

/***** FORM 1 – Project Initiation (RAW DATA) — purana logic, unchanged ******/
function handleForm1(sheet, row) {
  var got = getRowObject_(sheet, row);
  var rowObj = got.rowObj;

  var clientName = rowObj["Client Name"];
  var jobCode = rowObj["Client Job Code"];
  var teamLeader = rowObj["Team Leader"];
  var teamLeaderEmail = getTeamLeaderEmail_(teamLeader);

  if (!teamLeaderEmail) { logMail_(row, "", FIXED_CC, "Form1 Init", "SKIPPED", "No Team Leader Email"); return; }

  var subject = "Project Initiation – " + clientName + " – " + jobCode;
  var greeting = "<p>Dear " + escapeHtml_(teamLeader) + ",</p>" +
    "<p>A new project has been initiated under your leadership. Please find the details below.</p>";

  var html = greeting + buildSummaryTable_(rowObj) + footerHtml_();
  var plain = "Dear " + teamLeader + ",\\n\\nProject Initiation for " + clientName + " (" + jobCode + ").";

  sendMail_(row, teamLeaderEmail, subject, html, plain, "Form1");
}

/***** FORM 2 – Submission to Bank (RAW DATA2, multi-line -> one email) — purana logic, unchanged *****/
function handleForm2(sheet, row) {
  var got = getRowObject_(sheet, row);
  var rowObj = got.rowObj;

  var jobCode = rowObj["Client Job Code"];
  var ts = rowObj["Timestamp"];

  var ss = openSheetSafely();
  var rawData = ss.getSheetByName(FORM1_SHEET_NAME);
  if (!rawData) { logMail_(row, "", FIXED_CC, "Form2 Bank", "SKIPPED", "RAW DATA sheet nahi mila"); return; }

  var dbRow = findRowByCode_(rawData, "Client Job Code", jobCode);
  if (!dbRow) { logMail_(row, "", FIXED_CC, "Form2 Bank", "SKIPPED", "Code not found in RAW DATA: " + jobCode); return; }

  var baseGot = getRowObject_(rawData, dbRow);
  var baseData = baseGot.rowObj;
  var clientName = baseData["Client Name"];
  var teamLeader = baseData["Team Leader"];
  var teamLeaderEmail = getTeamLeaderEmail_(teamLeader);

  var dedupeKey = "Form2|" + jobCode + "|" + ts;
  if (alreadyMailed_(dedupeKey)) {
    logMail_(row, teamLeaderEmail, FIXED_CC, "(dup) Project Status Update – " + clientName + " – " + jobCode, "SKIPPED", dedupeKey);
    return;
  }

  var submissionRows = findForm2SubmissionRows_(sheet, jobCode, ts);
  if (!submissionRows.length) submissionRows.push(rowObj);

  var subject = "Project Status Update – " + clientName + " – " + jobCode;

  var rowsHtml = submissionRows.map(function (r) {
    var bank = r["Bank Name"] || "";
    var branch = r["Branch Name"] || "";
    var rm = r["Bank Relationship Manager"] || "";
    var att = r["Attachment"] ? '<a href="' + r["Attachment"] + '">Open</a>' : "-";
    return "<tr>" +
      '<td style="padding:6px 10px;border:1px solid #eee;">' + escapeHtml_(bank) + "</td>" +
      '<td style="padding:6px 10px;border:1px solid #eee;">' + escapeHtml_(branch) + "</td>" +
      '<td style="padding:6px 10px;border:1px solid #eee;">' + escapeHtml_(rm) + "</td>" +
      '<td style="padding:6px 10px;border:1px solid #eee;">' + att + "</td>" +
      "</tr>";
  }).join("");

  var statusHtml = "<p>Dear " + escapeHtml_(teamLeader) + ",</p>" +
    "<p>A new project status update has been recorded:</p>" +
    "<h3>Current Status</h3>" +
    "<p>The <b>Set of Documents</b> has been submitted to the Bank.</p>" +
    '<table style="border-collapse:collapse;border:1px solid #eee;">' +
    "<thead><tr>" +
    '<th style="text-align:left;padding:6px 10px;border:1px solid #eee;">Bank Name</th>' +
    '<th style="text-align:left;padding:6px 10px;border:1px solid #eee;">Branch Name</th>' +
    '<th style="text-align:left;padding:6px 10px;border:1px solid #eee;">Relationship Manager</th>' +
    '<th style="text-align:left;padding:6px 10px;border:1px solid #eee;">Attachment</th>' +
    "</tr></thead><tbody>" + rowsHtml + "</tbody></table>";

  var html = statusHtml + buildSummaryTable_(baseData) + footerHtml_();
  var plain = "Dear " + teamLeader + ",\\n\\nDocs submitted to bank for " + clientName + " (" + jobCode + ") on " + ts + ".\\n(Submission lines: " + submissionRows.length + ")";

  sendMailWithKey_(row, teamLeaderEmail, subject, html, plain, "Form2", dedupeKey);
}

/***** ================== MAIN WEBHOOK LOGIC ================== *****/

function processPayload(payload) {
  var ss = openSheetSafely();

  if (payload.type === "RAW_DATA") {
    var sh = findSheet(ss, ["RAW DATA", "RAWDATA", "Raw Data"]);
    var A = { TL: payload.termLoan, CC: payload.cashCredit, BG: payload.bankGuarantee,
              LC: payload.letterOfCredit, OD: payload.overdraft, LAP: payload.lap, SUBCC: payload.sublimitCC };
    var year = String(new Date().getFullYear()).slice(-2);
    var clientInitial = getClientInitials(payload.clientName);
    var dept = "F";
    var workType = payload.proposalType === "Fresh" ? "F" : payload.proposalType === "Renewal" ? "R" : "E";
    var subtype = "";
    if (A.TL) subtype = "TL"; else if (A.CC) subtype = "CC"; else if (A.BG) subtype = "BG";
    else if (A.LC) subtype = "LC"; else if (A.OD) subtype = "OD"; else if (A.LAP) subtype = "LP";
    else if (A.SUBCC) subtype = "SUBCC";

    var lastRow = getLastRowSafely(sh);
    var jobNo = String(lastRow).padStart(2, "0");
    var jobCode = clientInitial + "-" + dept + year + workType + "-" + subtype + jobNo;

    appendRowSafely(sh, [
      payload.timestamp || new Date().toLocaleString("en-IN"),
      payload.clientName || "", payload.projectName || "", payload.proposalType || "",
      payload.concernedPerson || "", payload.teamLeader || "", payload.assistant || "",
      payload.termLoan || "", payload.cashCredit || "", payload.bankGuarantee || "",
      payload.letterOfCredit || "", payload.overdraft || "", payload.lap || "",
      payload.sublimitCC || "", payload.attachmentUrl || "", jobCode,
    ]);

    // Mail bhejo (fail ho to bhi Job Code response nahi tootna chahiye)
    var newRow1 = lastRow + 1;

    // Mobile Number → RAW DATA column R (18). Alag se set karte hain taaki column Q
    // (jo bhi formula/data ho) bilkul na chhuye. "'" se number text rehta hai (+91/0 safe).
    if (payload.mobileNumber) {
      try { setCellSafely(sh, newRow1, 18, "'" + String(payload.mobileNumber)); } catch (mErr) { Logger.log("Mobile (col R) set failed: " + mErr); }
    }
    try { handleForm1(sh, newRow1); } catch (mailErr) { logMail_(newRow1, "", FIXED_CC, "Form1 Init", "ERROR", String(mailErr)); }

    return { success: true, clientJobCode: jobCode };
  }

  if (payload.type === "RAW_DATA2") {
    var sh2 = findSheet(ss, ["RAW DATA2", "RAW DATA 2", "RAWDATA2", "Raw Data 2"]);
    var banks = payload.banks || [];
    var rows = [];
    for (var i = 0; i < banks.length; i++) {
      var b = banks[i] || {};
      rows.push([
        payload.timestamp || new Date().toLocaleString("en-IN"),
        payload.clientJobCode || "", b.bank || "", b.branch || "",
        b.rm || "", b.amount || "", "",
        payload.clientName || "", payload.projectName || "",
        (b.bank || "") + (b.branch ? " – " + b.branch : ""),
      ]);
    }
    var startRow2 = -1;
    if (rows.length > 0) {
      startRow2 = getLastRowSafely(sh2) + 1;
      setValuesSafely(sh2, startRow2, rows);
    }

    // Mail bhejo — sirf EK BAAR (pehli nayi row ke liye), Form2 ka apna
    // de-dupe (Job Code + Timestamp) automatically sabhi banks ko
    // combine karke ek hi email bhej dega — bilkul purane logic jaisa
    if (startRow2 > 0) {
      try { handleForm2(sh2, startRow2); } catch (mailErr) { logMail_(startRow2, "", FIXED_CC, "Form2 Bank", "ERROR", String(mailErr)); }
    }

    return { success: true, rowsAdded: rows.length };
  }

  if (payload.type === "FMS1_UPDATE") {
    var sh3 = findSheet(ss, ["FMS1", "FMS 1"]);
    var target = withRetry(function () { return findFms1WriteTarget(sh3, payload.clientJobCode, payload.stepNumber); });
    if (payload.doer) setCellSafely(sh3, target.row1, target.doerCol1, payload.doer);
    if (payload.actual) setCellSafely(sh3, target.row1, target.actualCol1, payload.actual);
    if (payload.remarks) setCellSafely(sh3, target.row1, target.remarkCol1, payload.remarks);
    return { success: true, row: target.row1, doerCol: target.doerCol1, actualCol: target.actualCol1, remarkCol: target.remarkCol1 };
  }

  if (payload.type === "FMS2_UPDATE") {
    var sh4 = findSheet(ss, ["FMS2", "FMS 2"]);
    var target2 = withRetry(function () { return findFms2WriteTarget(sh4, payload.clientJobCode, payload.bankLabel, payload.stepNumber); });
    if (payload.doer) setCellSafely(sh4, target2.row1, target2.doerCol1, payload.doer);
    if (payload.actual) setCellSafely(sh4, target2.row1, target2.actualCol1, payload.actual);
    if (payload.status) setCellSafely(sh4, target2.row1, target2.statusCol1, payload.status);
    if (payload.remarks) setCellSafely(sh4, target2.row1, target2.remarkCol1, payload.remarks);
    return { success: true, row: target2.row1, doerCol: target2.doerCol1, actualCol: target2.actualCol1, statusCol: target2.statusCol1, remarkCol: target2.remarkCol1 };
  }

  // NAYA: Sub-step UNCHECK par "Log" sheet se uska "Sub-step Checked" row hata do
  // (Job Code + FMS Stage + Bank + Step + Sub-step match, sabse naya wala)
  if (payload.type === "LOG_REMOVE") {
    var shLr = ss.getSheetByName("Log");
    if (!shLr) return { success: true, removed: 0 };
    var lv = getAllValuesSafely(shLr);
    var norm = function (v) { return String(v == null ? "" : v).trim(); };
    var want = [norm(payload.clientJobCode), norm(payload.fmsStage), norm(payload.bankLabel), norm(payload.stepName), norm(payload.subStepName)];
    var matchAction = norm(payload.matchAction || "Sub-step Checked");
    for (var lr = lv.length - 1; lr >= 1; lr--) {
      var rowv = lv[lr];
      if (norm(rowv[1]) === want[0] && norm(rowv[3]) === want[1] && norm(rowv[4]) === want[2] &&
          norm(rowv[5]) === want[3] && norm(rowv[6]) === want[4] && norm(rowv[7]) === matchAction) {
        withRetry(function () { shLr.deleteRow(lr + 1); SpreadsheetApp.flush(); });
        return { success: true, removed: 1, row: lr + 1 };
      }
    }
    return { success: true, removed: 0 };
  }

  if (payload.type === "LOG_ENTRY") {
    var shLog = ss.getSheetByName("Log");
    if (!shLog) {
      shLog = ss.insertSheet("Log");
      shLog.appendRow(["Timestamp", "Client Job Code", "Client Name", "FMS Stage", "Bank", "Step", "Sub-step", "Action", "User"]);
      shLog.setFrozenRows(1);
    }
    appendRowSafely(shLog, [
      payload.timestamp || new Date().toLocaleString("en-IN"),
      payload.clientJobCode || "", payload.clientName || "", payload.fmsStage || "",
      payload.bankLabel || "", payload.stepName || "", payload.subStepName || "",
      payload.action || "", payload.user || "",
    ]);
    return { success: true };
  }

  // Portal ke "Reports" tab ke liye — Report Upload Form ke report links +
  // NEW DASH ka Receiving Copy link (client login par receiving nahi bheja jata)
  if (payload.type === "REPORT_LINKS") {
    return getReportLinks(ss, payload.clientJobCode, payload.includeReceiving !== false);
  }
  // Ek hi call me SABHI projects ke report + receiving links (portal auto-sync)
  if (payload.type === "ALL_REPORT_LINKS") {
    return getAllReportLinks(ss);
  }

  return { success: false, error: "Unknown type: " + payload.type };
}

// ── Reports tab: Report Upload Form + NEW DASH Receiving Copy links ──
function _rlCode(s) { return String(s || "").toUpperCase().replace(/\\s+/g, ""); }
function _rlKey(s) { return String(s || "").toLowerCase().replace(/\\s+/g, " ").trim(); }
function _rlUrls(rich, formula, display) {
  var urls = [];
  var add = function (u) { u = String(u || "").trim(); if (u && u.indexOf("http") === 0 && urls.indexOf(u) < 0) urls.push(u); };
  try {
    if (rich) {
      add(rich.getLinkUrl());
      var runs = rich.getRuns();
      for (var i = 0; i < runs.length; i++) add(runs[i].getLinkUrl());
    }
  } catch (e) {}
  if (!urls.length && formula && String(formula).toUpperCase().indexOf("HYPERLINK") >= 0) {
    var q = String(formula).split('"');
    for (var j = 1; j < q.length; j += 2) add(q[j]);
  }
  if (!urls.length && display) {
    String(display).split(/[\\s,]+/).forEach(add);
  }
  return urls;
}
// onlyCode diya ho to sirf us project ka, warna SABHI projects ka data
// { CODE: { reports:[{type,url,bank,date}], receiving:[{bank,url}] } }
function _collectReportLinks(ss, onlyCode, includeReceiving) {
  var out = {};
  var get = function (k) { if (!out[k]) out[k] = { reports: [], receiving: [] }; return out[k]; };

  // 1) Report Upload Form — har "Upload ..." column ka link
  var shR = null;
  try { shR = findSheet(ss, ["Report Upload Form", "Report Upload", "ReportUploadForm"]); } catch (e) {}
  if (shR && shR.getLastRow() > 1) {
    var rg = shR.getRange(1, 1, shR.getLastRow(), shR.getLastColumn());
    var disp = rg.getDisplayValues(), rich = rg.getRichTextValues(), form = rg.getFormulas();
    var h = disp[0].map(_rlKey);
    var cCol = -1, bCol = -1, tCol = -1;
    for (var i = 0; i < h.length; i++) {
      if (cCol < 0 && (h[i] === "code" || h[i].indexOf("job code") >= 0 || h[i].indexOf("client code") >= 0)) cCol = i;
      if (bCol < 0 && h[i].indexOf("bank name") === 0) bCol = i;
      if (tCol < 0 && h[i].indexOf("timestamp") >= 0) tCol = i;
    }
    if (cCol < 0) cCol = 1;
    for (var r = 1; r < disp.length; r++) {
      var code = _rlCode(disp[r][cCol]);
      if (!code || (onlyCode && code !== onlyCode)) continue;
      for (var c = 0; c < h.length; c++) {
        if (c === cCol || c === bCol || c === tCol || !h[c]) continue;
        var urls = _rlUrls(rich[r][c], form[r][c], disp[r][c]);
        for (var k = 0; k < urls.length; k++) {
          get(code).reports.push({
            type: String(disp[0][c]).replace(/^\\s*upload\\s*/i, "").trim(),
            url: urls[k],
            bank: bCol >= 0 ? disp[r][bCol] : "",
            date: tCol >= 0 ? disp[r][tCol] : "",
          });
        }
      }
    }
  }

  // 2) NEW DASH — "Receiving Copy" column ka hyperlink (bank-wise)
  if (includeReceiving) {
    var shN = null;
    try { shN = findSheet(ss, ["NEW DASH", "NEW DASH ", "New Dash"]); } catch (e) {}
    if (shN && shN.getLastRow() > 1) {
      var nr = shN.getLastRow(), nc = shN.getLastColumn();
      var nd = shN.getRange(1, 1, nr, nc).getDisplayValues();
      var hr = -1, cc = -1, bc = -1, rc = -1;
      for (var x = 0; x < Math.min(nd.length, 30) && hr < 0; x++) {
        for (var y = 0; y < nd[x].length; y++) {
          if (_rlKey(nd[x][y]).replace(/\\s+/g, "") === "clientcode") { hr = x; break; }
        }
      }
      if (hr >= 0) {
        var hh = nd[hr].map(_rlKey);
        for (var z = 0; z < hh.length; z++) {
          if (cc < 0 && hh[z].replace(/\\s+/g, "") === "clientcode") cc = z;
          if (bc < 0 && hh[z].indexOf("bank name") === 0) bc = z;
          if (rc < 0 && hh[z].indexOf("receiving") >= 0) rc = z;
        }
      }
      if (hr >= 0 && cc >= 0 && rc >= 0) {
        var recRg = shN.getRange(1, rc + 1, nr, 1);
        var recRich = recRg.getRichTextValues(), recForm = recRg.getFormulas();
        for (var w = hr + 1; w < nd.length; w++) {
          var ncode = _rlCode(nd[w][cc]);
          if (!ncode || (onlyCode && ncode !== onlyCode)) continue;
          var ru = _rlUrls(recRich[w][0], recForm[w][0], nd[w][rc]);
          for (var v = 0; v < ru.length; v++) get(ncode).receiving.push({ bank: bc >= 0 ? nd[w][bc] : "", url: ru[v] });
        }
      }
    }
  }
  return out;
}
function getReportLinks(ss, clientJobCode, includeReceiving) {
  var code = _rlCode(clientJobCode);
  if (!code) return { success: false, error: "Client Job Code missing" };
  var one = _collectReportLinks(ss, code, includeReceiving)[code] || { reports: [], receiving: [] };
  return { success: true, reports: one.reports, receiving: includeReceiving ? one.receiving : [] };
}
function getAllReportLinks(ss) {
  return { success: true, byCode: _collectReportLinks(ss, "", true) };
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var gotLock = lock.tryLock(55000);
  if (!gotLock) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: "Webhook busy hai (bahut zyada requests ek saath aa gayi). Dubara try karo.",
    })).setMimeType(ContentService.MimeType.JSON);
  }
  try {
    var payload = JSON.parse(e.postData.contents);
    var result = withRetry(function () { return processPayload(payload); }, 3, 3000);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.message })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  return ContentService.createTextOutput("FMS Portal Webhook — Zinda hai! POST requests ke liye use karo (GET support nahi hai).");
}

// *** SIRF EK BAAR CHALANE KE LIYE ***
// Isko Apps Script editor me upar dropdown se "testAuthorizeMail" select
// karke "Run" (▶) button se manually chalao — Google authorization
// popup dega, "Allow" karo. Iske baad Web App (bahar se aane wale
// POST requests) bhi bina permission-error ke mail bhej payega.
function testAuthorizeMail() {
  MailApp.sendEmail({
    to: FIXED_CC,
    subject: "FMS Webhook — Mail Permission Test",
    body: "Yeh sirf ek authorization test hai. Agar yeh mail mila hai, to ab Web App bhi mail bhej payega.",
  });
}
`}</pre>
    </div>
  </div>
)}
      {adminTab === "users" && (
  <>
        {showAdd&&(
        <div style={{background:"#fff",border:"1.5px solid "+C.accent,borderRadius:14,padding:"22px 24px",marginBottom:20,boxShadow:"0 4px 20px rgba(21,87,160,0.1)"}}>
          <div style={{fontWeight:800,fontSize:14,color:C.primary,marginBottom:16}}><Ic n="user" s={15} c={C.primary}/> Add New User</div>
          <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr 1fr",gap:14,marginBottom:14}}>
            <div><label style={lbl}>Full Name</label><input style={inpA("name")} value={newUser.name} onChange={e=>setNewUser(p=>({...p,name:e.target.value}))} placeholder="e.g. CA Ravi Sharma"/>{addErr.name&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{addErr.name}</div>}</div>
            <div><label style={lbl}>Username</label><input style={inpA("username")} value={newUser.username} onChange={e=>setNewUser(p=>({...p,username:e.target.value}))} placeholder="e.g. ravi"/>{addErr.username&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{addErr.username}</div>}</div>
            <div><label style={lbl}>Password</label><input style={inpA("password")} value={newUser.password} onChange={e=>setNewUser(p=>({...p,password:e.target.value}))} placeholder="Min 4 chars"/>{addErr.password&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{addErr.password}</div>}</div>
          </div>
          <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr 1fr",gap:14,marginBottom:newUser.role==="client"?14:16}}>
            <div><label style={lbl}>Role</label><select style={{...sel,fontSize:13}} value={newUser.role} onChange={e=>setNewUser(p=>({...p,role:e.target.value,canEdit:e.target.value==="client"?false:p.canEdit}))}><option value="user">User</option><option value="admin">Admin</option><option value="client">Client (Sign In)</option></select></div>
            {newUser.role!=="client"&&<div><label style={lbl}>Edit Permission</label><select style={{...sel,fontSize:13}} value={newUser.canEdit?"yes":"no"} onChange={e=>setNewUser(p=>({...p,canEdit:e.target.value==="yes"}))}><option value="yes">Can Edit</option><option value="no">View Only</option></select></div>}
            <div><label style={lbl}>Avatar Color</label><div style={{display:"flex",gap:6,marginTop:6}}>{COLORS.map(c=>(<div key={c} onClick={()=>setNewUser(p=>({...p,color:c}))} style={{width:22,height:22,borderRadius:"50%",background:c,cursor:"pointer",border:newUser.color===c?"3px solid "+C.text:"2px solid transparent",boxSizing:"border-box"}}/>))}</div></div>
          </div>
          {(newUser.role==="client"||newUser.role==="user")&&(
            <div style={{marginBottom:14}}>
              <label style={lbl}>{newUser.role==="client"?"Linked Projects / Cases (select one or more)":"Linked Projects / Cases (optional — leave blank for access to all projects)"}</label>
              <CaseMultiSelect cases={cases} value={newUser.clientCaseIds||[]} onChange={ids=>setNewUser(p=>({...p,clientCaseIds:ids}))} error={addErr.clientCaseId}/>
              {addErr.clientCaseId&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{addErr.clientCaseId}</div>}
            </div>
          )}
          {newUser.role==="client"&&<div style={{marginBottom:16,padding:"10px 14px",background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:9,fontSize:12,color:"#1E40AF"}}>On sign in, the client goes directly to the linked case's <strong>Response</strong> tab — no other navigation is shown, and data is view-only. If multiple projects are linked, the client can switch between them.</div>}
          {newUser.role==="user"&&(newUser.clientCaseIds||[]).length>0&&<div style={{marginBottom:16,padding:"10px 14px",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:9,fontSize:12,color:"#92650A"}}>This user will only see the <strong>{(newUser.clientCaseIds||[]).length} linked project(s)</strong> across Dashboard, All Projects, Reports and AI Chat.</div>}
          <div style={{display:"flex",gap:10}}>
            <button style={btn("primary")} onClick={addUser}><Ic n="check" s={14} c="#fff"/> Create User</button>
            <button style={btn("outline")} onClick={()=>{setShowAdd(false);setAddErr({});}}>Cancel</button>
          </div>
        </div>
      )}
      <div style={{background:"#fff",borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",overflow:"hidden"}}>
        <div style={{padding:"12px 20px",borderBottom:"1px solid "+C.border,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <span style={{fontWeight:800,fontSize:14,color:C.text}}>All Users</span><span style={{fontSize:12,fontWeight:500,color:C.muted}}>{users.length} total · {users.filter(u=>u.role==="client").length} clients</span>
          <div style={{display:"flex",gap:6,marginLeft:isMob?0:"auto",flexWrap:"wrap",width:isMob?"100%":"auto"}}>
            <select value={userRoleF} onChange={e=>setUserRoleF(e.target.value)} style={{padding:"7px 10px",border:"1px solid "+C.border,borderRadius:8,fontSize:12,fontFamily:"inherit",color:C.text,background:"#fff"}}>
              <option value="">All roles</option><option value="client">Clients</option><option value="user">Users</option><option value="admin">Admins</option>
            </select>
            <input value={userQ} onChange={e=>setUserQ(e.target.value)} placeholder="Search name / username / project..." style={{padding:"7px 10px",border:"1px solid "+C.border,borderRadius:8,fontSize:12,fontFamily:"inherit",minWidth:isMob?0:200,flex:isMob?1:"0 0 auto",outline:"none"}}/>
          </div>
        </div>
        <div style={{padding:"8px 20px",background:"#F0F9FF",borderBottom:"1px solid "+C.border,fontSize:11,color:"#075985"}}>
          Client login is created automatically (username = 5 letters of the client name, password = <strong>{DEFAULT_CLIENT_PWD}</strong>) for FMS1-stage projects (no bank yet) and for projects with at least one bank status set — Drop projects and projects whose banks have no status are not linked. Same client's projects are added to the same login. Use <strong>Copy Login</strong> to share with the client.
        </div>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:700}}>
            <thead><tr>{["User","Username","Role","Linked Projects","Edit Permission","Password","Actions"].map(h=>(<th key={h} style={{padding:"10px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.4px",background:"#F8FAFC",borderBottom:"1px solid "+C.border}}>{h}</th>))}</tr></thead>
            <tbody>
              {users.filter(u=>{
                if(userRoleF&&u.role!==userRoleF) return false;
                const q=userQ.trim().toLowerCase(); if(!q) return true;
                if((u.name||"").toLowerCase().includes(q)||(u.username||"").toLowerCase().includes(q)) return true;
                // linked project ka client naam / project ID se bhi
                return getLinkedCaseIds(u).some(id=>{const c=(cases||[]).find(x=>x.id===id);return id.toLowerCase().includes(q)||(c&&(c.clientName||"").toLowerCase().includes(q));});
              }).map((u,i)=>(
                <tr key={u.id} style={{background:i%2===0?"#fff":"#FAFBFE"}}>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <div style={{width:34,height:34,borderRadius:"50%",background:u.color,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,color:"#fff",flexShrink:0}}>{u.avatar}</div>
                      <div><div style={{fontWeight:700,fontSize:13,color:C.text}}>{u.name}</div>{u.role==="admin"&&<div style={{fontSize:10,color:"#6366F1",fontWeight:700}}>ADMINISTRATOR</div>}{u.role==="client"&&<div style={{fontSize:10,color:"#0EA5E9",fontWeight:700}}>CLIENT{u.autoCreated&&<span style={{marginLeft:5,fontSize:9,fontWeight:700,color:"#7C3AED",background:"#F5F3FF",border:"1px solid #DDD6FE",padding:"0 5px",borderRadius:10}}>AUTO</span>}</div>}</div>
                    </div>
                  </td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border,fontFamily:"monospace",fontSize:12,color:C.primary,fontWeight:700}}>{u.username}</td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>{u.role==="admin"?<span style={{display:"inline-flex",padding:"3px 10px",borderRadius:20,background:"#EEF2FF",color:"#3730A3",fontSize:11,fontWeight:700}}>Admin</span>:u.role==="client"?<span style={{display:"inline-flex",padding:"3px 10px",borderRadius:20,background:"#F0F9FF",color:"#075985",fontSize:11,fontWeight:700}}>Client</span>:<span style={{display:"inline-flex",padding:"3px 10px",borderRadius:20,background:"#F1F5F9",color:"#475569",fontSize:11,fontWeight:700}}>User</span>}</td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border,fontSize:12,color:C.text,minWidth:linkEditId===u.id?300:180,maxWidth:linkEditId===u.id?420:280,verticalAlign:"top"}}>
                    {u.role==="admin"?<span style={{color:C.muted}}>—</span>:linkEditId===u.id?(
                      <div>
                        <CaseMultiSelect cases={cases} value={linkDraft} onChange={ids=>{setLinkDraft(ids);setLinkErr("");}} error={linkErr} height={170}/>
                        {u.role==="user"&&<div style={{fontSize:10,color:C.muted,marginTop:4}}>Leave blank = access to all projects</div>}
                        {linkErr&&<div style={{fontSize:11,color:"#EF4444",marginTop:3}}>{linkErr}</div>}
                        <div style={{display:"flex",gap:6,marginTop:6}}>
                          <button style={{...btn("primary"),padding:"5px 12px",fontSize:11}} onClick={()=>saveLinkEdit(u)}><Ic n="check" s={11} c="#fff"/> Save</button>
                          <button style={{...btn("outline"),padding:"5px 12px",fontSize:11}} onClick={()=>{setLinkEditId(null);setLinkErr("");}}>Cancel</button>
                        </div>
                      </div>
                    ):(()=>{
                      const ids=getLinkedCaseIds(u);
                      const names=ids.map(id=>(cases||[]).find(cs=>cs.id===id)).filter(Boolean);
                      return(
                        <div>
                          {ids.length===0?(u.role==="client"?<span style={{color:"#EF4444",fontStyle:"italic"}}>Not linked</span>:<span style={{color:C.muted,fontStyle:"italic"}}>All projects</span>):(
                            <div style={{display:"flex",flexWrap:"wrap",gap:4}}>
                              {names.slice(0,3).map(cs=><span key={cs.id} title={cs.id} style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,background:"#EFF6FF",border:"1px solid #BFDBFE",color:C.primary}}>{cs.clientName}</span>)}
                              {names.length>3&&<span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:20,background:"#F1F5F9",color:C.muted}}>+{names.length-3} more</span>}
                              {names.length<ids.length&&<span style={{fontSize:10,color:"#EF4444",fontStyle:"italic"}}>{ids.length-names.length} deleted</span>}
                            </div>
                          )}
                          <button onClick={()=>startLinkEdit(u)} style={{...btn("ghost"),padding:"3px 8px",fontSize:11,color:C.accent,marginTop:4}}><Ic n="edit" s={11} c={C.accent}/> {ids.length?"Edit Links":"Link Projects"}</button>
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{padding:"13px 16px",borderBottom:"1px solid "+C.border}}>
                    {u.role==="admin"?<span style={{fontSize:12,color:C.muted,fontStyle:"italic"}}>Full Access</span>:u.role==="client"?<span style={{fontSize:12,color:"#0EA5E9",fontStyle:"italic"}}>View Only (Response tab)</span>:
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
                      :<div style={{display:"flex",alignItems:"center",gap:6}}><span style={{fontFamily:"monospace",fontSize:11,color:C.muted}}>{u.password===DEFAULT_CLIENT_PWD&&u.role==="client"?<span title="Default password — client has not changed it yet" style={{fontFamily:"inherit",fontSize:10,fontWeight:700,color:"#92650A",background:"#FFF8E7",border:"1px solid #FCD34D",padding:"1px 7px",borderRadius:10,whiteSpace:"nowrap"}}>Default {DEFAULT_CLIENT_PWD}</span>:"—".repeat(Math.min((u.password||"").length,8))}</span><button onClick={()=>setEditId(u.id)} style={{...btn("ghost"),padding:"3px 8px",fontSize:11,color:C.accent}}><Ic n="edit" s={11} c={C.accent}/> Change</button>{u.role==="client"&&<button onClick={()=>copyLogin(u)} title="Copy portal link + username + password" style={{...btn("ghost"),padding:"3px 8px",fontSize:11,whiteSpace:"nowrap",color:copiedId===u.id?"#166534":"#7C3AED"}}>{copiedId===u.id?"✓ Copied":"Copy Login"}</button>}</div>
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
    </>
)}
      {/* -- SEND MESSAGE TAB -- */}
      {adminTab==="messages"&&(
        <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:18,alignItems:"start"}}>
          {/* Compose panel */}
          <div style={{background:"#fff",borderRadius:14,border:"1px solid "+C.border,padding:"20px 22px",boxShadow:"0 2px 12px rgba(21,87,160,0.06)"}}>
            <div style={{fontWeight:800,fontSize:14,color:C.primary,marginBottom:16,display:"flex",alignItems:"center",gap:8}}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
              Compose Message
            </div>
            {msgSent&&<div style={{padding:"10px 14px",background:"#F0FDF4",border:"1px solid #86EFAC",borderRadius:8,marginBottom:14,fontSize:12,fontWeight:700,color:"#166534",display:"flex",alignItems:"center",gap:6}}>✓ Message sent successfully!</div>}
            <div style={{marginBottom:12}}>
              <label style={lbl}>Send To *</label>
              <select style={sel} value={msgTo} onChange={e=>setMsgTo(e.target.value)}>
                <option value="">Select user...</option>
                {users.filter(u=>u.id!==currentUser?.id).map(u=>(
                  <option key={u.id} value={u.id}>{u.name} ({u.username})</option>
                ))}
              </select>
            </div>
            <div style={{marginBottom:12}}>
              <label style={lbl}>Project (optional)</label>
              <select style={sel} value={msgProject} onChange={e=>{setMsgProject(e.target.value);setMsgStep("");}}>
                <option value="">— No specific project</option>
                {(cases||[]).map(c=><option key={c.id} value={c.id}>{c.id} — {c.clientName}</option>)}
              </select>
            </div>
            <div style={{display:"grid",gridTemplateColumns:isMob?"1fr":"1fr 1fr",gap:12,marginBottom:12}}>
              <div>
                <label style={lbl}>FMS Stage</label>
                <select style={sel} value={msgFms} onChange={e=>{setMsgFms(e.target.value);setMsgStep("");}}>
                  {allFmsGroups.map(g=><option key={g.id} value={g.id}>{g.label} ({g.steps.length} steps)</option>)}
                </select>
              </div>
              <div>
                <label style={lbl}>Step</label>
                <select style={sel} value={msgStep} onChange={e=>setMsgStep(e.target.value)}>
                  <option value="">— All / No specific</option>
                  {(selFmsGroup?.steps||[]).map(s=><option key={s.id} value={s.id}>S{s.id} — {s.name.slice(0,35)}{s.name.length>35?"...":""}</option>)}
                </select>
              </div>
            </div>
            {msgStep&&(()=>{const st=selFmsGroup?.steps.find(s=>String(s.id)===String(msgStep));return st?<div style={{fontSize:11,color:C.muted,marginBottom:10,padding:"5px 10px",background:"#F8FAFC",borderRadius:6,border:"1px solid "+C.border}}>Step: {st.name}</div>:null;})()}
            <div style={{marginBottom:14}}>
              <label style={lbl}>Message *</label>
              <textarea style={{...inp,minHeight:90,resize:"vertical",lineHeight:1.6}} value={msgText}
                onChange={e=>setMsgText(e.target.value)}
                placeholder={"e.g. Please complete this step by Friday. Ensure all documents are uploaded and verified."}/>
            </div>
            <button style={{...btn("primary"),width:"100%",justifyContent:"center",padding:"11px",opacity:(!msgTo||!msgText.trim())?0.55:1}}
              disabled={!msgTo||!msgText.trim()} onClick={handleSendMsg}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
              Send Message
            </button>
          </div>

          {/* Sent messages log */}
          <div style={{background:"#fff",borderRadius:14,border:"1px solid "+C.border,padding:"20px 22px",maxHeight:540,overflowY:"auto"}}>
            <div style={{fontWeight:800,fontSize:14,color:C.text,marginBottom:14,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span>All Messages <span style={{fontSize:12,fontWeight:500,color:C.muted}}>({(messages||[]).length})</span></span>
            </div>
            {(messages||[]).length===0&&(
              <div style={{textAlign:"center",padding:"32px 0",color:C.muted}}>
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="1.5" style={{display:"block",margin:"0 auto 10px"}}><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                No messages sent yet
              </div>
            )}
            {(messages||[]).map(m=>(
              <div key={m.id} style={{marginBottom:10,padding:"10px 14px",borderRadius:10,border:"1.5px solid "+(m.read?C.border:"#BFDBFE"),background:m.read?"#FAFBFF":"#F0F7FF"}}>
                <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:6,flexWrap:"wrap"}}>
                  <span style={{fontSize:11,fontWeight:700,color:"#166534",background:"#F0FDF4",padding:"2px 7px",borderRadius:20,border:"1px solid #86EFAC"}}>? {m.toName}</span>
                  {m.projectId&&<span style={{fontSize:10,color:C.primary,fontWeight:600,background:"#F8FAFC",padding:"2px 6px",borderRadius:20,border:"1px solid "+C.border}}>?? {m.projectId}</span>}
                  {m.fmsLabel&&<span style={{fontSize:10,color:"#92650A",background:"#FFF8E7",padding:"2px 6px",borderRadius:20,border:"1px solid #FCD34D"}}>{m.fmsLabel}</span>}
                  {m.stepId&&<span style={{fontSize:10,color:C.muted,background:"#F8FAFC",padding:"2px 6px",borderRadius:20,border:"1px solid "+C.border}}>S{m.stepId}</span>}
                  <span style={{fontSize:9,color:C.muted,marginLeft:"auto"}}>{m.createdAt}</span>
                  <span style={{fontSize:9,fontWeight:700,color:m.read?"#166534":"#EF4444",background:m.read?"#F0FDF4":"#FEF2F2",padding:"1px 6px",borderRadius:20}}>{m.read?"? Read":"Unread"}</span>
                  <button onClick={()=>onDeleteMsg(m.id)} style={{background:"none",border:"none",cursor:"pointer",color:"#B91C1C",padding:"1px 4px",fontSize:11}}>✓</button>
                </div>
                <div style={{fontSize:12,color:C.text,lineHeight:1.5}}>{m.text}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* -- BACKUP & RESTORE TAB -- */}
      {adminTab === "backup" && (
        <BackupRestorePanel
          cases={cases}
          users={firestoreUsers}
          fms1Steps={fms1Steps}
          fms2Steps={fms2Steps}
          extraFms={extraFms}
          dashboards={dashboards}
          reportsCfg={reportsCfg}
          onRestoreBackup={onRestoreBackup}
        />
      )}
    </div>
  );
}
// -- AUTO CLIENT LOGINS (User Management) --------------------------
// Jin projects ka koi client login nahi hai, unke liye client name se
// username (5 letters) + default password 1234. Ek client ke kai projects =
// ek login (sab projects linked). Client ka login pehle se ho to naya
// project usi login me jud jata hai.
const DEFAULT_CLIENT_PWD="1234";
// Client naam ka "pehchan key" — Pvt Ltd / Private Limited / Privet Limited / Ltd / LLP,
// & / and / AND, M/s, Shri/Shree, Mill/Mills, double letters (Bottling/Botling),
// "Industries" (aakhri shabd) — ye sab farak ignore. Same key = same client login.
const _LEGAL_SUFFIX=new Set(["private","privet","pvt","prvt","pvtltd","limited","limted","ltd","llp","p","opc","inc","co"]);
const _SHRI_WORDS=new Set(["shri","shree","sri","shre","shrie","sree"]);
const _nmKey=(s)=>{
  let t=String(s||"").toLowerCase().replace(/&/g," and ").replace(/^\s*m\s*\/\s*s\.?\s*/,"").replace(/[^a-z0-9]+/g," ").trim().split(" ").filter(Boolean);
  t=t.filter(w=>w!=="and");
  while(t.length>1&&_LEGAL_SUFFIX.has(t[t.length-1])) t.pop();
  if(t.length>1&&/^industr(y|ies)$/.test(t[t.length-1])) t.pop();
  t=t.map(w=>{
    if(_SHRI_WORDS.has(w)) return "shri";
    if(w.length>3&&/s$/.test(w)&&!/ss$/.test(w)) w=w.slice(0,-1);
    return w.replace(/([a-z])\1+/g,"$1");
  });
  return t.join(" ");
};
const _unameBase=(name)=>{
  let l=String(name||"").replace(/^\s*m\s*\/\s*s\.?\s+/i,"").toLowerCase().replace(/[^a-z]/g,"");
  if(!l) l="client";
  l=l.slice(0,5);
  return l.length<5?(l+"12345").slice(0,5):l;
};
const _uniqueUname=(base,taken)=>{
  if(!taken.has(base)) return base;
  for(let d=1;d<=9;d++){const u=base.slice(0,4)+d;if(!taken.has(u))return u;}
  for(let d=10;d<=99;d++){const u=base.slice(0,3)+d;if(!taken.has(u))return u;}
  return base.slice(0,2)+Date.now().toString().slice(-3);
};
// Har naye project par us client ka login apne aap (bulk button nahi).
// Duplicate se bachav: (1) client pehle se kisi login se juda ho to kuch nahi,
// (2) same client naam (M/s, Pvt Ltd jaisa farak ignore) ka login ho to naya
// project usi me jud jata hai, (3) login ki ID client naam se fix ("cl_<naam>")
// — do jagah se ek saath bane tab bhi Firestore me ek hi doc, (4) sab kaam ek
// queue me ek-ek karke hota hai.
const AUTO_CLIENT_LOGIN = true;          // naya project → client login apne aap
const AUTO_LOGIN_BACKFILL = true;        // Admin login par purane projects ke clients ke login bhi (ek baar)
const _AUTO_COLORS=["#0EA5E9","#6366F1","#F59E0B","#EC4899","#10B981","#8B5CF6","#F97316","#EF4444"];
const _autoLoginMade=new Map();          // is session me banaye/update kiye logins (Firestore snapshot aane se pehle bhi duplicate na bane)
const _autoLoginDeleted=new Set();       // safai me hataye gaye AUTO logins (purane data se dobara na ban jayein)
let _autoLoginQueue=Promise.resolve();
// Auto-link: (1) FMS1 stage (bank abhi shuru nahi) ya kam se kam ek bank ka status set ho, (2) project Drop na ho
// (Drop = project status sirf Drop, ya jitne banks ka status set hai wo sab Drop)
const _autoLinkEligible=(c,cfg)=>{
  if(_isDropProject(c,cfg)) return false;
  const banks=(c.form2Data&&c.form2Data.banks)||[];
  // FMS1 chal raha hai, bank abhi shuru nahi hua → client ko FMS1 Dashboard dikhane ke liye link
  if(!c.form2Submitted||!banks.length) return true;
  const setSts=banks.map((_,bi)=>getBankStatusArr(cfg,c.id,bi)).filter(a=>a.length);
  if(!setSts.length) return false;
  if(setSts.every(a=>a.every(k=>k==="drop"))) return false;
  return true;
};
// Drop project = project status sirf Drop, ya jitne banks ka status set hai wo sab Drop
const _isDropProject=(c,cfg)=>{
  const ps=getProjStatusArr(cfg,c.id);
  if(ps.length&&ps.every(k=>k==="drop")) return true;
  const banks=(c.form2Data&&c.form2Data.banks)||[];
  const setSts=banks.map((_,bi)=>getBankStatusArr(cfg,c.id,bi)).filter(a=>a.length);
  return setSts.length>0&&setSts.every(a=>a.every(k=>k==="drop"));
};
// Safai: AUTO logins se Drop projects hatao; koi project na bache aur password abhi bhi default ho → login hatao
// (manually banaye logins / password badal chuke clients ko nahi chheda jata)
async function _cleanupDropAutoLogins(users,cases,cfg,saveUserFn,deleteUserFn){
  const byId=new Map((users||[]).map(u=>[u.id,u]));
  _autoLoginMade.forEach(u=>byId.set(u.id,u));
  for(const u of byId.values()){
    if(u.role!=="client"||!u.autoCreated) continue;
    const ids=getLinkedCaseIds(u);
    const keep=ids.filter(id=>{const c=(cases||[]).find(x=>x.id===id);return !c||!_isDropProject(c,cfg);});
    if(keep.length===ids.length) continue;
    if(!keep.length&&u.password===DEFAULT_CLIENT_PWD&&deleteUserFn){
      _autoLoginMade.delete(u.id);
      _autoLoginDeleted.add(u.id);
      await deleteUserFn(u.id);
    }else if(saveUserFn){
      const upd={...u,clientCaseIds:keep,clientCaseId:keep.includes(u.clientCaseId)?u.clientCaseId:(keep[0]||"")};
      _autoLoginMade.set(upd.id,upd);
      await saveUserFn(upd);
    }
  }
}
// Purane duplicate AUTO logins (same client, naam me Pvt Ltd / & jaisa farak) ko ek me jodo.
// Primary = manually banaya / password badla hua / sabse purana login. Baaki AUTO + default
// password wale logins ke projects primary me jud jate hain aur wo login hat jata hai.
// (Jis duplicate ka password client ne badal liya ho ya manually bana ho — use nahi chheda jata.)
async function _mergeDuplicateClientLogins(users,cases,saveUserFn,deleteUserFn){
  const byId=new Map((users||[]).map(u=>[u.id,u]));
  _autoLoginMade.forEach(u=>byId.set(u.id,u));
  _autoLoginDeleted.forEach(id=>byId.delete(id));
  const caseKey=(id)=>{const x=(cases||[]).find(y=>y.id===id);return x?_nmKey(x.clientName):"";};
  const groups=new Map();
  for(const u of byId.values()){
    if(u.role!=="client") continue;
    const k=_nmKey(u.name)||caseKey(getLinkedCaseIds(u)[0]);
    if(!k) continue;
    if(!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(u);
  }
  for(const list of groups.values()){
    if(list.length<2) continue;
    const rank=(u)=>(!u.autoCreated?0:(u.password!==DEFAULT_CLIENT_PWD?1:2));
    const sorted=[...list].sort((a,b)=>rank(a)-rank(b)||String(a.createdOn||"").localeCompare(String(b.createdOn||""))||String(a.id).localeCompare(String(b.id)));
    const primary=sorted[0];
    let ids=getLinkedCaseIds(primary);
    const removable=sorted.slice(1).filter(u=>u.autoCreated&&u.password===DEFAULT_CLIENT_PWD);
    if(!removable.length) continue;
    removable.forEach(u=>{ids=[...ids,...getLinkedCaseIds(u)];});
    ids=[...new Set(ids)];
    const upd={...primary,clientCaseIds:ids,clientCaseId:primary.clientCaseId||ids[0]||""};
    _autoLoginMade.set(upd.id,upd);
    if(saveUserFn) await saveUserFn(upd);
    for(const u of removable){
      if(!deleteUserFn) break;
      _autoLoginMade.delete(u.id);
      _autoLoginDeleted.add(u.id);
      await deleteUserFn(u.id);
    }
  }
}
async function _ensureClientLogin(c,users,cases,addUserFn,saveUserFn,psCfg){
  const key=_nmKey(c&&c.clientName);
  if(!c||!c.id||!key) return null;
  const byId=new Map((users||[]).map(u=>[u.id,u]));
  _autoLoginMade.forEach(u=>byId.set(u.id,u));
  _autoLoginDeleted.forEach(id=>byId.delete(id));
  const all=[...byId.values()];
  const clients=all.filter(u=>u.role==="client");
  // 1) project pehle se kisi client login se juda hai
  const linkedAlready=clients.find(u=>getLinkedCaseIds(u).includes(c.id));
  if(linkedAlready) return linkedAlready;
  // Bank-wise status set nahi / Drop project → auto link nahi (login bhi nahi banta)
  if(!_autoLinkEligible(c,psCfg||getProjectStatusCfg())) return null;
  // 2) same client ka login hai → naya project usi me jodo
  const caseName=(id)=>{const x=(cases||[]).find(y=>y.id===id);return x?_nmKey(x.clientName):"";};
  const same=clients.find(u=>_nmKey(u.name)===key||getLinkedCaseIds(u).some(id=>caseName(id)===key));
  if(same){
    const cfgL=psCfg||getProjectStatusCfg();
    const prevIds=getLinkedCaseIds(same).filter(id=>{if(!same.autoCreated) return true;const x=(cases||[]).find(y=>y.id===id);return !x||!_isDropProject(x,cfgL);});
    const ids=[...new Set([...prevIds,c.id])];
    const upd={...same,clientCaseIds:ids,clientCaseId:same.clientCaseId||ids[0]};
    _autoLoginMade.set(upd.id,upd);
    if(saveUserFn) await saveUserFn(upd);
    return upd;
  }
  // 3) naya login — unique 5-letter username + password 1234
  const taken=new Set(all.map(u=>String(u.username||"").toLowerCase()));
  const username=_uniqueUname(_unameBase(c.clientName),taken);
  const name=String(c.clientName||"").trim();
  const nu={
    id:"cl_"+key.replace(/[^a-z0-9]/g,"").slice(0,40),
    name,username,password:DEFAULT_CLIENT_PWD,role:"client",canEdit:false,
    color:_AUTO_COLORS[username.charCodeAt(0)%_AUTO_COLORS.length],
    avatar:name.split(" ").filter(Boolean).map(w=>w[0]).join("").toUpperCase().slice(0,2)||"CL",
    clientCaseIds:[c.id],clientCaseId:c.id,autoCreated:true,createdOn:todayStr(),
  };
  _autoLoginDeleted.delete(nu.id);
  _autoLoginMade.set(nu.id,nu);
  if(addUserFn) await addUserFn(nu);
  return nu;
}
// Queue — ek time pe ek hi (Form 1 + backfill ek saath chalein tab bhi duplicate nahi)
const ensureClientLogin=(c,users,cases,addUserFn,saveUserFn,psCfg)=>{
  if(!AUTO_CLIENT_LOGIN) return Promise.resolve(null);
  const job=_autoLoginQueue.then(()=>_ensureClientLogin(c,users,cases,addUserFn,saveUserFn,psCfg)).catch(e=>{console.error("Auto client login failed:",e);return null;});
  _autoLoginQueue=job;
  return job;
};

// -- CHANGE PASSWORD (sab users — Client / User / Admin) ---------------
function ChangePasswordModal({user,onClose,onSave}){
  const [cur,setCur]=useState("");const [nw,setNw]=useState("");const [cf,setCf]=useState("");
  const [show,setShow]=useState(false);const [err,setErr]=useState("");const [busy,setBusy]=useState(false);const [done,setDone]=useState(false);
  const submit=async()=>{
    setErr("");
    if(cur!==String((user&&user.password)||"")) {setErr("Current password is incorrect.");return;}
    if(nw.trim().length<4) {setErr("New password must be at least 4 characters.");return;}
    if(/\s/.test(nw)) {setErr("Password cannot contain spaces.");return;}
    if(nw===cur) {setErr("New password must be different from the current one.");return;}
    if(nw!==cf) {setErr("New password and Confirm password do not match.");return;}
    setBusy(true);
    try{await onSave(nw);setDone(true);}catch(e){setErr("Could not save. Please try again.");}
    setBusy(false);
  };
  const fld=(label,val,set,ph,auto)=>(
    <div style={{marginBottom:14}}>
      <label style={{fontSize:11,fontWeight:700,color:C.muted,display:"block",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.5px"}}>{label}</label>
      <input type={show?"text":"password"} value={val} onChange={e=>{set(e.target.value);setErr("");}} onKeyDown={e=>e.key==="Enter"&&submit()} placeholder={ph} autoComplete={auto} style={{...inp,fontSize:14}}/>
    </div>
  );
  return(
    <div style={{position:"fixed",inset:0,background:"rgba(13,33,55,0.55)",zIndex:10000,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
      <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:400,boxShadow:"0 24px 70px rgba(0,0,0,0.3)",overflow:"hidden"}}>
        <div style={{padding:"18px 22px",borderBottom:"1px solid "+C.border,display:"flex",alignItems:"center",gap:12,background:"linear-gradient(135deg,#F8FAFC,#EFF6FF)"}}>
          <div style={{width:38,height:38,borderRadius:10,background:"linear-gradient(135deg,#0D2137,#1557A0)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Ic n="lock" s={17} c="#fff"/></div>
          <div style={{flex:1}}><div style={{fontSize:16,fontWeight:900,color:C.text}}>Change Password</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>{user?.name} · <span style={{fontFamily:"monospace"}}>{user?.username}</span></div></div>
          <button onClick={onClose} style={{background:"none",border:"none",cursor:"pointer",fontSize:22,color:C.muted,lineHeight:1,padding:2,fontFamily:"inherit"}}>×</button>
        </div>
        {done?(
          <div style={{padding:"30px 22px",textAlign:"center"}}>
            <div style={{width:54,height:54,borderRadius:"50%",background:"#F0FDF4",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 12px"}}><Ic n="check" s={26} c="#16A34A"/></div>
            <div style={{fontSize:16,fontWeight:800,color:C.text}}>Password changed</div>
            <div style={{fontSize:12,color:C.muted,marginTop:4,marginBottom:18}}>Use your new password next time you sign in.</div>
            <button style={{...btn("primary"),width:"100%",justifyContent:"center"}} onClick={onClose}>Done</button>
          </div>
        ):(
          <div style={{padding:"20px 22px"}}>
            {fld("Current Password",cur,setCur,"Enter current password","current-password")}
            {fld("New Password",nw,setNw,"Min 4 characters","new-password")}
            {fld("Confirm New Password",cf,setCf,"Re-enter new password","new-password")}
            <label style={{display:"flex",alignItems:"center",gap:7,fontSize:12,color:C.muted,cursor:"pointer",marginBottom:14}}><input type="checkbox" checked={show} onChange={()=>setShow(s=>!s)}/> Show passwords</label>
            {err&&<div style={{background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:8,padding:"9px 12px",marginBottom:14,fontSize:12,color:"#B91C1C",fontWeight:600}}>{err}</div>}
            <div style={{display:"flex",gap:10}}>
              <button style={{...btn("outline"),flex:1,justifyContent:"center"}} onClick={onClose}>Cancel</button>
              <button style={{...btn("primary"),flex:1,justifyContent:"center",opacity:busy?0.7:1}} disabled={busy} onClick={submit}>{busy?"Saving...":"Save Password"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// -- CLIENT LOGIN LAYOUT (header + welcome banner + content panel + footer) --
// Sirf client view ka bahari design; andar ka CaseDetail / data bilkul same.
function ClientShell({isMob,userName,projectCount,onLogout,onChangePassword,defaultPwd,children,team=false,subtitle,headerExtra}){
  const today=new Date().toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const initials=(userName||"C").split(" ").filter(Boolean).map(w=>w[0]).join("").toUpperCase().slice(0,2);
  return(
    <div style={{minHeight:"100vh",background:"linear-gradient(180deg,#EEF3FA 0%,#F6F8FC 45%,#F4F6FA 100%)",fontFamily:"'DM Sans','Segoe UI',sans-serif",display:"flex",flexDirection:"column"}}>
      {/* Hero: header + welcome */}
      <div style={{position:"relative",overflow:"hidden",background:"linear-gradient(120deg,#0B1B30 0%,#0D2137 35%,#123E73 70%,#1557A0 100%)",paddingBottom:isMob?54:72}}>
        {/* soft decorative shapes */}
        <div style={{position:"absolute",width:420,height:420,borderRadius:"50%",right:-120,top:-200,background:"radial-gradient(circle,rgba(33,150,243,0.35),rgba(33,150,243,0) 70%)",pointerEvents:"none"}}/>
        <div style={{position:"absolute",width:300,height:300,borderRadius:"50%",left:-110,bottom:-170,background:"radial-gradient(circle,rgba(245,158,11,0.22),rgba(245,158,11,0) 70%)",pointerEvents:"none"}}/>
        <div style={{position:"absolute",inset:0,backgroundImage:"radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)",backgroundSize:"22px 22px",pointerEvents:"none"}}/>
        {/* Top bar */}
        <div style={{position:"relative",maxWidth:1140,margin:"0 auto",padding:isMob?"14px 16px":"16px 32px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}>
          <div style={{display:"flex",alignItems:"center",gap:11,minWidth:0}}>
            <img src={RMA_LOGO} alt="RMA FINANCE" style={{height:isMob?26:34,width:"auto",flexShrink:0,filter:"brightness(0) invert(1)"}}/>
            <div style={{minWidth:0,overflow:"hidden",borderLeft:"1px solid rgba(255,255,255,0.18)",paddingLeft:11}}>
              <div style={{color:"#fff",fontWeight:900,fontSize:isMob?14:16,letterSpacing:"-0.2px",whiteSpace:"nowrap"}}>FMS Portal</div>
              <div style={{color:"rgba(255,255,255,0.6)",fontSize:10,fontWeight:700,letterSpacing:"1.2px",textTransform:"uppercase",marginTop:1,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{team?(isMob?"Team Access":BRAND_SHORT+" · Team Access"):isMob?"Client Access":BRAND_SHORT+" · Client Access"}</div>
            </div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            {headerExtra}
            {onChangePassword&&<button onClick={onChangePassword} title="Change Password" style={{display:"inline-flex",alignItems:"center",gap:6,padding:isMob?"8px 10px":"8px 14px",background:"rgba(255,255,255,0.1)",border:"1px solid rgba(255,255,255,0.25)",borderRadius:9,fontWeight:700,fontSize:12,color:"#fff",cursor:"pointer",fontFamily:"inherit"}}><Ic n="lock" s={13} c="#fff"/>{!isMob&&" Change Password"}</button>}
            <button onClick={onLogout} style={{display:"inline-flex",alignItems:"center",gap:6,padding:"8px 16px",background:"#fff",border:"none",borderRadius:9,fontWeight:800,fontSize:12,color:"#0D2137",cursor:"pointer",fontFamily:"inherit",boxShadow:"0 4px 14px rgba(0,0,0,0.2)"}}>Logout</button>
          </div>
        </div>
        {/* Welcome */}
        <div style={{position:"relative",maxWidth:1140,margin:"0 auto",padding:isMob?"10px 16px 0":"18px 32px 0",display:"flex",alignItems:"center",gap:14}}>
          <div style={{width:isMob?44:54,height:isMob?44:54,borderRadius:"50%",background:"rgba(255,255,255,0.12)",border:"2px solid rgba(255,255,255,0.28)",display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontWeight:900,fontSize:isMob?15:18,flexShrink:0}}>{initials}</div>
          <div style={{minWidth:0}}>
            <div style={{color:"rgba(255,255,255,0.65)",fontSize:12,fontWeight:600}}>{today}</div>
            <div style={{color:"#fff",fontSize:isMob?19:25,fontWeight:900,letterSpacing:"-0.4px",lineHeight:1.2,marginTop:2,wordBreak:"break-word"}}>Welcome, {userName}</div>
            <div style={{color:"rgba(255,255,255,0.7)",fontSize:12,marginTop:4}}>{subtitle||<>Track your loan file progress — {projectCount} linked project{projectCount!==1?"s":""}</>}</div>
          </div>
        </div>
      </div>
      {/* Content panel (banner ke upar thoda overlap) */}
      <div style={{position:"relative",width:"100%",maxWidth:1140,margin:isMob?"-40px auto 0":"-52px auto 0",padding:isMob?"0 10px":"0 24px",boxSizing:"border-box",flex:1}}>
        <div style={{background:"#F9FBFE",border:"1px solid #E3EAF4",borderRadius:18,boxShadow:"0 12px 40px rgba(13,33,55,0.12)",padding:isMob?"14px 10px":"24px 26px"}}>
          {defaultPwd&&onChangePassword&&(
            <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",background:"#FFFBEB",border:"1px solid #FCD34D",borderRadius:10,padding:"10px 14px",marginBottom:16}}>
              <Ic n="lock" s={15} c="#92650A"/>
              <span style={{flex:1,minWidth:180,fontSize:12,color:"#92650A",fontWeight:600}}>You are using the default password. Please set your own password for security.</span>
              <button onClick={onChangePassword} style={{padding:"6px 12px",borderRadius:8,border:"none",background:"#F59E0B",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>Change Password</button>
            </div>
          )}
          {children}
        </div>
      </div>
      {/* Footer */}
      <div style={{textAlign:"center",padding:"22px 16px 26px",fontSize:11,color:"#94A3B8"}}>
        <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Ic n="lock" s={11} c="#94A3B8"/> {team?"Secure team view":"Secure client view · Read-only access"} · {BRAND_SHORT}</span>
      </div>
    </div>
  );
}

// -- MY TASKS (User login) ------------------------------------------------
// User ko jo projects link hain, unke PENDING steps (FMS1 + FMS2 bank-wise)
// yahan task list ki tarah dikhte hain. "Mark Done" dabate hi wahi hota hai
// jo project ke andar Status → Completed karne par hota hai:
// actual date, doneBy, auto-lock, next step ki planned date (auto-chain),
// Google Sheet sync (FMS1_UPDATE / FMS2_UPDATE) aur Activity Log.
const TASK_DONE_ST=["Completed","N/A","Drop Project"];
const _nextStepId=(steps,stepId)=>{
  const cur=steps.find(s=>s.id===stepId);
  if(cur&&cur.nextLink!=null) return cur.nextLink;
  const ids=steps.map(s=>s.id);const i=ids.indexOf(stepId);
  return (i>=0&&i<ids.length-1)?ids[i+1]:null;
};
function buildMyTasks(cases,fms1Steps,fms2Steps,onlyCurrent){
  const out=[];
  (cases||[]).forEach(c=>{
    // FMS1
    const f1=c.fms1||{};
    const p1=fms1Steps.filter(s=>!TASK_DONE_ST.includes((f1[s.id]&&f1[s.id].status)||"Pending"));
    (onlyCurrent?p1.slice(0,1):p1).forEach(s=>out.push({key:c.id+"|f1|"+s.id,c,stage:"FMS1",group:stepGroup(s,"fms1"),bankIdx:null,bankLabel:"",step:s,d:f1[s.id]||{}}));
    // FMS2 (bank-wise) — sirf Form 2 submit hone ke baad
    if(c.form2Submitted){
      const banks=(c.form2Data&&c.form2Data.banks)||[];
      const allBankSeen={}; // "Sabhi banks me ek saath" step — project me sirf EK task (Mark Done sab banks me lagta hai)
      banks.forEach((b,bi)=>{
        const bd=(c.bankFms2&&c.bankFms2[bi])||{};
        // Is bank pe project drop ho gaya to uske tasks nahi dikhenge
        if(Object.values(bd).some(x=>x&&x.status==="Drop Project")) return;
        const bankLabel=(b.bank||("Bank "+(bi+1)))+(b.branch?(" – "+b.branch):"");
        const p2=fms2Steps.filter(s=>!TASK_DONE_ST.includes((bd[s.id]&&bd[s.id].status)||"Pending"));
        (onlyCurrent?p2.slice(0,1):p2).forEach(s=>{
          if(s.allBanks&&banks.length>1){
            if(allBankSeen[s.id]){allBankSeen[s.id].allBanksN++;return;}
            const tk={key:c.id+"|f2|"+bi+"|"+s.id,c,stage:"FMS2",group:stepGroup(s,"fms2"),bankIdx:bi,bankLabel,step:s,d:bd[s.id]||{},allBanksN:1};
            allBankSeen[s.id]=tk;out.push(tk);return;
          }
          out.push({key:c.id+"|f2|"+bi+"|"+s.id,c,stage:"FMS2",group:stepGroup(s,"fms2"),bankIdx:bi,bankLabel,step:s,d:bd[s.id]||{}});
        });
      });
    }
  });
  return out;
}

// -- MY TASKS: DOER MODE ----------------------------------------------
// Team & Doers → "My Tasks Access" me "Sirf doer ke apne tasks" ON ho to user ko wahi pending
// kaam dikhte hain jinka abhi ka doer (agla adhoora sub-step / step) wo khud hai.
const teamAllNames=(cfg)=>[...new Set([...Object.values((cfg&&cfg.members)||{}).flatMap(m=>Object.values(m||{})),...((cfg&&cfg.tasks)||[]).flatMap(t=>Object.values(t.doers||{}))].map(x=>String(x||"").trim()).filter(Boolean))].sort();
const autoDoerForUser=(u,cfg)=>{const k=_nk(u&&u.name);if(!k)return "";return teamAllNames(cfg).find(n=>_nk(n)===k)||"";};
// Kis team ka Team Leader (Team Hierarchy ka pehla level) ye doer hai — "TL view" ON ho tabhi
const tlTeamsOf=(me,cfg,force)=>{const k=_nk(me);if(!k||!cfg||!(force||cfg.tlSeesTeam))return [];const l0=(cfg.levels&&cfg.levels[0])||"Team Leader";return (cfg.teams||[]).filter(tm=>_nk(((cfg.members||{})[tm]||{})[l0])===k);};
function userDoerName(u,cfg){
  if(!u||!cfg) return "";
  const v=String(((cfg.userDoer||{})[u.id])||"").trim();
  if(v==="__none__") return "";
  return v||autoDoerForUser(u,cfg);
}
// User ke My Tasks me kya dikhe — user-wise check mark (userTaskOpts) ya Default (upar wali setting)
// linked = linked projects ke saare pending · mine = jinka doer khud · team = TL ki team ke · unassigned = bina-doer (linked projects)
const defaultTaskOpts=(cfg)=>cfg&&cfg.taskMode==="doer"
  ?{linked:false,mine:true,team:!!cfg.tlSeesTeam,unassigned:cfg.unassignedToLinked!==false}
  :{linked:true,mine:false,team:false,unassigned:false};
function userTaskOpts(u,cfg){
  const o=u&&cfg&&(cfg.userTaskOpts||{})[u.id];
  if(o&&typeof o==="object") return {linked:!!o.linked,mine:!!o.mine,team:!!o.team,unassigned:!!o.unassigned,custom:true};
  return {...defaultTaskOpts(cfg),custom:false};
}
const taskOptsNeedDoer=(o)=>!!(o&&(o.mine||o.team||o.unassigned));
function myTaskList({allCases,linkedCases,linkedIds,fms1Steps,fms2Steps,onlyCurrent,cfg,user}){
  const ids=linkedIds||[];
  const o=userTaskOpts(user,cfg||{});
  // Sirf "Linked projects" — bilkul pehle jaisa
  if(!cfg||!taskOptsNeedDoer(o)) return {mode:"linked",me:"",opts:o,tasks:(o.linked&&ids.length)?buildMyTasks(linkedCases,fms1Steps,fms2Steps,onlyCurrent):[]};
  const me=userDoerName(user,cfg);const meK=_nk(me);
  const tlTeams=o.team?tlTeamsOf(me,cfg,true):[];
  const tasks=[];
  buildMyTasks(allCases,fms1Steps,fms2Steps,onlyCurrent).forEach(t=>{
    let r={name:""};
    try{r=currentDoer(t.c,cfg,t.stage==="FMS1"?"f1":"f2",t.step,t.d)||{name:""};}catch(_){r={name:""};}
    const isMine=!!(r.name&&meK&&_nk(r.name)===meK);
    if(o.mine&&isMine){tasks.push(t);return;}
    // Team Leader view: apni team (project ki Doer Team) ke baaki pending kaam
    if(tlTeams.length&&!isMine){let tm="";try{tm=caseTeam(t.c,cfg);}catch(_){tm="";}if(tm&&tlTeams.includes(tm)){tasks.push({...t,teamTask:true,teamDoer:r.name||""});return;}}
    if(o.linked&&ids.includes(t.c.id)){tasks.push(r.name?t:{...t,unassigned:true});return;}
    if(o.unassigned&&!r.name&&ids.includes(t.c.id)) tasks.push({...t,unassigned:true});
  });
  return {mode:"doer",me,opts:o,tlTeams,tasks};
}

function MyTasks({cases:casesIn,allCases,linkedIds,linkedCount,fms1Steps,fms2Steps,currentUser,canEdit,onSaveCase,onAddActivityLog,onOpenCase}){
  const teamCfg=useTeamCfg();
  const tcReady=!!_teamShared.data;
  const doerMode=taskOptsNeedDoer(userTaskOpts(currentUser,teamCfg));
  const cases=doerMode?(allCases||casesIn):casesIn;
  const bp=useBreakpoint();
  const isMob=bp==="mobile";
  const [onlyCurrent,setOnlyCurrent]=useState(true);
  const [stageF,setStageF]=useState("");
  const [q,setQ]=useState("");
  const [confirm,setConfirm]=useState(null); // task jo mark done ho raha hai
  const [remark,setRemark]=useState("");
  const [stSel,setStSel]=useState("Completed"); // Mark Done popup ka Status dropdown (default Completed)
  const [busyKey,setBusyKey]=useState("");
  const [openSubs,setOpenSubs]=useState({}); // kis task ka sub-step checklist khula hai
  const [openProj,setOpenProj]=useState({}); // kaunsa project khula hai (pehle sirf project list dikhti hai)
  const docTypes=useDocTypes(); // Document upload: Report Upload Form ke doc types ↔ steps
  const docMap=useMemo(()=>docTypeMap(docTypes,fms1Steps,fms2Steps),[docTypes,fms1Steps,fms2Steps]);
  const [toast,setToast]=useState(null);
  const showToast=(msg,ok=true)=>{setToast({msg,ok});setTimeout(()=>setToast(null),3500);};
  const uname=currentUser?.name||currentUser?.username||"User";

  const _mt=useMemo(()=>myTaskList({allCases:allCases||casesIn,linkedCases:casesIn,linkedIds:linkedIds||[],fms1Steps,fms2Steps,onlyCurrent,cfg:teamCfg,user:currentUser}),[allCases,casesIn,(linkedIds||[]).join("|"),fms1Steps,fms2Steps,onlyCurrent,teamCfg,currentUser]);
  const isTL=!!(_mt.tlTeams&&_mt.tlTeams.length);
  const [scopeF,setScopeF]=useState(""); // TL view: "" sab · "mine" mere · "team" team ke
  const tasksAll=_mt.tasks;
  const tasks=isTL&&scopeF?tasksAll.filter(t=>scopeF==="team"?!!t.teamTask:!t.teamTask):tasksAll;
  const filtered=tasks.filter(t=>{
    if(stageF&&t.group!==stageF) return false;
    if(q){const s=q.toLowerCase();const hay=[t.c.clientName,t.c.id,t.c.clientJobCode,t.c.projectName,t.step.name,t.bankLabel].join(" ").toLowerCase();if(!hay.includes(s)) return false;}
    return true;
  });
  // Project-wise group
  const groups=[];const gi={};
  filtered.forEach(t=>{if(gi[t.c.id]==null){gi[t.c.id]=groups.length;groups.push({c:t.c,items:[]});}groups[gi[t.c.id]].items.push(t);});
  // Filter chips: har FMS group (naye naam ke saath) — step jis FMS me set hai usi me count
  const groupChips=(()=>{const keys=["fms1","fms2"];tasks.forEach(t=>{if(!keys.includes(t.group))keys.push(t.group);});return keys.map(k=>({key:k,label:groupName(k),n:tasks.filter(t=>t.group===k).length}));})();

  const logActivity=(c,fmsStage,bankLabel,stepName,action,subStepName)=>{
    const entry={clientJobCode:c.clientJobCode||c.id||"",caseId:c.id,clientName:c.clientName||"",projectName:c.projectName||"",fmsStage,bankLabel:bankLabel||"",stepName:stepName||"",subStepName:subStepName||"",action,user:uname,timestamp:new Date().toLocaleString("en-IN")};
    sendLogToSheet(entry);
    onAddActivityLog&&onAddActivityLog(entry);
  };

  // Sab sub-steps tick hone ke baad hi Mark Done (latest Firestore copy se check)
  const subsLeftOf=(t)=>{
    const subs=t.step.subSteps||[];if(!subs.length) return 0;
    const lc=(cases||[]).find(x=>x.id===t.c.id)||t.c;
    const d=t.stage==="FMS1"?((lc.fms1||{})[t.step.id]||{}):(((lc.bankFms2||{})[t.bankIdx]||{})[t.step.id]||{});
    const sd=d.subStepsDone||{};
    return subs.filter(ss=>!isSubStepOn(sd[ss.id])).length;
  };
  const markDone=async(t,rmk,finalSt="Completed")=>{
    if(!canEdit){showToast("You have view-only access. Contact Admin.",false);return;}
    if(finalSt!=="N/A"){const _left=subsLeftOf(t);if(_left>0){showToast(_left+" sub-step"+(_left!==1?"s":"")+" abhi baaki hain — sab tick karke hi Mark Done karein.",false);setConfirm(null);return;}}
    setBusyKey(t.key);
    try{
      const c=t.c;const today=todayStr();const stepId=t.step.id;
      const finalRemarks=(rmk&&rmk.trim())?rmk.trim():(t.d.remarks||"");
      if(t.stage==="FMS1"){
        const prev=c.fms1||{};
        const updStep={...(prev[stepId]||{}),status:finalSt,actual:(prev[stepId]&&prev[stepId].actual)||today,remarks:finalRemarks,doneBy:uname,lockedAt:today,locked:true};
        let nf={...prev,[stepId]:updStep};
        const nx=_nextStepId(fms1Steps,stepId);
        const _lt=linkTarget(fms1Steps.find(s=>s.id===stepId),"fms1");
        if(_lt&&_lt.fms==="fms2"){
          // FMS1 → FMS2 cross link: har bank me planned date
          const _bks=(c.form2Data&&c.form2Data.banks)||[];
          const nbf={...(c.bankFms2||{})};
          _bks.forEach((_,bi)=>{const bd=nbf[bi]||{};if(!bd[nx]||!bd[nx].planned)nbf[bi]={...bd,[nx]:{...(bd[nx]||{}),planned:today}};});
          await onSaveCase(_bks.length?{...c,fms1:nf,bankFms2:nbf}:{...c,fms1:nf});
        } else {
        if(nx!=null&&(!nf[nx]||!nf[nx].planned)) nf={...nf,[nx]:{...(nf[nx]||{}),planned:today}};
        await onSaveCase({...c,fms1:nf});
        }
        logActivity(c,"FMS1",null,t.step.name,(finalSt==="N/A"?"Step N/A":"Step Completed"));
        sendToRawDataSheet("FMS1_UPDATE",{...(finalSt==="N/A"?{status:"NA"}:{}),clientJobCode:c.clientJobCode||c.id||"",stepName:t.step.name||"",stepNumber:stepId,doer:uname,actual:updStep.actual,remarks:finalRemarks}).then(resp=>{
          if(!resp||resp.success===false) console.error("⚠ FMS1 sheet sync (My Tasks) failed:",resp&&resp.error);
        });
      } else {
        const bi=t.bankIdx;
        const allBanks=c.bankFms2||{};
        const prevBank=allBanks[bi]||{};
        const updStep={...(prevBank[stepId]||{}),status:finalSt,actual:(prevBank[stepId]&&prevBank[stepId].actual)||today,remarks:finalRemarks,doneBy:uname,lockedAt:today,locked:true};
        let nb={...prevBank,[stepId]:updStep};
        const _mergedBanks={...allBanks};const _extraSyncs=[];
        // "All banks" step: baaki banks me bhi Completed (drop / already-locked banks skip)
        const _sd=fms2Steps.find(s=>s.id===stepId);
        const _bks=(c.form2Data&&c.form2Data.banks)||[];
        if(_sd&&_sd.allBanks&&_bks.length>1){
          const nx2=_nextStepId(fms2Steps,stepId);
          const _lt2=linkTarget(_sd,"fms2");
          const extraBanks={};
          _bks.forEach((ob,obi)=>{
            if(obi===bi) return;
            const bd=allBanks[obi]||{};
            if(Object.entries(bd).some(([sid,x])=>x&&x.status==="Drop Project"&&Number(sid)!==stepId)) return;
            if(bd[stepId]&&bd[stepId].locked===true) return;
            let nbo={...bd,[stepId]:{...(bd[stepId]||{}),status:finalSt,actual:(bd[stepId]&&bd[stepId].actual)||today,remarks:finalRemarks,doneBy:uname,lockedAt:today,locked:true}};
            if(!(_lt2&&_lt2.fms==="fms1")&&nx2!=null&&(!nbo[nx2]||!nbo[nx2].planned)) nbo={...nbo,[nx2]:{...(nbo[nx2]||{}),planned:today}};
            extraBanks[obi]=nbo;
            const lbl=(ob.bank||"")+(ob.branch?(" – "+ob.branch):"");
            _extraSyncs.push({clientJobCode:c.clientJobCode||c.id||"",bankLabel:lbl,stepNumber:stepId,doer:uname,actual:nbo[stepId].actual,status:mapFms2StatusForSheet(finalSt),remarks:finalRemarks});
          });
          Object.assign(_mergedBanks,extraBanks);
        }
        const nx=_nextStepId(fms2Steps,stepId);
        const _lt=linkTarget(fms2Steps.find(s=>s.id===stepId),"fms2");
        if(_lt&&_lt.fms==="fms1"){
          // FMS2 → FMS1 cross link: project ki FMS1 planned date
          const f1=c.fms1||{};
          const nf1=(!f1[nx]||!f1[nx].planned)?{...f1,[nx]:{...(f1[nx]||{}),planned:today}}:f1;
          await onSaveCase({...c,fms1:nf1,bankFms2:{..._mergedBanks,[bi]:nb}});
        } else {
        if(nx!=null&&(!nb[nx]||!nb[nx].planned)) nb={...nb,[nx]:{...(nb[nx]||{}),planned:today}};
        await onSaveCase({...c,bankFms2:{..._mergedBanks,[bi]:nb}});
        }
        logActivity(c,"FMS2",t.bankLabel,t.step.name,(finalSt==="N/A"?"Step N/A":"Step Completed"));
        sendToRawDataSheet("FMS2_UPDATE",{clientJobCode:c.clientJobCode||c.id||"",bankLabel:t.bankLabel,stepNumber:stepId,doer:uname,actual:updStep.actual,status:mapFms2StatusForSheet(finalSt),remarks:finalRemarks}).then(resp=>{
          if(!resp||resp.success===false) console.error("⚠ FMS2 sheet sync (My Tasks) failed:",resp&&resp.error);
        }).then(async()=>{
          // "All banks" step ke baaki banks — ek-ek karke sheet sync
          for(const pl of _extraSyncs){const r=await sendToRawDataSheet("FMS2_UPDATE",pl);if(!r||r.success===false)console.error("⚠ FMS2 sheet sync (My Tasks, "+pl.bankLabel+") failed:",r&&r.error);}
        });
      }
      showToast("✓ "+t.step.name+" — marked "+finalSt+" · locked");
    }catch(e){
      console.error("My Tasks mark done failed:",e);
      showToast("Save failed: "+(e&&e.message?e.message:"try again"),false);
    }finally{
      setBusyKey("");setConfirm(null);setRemark("");
    }
  };

  // Status dropdown (Completed ke alawa) — bilkul project ke andar wale dropdown jaisa:
  // sirf status (+ remark) badalta hai; lock / next-step planned date NAHI lagti.
  // FMS2: "All banks" step ho to baaki banks me bhi (drop / locked banks skip) + sheet sync
  // (Pending ka sheet me koi value nahi, uska sync skip). FMS1: sheet sync sirf Completed pe hota hai.
  const setStepStatus=async(t,newSt,rmk)=>{
    if(!canEdit){showToast("You have view-only access. Contact Admin.",false);return;}
    setBusyKey(t.key);
    try{
      const c=(cases||[]).find(x=>x.id===t.c.id)||t.c; // latest copy
      const stepId=t.step.id;
      const rem=(rmk&&rmk.trim())?rmk.trim():null;
      if(t.stage==="FMS1"){
        const f1=c.fms1||{};const cur=f1[stepId]||{};
        if(cur.locked===true){showToast("Step is locked — Contact Admin.",false);return;}
        const upd={...cur,status:newSt};if(rem!=null)upd.remarks=rem;
        await onSaveCase({...c,fms1:{...f1,[stepId]:upd}});
        logActivity(c,"FMS1",null,t.step.name,"Status → "+newSt);
      }else{
        const all={...(c.bankFms2||{})};
        const _bks=(c.form2Data&&c.form2Data.banks)||[];
        const targets=[t.bankIdx];
        if(t.step.allBanks&&_bks.length>1){
          _bks.forEach((_,bi)=>{
            if(bi===t.bankIdx) return;
            const bd=all[bi]||{};
            if(Object.entries(bd).some(([sid,x])=>x&&x.status==="Drop Project"&&Number(sid)!==stepId)) return;
            if(bd[stepId]&&bd[stepId].locked===true) return;
            targets.push(bi);
          });
        }
        const cur0=(all[t.bankIdx]||{})[stepId]||{};
        if(cur0.locked===true){showToast("Step is locked — Contact Admin.",false);return;}
        const syncs=[];const sheetSt=mapFms2StatusForSheet(newSt);
        targets.forEach(bi=>{
          const bd=all[bi]||{};const sd=bd[stepId]||{};
          const upd={...sd,status:newSt};if(rem!=null)upd.remarks=rem;
          all[bi]={...bd,[stepId]:upd};
          if(sheetSt){const bo=_bks[bi]||{};syncs.push({clientJobCode:c.clientJobCode||c.id||"",bankLabel:(bo.bank||"")+(bo.branch?(" – "+bo.branch):""),stepNumber:stepId,doer:uname,actual:upd.actual||"",status:sheetSt,remarks:upd.remarks||""});}
        });
        await onSaveCase({...c,bankFms2:all});
        logActivity(c,"FMS2",t.bankLabel,t.step.name,"Status → "+newSt);
        (async()=>{for(const pl of syncs){const r=await sendToRawDataSheet("FMS2_UPDATE",pl);if(!r||r.success===false)console.error("⚠ FMS2 sheet sync (My Tasks status, "+pl.bankLabel+") failed:",r&&r.error);}})();
      }
      showToast("✓ "+t.step.name+" — "+newSt);
    }catch(e){
      console.error("My Tasks status update failed:",e);
      showToast("Save failed: "+(e&&e.message?e.message:"try again"),false);
    }finally{
      setBusyKey("");setConfirm(null);setRemark("");setStSel("Completed");
    }
  };

  // Sub-step check/uncheck — bilkul project ke andar wala logic: sirf subStepsDone
  // badalta hai (by + time ke saath), Activity Log me entry, koi status/sheet change nahi.
  // "Sabhi banks me ek saath" step ho to baaki banks me bhi (drop / locked banks skip).
  const toggleSub=async(t,ss)=>{
    if(!canEdit){showToast("You have view-only access. Contact Admin.",false);return;}
    if(t.d.locked===true) return;
    const c=(cases||[]).find(x=>x.id===t.c.id)||t.c; // latest copy
    const stepId=t.step.id;
    const cur=(t.stage==="FMS1"?(c.fms1||{})[stepId]:((c.bankFms2||{})[t.bankIdx]||{})[stepId])||{};
    const done=cur.subStepsDone||{};
    const isChecked=isSubStepOn(done[ss.id]);
    if(stepSubsClosed(t.d)){showToast("Step complete hai — sub-steps band hain.",false);return;}
    // Tick hua sub-step LOCKED — sirf Admin untick (confirm ke saath)
    if(isChecked){
      if(currentUser?.role!=="admin"){showToast("Sub-step is locked — Contact Admin.",false);return;}
      if(!window.confirm('"'+ss.name+'" sub-step locked hai.\nAdmin ke roop me untick karein?')) return;
    }
    const ts=new Date().toLocaleString("en-IN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
    const val=isChecked?false:{done:true,by:uname,at:ts,locked:true};
    const k=t.key+"|"+ss.id;setBusyKey(k);
    try{
      if(t.stage==="FMS1"){
        const f1=c.fms1||{};
        await onSaveCase({...c,fms1:{...f1,[stepId]:{...cur,subStepsDone:{...done,[ss.id]:val}}}});
        logActivity(c,"FMS1",null,t.step.name,isChecked?"Sub-step Unchecked":"Sub-step Checked",ss.name);
      }else{
        const all={...(c.bankFms2||{})};
        const targets=[t.bankIdx];
        const _bks=(c.form2Data&&c.form2Data.banks)||[];
        if(t.step.allBanks&&_bks.length>1){
          _bks.forEach((_,bi)=>{
            if(bi===t.bankIdx) return;
            const bd=all[bi]||{};
            if(Object.entries(bd).some(([sid,x])=>x&&x.status==="Drop Project"&&Number(sid)!==stepId)) return;
            if(bd[stepId]&&bd[stepId].locked===true) return;
            targets.push(bi);
          });
        }
        targets.forEach(bi=>{const bd=all[bi]||{};const sd=bd[stepId]||{};all[bi]={...bd,[stepId]:{...sd,subStepsDone:{...(sd.subStepsDone||{}),[ss.id]:val}}};});
        await onSaveCase({...c,bankFms2:all});
        logActivity(c,"FMS2",t.bankLabel,t.step.name,isChecked?"Sub-step Unchecked":"Sub-step Checked",ss.name);
      }
    }catch(e){
      console.error("My Tasks sub-step save failed:",e);
      showToast("Save failed: "+(e&&e.message?e.message:"try again"),false);
    }finally{setBusyKey("");}
  };

  const chip=(on)=>({padding:"7px 14px",borderRadius:9,border:"1.5px solid "+(on?C.primary:"#DDE3EE"),background:on?"#EFF6FF":"#fff",color:on?C.primary:C.muted,fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap"});

  if(!tcReady&&(doerMode||!_teamShared.data)){
    return <div style={{background:"#fff",borderRadius:14,padding:"40px 24px",textAlign:"center",color:C.muted,fontSize:13,boxShadow:"0 2px 12px rgba(21,87,160,0.08)"}}>Loading your tasks…</div>;
  }
  if(doerMode&&!_mt.me&&!tasks.length){
    return(
      <div style={{background:"#fff",borderRadius:14,padding:"40px 24px",textAlign:"center",boxShadow:"0 2px 12px rgba(21,87,160,0.08)"}}>
        <Ic n="user" s={30} c={C.muted}/>
        <div style={{fontSize:15,fontWeight:800,color:C.text,marginTop:12,marginBottom:6}}>Your login is not linked to a doer</div>
        <div style={{fontSize:13,color:C.muted}}>My Tasks shows only the tasks assigned to you. Ask the Admin to link your login in Team &amp; Doers → My Tasks Access.</div>
      </div>
    );
  }
  if(!doerMode&&!linkedCount){
    return(
      <div style={{background:"#fff",borderRadius:14,padding:"40px 24px",textAlign:"center",boxShadow:"0 2px 12px rgba(21,87,160,0.08)"}}>
        <Ic n="folder" s={30} c={C.muted}/>
        <div style={{fontSize:15,fontWeight:800,color:C.text,marginTop:12,marginBottom:6}}>No projects linked</div>
        <div style={{fontSize:13,color:C.muted}}>My Tasks shows only the projects linked to you. Ask the Admin to link projects in User Management.</div>
      </div>
    );
  }

  return(
    <div>
      {isTL&&<div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginBottom:10,padding:"8px 10px",background:"#F5F3FF",border:"1px solid #DDD6FE",borderRadius:11}}>
        <span style={{fontSize:11,fontWeight:800,color:"#5B21B6",marginRight:4}}>👥 Team Leader</span>
        {[["","All",tasksAll.length],["mine","My tasks",tasksAll.filter(t=>!t.teamTask).length],["team","Team tasks",tasksAll.filter(t=>t.teamTask).length]].map(([k,l,n])=>
          <button key={k||"all"} onClick={()=>setScopeF(k)} style={{padding:"5px 12px",borderRadius:8,border:"1.5px solid "+(scopeF===k?"#7C3AED":"#DDD6FE"),background:scopeF===k?"#7C3AED":"#fff",color:scopeF===k?"#fff":"#5B21B6",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>{l} ({n})</button>)}
      </div>}
      {/* Summary + filters */}
      <div style={{display:"flex",flexWrap:"wrap",gap:10,alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <button style={chip(stageF==="")} onClick={()=>setStageF("")}>All ({tasks.length})</button>
          {groupChips.map(gc=><button key={gc.key} style={chip(stageF===gc.key)} onClick={()=>setStageF(gc.key)}>{gc.label} ({gc.n})</button>)}
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",width:isMob?"100%":"auto"}}>
          <div style={{position:"relative",flex:isMob?1:"none"}}>
            <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)"}}><Ic n="search" s={14} c={C.muted}/></span>
            <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search client / step / bank" style={{...inp,paddingLeft:32,width:isMob?"100%":240}}/>
          </div>
          <label style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12,fontWeight:700,color:C.text,cursor:"pointer",whiteSpace:"nowrap"}}>
            <input type="checkbox" checked={!onlyCurrent} onChange={e=>setOnlyCurrent(!e.target.checked)}/> Show all pending steps
          </label>
        </div>
      </div>
      <div style={{fontSize:11,color:C.muted,marginBottom:12}}>
        {doerMode?<><strong style={{color:C.primary}}>{isTL?"Team Leader view — "+_mt.me+" · "+_mt.tlTeams.join(", "):"Tasks assigned to "+(_mt.me||"you")}{_mt.opts&&_mt.opts.linked?" + linked projects":""}</strong>{" · "}</>:null}{onlyCurrent?"Showing the current (next pending) step of each project / bank.":"Showing every pending step."}{!canEdit&&" · View-only access — you cannot mark tasks done."}
      </div>

      {groups.length===0?(
        <div style={{background:"#fff",borderRadius:14,padding:"40px 24px",textAlign:"center",boxShadow:"0 2px 12px rgba(21,87,160,0.08)"}}>
          <div style={{width:48,height:48,borderRadius:"50%",background:"#DCFCE7",display:"inline-flex",alignItems:"center",justifyContent:"center"}}><Ic n="check" s={24} c="#16A34A"/></div>
          <div style={{fontSize:15,fontWeight:800,color:C.text,marginTop:12}}>{q||stageF?"No matching tasks":"All caught up!"}</div>
          <div style={{fontSize:13,color:C.muted,marginTop:4}}>{q||stageF?"Try a different filter.":(doerMode?"No pending tasks assigned to you.":"No pending steps in your linked projects.")}</div>
        </div>
      ):groups.map(g=>{const pOpen=!!openProj[g.c.id]||!!q.trim();return(
        <div key={g.c.id} style={{background:"#fff",borderRadius:14,boxShadow:"0 2px 12px rgba(21,87,160,0.07)",marginBottom:14,overflow:"hidden",border:"1px solid #E3EAF4"}}>
          <div onClick={()=>setOpenProj(p=>({...p,[g.c.id]:!p[g.c.id]}))} title={pOpen?"Tasks band karein":"Is project ke pending tasks dekhein"}
            style={{padding:isMob?"11px 14px":"12px 18px",background:"linear-gradient(135deg,#F4F8FE,#fff)",borderBottom:pOpen?"1px solid #E3EAF4":"none",display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,cursor:"pointer",userSelect:"none"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
            <span style={{fontSize:12,color:C.primary,fontWeight:800,width:14,flexShrink:0,transition:"transform .15s",transform:pOpen?"rotate(90deg)":"none"}}>▶</span>
            <div style={{minWidth:0}}>
              <div style={{fontSize:14,fontWeight:800,color:C.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{g.c.clientName||g.c.id}</div>
              <div style={{fontSize:11,color:C.muted,fontFamily:"monospace",marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{g.c.clientJobCode||g.c.id}{g.c.projectName?" · "+g.c.projectName:""}</div>
            </div>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
              <span style={{fontSize:11,fontWeight:800,color:"#B45309",background:"#FEF3C7",border:"1px solid #FCD34D",borderRadius:20,padding:"3px 10px",whiteSpace:"nowrap"}}>{g.items.length} pending</span>
              <button onClick={(e)=>{e.stopPropagation();onOpenCase(g.c.id);}} style={{...btn("outline"),padding:"6px 12px",fontSize:12,flexShrink:0}}><Ic n="eye" s={13} c={C.text}/>{!isMob&&" Open Project"}</button>
            </div>
          </div>
          {pOpen&&g.items.map(t=>{
            const subs=t.step.subSteps||[];const sd=t.d.subStepsDone||{};
            const subDone=subs.filter(ss=>isSubStepOn(sd[ss.id])).length;
            const stColor=t.stage==="FMS1"?C.warning:"#6366F1";
            const busy=busyKey===t.key;
            return(
              <div key={t.key} style={{display:"flex",alignItems:isMob?"flex-start":"center",flexDirection:isMob?"column":"row",gap:isMob?10:14,padding:isMob?"12px 14px":"12px 18px",borderBottom:"1px solid #F1F4F9"}}>
                <div style={{display:"flex",alignItems:"center",gap:12,flex:1,minWidth:0}}>
                  <div style={{width:34,height:34,borderRadius:"50%",background:stColor+"18",color:stColor,display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800,fontSize:12,flexShrink:0}}>{t.step.id}</div>
                  <div style={{minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:700,color:C.text}}>{t.step.name}</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:6,alignItems:"center",marginTop:4}}>
                      <span style={{fontSize:10,fontWeight:800,padding:"2px 7px",borderRadius:6,background:stColor+"18",color:stColor}}>{groupName(stepGroup(t.step,t.stage==="FMS1"?"fms1":"fms2"))}</span>
                      {t.bankLabel&&t.group==="fms2"&&<span style={{fontSize:11,color:C.text,display:"inline-flex",alignItems:"center",gap:4}}><Ic n="bank" s={11} c={C.muted}/>{t.allBanksN>1?"Sabhi banks ("+((t.c.form2Data&&t.c.form2Data.banks||[]).length)+")":t.bankLabel}</span>}
                      <Badge status={t.d.status||"Pending"}/>
                      {t.d.planned&&<span style={{fontSize:11,color:C.muted,display:"inline-flex",alignItems:"center",gap:3}}><Ic n="clock" s={11} c={C.muted}/>Planned {t.d.planned}</span>}
                      {t.d.assignedTo&&<span style={{fontSize:11,color:C.muted,display:"inline-flex",alignItems:"center",gap:3}}><Ic n="user" s={11} c={C.muted}/>{t.d.assignedTo}</span>}
                      <DoerChip c={t.c} stage={t.stage==="FMS1"?"f1":"f2"} step={t.step} d={t.d} current canSet={false}/>
                      {t.teamTask&&<span title="Aapki team ka kaam (Team Leader view)" style={{fontSize:10,fontWeight:800,color:"#5B21B6",background:"#EDE9FE",border:"1px solid #DDD6FE",borderRadius:20,padding:"2px 8px",whiteSpace:"nowrap"}}>👥 Team{t.teamDoer?"":" · doer set nahi"}</span>}
                      {subs.length>0&&<button onClick={()=>setOpenSubs(p=>({...p,[t.key]:!p[t.key]}))}
                        style={{fontSize:11,fontWeight:700,color:subDone===subs.length?"#16A34A":C.primary,background:subDone===subs.length?"#DCFCE7":"#EFF6FF",border:"1px solid "+(subDone===subs.length?"#86EFAC":"#BFDBFE"),borderRadius:10,padding:"2px 9px",cursor:"pointer",fontFamily:"inherit"}}>
                        Sub-steps {subDone}/{subs.length} {openSubs[t.key]?"▲":"▼"}
                      </button>}
                    </div>
                    {subs.length>0&&openSubs[t.key]&&(
                      <div style={{marginTop:8,display:"flex",flexDirection:"column",gap:5,maxWidth:520}}>
                        {subs.map(ss=>{
                          const entry=sd[ss.id];const on=isSubStepOn(entry);
                          const by=(entry&&entry!==true&&entry.by)||"";const at=(entry&&entry!==true&&entry.at)||"";
                          const can=canEdit&&!stepSubsClosed(t.d)&&(!on||currentUser?.role==="admin");/* tick hua sub-step locked (Admin hi untick) */const sBusy=busyKey===t.key+"|"+ss.id;
                          return(
                            <div key={ss.id} onClick={()=>{if(can&&!busyKey)toggleSub(t,ss);}}
                              style={{display:"flex",alignItems:"center",gap:9,padding:"6px 9px",borderRadius:7,background:on?"#F0FDF4":"#fff",border:"1px solid "+(on?"#86EFAC":"#E5E7EB"),cursor:can?"pointer":"default",opacity:sBusy?0.5:1}}>
                              <div style={{width:16,height:16,borderRadius:4,border:"2px solid "+(on?"#22C55E":C.border),background:on?"#22C55E":"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                                {on&&<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                              </div>
                              <span style={{flex:1,fontSize:12,color:on?"#166534":C.text,textDecoration:on?"line-through":"none",fontWeight:on?600:400}}>{ss.name}</span>
                              {on&&<span title={currentUser?.role==="admin"?"Locked — Admin click karke untick kar sakta hai":"Locked — tick hone ke baad badla nahi ja sakta"} style={{fontSize:11,flexShrink:0}}>🔒</span>}
                              <DoerChip c={t.c} stage={t.stage==="FMS1"?"f1":"f2"} stepId={t.step.id} subId={ss.id} canSet={canEdit} onSet={(k,n)=>onSaveCase({...((cases||[]).find(x=>x.id===t.c.id)||t.c),doerOverride:_setDoerOverride((cases||[]).find(x=>x.id===t.c.id)||t.c,k,n)})}/>
                              {on&&by&&<span style={{fontSize:10,fontWeight:600,color:"#166534",background:"#DCFCE7",padding:"2px 8px",borderRadius:20,whiteSpace:"nowrap"}}>{by}{at?" · "+at:""}</span>}
                            </div>
                          );
                        })}
                        {!canEdit&&<div style={{fontSize:11,color:C.muted}}>View-only access — sub-steps cannot be changed.</div>}
                      </div>
                    )}
                    {/* Query Record / Reply — Query step */}
                    {isQueryStep(t.step)&&<QueryPanel compact code={t.c.clientJobCode||""} bank={t.stage==="FMS2"?((((t.c.form2Data||{}).banks||[])[t.bankIdx]||{}).bank||""):""} bankOptions={(((t.c.form2Data||{}).banks)||[]).map(b=>b&&b.bank).filter(Boolean)} canUpload={canEdit}/>}
                    {/* Document upload — is step ka doc (Report Upload Form) */}
                    {(()=>{const h=docMap[(t.stage==="FMS1"?"f1:":"f2:")+t.step.id];return h?<DocUploadBtn code={t.c.clientJobCode||""} header={h} bankLabel={t.stage==="FMS1"||t.allBanksN>1?"":t.bankLabel} canUpload={canEdit} uploader={uname} compact={false}/>:null;})()}
                  </div>
                </div>
                {(()=>{
                  const subsLeft=subs.length-subDone; // sub-steps baaki → button grey; popup khulega, Completed band
                  const blocked=subsLeft>0;
                  const off=!canEdit||busy;
                  const curSt=t.d.status&&t.d.status!=="Completed"?t.d.status:"In Progress";
                  return(
                    <button disabled={off} onClick={()=>{if(off)return;setConfirm(t);setRemark(t.d.remarks||"");setStSel(blocked?curSt:"Completed");}}
                      title={blocked?"Mark Done ke liye pehle sabhi "+subs.length+" sub-steps tick karein ("+subsLeft+" baaki). Abhi sirf status badal sakte hain.":"Mark Done"}
                      style={{...btn("success"),...(blocked?{background:"#CBD5E1",color:"#475569",boxShadow:"none"}:{}),padding:"8px 16px",fontSize:12,flexShrink:0,opacity:off?0.5:1,cursor:off?"not-allowed":"pointer",width:isMob?"100%":"auto",justifyContent:"center"}}>
                      <Ic n="check" s={14} c={blocked?"#475569":"#fff"}/>{busy?"Saving…":(blocked?"Update Status ("+subsLeft+" left)":"Mark Done")}
                    </button>
                  );
                })()}
              </div>
            );
          })}
        </div>
      );})}

      {/* Confirm modal */}
      {confirm&&(
        <div onClick={()=>!busyKey&&setConfirm(null)} style={{position:"fixed",inset:0,background:"rgba(13,33,55,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:"#fff",borderRadius:14,width:"100%",maxWidth:440,padding:22,boxShadow:"0 20px 50px rgba(0,0,0,0.25)"}}>
            <div style={{fontSize:16,fontWeight:800,color:C.text,marginBottom:4}}>{stSel==="Completed"?"Mark step as Completed?":"Update step status"}</div>
            <div style={{fontSize:13,color:C.muted,marginBottom:14,lineHeight:1.5}}>
              <strong style={{color:C.text}}>{confirm.c.clientName}</strong> · {groupName(confirm.group||(confirm.stage==="FMS1"?"fms1":"fms2"))}{confirm.bankLabel&&confirm.group==="fms2"?" · "+(confirm.allBanksN>1?"Sabhi banks":confirm.bankLabel):""}<br/>
              Step {confirm.step.id}: <strong style={{color:C.text}}>{confirm.step.name}</strong>
            </div>
            <label style={lbl}>Status</label>
            <select value={stSel} onChange={e=>setStSel(e.target.value)} disabled={!!busyKey} style={{...sel,marginBottom:12}}>
              {(()=>{const _left=subsLeftOf(confirm);return (confirm.stage==="FMS1"?STATUS_LIST:STATUS_LIST_FMS2).map(s=>
                <option key={s} value={s} disabled={s==="Completed"&&_left>0}>{s==="Completed"&&_left>0?"Completed ("+_left+" sub-step baaki)":s}</option>);})()}
            </select>
            {subsLeftOf(confirm)>0&&<div style={{fontSize:11,color:"#92650A",marginTop:-6,marginBottom:10}}>Completed (Mark Done) sabhi sub-steps tick hone ke baad hi milega.</div>}
            {(()=>{if(stSel!=="Completed")return null;const subs=confirm.step.subSteps||[];const sd=confirm.d.subStepsDone||{};const left=subs.filter(ss=>!isSubStepOn(sd[ss.id])).length;return left>0?(
              <div style={{fontSize:12,color:"#92650A",background:"#FFFBEB",border:"1px solid #FCD34D",borderRadius:8,padding:"8px 12px",marginBottom:12}}>{left} sub-step{left!==1?"s are":" is"} still unchecked.</div>
            ):null;})()}
            <label style={lbl}>Remarks (optional)</label>
            <textarea value={remark} onChange={e=>setRemark(e.target.value)} rows={3} style={{...inp,resize:"vertical"}} placeholder="Add a remark..."/>
            <div style={{fontSize:11,color:C.muted,marginTop:8}}>{isFinalSt(stSel)?<>{stSel==="N/A"?"Marked N/A":"Done"} by <strong>{uname}</strong> · {todayStr()} · Step will be locked{stSel==="N/A"?" (N/A)":" after completion"}.</>:<>Status <strong>{stSel}</strong> set hoga · step lock nahi hoga.</>}</div>
            <div style={{display:"flex",justifyContent:"flex-end",gap:10,marginTop:16}}>
              <button style={btn("outline")} disabled={!!busyKey} onClick={()=>{setConfirm(null);setStSel("Completed");}}>Cancel</button>
              {(()=>{const isDone=stSel==="Completed";const isNA=stSel==="N/A";const off=!!busyKey||(isDone&&subsLeftOf(confirm)>0);return(
              <button style={{...btn(isDone?"success":"primary"),opacity:off?0.6:1}} disabled={off} onClick={()=>(isDone||isNA)?markDone(confirm,remark,stSel):setStepStatus(confirm,stSel,remark)}><Ic n="check" s={14} c="#fff"/>{busyKey?"Saving…":(isDone?"Mark Done":isNA?"Mark N/A & Lock":"Save Status")}</button>
              );})()}
            </div>
          </div>
        </div>
      )}

      {toast&&(
        <div style={{position:"fixed",bottom:24,left:"50%",transform:"translateX(-50%)",background:toast.ok?"#15803D":"#B91C1C",color:"#fff",padding:"10px 18px",borderRadius:10,fontSize:13,fontWeight:700,boxShadow:"0 8px 24px rgba(0,0,0,0.2)",zIndex:10000,maxWidth:"90vw"}}>{toast.msg}</div>
      )}
    </div>
  );
}

// ROOT APP
export default function App(){
  const bp = useBreakpoint();
  const isMob  = bp === "mobile";
  const isTablet  = bp === "tablet";
  const isSmall   = isMob || isTablet;

  const [currentUser,setCurrentUser]=useState(null);
  const [page,setPage]=useState("dashboard");
  const [selId,setSelId]=useState(null);

  // AIChatWidget (App.jsx wrapper me mount hai) ko batane ke liye kaun sign in hai —
  // client role ho to chat sirf unke khud ke case tak scoped rahe, kisi aur client ka data nahi.
  useEffect(()=>{
    window.__FMS_CURRENT_USER__=currentUser;
    try{window.dispatchEvent(new Event("fms-user-change"));}catch(_){}
    // AI Assistant ke liye — portal ke All Projects / Reports jaisa snapshot (live)
    window.__FMS_AI_SNAPSHOT__=()=>{const fb=window.__FMS_FIREBASE__||{};const _u=window.__FMS_CURRENT_USER__;const _ids=(_u&&_u.role==="user"&&Array.isArray(_u.clientCaseIds))?_u.clientCaseIds.filter(Boolean):[];const _cs=_ids.length?(fb.cases||[]).filter(c=>_ids.includes(c.id)):(fb.cases||[]);return buildAISnapshot(_cs,getFms1Steps(),getFms2Steps(),getProjectStatusCfg());};
  },[currentUser]);
  const {
  cases: allCases,
  addCase,
  saveCase:    firestoreSaveCase,
  deleteCase:  firestoreDeleteCase,
  loading,
  // Users - Firebase se
  users:       firestoreUsers,
  addUser:     firestoreAddUser,
  saveUser:    firestoreUpdateUser,
  deleteUser:  firestoreDeleteUser,
  // Messages - Firebase se
  messages:    firestoreMessages,
  sendMessage: firestoreSendMsg,
  markMessageRead:     firestoreMarkRead,
  markAllMessagesRead: firestoreMarkAllRead,
  deleteMessage:       firestoreDeleteMsg,
  // Activity Log - Firebase se (sub-step check/uncheck, step Completed)
  activityLog:    firestoreActivityLog,
  addActivityLog: firestoreAddActivityLog,
  // Dashboards - Firebase se
  dashboards:     firestoreDashboards,
  saveDashboards: firestoreSaveDashboards,
  // Reports Config - Firebase se
  reportsCfg:     firestoreReportsCfg,
  saveReportsCfg: firestoreSaveReportsCfg,
  // Steps Config - Firebase se
  fms1Steps: firestoreFms1Steps,
  fms2Steps: firestoreFms2Steps,
  // Project Status Config - Firebase se
  projectStatusCfg: firestoreProjectStatusCfg,
  saveProjectStatusCfg: firestoreSaveProjectStatusCfg,
  webhookCfg: firestoreWebhookCfg, // ← NAYA
  fmsNames: firestoreFmsNames,       // ← NAYA: FMS1/FMS2 display names
  saveFmsNames: firestoreSaveFmsNames,
} = useFirestore();
  // Linked projects: admin ne User Management me jo projects link kiye — live user record se (bina re-login)
  const _liveUser=(currentUser&&(firestoreUsers||[]).find(u=>u.id===currentUser.id))||currentUser;
  const _linkedIds=getLinkedCaseIds(_liveUser);
  // "user" role ko projects link hain to sirf wahi dikhte hain; link nahi = sab projects (pehle jaisa). Admin = sab.
  const cases=(currentUser?.role==="user"&&_linkedIds.length)?(allCases||[]).filter(c=>_linkedIds.includes(c.id)):allCases;
  // Client ke multiple linked projects me se abhi kaun sa khula hai
  const [clientActiveId,setClientActiveId]=useState("");
  const _teamCfgRoot=useTeamCfg(); // My Tasks (doer mode) count ke liye
  // Change Password (Client / User / Admin — apna password khud badlein)
  const [showPwdModal,setShowPwdModal]=useState(false);
  const savePassword=async(np)=>{
    const base=_liveUser||currentUser;
    await firestoreUpdateUser({...base,password:np});
    setCurrentUser(p=>p?{...p,password:np}:p);
  };
  const pwdModalEl=(showPwdModal&&currentUser)?<ChangePasswordModal user={_liveUser||currentUser} onClose={()=>setShowPwdModal(false)} onSave={savePassword}/>:null;
  const _clientActive=currentUser?.role==="client"?(_linkedIds.includes(clientActiveId)?clientActiveId:(_linkedIds.find(id=>(allCases||[]).some(c=>c.id===id))||_linkedIds[0]||"")):"";
  useEffect(()=>{
    if(!currentUser) return;
    // AI Chat scoping: client = abhi khula project; linked user = sirf linked projects
    window.__FMS_CURRENT_USER__={...currentUser,clientCaseIds:_linkedIds,clientCaseId:currentUser.role==="client"?_clientActive:currentUser.clientCaseId};
    try{window.dispatchEvent(new Event("fms-user-change"));}catch(_){}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[currentUser,_clientActive,_linkedIds.join("|")]);

  // ← NAYA: Sheet Webhook URL ko Firestore se module-level cache me live sync karo,
  // taaki sendToRawDataSheet() (jo React ke bahar hai) hamesha latest URL use kare —
  // kisi bhi Gmail/browser se sign in karne par same URL milega.
  useEffect(()=>{
    if(firestoreWebhookCfg && typeof firestoreWebhookCfg.url==="string"){
      setLiveWebhookUrl(firestoreWebhookCfg.url);
    }
  },[firestoreWebhookCfg]);
  // Sidebar: start open on desktop, closed on mobile/tablet
  const [sideOpen,setSideOpen]=useState(()=>window.innerWidth>=1024);
  const [fms1Steps,setFms1StepsState]=useState(()=>[...getFms1Steps()]);
  const [fms2Steps,setFms2StepsState]=useState(()=>[...getFms2Steps()]);
  const [extraFms,setExtraFmsState]=useState(()=>[...getExtraFms()]);
  const [dashboards,setDashboardsState]=useState(()=>firestoreDashboards||[]);
  const [messages,setMessagesState]=useState([]);
// Firebase messages sync
  useEffect(()=>{
    if(firestoreMessages){
      setMessagesState(firestoreMessages);
    }
  },[firestoreMessages]);

  // Firebase dashboards sync
  useEffect(()=>{
    if(firestoreDashboards && firestoreDashboards.length >= 0){
      setDashboardsState(firestoreDashboards);
      setDashboards(()=>firestoreDashboards);
    }
  },[firestoreDashboards]);

  // Firebase reportsCfg sync
  useEffect(()=>{
    if(firestoreReportsCfg && Object.keys(firestoreReportsCfg||{}).length > 0){
      setReportsCfgState(firestoreReportsCfg);
      setReportsCfg(()=>firestoreReportsCfg);
    }
  },[firestoreReportsCfg]);

  const [activeDashId,setActiveDashIdState]=useState(()=>getActiveDash());
  const [reportsCfg,setReportsCfgState]=useState(()=>getReportsCfg());
  const [projectStatusCfg,setProjectStatusCfgState]=useState(()=>getProjectStatusCfg());

  // Firestore steps sync
useEffect(() => {
  if (firestoreFms1Steps && firestoreFms1Steps.length > 0) {
    setFms1StepsState(firestoreFms1Steps);
    setFms1Steps(() => firestoreFms1Steps);
  }
}, [firestoreFms1Steps]);

useEffect(() => {
  if (firestoreFms2Steps && firestoreFms2Steps.length > 0) {
    setFms2StepsState(firestoreFms2Steps);
    setFms2Steps(() => firestoreFms2Steps);
  }
}, [firestoreFms2Steps]);

  // Firebase projectStatusCfg sync
  useEffect(()=>{
    if(firestoreProjectStatusCfg && Object.keys(firestoreProjectStatusCfg||{}).length>0){
      setProjectStatusCfgState(firestoreProjectStatusCfg);
      setProjectStatusCfg(()=>firestoreProjectStatusCfg);
    }
  },[firestoreProjectStatusCfg]);

  // Auto-collapse sidebar when screen shrinks
  useEffect(() => {
    if (isSmall) setSideOpen(false);
    else setSideOpen(true);
  }, [isSmall]);

  // Keep module-level store in sync with React state
  const updateFms1Steps = (fn) => {
  setFms1StepsState(prev => {
    const next = fn(prev);
    setFms1Steps(() => next);
    // fms2Steps current state se lein, prev nahi
    setFms2StepsState(currentFms2 => {
      if (window.__FMS_FIREBASE__?.saveSteps) {
        window.__FMS_FIREBASE__.saveSteps(next, currentFms2);
      }
      return currentFms2; // fms2 unchanged
    });
    return next;
  });
};

const updateFms2Steps = (fn) => {
  setFms2StepsState(prev => {
    const next = fn(prev);
    setFms2Steps(() => next);
    setFms1StepsState(currentFms1 => {
      if (window.__FMS_FIREBASE__?.saveSteps) {
        window.__FMS_FIREBASE__.saveSteps(currentFms1, next);
      }
      return currentFms1; // fms1 unchanged
    });
    return next;
  });
};
  const updateExtraFms=(fn)=>{
  setExtraFmsState(prev=>{
    const next=fn(prev);
    setExtraFms(()=>next);
    // Firestore save
    if(window.__FMS_FIREBASE__?.saveExtraFms){
      window.__FMS_FIREBASE__.saveExtraFms(next);
    }
    return next;
  });
};
  // FMS1/FMS2 display names + group-wise step ranges — render se pehle module store me set
  // (har child component FN()/fmsL() se latest naam padhta hai)
  setFmsNames(firestoreFmsNames);
  setValidExtraKeys(extraFms);
  setFmsRanges({fms1:groupRange("fms1",fms1Steps,fms2Steps),fms2:groupRange("fms2",fms1Steps,fms2Steps)});
  const renameFms=(key,name)=>{ if(firestoreSaveFmsNames) return firestoreSaveFmsNames({[key]:name}); };
  const toggleRange=(on)=>{ if(firestoreSaveFmsNames) return firestoreSaveFmsNames({showRange:!!on}); };
  const toggleBankBar=(hide)=>{ if(firestoreSaveFmsNames) return firestoreSaveFmsNames({hideBankBar:!!hide}); };
  const updateMessages=(fn)=>{setMessagesState(prev=>{const next=fn(prev);setMessages(()=>next);return next;});};
  const sendMessage = async (msg) => {
  await firestoreSendMsg(msg);
  // firestoreMessages listener automatically update karega
};
  const markRead     = async (id)  => { await firestoreMarkRead(id); };
const markAllRead  = async (uid) => { await firestoreMarkAllRead(uid); };
const deleteMsg    = async (id)  => { await firestoreDeleteMsg(id); };
  const updateDashboards = (fn) => {
  setDashboardsState(prev => {
    const next = fn(prev);
    firestoreSaveDashboards(next);  // Firebase mein save
    return next;
  });
};

const updateReportsCfg = (fn) => {
  setReportsCfgState(prev => {
    const next = fn(prev);
    firestoreSaveReportsCfg(next);  // Firebase mein save
    return next;
  });
};

const updateProjectStatusCfg = (newCfg) => {
  setProjectStatusCfgState(newCfg);
  setProjectStatusCfg(()=>newCfg);
  if(firestoreSaveProjectStatusCfg) firestoreSaveProjectStatusCfg(newCfg);
};

  // -- Dash Sheets → Project Status AUTO-SYNC (sirf admin login par, background me) --
  // Purane projects ke clients ke login — Admin login par ek baar (users load hone ke baad)
  // Bank status set hote hi (Dashboard Builder / Dash Sheet sync) dobara check — eligible project tab judta hai
  const autoLoginKeyRef=useRef("");
  const _psKey=JSON.stringify((firestoreProjectStatusCfg&&firestoreProjectStatusCfg.statuses)||{});
  useEffect(()=>{
    if(!AUTO_CLIENT_LOGIN||!AUTO_LOGIN_BACKFILL) return;
    if(currentUser?.role!=="admin"||loading) return;
    if(!(firestoreUsers||[]).length||!(allCases||[]).length) return;
    // Firebase se Project Status load hone tak ruko — warna Drop project "bina status" lag ke jud jata
    if(!firestoreProjectStatusCfg||typeof firestoreProjectStatusCfg.statuses!=="object") return;
    const runKey=(allCases||[]).length+"|"+_psKey;
    if(autoLoginKeyRef.current===runKey) return;
    autoLoginKeyRef.current=runKey;
    const cfgNow=firestoreProjectStatusCfg;
    _autoLoginQueue=_autoLoginQueue.then(()=>_mergeDuplicateClientLogins(firestoreUsers,allCases,firestoreUpdateUser,firestoreDeleteUser)).catch(e=>console.error("Duplicate login merge failed:",e));
    _autoLoginQueue=_autoLoginQueue.then(()=>_cleanupDropAutoLogins(firestoreUsers,allCases,cfgNow,firestoreUpdateUser,firestoreDeleteUser)).catch(e=>console.error("Auto login cleanup failed:",e));
    (async()=>{for(const c of allCases){await ensureClientLogin(c,firestoreUsers,allCases,firestoreAddUser,firestoreUpdateUser,cfgNow);}})();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[currentUser?.role,loading,firestoreUsers,allCases,_psKey,firestoreProjectStatusCfg]);
  const dashCasesRef=useRef(cases);
  useEffect(()=>{dashCasesRef.current=cases;},[cases]);
  const dashSyncBusyRef=useRef(false);
  const _dsCfg=projectStatusCfg?.dashSync||{};
  // Key-order independent (Firestore keys alag order me lautata hai → pehle har sync ke baad timer reset hokar loop banta tha)
  const _stableJson=(o)=>JSON.stringify(Object.keys(o||{}).sort().map(k=>[k,o[k]]));
  const _dsUrlsKey=_stableJson(_dsCfg.urls)+"|"+_stableJson(_dsCfg.cols)+"|"+(_dsCfg.reportUrl||"")+"|"+(_dsCfg.receivingUrl||"");
  const dashLastRunRef=useRef(0);
  useEffect(()=>{
    if(currentUser?.role!=="admin"||!_dsCfg.autoSync||!(dashSyncHasUrls(projectStatusCfg)||(_dsCfg.reportUrl||"").trim()||(_dsCfg.receivingUrl||"").trim())) return;
    const mins=Math.max(2,parseInt(_dsCfg.intervalMin)||10);
    const tick=async()=>{
      if(dashSyncBusyRef.current) return;
      if(!dashCasesRef.current||dashCasesRef.current.length===0) return;
      // Guard: interval se pehle dobara kabhi nahi (timer reset / remount ho tab bhi)
      if(Date.now()-dashLastRunRef.current<mins*60000*0.9) return;
      dashLastRunRef.current=Date.now();
      dashSyncBusyRef.current=true;
      try{
        const res=await runDashStatusSync(dashCasesRef.current,getProjectStatusCfg());
        if(res.ok) updateProjectStatusCfg(res.cfg);
        // Report Upload Form + FMS2 (Receiving Copy) links bhi isi sync me
        const _d=getDashSyncCfg(getProjectStatusCfg());
        if((_d.reportUrl||"").trim()||(_d.receivingUrl||"").trim()){
          try{await syncAllReportLinks(getProjectStatusCfg());}catch(e){console.error("Report links sync failed:",e);}
        }
      }catch(e){console.error("Dash status auto-sync failed:",e);}
      finally{dashSyncBusyRef.current=false;}
    };
    const first=setTimeout(tick,8000);
    const iv=setInterval(tick,mins*60000);
    return ()=>{clearTimeout(first);clearInterval(iv);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[currentUser?.role,_dsCfg.autoSync,_dsCfg.intervalMin,_dsUrlsKey]);
  const switchDash=(id)=>{setActiveDashIdState(id);setActiveDash(id);};

  if(loading) return (
  <div style={{display:"flex",alignItems:"center",
    justifyContent:"center",height:"100vh",
    fontFamily:"inherit",color:"#1557A0",fontSize:16,
    fontWeight:700}}>
    Loading FMS Portal...
  </div>
);

  if(!currentUser) return <LoginScreen onLogin={(u)=>setCurrentUser(u)} allUsers={firestoreUsers}/>;

  // -- CLIENT LOGIN: sidha unke case ke Response tab me — koi aur navigation nahi --
  if(currentUser.role==="client"){
    const myCases=_linkedIds.map(id=>(allCases||[]).find(cs=>cs.id===id)).filter(Boolean);
    const myCase=myCases.find(cs=>cs.id===_clientActive)||myCases[0];
    return (
      <ClientShell isMob={isMob} userName={currentUser.name} projectCount={myCases.length} onLogout={()=>setCurrentUser(null)} onChangePassword={()=>setShowPwdModal(true)} defaultPwd={String((_liveUser||currentUser).password||"")===DEFAULT_CLIENT_PWD}>
          {pwdModalEl}
          {myCases.length>1&&(
            <div style={{background:"#fff",borderRadius:12,padding:isMob?"10px 12px":"12px 16px",marginBottom:16,boxShadow:"0 2px 10px rgba(21,87,160,0.07)"}}>
              <div style={{fontSize:11,fontWeight:700,color:C.muted,textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:8}}>My Projects ({myCases.length})</div>
              <div style={{display:"flex",gap:8,overflowX:"auto",paddingBottom:2,flexWrap:isMob?"nowrap":"wrap"}}>
                {myCases.map(cs=>{const on=cs.id===myCase?.id;return(
                  <button key={cs.id} onClick={()=>setClientActiveId(cs.id)} style={{flexShrink:0,textAlign:"left",padding:"8px 14px",borderRadius:10,border:"1.5px solid "+(on?C.primary:"#DDE3EE"),background:on?"#EFF6FF":"#fff",cursor:"pointer",fontFamily:"inherit"}}>
                    <div style={{fontSize:12,fontWeight:800,color:on?C.primary:"#1A2B45",whiteSpace:"nowrap"}}>{cs.clientName}</div>
                    <div style={{fontSize:10,fontFamily:"monospace",color:C.muted,marginTop:1}}>{cs.id}{cs.projectName?" · "+cs.projectName.slice(0,28)+(cs.projectName.length>28?"…":""):""}</div>
                  </button>
                );})}
              </div>
            </div>
          )}
          {myCase?(
            <CaseDetail key={myCase.id} c={myCase} onBack={()=>{}} onSave={()=>{}} canEdit={false} isAdmin={false} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} currentUser={currentUser} clientView activityLog={firestoreActivityLog} onAddActivityLog={()=>{}}/>
          ):(
            <div style={{background:"#fff",borderRadius:14,padding:"40px 24px",textAlign:"center",boxShadow:"0 2px 12px rgba(21,87,160,0.08)"}}>
              <div style={{fontSize:15,fontWeight:800,color:"#B91C1C",marginBottom:6}}>Case link not found</div>
              <div style={{fontSize:13,color:C.muted}}>Your account is not linked to any case. Please contact the Admin (User Management).</div>
            </div>
          )}
      </ClientShell>
    );
  }

  const isAdmin=currentUser.role==="admin";
  const canEdit=isAdmin||currentUser.canEdit;

  const SIDEBAR_W    = isMob ? "85vw" : isTablet ? 220 : 240;
  const SIDEBAR_MINI = isMob ? 0 : 64;
  // On mobile: sidebar overlays the content; on desktop it pushes content
  const sideWNum   = sideOpen ? (isMob ? window.innerWidth * 0.85 : isTablet ? 220 : 240) : (isMob ? 0 : 64);

  const nav=(p,id=null)=>{setPage(p);setSelId(id);if(isMob)setSideOpen(false);};
  // 🔒 Admin password protection (password Vercel env ADMIN_ACTION_PASSWORD me) — sirf admin ke delete par
  const guardedDeleteCase=async(id)=>{
    if(isAdmin&&!(await requireAdminPassword("Project delete karne"))) return false;
    await firestoreDeleteCase(id);
    return true;
  };
  // Admin ke page-edit (User Management / Step Settings / Dashboard Builder): dekhna free, save/delete par password
  const G=(fn,reason,strict)=>isAdmin?guardAdmin(fn,reason,{throwOnCancel:!!strict}):fn;
  const selCase=(allCases||[]).find(c=>c.id===selId);
  const saveCase = (updated) => {
  const _prev=(allCases||[]).find(c=>c.id===updated.id)||null;
  firestoreSaveCase(updated);
  processDoerEvents(_prev,updated); // Team & Doers: step shuru / sub-step tick → Sheet doer + doer WhatsApp
};
  // My Tasks ke saves bhi (Mark Done / sub-step / status) — import / restore isme nahi aate
  const saveCaseTasks = async (updated) => {
    const _prev=(allCases||[]).find(c=>c.id===updated.id)||null;
    const r=await firestoreSaveCase(updated);
    processDoerEvents(_prev,updated);
    return r;
  };

  const handleForm1Submit = async (data) => {   // ? async add kiya
    const id=genId();
    const fms1Init=initSteps(fms1Steps);
    // Auto-set Step 1 planned date = today on project creation (response received)
    fms1Init[1]={...fms1Init[1],planned:todayStr()};

    const newCase = {id,...data,createdDate:todayStr(),
  form1Submitted:true,form2Submitted:false,
  clientJobCode: data.clientJobCode || "",
  form2Data:null,bankFms2:null,fms1:fms1Init};
    await addCase(newCase);
    ensureClientLogin(newCase, firestoreUsers, [...(allCases||[]), newCase], firestoreAddUser, firestoreUpdateUser); // client login apne aap (5-letter username, password 1234)
    nav("detail",id); // turant navigate karo — sheet webhook ka wait nahi karna, submission fast rahega

    // Sheet ko BACKGROUND me bhejo (fire-and-forget) — GAS script Job Code
    // generate karke return karta hai (Client Initials + Dept + Year + Type +
    // Subtype + Row-based Sr. No.), jab response aa jaye tabhi Firebase me
    // us Job Code se case update kar do — user ko wait nahi karna padega.
    sendToRawDataSheet("RAW_DATA", {
      timestamp: new Date().toLocaleString("en-IN"),
      clientName: data.clientName, projectName: data.projectName, proposalType: data.proposalType,
      concernedPerson: data.concernedPerson, teamLeader: data.teamLeader, assistant: data.assistant,
      mobileNumber: data.mobileNumber || "", // RAW DATA column R
      termLoan: data.loanAmounts?.termLoan || "", cashCredit: data.loanAmounts?.cashCredit || "",
      bankGuarantee: data.loanAmounts?.bankGuarantee || "", letterOfCredit: data.loanAmounts?.letterOfCredit || "",
      overdraft: data.loanAmounts?.overdraft || "", lap: data.loanAmounts?.lap || "", sublimitCC: data.loanAmounts?.sublimitCC || "",
      attachmentUrl: "",
      submissionId: id, // Job Code recovery + duplicate row se bachav
    }).then(async resp=>{
      let code=resp && resp.success && resp.clientJobCode ? resp.clientJobCode : "";
      // Jawab kho gaya (CORS / network / slow script) → script se Job Code wapas maango (nayi row nahi banti)
      if(!code){
        console.warn("RAW DATA response nahi mila — Job Code recovery chalu…");
        code=await recoverJobCode(id,{clientName:data.clientName,projectName:data.projectName,teamLeader:data.teamLeader});
        if(!code) console.error("Job Code recover nahi hua — project me 'Fetch Job Code' / Edit All Fields se set karein.");
      }
      if(code){
        // Latest copy pe hi code lagao — beech me hue edits na mitein
        const latest=(((window.__FMS_FIREBASE__||{}).cases)||[]).find(c=>c.id===id)||newCase;
        if(!latest.clientJobCode){
          firestoreSaveCase({...latest,clientJobCode:code});
          processDoerEvents(null,{...latest,clientJobCode:code}); // Step 1 shuru → doer
        }
      }
    }).catch(e=>console.error("Sheet webhook (RAW DATA) failed:",e));
  };

  // -- BACKUP RESTORE --
  const handleRestoreBackup = async (backupData) => {
    if(backupData.cases?.length) {
      for(const c of backupData.cases) { await firestoreSaveCase(c); }
    }
    if(backupData.users?.length) {
      for(const u of backupData.users) {
        try { await firestoreAddUser(u); } catch(e) { await firestoreUpdateUser(u); }
      }
    }
    if(backupData.fms1Steps?.length || backupData.fms2Steps?.length) {
      if(window.__FMS_FIREBASE__?.saveSteps) {
        await window.__FMS_FIREBASE__.saveSteps(backupData.fms1Steps||[], backupData.fms2Steps||[]);
      }
    }
    if(backupData.extraFms && window.__FMS_FIREBASE__?.saveExtraFms) {
      await window.__FMS_FIREBASE__.saveExtraFms(backupData.extraFms);
    }
    if(backupData.dashboards?.length) { firestoreSaveDashboards(backupData.dashboards); }
    if(backupData.reportsCfg && Object.keys(backupData.reportsCfg).length) {
      firestoreSaveReportsCfg(backupData.reportsCfg);
    }
  };

  // Dynamic nav: one entry per dashboard + fixed pages
  const navItems=[
    {key:"dashboard",label:"Dashboard",icon:"home"},
    {key:"cases",label:"All Projects",icon:"folder"},
    {key:"reports",label:"Reports",icon:"chart"},
    ...(dashboards.length>0
      ? dashboards.filter(d=>d.showInNav!==false).map(d=>({key:"dash_"+d.id,label:d.name,icon:"timeline",dashId:d.id}))
      : []
    ),
    ...(isAdmin?[{key:"admin",label:"User Management",icon:"shield"},{key:"settings",label:"Step Settings",icon:"settings"},{key:"dashbuilder",label:"Dashboard Builder",icon:"chart2"},{key:"docupload",label:"Document Upload",icon:"upload"},{key:"teamdoers",label:"Team & Doers",icon:"user"}]:[]),
  ];

  const totalOverdue=cases.reduce((sum,c)=>{
    const o1=fms1Steps.filter(step=>{const d=c.fms1[step.id]||{};return isOverdue(d.planned,d.status);}).length;
    const banks=(c.form2Data&&c.form2Data.banks)||[];
    const o2=c.form2Submitted?banks.reduce((s2,_,bi)=>s2+fms2Steps.filter(step=>{const bd=(c.bankFms2&&c.bankFms2[bi])||{};const d=bd[step.id]||{};return isOverdue(d.planned,d.status);}).length,0):0;
    return sum+o1+o2;
  },0);

  const sideW = sideOpen ? SIDEBAR_W : SIDEBAR_MINI;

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

  // -- USER LOGIN: client jaisa ek-page view — sirf All Projects (linked / sab) + project detail (edit pehle jaisa) --
  if(currentUser.role==="user"){
    const myUnread=(firestoreMessages||[]).filter(m=>m.toId===currentUser.id&&!m.read).length;
    const showDetail=page==="detail"&&selCase;
    const myTaskCount=(taskOptsNeedDoer(userTaskOpts(_liveUser,_teamCfgRoot))&&!_teamShared.data)?0:myTaskList({allCases:allCases||[],linkedCases:cases,linkedIds:_linkedIds,fms1Steps,fms2Steps,onlyCurrent:true,cfg:_teamCfgRoot,user:_liveUser}).tasks.length;
    const bell=(
      <button onClick={()=>nav("inbox")} title="Messages" style={{position:"relative",display:"inline-flex",alignItems:"center",justifyContent:"center",width:isMob?36:40,height:isMob?34:36,background:myUnread?"rgba(245,158,11,0.25)":"rgba(255,255,255,0.1)",border:"1px solid "+(myUnread?"rgba(245,158,11,0.6)":"rgba(255,255,255,0.22)"),borderRadius:9,cursor:"pointer"}}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        {myUnread>0&&<span style={{position:"absolute",top:-5,right:-5,minWidth:17,height:17,padding:"0 4px",borderRadius:9,background:"#EF4444",color:"#fff",fontSize:9,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"center",border:"2px solid #0D2137"}}>{myUnread>9?"9+":myUnread}</span>}
      </button>
    );
    return (
      <ClientShell team isMob={isMob} userName={currentUser.name} projectCount={cases.length} onLogout={()=>setCurrentUser(null)} onChangePassword={()=>setShowPwdModal(true)} headerExtra={bell}
        subtitle={(_linkedIds.length?cases.length+" linked project"+(cases.length!==1?"s":""):"All projects ("+cases.length+")")+(canEdit?" · Can Edit":" · View Only")}>
        {pwdModalEl}
        {showDetail?(
          <CaseDetail c={selCase} onBack={()=>nav("cases")} onSave={saveCase} canEdit={canEdit} isAdmin={false} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} currentUser={currentUser} onDelete={(id)=>{firestoreDeleteCase(id);nav("cases");}} activityLog={firestoreActivityLog} onAddActivityLog={firestoreAddActivityLog} onUpdateProjectStatus={updateProjectStatusCfg}/>
        ):page==="form1"&&canEdit?(
          <div><button style={{...btn("ghost"),marginBottom:16}} onClick={()=>nav("cases")}><Ic n="back" s={16} c={C.muted}/> Back</button><Form1 onSubmit={handleForm1Submit} onCancel={()=>nav("cases")}/></div>
        ):page==="inbox"?(
          <UserInbox messages={firestoreMessages||[]} currentUser={currentUser} onMarkRead={markRead} onMarkAllRead={markAllRead} onDeleteMsg={deleteMsg} onBack={()=>nav("cases")} cases={cases} onNavigate={nav}/>
        ):(
          <>
            {/* User tabs: All Projects | My Tasks */}
            <div style={{display:"flex",gap:4,background:"#EEF2F8",padding:4,borderRadius:11,marginBottom:16,width:isMob?"100%":"fit-content",boxSizing:"border-box"}}>
              {[{k:"cases",l:"All Projects",ic:"folder",n:cases.length},{k:"mytasks",l:"My Tasks",ic:"check",n:myTaskCount}].map(t=>{const on=(page==="mytasks")===(t.k==="mytasks");return(
                <button key={t.k} onClick={()=>nav(t.k)} style={{flex:isMob?1:"none",display:"inline-flex",alignItems:"center",justifyContent:"center",gap:7,padding:isMob?"8px 10px":"8px 20px",borderRadius:9,border:"none",background:on?"#fff":"transparent",color:on?C.primary:C.muted,boxShadow:on?"0 2px 8px rgba(0,0,0,0.1)":"none",fontWeight:700,fontSize:13,cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap"}}>
                  <Ic n={t.ic} s={13} c={on?C.primary:C.muted}/>{t.l}
                  <span style={{minWidth:20,padding:"1px 6px",borderRadius:10,fontSize:10,fontWeight:800,background:on?(t.k==="mytasks"&&t.n>0?"#FEF3C7":"#EFF6FF"):"#E2E8F0",color:on?(t.k==="mytasks"&&t.n>0?"#92650A":C.primary):C.muted}}>{t.n}</span>
                </button>
              );})}
            </div>
            {page==="mytasks"?(
              <MyTasks cases={_linkedIds.length?cases:[]} allCases={allCases||[]} linkedIds={_linkedIds} linkedCount={_linkedIds.length} fms1Steps={fms1Steps} fms2Steps={fms2Steps} currentUser={currentUser} canEdit={canEdit} onSaveCase={saveCaseTasks} onAddActivityLog={firestoreAddActivityLog} onOpenCase={(id)=>nav("detail",id)}/>
            ):(
              <CasesList cases={cases} onNavigate={nav} canEdit={canEdit} isAdmin={false} fms1Steps={fms1Steps} fms2Steps={fms2Steps} projectStatusCfg={projectStatusCfg} onDeleteCase={firestoreDeleteCase}/>
            )}
          </>
        )}
      </ClientShell>
    );
  }

  return isMob ? (
  <MobileShell
    page={page}
    cases={cases}
    currentUser={currentUser}
    onNavigate={nav}
    onLogout={() => setCurrentUser(null)}
    onChangePassword={() => setShowPwdModal(true)}
    fms1Steps={fms1Steps}
    fms2Steps={fms2Steps}
    dashboards={dashboards}
    reportsCfg={reportsCfg}
    onRestoreBackup={handleRestoreBackup}
    isAdmin={isAdmin}
    canEdit={canEdit}
    messages={firestoreMessages}
  >
    {/* Mobile pe bhi wahi Dashboard — Dashboard Builder ke sections/status config ke saath (desktop jaisa) */}
    {page==="dashboard" && <Dashboard cases={cases} onNavigate={nav} canEdit={canEdit} fms1Steps={fms1Steps} fms2Steps={fms2Steps} projectStatusCfg={projectStatusCfg} dashSections={reportsCfg?.dashSections}/>}
    {page==="cases" && <MobileCasesList cases={cases} onNavigate={nav} fms1Steps={fms1Steps} fms2Steps={fms2Steps}/>}
    {page==="detail"&&selCase&&<CaseDetail c={selCase} onBack={()=>nav("cases")} onSave={saveCase} canEdit={canEdit} isAdmin={isAdmin} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} currentUser={currentUser} onDelete={async(id)=>{if(await guardedDeleteCase(id))nav("cases");}} activityLog={firestoreActivityLog} onAddActivityLog={firestoreAddActivityLog} onUpdateProjectStatus={updateProjectStatusCfg}/>}
    {page==="form1"&&canEdit&&(<div><button style={{display:"flex",alignItems:"center",gap:6,marginBottom:16,padding:"8px 0",background:"none",border:"none",color:"#6B7A99",fontSize:13,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}} onClick={()=>nav("dashboard")}>← Back</button><Form1 onSubmit={handleForm1Submit} onCancel={()=>nav("dashboard")}/></div>)}
    {page==="reports"&&<Reports cases={cases} fms1Steps={fms1Steps} fms2Steps={fms2Steps} reportsCfg={reportsCfg} onNavigate={nav} extraFms={extraFms} projectStatusCfg={projectStatusCfg}/>}
    {page==="inbox"&&<UserInbox messages={firestoreMessages||[]} currentUser={currentUser} onMarkRead={markRead} onMarkAllRead={markAllRead} onDeleteMsg={deleteMsg} onBack={()=>nav("dashboard")} cases={cases} onNavigate={nav}/>}
    {page.startsWith("dash_")&&(()=>{const dashId=page.replace("dash_","");const dash=dashboards.find(d=>d.id===dashId);return dash?<CustomDashView dash={dash} cases={cases} onNavigate={nav} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} isAdmin={isAdmin}/>:null;})()}
    {page==="admin"&&isAdmin&&<AdminPanel onBack={()=>nav("dashboard")} cases={cases} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} messages={firestoreMessages} onSendMessage={sendMessage} onMarkRead={markRead} onMarkAllRead={markAllRead} onDeleteMsg={deleteMsg} currentUser={currentUser} firestoreUsers={firestoreUsers} onAddUser={G(firestoreAddUser,"User add karne",true)} onUpdateUser={G(firestoreUpdateUser,"User edit karne",true)} onDeleteUser={G(firestoreDeleteUser,"User delete karne",true)} dashboards={dashboards} reportsCfg={reportsCfg} onRestoreBackup={G(handleRestoreBackup,"Backup restore karne",true)} onUpdateProjectStatus={G(updateProjectStatusCfg,"Project status change karne")}/>}
    {page==="settings"&&isAdmin&&<SettingsPanel fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} onUpdateFms1={G(updateFms1Steps,"Step Settings change karne")} onUpdateFms2={G(updateFms2Steps,"Step Settings change karne")} onUpdateExtraFms={G(updateExtraFms,"Step Settings change karne")} onRenameFms={G(renameFms,"FMS name change karne")} onToggleRange={G(toggleRange,"Step range setting change karne")} onToggleBankBar={G(toggleBankBar,"Bank list setting change karne")} onBack={()=>nav("dashboard")}/>}
    {page==="dashbuilder"&&isAdmin&&<DashboardBuilder dashboards={dashboards} onUpdate={G(updateDashboards,"Dashboard Builder change karne")} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} reportsCfg={reportsCfg} onUpdateReports={G(updateReportsCfg,"Dashboard Builder change karne")} onBack={()=>nav("dashboard")} onNav={nav} cases={cases} projectStatusCfg={projectStatusCfg} onUpdateProjectStatus={G(updateProjectStatusCfg,"Dashboard Builder change karne")}/>}
    {page==="docupload"&&isAdmin&&<DocUploadPage cases={cases} currentUser={currentUser}/>}
    {page==="teamdoers"&&isAdmin&&<TeamDoersPage users={firestoreUsers} fms1Steps={fms1Steps} fms2Steps={fms2Steps} onSaveCfg={G(saveTeamCfg,"Team & Doer settings save karne",true)}/>}
    {pwdModalEl}
  </MobileShell>
) : (
  <>
      {pwdModalEl}
      {/* -- MOBILE OVERLAY BACKDROP -- */}
      {isMob && sideOpen && (
  <div
    onClick={() => setSideOpen(false)}
    style={{
      position: "fixed",
      inset: 0,
      background: "rgba(0,0,0,0.45)",
      zIndex: 999,
    }}
  />
)}

      {/* -- SIDEBAR -- */}
      <nav style={{
        width: sideOpen ? SIDEBAR_W : (isMob ? 0 : SIDEBAR_MINI),
        minWidth: sideOpen ? SIDEBAR_W : (isMob ? 0 : SIDEBAR_MINI),
        background:`linear-gradient(175deg, ${C.sidebar} 0%, #0A1929 100%)`,
        display: isMob && !sideOpen ? "none" : "flex",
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
            {sideOpen?(
              <img src={RMA_LOGO} alt="RMA FINANCE" style={{height:24,width:"auto",flexShrink:0,filter:"brightness(0) invert(1)"}}/>
            ):(
              <div style={{width:40,height:40,borderRadius:12,background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.14)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                <img src={RMA_LOGO} alt="RMA" style={{width:30,height:"auto",filter:"brightness(0) invert(1)"}}/>
              </div>
            )}
            {sideOpen&&(
              <div style={{overflow:"hidden",borderLeft:"1px solid rgba(255,255,255,0.15)",paddingLeft:10}}>
                <div style={{color:"#fff",fontWeight:900,fontSize:15,letterSpacing:"-0.3px",whiteSpace:"nowrap"}}>FMS Portal</div>
                <div style={{color:"rgba(255,255,255,0.4)",fontSize:8.5,letterSpacing:"0.8px",textTransform:"uppercase",whiteSpace:"nowrap"}}>Loan File System</div>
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
              <button onClick={()=>setShowPwdModal(true)} title="Change Password" style={{background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:7,width:30,height:30,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                <Ic n="lock" s={13} c="rgba(255,255,255,0.6)"/>
              </button>
            )}
            {sideOpen&&(
              <button onClick={()=>setCurrentUser(null)} title="Logout" style={{background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:7,width:30,height:30,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"rgba(255,255,255,0.5)",flexShrink:0,transition:"all 0.15s"}}>
                <Ic n="logout" s={13} c="rgba(255,255,255,0.6)"/>
              </button>
            )}
          </div>
          {!sideOpen&&(
            <div style={{padding:"4px 8px 10px",display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
              <button onClick={()=>setShowPwdModal(true)} title="Change Password" style={{background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:7,width:34,height:28,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
                <Ic n="lock" s={13} c="rgba(255,255,255,0.5)"/>
              </button>
              <button onClick={()=>setCurrentUser(null)} title="Logout" style={{background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:7,width:34,height:28,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",transition:"all 0.15s"}}>
                <Ic n="logout" s={13} c="rgba(255,255,255,0.5)"/>
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* -- TOPBAR -- */}
      <div style={{
        position:"fixed",
        top:0,
        left: isMob ? 0 : sideW,
        right:0,
        height: isMob ? 52 : 56,
        background:"rgba(244,247,251,0.92)",
        backdropFilter:"blur(10px)",
        borderBottom:"1px solid "+C.border,
        zIndex:100,
        display:"flex",
        alignItems:"center",
        padding: isMob ? "0 14px" : "0 28px",
        gap: isMob ? 10 : 14,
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
            {page==="dashboard"?"Dashboard":page==="cases"||page==="detail"?"All Projects":page==="reports"?"Reports":page==="form1"?"New Project":page==="admin"?"User Management":page==="settings"?"Step Settings":page==="dashbuilder"?"Dashboard Builder":page==="docupload"?"Document Upload":page==="teamdoers"?"Team & Doers":page.startsWith("dash_")?(dashboards.find(d=>"dash_"+d.id===page)||{name:"Dashboard"}).name:"—"}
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
        {/* Notification Bell */}
        {(()=>{
          const myMsgs=(firestoreMessages||[]).filter(m=>m.toId===currentUser.id);
const unread=myMsgs.filter(m=>!m.read).length;
          return(
            <div style={{position:"relative",flexShrink:0}}>
              <button style={{...btn("ghost"),padding:"6px 10px",position:"relative",borderRadius:20,border:"1px solid "+(unread>0?"#FCD34D":C.border),background:unread>0?"#FFF8E7":"#fff"}}
                onClick={()=>nav("inbox")}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={unread>0?"#92650A":C.muted} strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                {unread>0&&<span style={{position:"absolute",top:-4,right:-4,width:18,height:18,borderRadius:"50%",background:"#EF4444",color:"#fff",fontSize:10,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"center",border:"2px solid #fff"}}>{unread>9?"9+":unread}</span>}
              </button>
            </div>
          );
        })()}
        {/* Version badge */}
        <div style={{background:"linear-gradient(135deg,#1557A0,#2196F3)",borderRadius:20,padding:"4px 12px",flexShrink:0}}>
          <span style={{fontSize:10,fontWeight:800,color:"#fff",letterSpacing:"0.5px"}}>v4.7</span>
        </div>
      </div>

      {/* -- MAIN CONTENT -- */}
      <main style={{
        marginLeft: isMob ? 0 : sideW,
        flex:1,
        padding: isMob ? "68px 12px 24px" : isTablet ? "76px 18px 24px" : "84px 30px 30px",
        minHeight:"100vh",
        transition:"margin-left 0.28s cubic-bezier(0.4,0,0.2,1)"
      }}>
        {page==="dashboard"&&<Dashboard cases={cases} onNavigate={nav} canEdit={canEdit} fms1Steps={fms1Steps} fms2Steps={fms2Steps} projectStatusCfg={projectStatusCfg} dashSections={reportsCfg?.dashSections}/>}
        {page==="cases"&&<CasesList cases={cases} onNavigate={nav} canEdit={canEdit} isAdmin={isAdmin} fms1Steps={fms1Steps} fms2Steps={fms2Steps} projectStatusCfg={projectStatusCfg} onDeleteCase={guardedDeleteCase}/>}
        {page==="reports"&&<Reports cases={cases} fms1Steps={fms1Steps} fms2Steps={fms2Steps} reportsCfg={reportsCfg} onNavigate={nav} extraFms={extraFms} projectStatusCfg={projectStatusCfg}/>}
        {page.startsWith("dash_")&&(()=>{const dashId=page.replace("dash_","");const dash=dashboards.find(d=>d.id===dashId);return dash?<CustomDashView dash={dash} cases={cases} onNavigate={nav} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} isAdmin={isAdmin}/>:<div style={{padding:"60px 20px",textAlign:"center"}}><Ic n="timeline" s={32} c={C.muted}/><div style={{fontSize:15,fontWeight:700,color:C.text,marginTop:14,marginBottom:8}}>Dashboard not found</div><div style={{fontSize:13,color:C.muted,marginBottom:20}}>This dashboard may have been deleted.</div>{isAdmin&&<button style={btn("primary")} onClick={()=>nav("dashbuilder")}><Ic n="settings" s={14} c="#fff"/> Go to Dashboard Builder</button>}</div>;})()}
        {page==="form1"&&canEdit&&(<div><button style={{...btn("ghost"),marginBottom:20}} onClick={()=>nav("dashboard")}><Ic n="back" s={16} c={C.muted}/> Back</button><Form1 onSubmit={handleForm1Submit} onCancel={()=>nav("dashboard")}/></div>)}
        {page==="form1"&&!canEdit&&(<div style={{textAlign:"center",padding:"60px 20px"}}><div style={{width:56,height:56,background:"#FEE2E2",borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px"}}><Ic n="lock" s={24} c="#B91C1C"/></div><div style={{fontSize:16,fontWeight:800,color:C.text,marginBottom:8}}>Access Restricted</div><div style={{fontSize:13,color:C.muted}}>You have View Only access. Contact Admin to enable editing.</div><button style={{...btn("outline"),marginTop:20}} onClick={()=>nav("dashboard")}><Ic n="back" s={14} c={C.muted}/> Back to Dashboard</button></div>)}
        {page==="detail"&&selCase&&<CaseDetail c={selCase} onBack={()=>nav("cases")} onSave={saveCase} canEdit={canEdit} isAdmin={isAdmin} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} currentUser={currentUser} onDelete={async(id)=>{if(await guardedDeleteCase(id))nav("cases");}} activityLog={firestoreActivityLog} onAddActivityLog={firestoreAddActivityLog} onUpdateProjectStatus={updateProjectStatusCfg}/>}
        {page==="admin"&&isAdmin&&<AdminPanel
        onBack={()=>nav("dashboard")}
        cases={cases}
        fms1Steps={fms1Steps}
        fms2Steps={fms2Steps}
        dashboards={dashboards}
        reportsCfg={reportsCfg}
        onRestoreBackup={G(handleRestoreBackup,"Backup restore karne",true)}
        extraFms={extraFms}
        messages={firestoreMessages}
        onSendMessage={sendMessage}
        onMarkRead={markRead}
        onMarkAllRead={markAllRead}
        onDeleteMsg={deleteMsg}
        currentUser={currentUser}
        firestoreUsers={firestoreUsers}
        onAddUser={G(firestoreAddUser,"User add karne",true)}
        onUpdateUser={G(firestoreUpdateUser,"User edit karne",true)}
        onDeleteUser={G(firestoreDeleteUser,"User delete karne",true)}
        onUpdateProjectStatus={G(updateProjectStatusCfg,"Project status change karne")}
/>}
        {page==="inbox"&&<UserInbox 
  messages={firestoreMessages||[]} 
  currentUser={currentUser} 
  onMarkRead={markRead} 
  onMarkAllRead={markAllRead} 
  onDeleteMsg={deleteMsg} 
  onBack={()=>nav("dashboard")} 
  cases={cases} 
  onNavigate={nav}
/>}
        {page==="dashbuilder"&&isAdmin&&<DashboardBuilder dashboards={dashboards} onUpdate={G(updateDashboards,"Dashboard Builder change karne")} fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} reportsCfg={reportsCfg} onUpdateReports={G(updateReportsCfg,"Dashboard Builder change karne")} onBack={()=>nav("dashboard")} onNav={nav} cases={cases} projectStatusCfg={projectStatusCfg} onUpdateProjectStatus={G(updateProjectStatusCfg,"Dashboard Builder change karne")}/>}
        {page==="docupload"&&isAdmin&&<DocUploadPage cases={cases} currentUser={currentUser}/>}
        {page==="teamdoers"&&isAdmin&&<TeamDoersPage users={firestoreUsers} fms1Steps={fms1Steps} fms2Steps={fms2Steps} onSaveCfg={G(saveTeamCfg,"Team & Doer settings save karne",true)}/>}
        {page==="dashbuilder"&&!isAdmin&&(<div style={{textAlign:"center",padding:"60px 20px"}}><Ic n="shield" s={32} c={C.muted}/><div style={{fontSize:16,fontWeight:800,color:C.text,marginTop:16}}>Admin Only</div></div>)}
        {page==="settings"&&isAdmin&&<SettingsPanel fms1Steps={fms1Steps} fms2Steps={fms2Steps} extraFms={extraFms} onUpdateFms1={G(updateFms1Steps,"Step Settings change karne")} onUpdateFms2={G(updateFms2Steps,"Step Settings change karne")} onUpdateExtraFms={G(updateExtraFms,"Step Settings change karne")} onRenameFms={G(renameFms,"FMS name change karne")} onToggleRange={G(toggleRange,"Step range setting change karne")} onToggleBankBar={G(toggleBankBar,"Bank list setting change karne")} onBack={()=>nav("dashboard")}/>}
        {page==="settings"&&!isAdmin&&(<div style={{textAlign:"center",padding:"60px 20px"}}><Ic n="shield" s={32} c={C.muted}/><div style={{fontSize:16,fontWeight:800,color:C.text,marginTop:16,marginBottom:8}}>Admin Only</div><div style={{fontSize:13,color:C.muted}}>Settings is restricted to administrators.</div></div>)}
        {page==="admin"&&!isAdmin&&(<div style={{textAlign:"center",padding:"60px 20px"}}><Ic n="shield" s={32} c={C.muted}/><div style={{fontSize:16,fontWeight:800,color:C.text,marginTop:16,marginBottom:8}}>Admin Only</div><div style={{fontSize:13,color:C.muted}}>This page is restricted to administrators.</div></div>)}
      </main>
   </>
);
}
