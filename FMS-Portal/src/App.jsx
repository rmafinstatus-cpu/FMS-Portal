// ══════════════════════════════════════════════════════════════
//  App.jsx  —  FMS Portal Firebase Integration (FINAL)
//  Sab same rahega + extraFms, messages, dashboards, reportsCfg
// ══════════════════════════════════════════════════════════════

import { useState, useEffect, lazy, Suspense } from "react";
import { useFirestore } from "./useFirestore";
import FMS_BankWise from "./FMS_BankWise";
import { RMA_LOGO } from "./brandLogo";
import { AdminPasswordModal } from "./AdminGate";
// Speed: AI Chat ka code alag file me — portal pehle khulega, chat baad me load
const AIChatWidget = lazy(() => import("./AIChatWidget"));

function LoadingScreen() {
  return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100vh",background:"#0D2137",fontFamily:"'DM Sans','Segoe UI',sans-serif"}}>
      <img src={RMA_LOGO} alt="RMA FINANCE" style={{height:64,width:"auto",marginBottom:18,filter:"brightness(0) invert(1)"}}/>
      <div style={{color:"#fff",fontSize:22,fontWeight:900,marginBottom:8}}>FMS Portal</div>
      <div style={{color:"rgba(255,255,255,0.5)",fontSize:14,marginBottom:32}}>Loading</div>
      <div style={{width:220,height:5,background:"rgba(255,255,255,0.1)",borderRadius:4,overflow:"hidden"}}>
        <div style={{height:"100%",background:"linear-gradient(90deg,#F59E0B,#F97316)",borderRadius:4,width:"40%",animation:"shimmer 1.4s ease-in-out infinite"}}/>
      </div>
      <style>{"@keyframes shimmer{0%{transform:translateX(-200%)}100%{transform:translateX(600%)}}"}</style>
    </div>
  );
}

function ErrorScreen({ error }) {
  return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100vh",background:"#FEF2F2",fontFamily:"'DM Sans','Segoe UI',sans-serif",padding:24}}>
      <div style={{fontSize:18,fontWeight:800,color:"#1A2B45",marginBottom:10}}>Firebase Connection Error</div>
      <div style={{fontSize:13,color:"#B91C1C",background:"#fff",padding:"14px 18px",borderRadius:10,border:"1px solid #FECACA",maxWidth:500,marginBottom:16,fontFamily:"monospace",wordBreak:"break-all"}}>{error}</div>
      <div style={{fontSize:13,color:"#92650A",background:"#FFF8E7",border:"1px solid #FCD34D",borderRadius:10,padding:"14px 20px",maxWidth:500,lineHeight:1.7}}>
        <strong>How to fix:</strong><br/>
        1. Open the <code>src/firebase.js</code> file<br/>
        2. Firebase Console → Project Settings → Your Apps → Copy the Config<br/>
        3. Replace <code>APNA_*</code> with your config and reload the page
      </div>
      <button onClick={()=>window.location.reload()} style={{marginTop:20,padding:"11px 28px",background:"#1557A0",color:"#fff",border:"none",borderRadius:9,fontWeight:700,fontSize:14,cursor:"pointer",fontFamily:"inherit"}}>Reload Page</button>
    </div>
  );
}

export default function App() {
  const {
    cases, users, fms1Steps, fms2Steps, extraFms, displayPrefs,
    loading, error,
    saveCase, addCase, deleteCase,
    saveUser, deleteUser, addUser, loginUser,
    saveSteps, saveDisplayPrefs,
    messages, dashboards, reportsCfg,
    saveExtraFms,
    sendMessage, markMessageRead, markAllMessagesRead, deleteMessage,
    saveDashboards, saveReportsCfg,
    projectStatusCfg, saveProjectStatusCfg,
  } = useFirestore();

  // Expose Firebase callbacks via window so FMS_BankWise can access them
  useEffect(() => {
    window.__FMS_FIREBASE__ = {
      // State
      cases,
      users,
      fms1Steps,
      fms2Steps,
      extraFms,
      displayPrefs,
      messages,
      dashboards,
      reportsCfg,
      projectStatusCfg,

      // Cases
      saveCase:         (c)    => saveCase(c),
      addCase:          (c)    => addCase(c),
      deleteCase:       (id)   => deleteCase(id),

      // Users
      saveUsers:        (allUsers) => allUsers.forEach(u => saveUser(u)),
      addUser:          (u)    => addUser(u),
      deleteUser:       (id)   => deleteUser(id),
      loginUser,

      // Steps
      saveSteps:        (f1, f2) => saveSteps(f1, f2),

      // Display Prefs
      saveDisplayPrefs: (p)    => saveDisplayPrefs(p),

      // Messages
      sendMessage:          (msg) => sendMessage(msg),
      markMessageRead:      (id)  => markMessageRead(id),
      markAllMessagesRead:  (uid) => markAllMessagesRead(uid),
      deleteMessage:        (id)  => deleteMessage(id),

      // Dashboards
      saveDashboards:   (list) => saveDashboards(list),

      // Reports Config
      saveReportsCfg:   (cfg)  => saveReportsCfg(cfg),

      // Extra FMS ← NAYA
      saveExtraFms:     (list) => saveExtraFms(list),

      // Project Status Config
      saveProjectStatusCfg: (cfg) => saveProjectStatusCfg(cfg),
    };
  }, [
    cases, users, fms1Steps, fms2Steps, extraFms, displayPrefs,
    messages, dashboards, reportsCfg, projectStatusCfg,
    saveCase, addCase, deleteCase,
    saveUser, deleteUser, addUser, loginUser,
    saveSteps, saveDisplayPrefs,
    sendMessage, markMessageRead, markAllMessagesRead, deleteMessage,
    saveDashboards, saveReportsCfg,
    saveExtraFms, saveProjectStatusCfg,
  ]);

  if (loading) return <LoadingScreen />;
  if (error)   return <ErrorScreen error={error} />;

  return (
    <>
      <FMS_BankWise />
      <AdminPasswordModal />
      <Suspense fallback={null}><AIChatWidget /></Suspense>
    </>
  );
}
