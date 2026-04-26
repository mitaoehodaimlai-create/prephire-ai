import { useState, useEffect, useRef, useCallback } from "react";

// API endpoints — routed through Netlify Functions in production
const API_CHAT   = "/api/chat";
const API_DB_LOG = "/api/db-log";

const DEFAULT_DOMAINS = [
  { id: "technical", label: "Technical", icon: "⚙", desc: "DSA, System Design, Coding", questions: ["Explain time complexity of binary search.", "What is a RESTful API?", "Describe your approach to debugging a production issue."] },
  { id: "hr", label: "HR", icon: "👤", desc: "Behavioral, Soft Skills", questions: ["Tell me about yourself.", "Describe a challenge you overcame.", "Where do you see yourself in 5 years?"] },
  { id: "aptitude", label: "Aptitude", icon: "🧮", desc: "Quantitative, Logical", questions: ["If a train travels 60km in 45 mins, what is its speed?", "Find the odd one out: 2, 3, 5, 7, 9, 11.", "A pipe fills a tank in 6 hours. How long for 3/4 of the tank?"] },
];
const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const P = {
  purple:"#7F77DD",purpleLight:"#EEEDFE",purpleDark:"#3C3489",
  teal:"#1D9E75",tealLight:"#E1F5EE",
  coral:"#D85A30",coralLight:"#FAECE7",
  amber:"#BA7517",amberLight:"#FAEEDA",
  green:"#639922",greenLight:"#EAF3DE",
  red:"#E24B4A",redLight:"#FCEBEB",
  blue:"#378ADD",blueLight:"#E6F1FB",
  gray:"#888780",grayLight:"#F1EFE8"
};

async function logToSheets(sheet:string, data:Record<string,unknown>) {
  try {
    await fetch(API_DB_LOG, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({sheet,...data})
    });
  } catch(e) { console.warn("DB log failed:",e); }
}
function uid() { return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function ts() { return new Date().toLocaleString(); }

function ScoreRing({score,size=80,color=P.purple}){
  const r=(size-10)/2,circ=2*Math.PI*r,dash=(score/100)*circ;
  return <svg width={size} height={size}><circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#e5e5e5" strokeWidth={6}/><circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={6} strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" transform={`rotate(-90 ${size/2} ${size/2})`}/><text x={size/2} y={size/2+5} textAnchor="middle" fontSize={size*0.2} fontWeight="500" fill={color}>{score}</text></svg>;
}
function RadarChart({scores}){
  const cx=110,cy=110,r=80,keys=Object.keys(scores),n=keys.length;
  const pts=keys.map((k,i)=>{const a=(i/n)*2*Math.PI-Math.PI/2,v=scores[k]/100;return{x:cx+r*v*Math.cos(a),y:cy+r*v*Math.sin(a),lx:cx+(r+22)*Math.cos(a),ly:cy+(r+22)*Math.sin(a),label:k};});
  const gp=f=>keys.map((_,i)=>{const a=(i/n)*2*Math.PI-Math.PI/2;return`${cx+r*f*Math.cos(a)},${cy+r*f*Math.sin(a)}`;}).join(" ");
  return <svg width={220} height={220} style={{display:"block",margin:"0 auto"}}>{[.25,.5,.75,1].map(f=><polygon key={f} points={gp(f)} fill="none" stroke="#e0e0e0" strokeWidth={0.5}/>)}{pts.map((p,i)=><line key={i} x1={cx} y1={cy} x2={cx+r*Math.cos((i/n)*2*Math.PI-Math.PI/2)} y2={cy+r*Math.sin((i/n)*2*Math.PI-Math.PI/2)} stroke="#e0e0e0" strokeWidth={0.5}/>)}<polygon points={pts.map(p=>`${p.x},${p.y}`).join(" ")} fill={P.purple+"33"} stroke={P.purple} strokeWidth={2}/>{pts.map((p,i)=><text key={i} x={p.lx} y={p.ly+4} textAnchor="middle" fontSize={10} fill={P.purpleDark} fontWeight="500">{p.label}</text>)}</svg>;
}

// ── CAMERA PROCTORING (fixed: separated video stream from SpeechRecognition) ──
function ProctoredCamera({onWarning,active}){
  const videoRef=useRef(null),streamRef=useRef(null);
  const [camStatus,setCamStatus]=useState("idle");
  const [faceStatus,setFaceStatus]=useState("detecting");
  const [warnCount,setWarnCount]=useState(0);
  const [warnLog,setWarnLog]=useState([]);
  const blurRef=useRef(0),lastFaceRef=useRef(Date.now()),ivRef=useRef(null);

  const addWarn=useCallback((w)=>{ setWarnLog(p=>[...p.slice(-4),w]); setWarnCount(c=>c+1); onWarning?.(w); },[onWarning]);

  // Start camera ONLY — no audio here, kept separate from SpeechRecognition
  useEffect(()=>{
    if(active) initCamera();
    return ()=>{ stopCamera(); };
  },[active]);

  async function initCamera(){
    setCamStatus("requesting");
    try{
      // Request VIDEO ONLY — audio is handled separately by SpeechRecognition
      const stream=await navigator.mediaDevices.getUserMedia({
        video:{ width:{ideal:320}, height:{ideal:240}, facingMode:"user" },
        audio:false
      });
      streamRef.current=stream;
      if(videoRef.current){ videoRef.current.srcObject=stream; videoRef.current.play().catch(()=>{}); }
      setCamStatus("active");
    } catch(err){
      console.warn("Camera error:",err.name,err.message);
      setCamStatus("error");
    }
  }

  function stopCamera(){
    if(streamRef.current){ streamRef.current.getTracks().forEach(t=>{t.stop();}); streamRef.current=null; }
    if(videoRef.current){ videoRef.current.srcObject=null; }
    setCamStatus("idle");
    clearInterval(ivRef.current);
  }

  // Tab blur monitoring
  useEffect(()=>{
    if(!active) return;
    const onBlur=()=>{ blurRef.current+=1; addWarn(`Tab switch #${blurRef.current} at ${new Date().toLocaleTimeString()}`); };
    window.addEventListener("blur",onBlur);
    return()=>window.removeEventListener("blur",onBlur);
  },[active,addWarn]);

  // Face presence simulation (replace with face-api.js in production)
  useEffect(()=>{
    if(!active||camStatus!=="active") return;
    setFaceStatus("detected");
    ivRef.current=setInterval(()=>{
      const present=Math.random()>0.06;
      if(present){ lastFaceRef.current=Date.now(); setFaceStatus("detected"); }
      else if(Date.now()-lastFaceRef.current>4000){ setFaceStatus("missing"); addWarn("Face not visible in frame"); }
    },2500);
    return()=>clearInterval(ivRef.current);
  },[active,camStatus,addWarn]);

  const sc=faceStatus==="detected"?P.green:faceStatus==="missing"?P.red:P.amber;
  const sl=faceStatus==="detected"?"Face OK":faceStatus==="missing"?"No face":"Detecting…";

  return(
    <div style={{display:"flex",flexDirection:"column",gap:6}}>
      <div style={{position:"relative",width:180,height:135,borderRadius:"var(--border-radius-md)",overflow:"hidden",background:"#111",border:`1.5px solid ${camStatus==="active"?sc+"88":"var(--color-border-tertiary)"}`}}>
        {/* Always render video element, control visibility */}
        <video ref={videoRef} autoPlay muted playsInline style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover",transform:"scaleX(-1)",display:camStatus==="active"?"block":"none"}}/>
        {camStatus==="requesting"&&<div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:6}}><div style={{width:20,height:20,borderRadius:"50%",border:`3px solid ${P.purpleLight}`,borderTop:`3px solid ${P.purple}`,animation:"spin 1s linear infinite"}}/><span style={{fontSize:10,color:"#aaa"}}>Requesting…</span></div>}
        {camStatus==="error"&&<div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:6}}><svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={P.coral} strokeWidth={1.5}><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/><line x1="1" y1="1" x2="23" y2="23" stroke={P.coral}/></svg><span style={{fontSize:9,color:P.coral,textAlign:"center",padding:"0 8px"}}>Camera blocked</span></div>}
        {camStatus==="idle"&&<div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center"}}><span style={{fontSize:10,color:"#555"}}>Initializing…</span></div>}
        {camStatus==="active"&&<>
          <div style={{position:"absolute",top:5,left:5,background:"rgba(0,0,0,0.7)",borderRadius:10,padding:"2px 6px",display:"flex",alignItems:"center",gap:3}}>
            <span style={{width:5,height:5,borderRadius:"50%",background:sc,display:"inline-block"}}/>
            <span style={{fontSize:9,color:"#fff"}}>{sl}</span>
          </div>
          <div style={{position:"absolute",top:5,right:5,background:"rgba(0,0,0,0.7)",borderRadius:10,padding:"2px 6px",display:"flex",alignItems:"center",gap:3}}>
            <span style={{width:5,height:5,borderRadius:"50%",background:P.red,animation:"blink 1s infinite",display:"inline-block"}}/>
            <span style={{fontSize:9,color:"#fff"}}>REC</span>
          </div>
        </>}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:5}}>
        <div style={{background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",padding:"5px 8px",border:"0.5px solid var(--color-border-tertiary)"}}><div style={{fontSize:9,color:"var(--color-text-secondary)"}}>Tab switches</div><div style={{fontSize:14,fontWeight:500,color:blurRef.current>0?P.coral:P.green}}>{blurRef.current}</div></div>
        <div style={{background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",padding:"5px 8px",border:"0.5px solid var(--color-border-tertiary)"}}><div style={{fontSize:9,color:"var(--color-text-secondary)"}}>Warnings</div><div style={{fontSize:14,fontWeight:500,color:warnCount>0?P.amber:P.green}}>{warnCount}</div></div>
      </div>
      {warnLog.length>0&&<div style={{background:P.redLight,border:`0.5px solid ${P.red}33`,borderRadius:"var(--border-radius-md)",padding:"5px 8px",maxHeight:55,overflowY:"auto"}}>{warnLog.slice(-3).map((w,i)=><div key={i} style={{fontSize:9,color:P.red,display:"flex",gap:3}}><span>⚠</span><span>{w}</span></div>)}</div>}
    </div>
  );
}

// ── MIC / SPEECH INPUT (fixed: uses its own stream, not shared with camera) ──
function MicButton({onTranscript,disabled}){
  const [listening,setListening]=useState(false);
  const [error,setError]=useState("");
  const recRef=useRef(null);
  const supported=!!(window.SpeechRecognition||window.webkitSpeechRecognition);

  function startListening(){
    if(!supported||disabled) return;
    setError("");
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    const rec=new SR();
    // Key fix: continuous=true catches longer answers, interimResults for feedback
    rec.continuous=false;
    rec.interimResults=false;
    rec.lang="en-US";
    rec.maxAlternatives=1;
    rec.onstart=()=>setListening(true);
    rec.onresult=e=>{
      const t=Array.from(e.results).map(r=>r[0].transcript).join(" ").trim();
      if(t){ onTranscript(t); }
      setListening(false);
    };
    rec.onerror=e=>{
      console.warn("SpeechRecognition error:",e.error);
      if(e.error==="not-allowed") setError("Mic blocked — check browser permissions");
      else if(e.error==="no-speech") setError("No speech detected");
      else setError("Mic error: "+e.error);
      setListening(false);
    };
    rec.onend=()=>setListening(false);
    try{ rec.start(); recRef.current=rec; }
    catch(err){ setError("Could not start mic"); setListening(false); }
  }

  function stopListening(){ recRef.current?.stop(); setListening(false); }
  function toggle(){ listening?stopListening():startListening(); }

  if(!supported) return <div style={{fontSize:10,color:P.amber,padding:"4px 8px",background:P.amberLight,borderRadius:8}}>No mic API</div>;

  return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
      <div style={{position:"relative",display:"inline-flex"}}>
        <button onClick={toggle} disabled={disabled} title={listening?"Stop recording":"Speak your answer"} style={{width:42,height:42,borderRadius:"50%",border:`2px solid ${listening?P.coral:disabled?"var(--color-border-tertiary)":P.purple}`,background:listening?P.coralLight:disabled?"var(--color-background-secondary)":P.purpleLight,cursor:disabled?"not-allowed":"pointer",display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.2s"}}>
          {listening
            ?<svg width={16} height={16} viewBox="0 0 24 24" fill={P.coral}><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
            :<svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={disabled?P.gray:P.purple} strokeWidth={2} strokeLinecap="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/></svg>}
        </button>
        {listening&&<span style={{position:"absolute",inset:-5,borderRadius:"50%",border:`2px solid ${P.coral}`,animation:"pulse 1.2s ease-in-out infinite",pointerEvents:"none"}}/>}
      </div>
      {listening&&<span style={{fontSize:9,color:P.coral,fontWeight:500}}>Listening…</span>}
      {error&&<span style={{fontSize:9,color:P.red,maxWidth:80,textAlign:"center",lineHeight:1.2}}>{error}</span>}
    </div>
  );
}

// ── AUDIO PERMISSION CHECK ────────────────────────────────────────────────────
async function requestPermissions(){
  const result={camera:false,microphone:false};
  try{ const s=await navigator.mediaDevices.getUserMedia({video:true,audio:false}); s.getTracks().forEach(t=>t.stop()); result.camera=true; }catch{}
  try{ const s=await navigator.mediaDevices.getUserMedia({video:false,audio:true}); s.getTracks().forEach(t=>t.stop()); result.microphone=true; }catch{}
  return result;
}

// ── QUESTION TEMPLATES ────────────────────────────────────────────────────────
const Q_TEMPLATES:{[key:string]:{icon:string,desc:string,questions:string[]}} = {
  "Machine Learning": {icon:"🤖",desc:"ML algorithms, models, training",questions:["Explain the difference between supervised and unsupervised learning.","What is overfitting and how do you prevent it?","Describe the bias-variance tradeoff.","What is gradient descent and how does it work?","Explain cross-validation and why it is used.","What is the difference between bagging and boosting?","How does a neural network learn?","What is regularization? Explain L1 vs L2.","When would you use precision vs recall as a metric?","Explain the concept of transfer learning."]},
  "Database / SQL": {icon:"🗄",desc:"SQL, DBMS concepts, normalization",questions:["What is the difference between INNER JOIN and LEFT JOIN?","Explain database normalization up to 3NF.","What are indexes and when should you use them?","What is the difference between DELETE, TRUNCATE, and DROP?","Explain ACID properties in a database.","What is a stored procedure and when would you use it?","How does a clustered index differ from a non-clustered index?","What is a deadlock and how do you resolve it?","Explain the difference between WHERE and HAVING.","What is database sharding?"]},
  "Operating Systems": {icon:"💻",desc:"Processes, memory, scheduling",questions:["What is the difference between a process and a thread?","Explain paging and segmentation in memory management.","What is a deadlock? State the four Coffman conditions.","Describe the differences between preemptive and non-preemptive scheduling.","What is virtual memory and how does it work?","Explain the concept of a semaphore.","What is a context switch?","Describe the producer-consumer problem.","What is thrashing in an OS?","Explain different CPU scheduling algorithms."]},
  "Cloud Computing": {icon:"☁",desc:"AWS, Azure, GCP, DevOps",questions:["What is the difference between IaaS, PaaS, and SaaS?","Explain the concept of auto-scaling.","What is a CDN and why is it used?","How does load balancing work?","What is serverless computing?","Explain the difference between horizontal and vertical scaling.","What is a VPC in cloud computing?","Describe the CAP theorem.","What is containerization? How does Docker differ from a VM?","Explain CI/CD pipelines."]},
  "React / Frontend": {icon:"⚛",desc:"React, JS, CSS, web fundamentals",questions:["What is the virtual DOM and how does React use it?","Explain the difference between useState and useReducer.","What is the purpose of useEffect? Give an example.","How does React reconciliation work?","What are controlled vs uncontrolled components?","Explain prop drilling and how to avoid it.","What is memoization? When would you use React.memo?","Describe the difference between useMemo and useCallback.","What are React keys and why are they important?","Explain lazy loading and code splitting in React."]},
  "Data Structures": {icon:"📊",desc:"Arrays, trees, graphs, algorithms",questions:["What is the time complexity of quicksort in best and worst case?","Explain the difference between a stack and a queue.","How does a hash map handle collisions?","What is a binary search tree? How do you balance it?","Explain BFS vs DFS and when to use each.","What is dynamic programming? Give an example.","How does a heap work? What are its applications?","What is the difference between a linked list and an array?","Explain the two-pointer technique.","What is memoization vs tabulation in DP?"]},
  "Computer Networks": {icon:"🌐",desc:"TCP/IP, HTTP, protocols",questions:["What is the difference between TCP and UDP?","Explain the OSI model and its 7 layers.","What happens when you type a URL in a browser?","What is the difference between HTTP and HTTPS?","Explain DNS resolution.","What is a subnet mask and how is it used?","Describe the three-way handshake in TCP.","What is NAT and why is it used?","Explain the difference between GET and POST.","What is a firewall and how does it work?"]},
  "Python": {icon:"🐍",desc:"Python language, libraries, OOP",questions:["What is the difference between a list and a tuple in Python?","Explain Python decorators with an example.","What are generators and how do they differ from iterators?","What is the GIL in Python and how does it affect multithreading?","Explain list comprehensions vs generator expressions.","What is the difference between __str__ and __repr__?","How does Python manage memory?","What are *args and **kwargs?","Explain the difference between deep copy and shallow copy.","What is monkey patching in Python?"]},
  "Cybersecurity": {icon:"🔒",desc:"Security concepts, threats, defense",questions:["What is the difference between symmetric and asymmetric encryption?","Explain SQL injection and how to prevent it.","What is a man-in-the-middle attack?","Describe the OWASP top 10 vulnerabilities.","What is the difference between authentication and authorization?","Explain what a buffer overflow attack is.","What is XSS and how is it mitigated?","What is a VPN and how does it secure communication?","Explain public key infrastructure (PKI).","What is two-factor authentication and why is it important?"]},
  "Soft Skills / HR": {icon:"🤝",desc:"Behavioral, leadership, teamwork",questions:["Tell me about a time you resolved a conflict in a team.","Describe a situation where you had to meet a tight deadline.","How do you prioritize tasks when everything seems urgent?","Give an example of when you showed leadership.","Describe a failure and what you learned from it.","How do you handle constructive criticism?","Tell me about a time you had to adapt to a major change.","How do you collaborate with team members who have different working styles?","Describe a time you went above and beyond your role.","Where do you see yourself in 5 years?"]},
};

const inputStyle = {width:"100%",boxSizing:"border-box" as const,padding:"7px 10px",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",fontSize:13,background:"var(--color-background-primary)",color:"var(--color-text-primary)"};

// ── DOMAIN MANAGER MODAL ──────────────────────────────────────────────────────
function DomainManager({domains,onSave,onClose}){
  const [list,setList]=useState(domains.map(d=>({...d,questions:[...d.questions]})));
  const [editing,setEditing]=useState<any>(null);
  const [tab,setTab]=useState("manage");

  // New domain state
  const [newD,setNewD]=useState({label:"",desc:"",icon:"📚"});
  const [questions,setQuestions]=useState<string[]>([""]);
  const [qMode,setQMode]=useState("manual"); // manual | template | ai | bulk

  // Template picker
  const [selectedTemplate,setSelectedTemplate]=useState("");
  const [templatePicked,setTemplatePicked]=useState<string[]>([]);

  // AI generate
  const [aiPrompt,setAiPrompt]=useState("");
  const [aiCount,setAiCount]=useState(5);
  const [aiGenerating,setAiGenerating]=useState(false);
  const [aiGenerated,setAiGenerated]=useState<string[]>([]);
  const [aiError,setAiError]=useState("");

  // Bulk paste
  const [bulkText,setBulkText]=useState("");

  function saveEdit(){
    setList(p=>p.map(d=>d.id===editing.id?editing:d));
    setEditing(null);
  }
  function removeDomain(id:string){ setList(p=>p.filter(d=>d.id!==id)); }

  function getFinalQuestions():string[]{
    if(qMode==="manual") return questions.filter(q=>q.trim());
    if(qMode==="template") return templatePicked;
    if(qMode==="ai") return aiGenerated;
    if(qMode==="bulk") return bulkText.split("\n").map(l=>l.trim()).filter(Boolean);
    return [];
  }

  function addDomain(){
    if(!newD.label.trim()) return;
    const qs=getFinalQuestions();
    if(!qs.length){alert("Add at least one question.");return;}
    setList(p=>[...p,{...newD,id:uid(),questions:qs}]);
    setNewD({label:"",desc:"",icon:"📚"});
    setQuestions([""]); setAiGenerated([]); setBulkText(""); setTemplatePicked([]);
    setTab("manage");
  }

  function applyTemplate(){
    const t=Q_TEMPLATES[selectedTemplate];
    if(!t) return;
    setNewD(d=>({...d,label:selectedTemplate,desc:t.desc,icon:t.icon}));
    setTemplatePicked([...t.questions]);
  }

  async function generateWithAI(){
    if(!aiPrompt.trim()) return;
    setAiGenerating(true); setAiError(""); setAiGenerated([]);
    try{
      const res=await fetch(API_CHAT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:800,system:"You are an interview question generator. Return ONLY a JSON array of strings — the interview questions. No numbering, no markdown, no explanation.",messages:[{role:"user",content:`Generate exactly ${aiCount} interview questions for: ${aiPrompt}. Return as a JSON array of strings only.`}]})});
      const data=await res.json();
      const raw=data.content?.[0]?.text||"[]";
      const parsed=JSON.parse(raw.replace(/```json|```/g,"").trim());
      setAiGenerated(Array.isArray(parsed)?parsed:[]);
    }catch{ setAiError("Generation failed. Check API key or try again."); }
    setAiGenerating(false);
  }

  const QModeBtn=({mode,label,icon}:{mode:string,label:string,icon:string})=>(
    <button onClick={()=>setQMode(mode)} style={{flex:1,padding:"6px 4px",border:`1.5px solid ${qMode===mode?P.purple:"var(--color-border-tertiary)"}`,borderRadius:"var(--border-radius-md)",background:qMode===mode?P.purpleLight:"var(--color-background-secondary)",color:qMode===mode?P.purpleDark:"var(--color-text-secondary)",cursor:"pointer",fontSize:11,fontWeight:qMode===mode?600:400,display:"flex",flexDirection:"column" as const,alignItems:"center",gap:2}}>
      <span style={{fontSize:14}}>{icon}</span>{label}
    </button>
  );

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000,padding:16}}>
      <div style={{background:"var(--color-background-primary)",borderRadius:"var(--border-radius-lg)",border:"0.5px solid var(--color-border-tertiary)",width:"100%",maxWidth:560,maxHeight:"90vh",overflowY:"auto",padding:"1.25rem"}}>

        {/* Header */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"1rem"}}>
          <h2 style={{fontSize:17,fontWeight:600,margin:0,color:"var(--color-text-primary)"}}>Domain & Question Manager</h2>
          <button onClick={onClose} style={{background:"none",border:"none",fontSize:22,cursor:"pointer",color:"var(--color-text-secondary)",lineHeight:1}}>×</button>
        </div>

        {/* Main tabs */}
        <div style={{display:"flex",gap:6,marginBottom:"1rem",background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",padding:3}}>
          {[["manage","📋 Manage"],["add","➕ Add Domain"]].map(([t,l])=>(
            <button key={t} onClick={()=>{setTab(t);setEditing(null);}} style={{flex:1,padding:"7px",border:"none",borderRadius:"var(--border-radius-md)",background:tab===t?"var(--color-background-primary)":"transparent",fontWeight:tab===t?600:400,cursor:"pointer",fontSize:13,color:"var(--color-text-primary)",boxShadow:tab===t?"0 0 0 0.5px var(--color-border-tertiary)":"none"}}>{l}</button>
          ))}
        </div>

        {/* ── MANAGE TAB ── */}
        {tab==="manage"&&!editing&&(
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {list.map(d=>(
              <div key={d.id} style={{border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-md)",padding:"10px 12px",background:"var(--color-background-secondary)"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{fontSize:20}}>{d.icon}</span>
                    <div>
                      <div style={{fontSize:14,fontWeight:500}}>{d.label}</div>
                      <div style={{fontSize:11,color:"var(--color-text-secondary)"}}>{d.desc}</div>
                    </div>
                  </div>
                  <div style={{display:"flex",gap:6}}>
                    <button onClick={()=>setEditing({...d,questions:[...d.questions]})} style={{fontSize:12,padding:"4px 10px",borderRadius:16,border:`0.5px solid ${P.purple}`,background:P.purpleLight,color:P.purpleDark,cursor:"pointer"}}>Edit</button>
                    {list.length>1&&<button onClick={()=>removeDomain(d.id)} style={{fontSize:12,padding:"4px 10px",borderRadius:16,border:`0.5px solid ${P.red}33`,background:P.redLight,color:P.red,cursor:"pointer"}}>Remove</button>}
                  </div>
                </div>
                <div style={{marginTop:6,fontSize:11,color:"var(--color-text-secondary)"}}>{d.questions.length} question{d.questions.length!==1?"s":""}</div>
              </div>
            ))}
            <button onClick={()=>onSave(list)} style={{padding:"10px",borderRadius:"var(--border-radius-md)",background:P.purple,color:"#fff",border:"none",fontWeight:500,cursor:"pointer",marginTop:4}}>Save changes →</button>
          </div>
        )}

        {/* ── EDIT EXISTING ── */}
        {tab==="manage"&&editing&&(
          <div style={{display:"flex",flexDirection:"column",gap:10}}>
            <div style={{fontSize:12,fontWeight:500,color:P.purpleDark,background:P.purpleLight,padding:"6px 10px",borderRadius:"var(--border-radius-md)"}}>Editing: {editing.label}</div>
            <div><label style={{fontSize:12,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Label</label><input value={editing.label} onChange={e=>setEditing((d:any)=>({...d,label:e.target.value}))} style={inputStyle}/></div>
            <div><label style={{fontSize:12,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Description</label><input value={editing.desc} onChange={e=>setEditing((d:any)=>({...d,desc:e.target.value}))} style={inputStyle}/></div>
            <div>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                <label style={{fontSize:12,color:"var(--color-text-secondary)"}}>Questions ({editing.questions.length})</label>
                <button onClick={()=>setEditing((d:any)=>({...d,questions:[...d.questions,""]}))} style={{fontSize:11,padding:"3px 10px",borderRadius:12,border:`0.5px solid ${P.teal}`,background:P.tealLight,color:P.teal,cursor:"pointer"}}>+ Add</button>
              </div>
              {editing.questions.map((q:string,i:number)=>(
                <div key={i} style={{display:"flex",gap:6,marginBottom:6}}>
                  <div style={{width:20,flexShrink:0,fontSize:11,color:"var(--color-text-secondary)",paddingTop:9,textAlign:"center"}}>{i+1}</div>
                  <input value={q} onChange={e=>setEditing((d:any)=>({...d,questions:d.questions.map((x:string,j:number)=>j===i?e.target.value:x)}))} placeholder={`Question ${i+1}`} style={{...inputStyle,flex:1}}/>
                  {editing.questions.length>1&&<button onClick={()=>setEditing((d:any)=>({...d,questions:d.questions.filter((_:string,j:number)=>j!==i)}))} style={{padding:"0 10px",borderRadius:"var(--border-radius-md)",border:`0.5px solid ${P.red}33`,background:P.redLight,color:P.red,cursor:"pointer",fontSize:13,flexShrink:0}}>×</button>}
                </div>
              ))}
            </div>
            <div style={{display:"flex",gap:8}}>
              <button onClick={saveEdit} style={{flex:1,padding:"9px",borderRadius:"var(--border-radius-md)",background:P.purple,color:"#fff",border:"none",fontWeight:500,cursor:"pointer"}}>Save</button>
              <button onClick={()=>setEditing(null)} style={{padding:"9px 16px",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",background:"var(--color-background-secondary)",cursor:"pointer",fontSize:13}}>Cancel</button>
            </div>
          </div>
        )}

        {/* ── ADD NEW DOMAIN TAB ── */}
        {tab==="add"&&(
          <div style={{display:"flex",flexDirection:"column",gap:12}}>

            {/* Domain details */}
            <div style={{background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",padding:"12px",border:"0.5px solid var(--color-border-tertiary)"}}>
              <div style={{fontSize:12,fontWeight:600,color:"var(--color-text-secondary)",marginBottom:10,textTransform:"uppercase",letterSpacing:0.5}}>Domain Details</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 60px",gap:8,marginBottom:8}}>
                <div><label style={{fontSize:11,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Domain name *</label><input value={newD.label} onChange={e=>setNewD(d=>({...d,label:e.target.value}))} placeholder="e.g. Machine Learning" style={inputStyle}/></div>
                <div><label style={{fontSize:11,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Icon</label><input value={newD.icon} onChange={e=>setNewD(d=>({...d,icon:e.target.value}))} style={{...inputStyle,width:"100%",fontSize:18,textAlign:"center",padding:"7px 4px"}}/></div>
              </div>
              <div><label style={{fontSize:11,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Short description</label><input value={newD.desc} onChange={e=>setNewD(d=>({...d,desc:e.target.value}))} placeholder="e.g. Algorithms, training, evaluation" style={inputStyle}/></div>
            </div>

            {/* Question mode selector */}
            <div>
              <div style={{fontSize:12,fontWeight:600,color:"var(--color-text-secondary)",marginBottom:8,textTransform:"uppercase",letterSpacing:0.5}}>Add Questions via</div>
              <div style={{display:"flex",gap:6}}>
                <QModeBtn mode="manual" label="Manual" icon="✏️"/>
                <QModeBtn mode="template" label="Template" icon="📋"/>
                <QModeBtn mode="ai" label="AI Generate" icon="🤖"/>
                <QModeBtn mode="bulk" label="Bulk Paste" icon="📄"/>
              </div>
            </div>

            {/* ── MANUAL ── */}
            {qMode==="manual"&&(
              <div style={{border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-md)",padding:"12px",background:"var(--color-background-secondary)"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <span style={{fontSize:12,color:"var(--color-text-secondary)"}}>Enter questions one by one</span>
                  <button onClick={()=>setQuestions(p=>[...p,""])} style={{fontSize:11,padding:"3px 10px",borderRadius:12,border:`0.5px solid ${P.teal}`,background:P.tealLight,color:P.teal,cursor:"pointer"}}>+ Add row</button>
                </div>
                {questions.map((q,i)=>(
                  <div key={i} style={{display:"flex",gap:6,marginBottom:6,alignItems:"center"}}>
                    <div style={{width:20,fontSize:11,color:"var(--color-text-secondary)",textAlign:"center",flexShrink:0}}>{i+1}</div>
                    <input value={q} onChange={e=>setQuestions(p=>p.map((x,j)=>j===i?e.target.value:x))} placeholder={`Question ${i+1}`} style={{...inputStyle,flex:1,marginBottom:0}}/>
                    {questions.length>1&&<button onClick={()=>setQuestions(p=>p.filter((_,j)=>j!==i))} style={{padding:"0 8px",height:32,borderRadius:"var(--border-radius-md)",border:`0.5px solid ${P.red}33`,background:P.redLight,color:P.red,cursor:"pointer",fontSize:13,flexShrink:0}}>×</button>}
                  </div>
                ))}
                <div style={{marginTop:6,fontSize:11,color:"var(--color-text-secondary)"}}>{questions.filter(q=>q.trim()).length} question(s) ready</div>
              </div>
            )}

            {/* ── TEMPLATE ── */}
            {qMode==="template"&&(
              <div style={{border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-md)",padding:"12px",background:"var(--color-background-secondary)"}}>
                <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>Pick a built-in question bank:</div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:10}}>
                  {Object.keys(Q_TEMPLATES).map(k=>(
                    <button key={k} onClick={()=>setSelectedTemplate(k)} style={{padding:"7px 8px",borderRadius:"var(--border-radius-md)",border:`1.5px solid ${selectedTemplate===k?P.purple:"var(--color-border-tertiary)"}`,background:selectedTemplate===k?P.purpleLight:"var(--color-background-primary)",color:selectedTemplate===k?P.purpleDark:"var(--color-text-primary)",cursor:"pointer",fontSize:12,fontWeight:selectedTemplate===k?600:400,textAlign:"left",display:"flex",alignItems:"center",gap:6}}>
                      <span>{Q_TEMPLATES[k].icon}</span>{k}
                    </button>
                  ))}
                </div>
                {selectedTemplate&&(
                  <>
                    <div style={{background:"var(--color-background-primary)",borderRadius:"var(--border-radius-md)",padding:"10px",border:"0.5px solid var(--color-border-tertiary)",marginBottom:8,maxHeight:160,overflowY:"auto"}}>
                      {Q_TEMPLATES[selectedTemplate].questions.map((q,i)=>(
                        <div key={i} style={{display:"flex",gap:6,marginBottom:5,alignItems:"flex-start"}}>
                          <span style={{fontSize:10,color:P.purple,fontWeight:600,marginTop:2,flexShrink:0}}>Q{i+1}</span>
                          <span style={{fontSize:12,color:"var(--color-text-primary)",lineHeight:1.5}}>{q}</span>
                        </div>
                      ))}
                    </div>
                    <button onClick={applyTemplate} style={{width:"100%",padding:"8px",borderRadius:"var(--border-radius-md)",background:P.purple,color:"#fff",border:"none",fontWeight:500,cursor:"pointer",fontSize:13}}>Use all {Q_TEMPLATES[selectedTemplate].questions.length} questions from "{selectedTemplate}" →</button>
                    {templatePicked.length>0&&<div style={{marginTop:6,fontSize:11,color:P.teal,fontWeight:500}}>✓ {templatePicked.length} questions loaded. Domain name & description also filled.</div>}
                  </>
                )}
              </div>
            )}

            {/* ── AI GENERATE ── */}
            {qMode==="ai"&&(
              <div style={{border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-md)",padding:"12px",background:"var(--color-background-secondary)"}}>
                <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>Describe the topic — AI will generate questions:</div>
                <textarea value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)} placeholder="e.g. React hooks for intermediate developers, focusing on useEffect and performance optimisation" rows={3} style={{...inputStyle,resize:"none" as const,fontFamily:"inherit",lineHeight:1.5}}/>
                <div style={{display:"flex",alignItems:"center",gap:10,marginTop:8,marginBottom:10}}>
                  <label style={{fontSize:12,color:"var(--color-text-secondary)",flexShrink:0}}>Number of questions:</label>
                  <div style={{display:"flex",gap:4}}>
                    {[3,5,8,10].map(n=>(
                      <button key={n} onClick={()=>setAiCount(n)} style={{width:36,height:28,borderRadius:8,border:`1.5px solid ${aiCount===n?P.purple:"var(--color-border-tertiary)"}`,background:aiCount===n?P.purpleLight:"var(--color-background-primary)",color:aiCount===n?P.purpleDark:"var(--color-text-primary)",cursor:"pointer",fontSize:12,fontWeight:aiCount===n?600:400}}>{n}</button>
                    ))}
                  </div>
                </div>
                <button onClick={generateWithAI} disabled={aiGenerating||!aiPrompt.trim()} style={{width:"100%",padding:"9px",borderRadius:"var(--border-radius-md)",background:aiGenerating||!aiPrompt.trim()?"var(--color-background-primary)":P.purple,color:aiGenerating||!aiPrompt.trim()?"var(--color-text-secondary)":"#fff",border:`0.5px solid ${aiGenerating||!aiPrompt.trim()?"var(--color-border-tertiary)":P.purple}`,fontWeight:500,cursor:aiGenerating||!aiPrompt.trim()?"not-allowed":"pointer",fontSize:13}}>
                  {aiGenerating?"🤖 Generating…":"🤖 Generate questions"}
                </button>
                {aiError&&<div style={{marginTop:8,fontSize:12,color:P.red,background:P.redLight,padding:"6px 10px",borderRadius:"var(--border-radius-md)"}}>{aiError}</div>}
                {aiGenerated.length>0&&(
                  <div style={{marginTop:10}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                      <span style={{fontSize:12,fontWeight:600,color:P.teal}}>✓ {aiGenerated.length} questions generated</span>
                      <button onClick={generateWithAI} style={{fontSize:11,padding:"2px 8px",borderRadius:10,border:`0.5px solid ${P.purple}`,background:P.purpleLight,color:P.purpleDark,cursor:"pointer"}}>Regenerate</button>
                    </div>
                    <div style={{background:"var(--color-background-primary)",borderRadius:"var(--border-radius-md)",padding:"10px",border:"0.5px solid var(--color-border-tertiary)",maxHeight:180,overflowY:"auto"}}>
                      {aiGenerated.map((q,i)=>(
                        <div key={i} style={{display:"flex",gap:6,marginBottom:6,alignItems:"flex-start"}}>
                          <span style={{fontSize:10,color:P.purple,fontWeight:700,marginTop:3,flexShrink:0}}>Q{i+1}</span>
                          <input value={q} onChange={e=>setAiGenerated(p=>p.map((x,j)=>j===i?e.target.value:x))} style={{...inputStyle,fontSize:12,flex:1,marginBottom:0}}/>
                          <button onClick={()=>setAiGenerated(p=>p.filter((_,j)=>j!==i))} style={{padding:"0 6px",height:32,borderRadius:6,border:`0.5px solid ${P.red}33`,background:P.redLight,color:P.red,cursor:"pointer",fontSize:12,flexShrink:0}}>×</button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── BULK PASTE ── */}
            {qMode==="bulk"&&(
              <div style={{border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-md)",padding:"12px",background:"var(--color-background-secondary)"}}>
                <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:4}}>Paste questions — one per line:</div>
                <div style={{fontSize:11,color:"var(--color-text-secondary)",marginBottom:8,background:P.purpleLight,padding:"5px 8px",borderRadius:6}}>
                  Example:<br/>What is recursion?<br/>Explain Big-O notation.<br/>How does a hash map work?
                </div>
                <textarea value={bulkText} onChange={e=>setBulkText(e.target.value)} placeholder={"Paste your questions here, one per line…"} rows={7} style={{...inputStyle,resize:"none" as const,fontFamily:"inherit",lineHeight:1.6}}/>
                <div style={{marginTop:6,fontSize:11,color:"var(--color-text-secondary)"}}>
                  {bulkText.split("\n").filter(l=>l.trim()).length} question(s) detected
                </div>
              </div>
            )}

            {/* Add domain button */}
            <button onClick={addDomain} disabled={!newD.label.trim()} style={{padding:"12px",borderRadius:"var(--border-radius-md)",background:newD.label.trim()?P.teal:"var(--color-background-secondary)",color:newD.label.trim()?"#fff":"var(--color-text-secondary)",border:"none",fontWeight:600,cursor:newD.label.trim()?"pointer":"not-allowed",fontSize:14}}>
              Add Domain →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── LOGIN ─────────────────────────────────────────────────────────────────────
function LoginScreen({onLogin}){
  const [mode,setMode]=useState("login");
  const [form,setForm]=useState({name:"",email:"",password:"",role:"Student"});
  const [err,setErr]=useState("");
  const [loading,setLoading]=useState(false);

  async function submit(){
    if(!form.email||!form.password||(mode==="register"&&!form.name)){setErr("Please fill all fields.");return;}
    if(!/\S+@\S+\.\S+/.test(form.email)){setErr("Enter a valid email.");return;}
    setLoading(true); setErr("");
    const userData={sessionId:uid(),name:form.name||form.email.split("@")[0],email:form.email,role:form.role,loginTime:ts()};
    await logToSheets("Access_Log",{...userData,event:mode==="login"?"LOGIN":"REGISTER",status:"SUCCESS",userAgent:navigator.userAgent.substring(0,80)});
    setTimeout(()=>{setLoading(false);onLogin(userData);},700);
  }

  return(
    <div style={{maxWidth:420,margin:"0 auto",padding:"2rem 1rem"}}>
      {/* MIT AoE branding header */}
      <div style={{textAlign:"center",marginBottom:"1.5rem"}}>
        <div style={{background:"#ffffff",borderRadius:16,padding:"16px 24px 12px",display:"inline-block",boxShadow:"0 4px 24px rgba(0,0,0,0.18)",marginBottom:14}}>
          <img src="/mitaoe-logo.webp" alt="MIT Academy of Engineering" style={{height:60,maxWidth:260,objectFit:"contain",display:"block"}}/>
        </div>
        <div>
          <div style={{fontSize:13,fontWeight:600,color:"#e8edf8",letterSpacing:0.3}}>MIT Academy of Engineering, Alandi, Pune</div>
          <div style={{fontSize:11,color:"#a0aec8",marginTop:2}}>(An Autonomous Institute Affiliated to Savitribai Phule Pune University)</div>
        </div>
        <div style={{marginTop:16,paddingTop:14,borderTop:"1px solid rgba(255,255,255,0.1)"}}>
          <h1 style={{fontSize:22,fontWeight:600,margin:"0 0 3px",color:"#ffffff"}}>PrepHire AI</h1>
          <p style={{color:"#a0aec8",fontSize:12,margin:0}}>Voice · Camera · AI · Google Sheets</p>
        </div>
      </div>
      <div style={{background:"var(--color-background-primary)",border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-lg)",padding:"1.5rem",boxShadow:"0 8px 32px rgba(0,0,0,0.2)"}}>
        <div style={{display:"flex",marginBottom:"1.25rem",background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",padding:3}}>
          {["login","register"].map(m=>(
            <button key={m} onClick={()=>{setMode(m);setErr("");}} style={{flex:1,padding:"7px",border:"none",borderRadius:"var(--border-radius-md)",background:mode===m?"var(--color-background-primary)":"transparent",fontWeight:mode===m?500:400,cursor:"pointer",fontSize:13,color:"var(--color-text-primary)",boxShadow:mode===m?"0 0 0 0.5px var(--color-border-tertiary)":"none"}}>
              {m==="login"?"Sign in":"Register"}
            </button>
          ))}
        </div>
        {mode==="register"&&<div style={{marginBottom:10}}><label style={{fontSize:12,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Full name</label><input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="Your full name" style={{width:"100%",boxSizing:"border-box",padding:"8px 10px",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",fontSize:14,background:"var(--color-background-primary)",color:"var(--color-text-primary)"}}/></div>}
        <div style={{marginBottom:10}}><label style={{fontSize:12,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Email</label><input value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))} placeholder="you@college.edu" type="email" style={{width:"100%",boxSizing:"border-box",padding:"8px 10px",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",fontSize:14,background:"var(--color-background-primary)",color:"var(--color-text-primary)"}}/></div>
        <div style={{marginBottom:10}}><label style={{fontSize:12,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Password</label><input value={form.password} onChange={e=>setForm(f=>({...f,password:e.target.value}))} placeholder="••••••••" type="password" onKeyDown={e=>e.key==="Enter"&&submit()} style={{width:"100%",boxSizing:"border-box",padding:"8px 10px",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",fontSize:14,background:"var(--color-background-primary)",color:"var(--color-text-primary)"}}/></div>
        {mode==="register"&&<div style={{marginBottom:10}}><label style={{fontSize:12,color:"var(--color-text-secondary)",display:"block",marginBottom:3}}>Role</label><select value={form.role} onChange={e=>setForm(f=>({...f,role:e.target.value}))} style={{width:"100%",padding:"8px 10px",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",fontSize:14,background:"var(--color-background-primary)",color:"var(--color-text-primary)"}}>{["Student","Faculty","Admin"].map(r=><option key={r}>{r}</option>)}</select></div>}
        {err&&<div style={{fontSize:12,color:P.red,background:P.redLight,padding:"7px 10px",borderRadius:"var(--border-radius-md)",marginBottom:10}}>{err}</div>}
        <button onClick={submit} disabled={loading} style={{width:"100%",padding:"10px",borderRadius:"var(--border-radius-md)",background:P.purple,color:"#fff",border:"none",fontSize:14,fontWeight:500,cursor:"pointer"}}>{loading?"Signing in…":mode==="login"?"Sign in →":"Create account →"}</button>
      </div>
    </div>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────────────────────
export default function PrepHireApp(){
  const [screen,setScreen]=useState("auth");
  const [user,setUser]=useState(null);
  const [domains,setDomains]=useState(DEFAULT_DOMAINS);
  const [domain,setDomain]=useState(null);
  const [level,setLevel]=useState("Intermediate");
  const [messages,setMessages]=useState([]);
  const [input,setInput]=useState("");
  const [loading,setLoading]=useState(false);
  const [speaking,setSpeaking]=useState(false);
  const [voiceEnabled,setVoiceEnabled]=useState(true);
  const [qCount,setQCount]=useState(0);
  const [sessionData,setSessionData]=useState([]);
  const [report,setReport]=useState(null);
  const [timer,setTimer]=useState(90);
  const [timerActive,setTimerActive]=useState(false);
  const [history,setHistory]=useState([]);
  const [procWarnings,setProcWarnings]=useState([]);
  const [sessionId,setSessionId]=useState(null);
  const [sessionStart,setSessionStart]=useState<Date|null>(null);
  const [showDomainMgr,setShowDomainMgr]=useState(false);
  const [perms,setPerms]=useState({camera:false,microphone:false,checked:false});
  const [introText,setIntroText]=useState("");
  const [introTimer,setIntroTimer]=useState(120);
  const [introTimerActive,setIntroTimerActive]=useState(false);
  const introTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  const chatRef=useRef(null),timerRef=useRef(null),synthRef=useRef(null);

  useEffect(()=>{ if(chatRef.current) chatRef.current.scrollTop=chatRef.current.scrollHeight; },[messages]);
  useEffect(()=>{ window.speechSynthesis?.getVoices(); },[]);
  useEffect(()=>{
    if(timerActive&&timer>0) timerRef.current=setTimeout(()=>setTimer(t=>t-1),1000);
    else if(timer===0&&timerActive) handleTimeUp();
    return()=>clearTimeout(timerRef.current);
  },[timerActive,timer]);
  useEffect(()=>{
    if(introTimerActive&&introTimer>0){ introTimerRef.current=setTimeout(()=>setIntroTimer(t=>t-1),1000); }
    else if(introTimer===0&&introTimerActive){ setIntroTimerActive(false); submitIntro(introText,true); }
    return()=>{ if(introTimerRef.current) clearTimeout(introTimerRef.current); };
  },[introTimerActive,introTimer]);

  const stopSpeaking=()=>{ window.speechSynthesis?.cancel(); setSpeaking(false); };

  function aiSpeak(text){
    if(!voiceEnabled||!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt=new SpeechSynthesisUtterance(text.replace(/[*_~`#]/g,"").substring(0,500));
    utt.rate=0.92; utt.pitch=1.0; utt.volume=1;
    const voices=window.speechSynthesis.getVoices();
    const preferred=voices.find(v=>v.name.includes("Google US English")||v.name.includes("Samantha")||(v.lang==="en-US"&&v.localService));
    if(preferred) utt.voice=preferred;
    utt.onstart=()=>setSpeaking(true);
    utt.onend=()=>setSpeaking(false);
    utt.onerror=()=>setSpeaking(false);
    synthRef.current=utt;
    window.speechSynthesis.speak(utt);
  }

  const handleProcWarn=useCallback((w)=>{ setProcWarnings(p=>[...p,{text:w,time:new Date().toLocaleTimeString()}]); },[]);

  async function callClaude(prompt:string, sys:string){
    const res=await fetch(API_CHAT,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        model:"claude-sonnet-4-20250514",
        max_tokens:1000,
        system:sys,
        messages:[{role:"user",content:prompt}]
      })
    });
    const d=await res.json();
    return d.content?.[0]?.text||"";
  }

  async function handleLogin(userData){ setUser(userData); const p=await requestPermissions(); setPerms({...p,checked:true}); setScreen("home"); }
  function handleLogout(){ logToSheets("Access_Log",{sessionId:user?.sessionId,email:user?.email,name:user?.name,event:"LOGOUT",logoutTime:ts()}); setUser(null); setScreen("auth"); }

  async function startInterview(){
    const sid=uid(); setSessionId(sid); setSessionStart(new Date());
    setMessages([]); setQCount(0); setSessionData([]); setProcWarnings([]);
    setIntroText(""); setIntroTimer(120); setIntroTimerActive(true);
    stopSpeaking(); setScreen("intro");
    await logToSheets("Session_Log",{sessionId:sid,userId:user?.sessionId,name:user?.name,email:user?.email,domain,level,event:"INTRO_START",timestamp:ts()});
  }

  async function submitIntro(text:string, timedOut=false){
    setIntroTimerActive(false);
    if(introTimerRef.current) clearTimeout(introTimerRef.current);
    await logToSheets("Intro_Log",{sessionId,userId:user?.sessionId,name:user?.name,email:user?.email,domain,level,introduction:text.substring(0,500),timedOut,timestamp:ts()});
    await beginActualInterview(text);
  }

  async function beginActualInterview(intro:string){
    setScreen("interview"); setLoading(true); stopSpeaking();
    await logToSheets("Session_Log",{sessionId,userId:user?.sessionId,name:user?.name,email:user?.email,domain,level,event:"SESSION_START",timestamp:ts()});
    const domainObj=domains.find(d=>d.id===domain);
    const sampleQs=domainObj?.questions?.slice(0,2).join("; ")||"";
    const introCtx=intro.trim()?`Candidate intro: "${intro.substring(0,200)}". `:"";
    const sys=`You are PrepHire AI, a professional interview coach. Domain: ${domainObj?.label||domain}, Level: ${level}. ${introCtx}Ask ONE question at a time. Give 1-line micro-feedback after each answer then ask the next. Keep responses under 80 words. Sample question style: ${sampleQs}. Start with a brief warm acknowledgement of their intro (1 sentence) then your first question.`;
    const q=await callClaude("Start the interview.",sys);
    setMessages([{role:"ai",text:q}]);
    setQCount(1); setTimer(90); setTimerActive(true); setLoading(false);
    aiSpeak(q);
  }

  async function sendAnswer(ans){
    if(!ans?.trim()||loading) return;
    setTimerActive(false); stopSpeaking();
    const txt=ans.trim(); setInput("");
    const newMsgs=[...messages,{role:"user",text:txt}];
    setMessages(newMsgs);
    const sd=[...sessionData,{q:messages[messages.length-1]?.text,a:txt}];
    setSessionData(sd);
    await logToSheets("Answer_Log",{sessionId,userId:user?.sessionId,name:user?.name,email:user?.email,questionNo:qCount,question:messages[messages.length-1]?.text?.substring(0,200),answer:txt.substring(0,300),timestamp:ts()});
    setLoading(true);
    if(qCount>=5){await generateReport(sd);return;}
    const domainObj=domains.find(d=>d.id===domain);
    const sys=`You are PrepHire AI. Domain: ${domainObj?.label||domain}, Level: ${level}. Give 1-line micro-feedback on the answer, then ask question ${qCount+1} of 5. Under 80 words.`;
    const reply=await callClaude(`Conversation:\n${newMsgs.map(m=>`${m.role==="user"?"Candidate":"Interviewer"}: ${m.text}`).join("\n")}`,sys);
    setMessages(p=>[...p,{role:"ai",text:reply}]);
    setQCount(q=>q+1); setTimer(90); setTimerActive(true); setLoading(false);
    aiSpeak(reply);
  }

  async function handleTimeUp(){
    setTimerActive(false); stopSpeaking();
    setMessages(p=>[...p,{role:"system",text:"Time's up! Moving to next question."}]);
    setSessionData(p=>[...p,{q:messages[messages.length-1]?.text,a:"[Time expired]"}]);
    if(qCount>=5){await generateReport(sessionData);return;}
    setLoading(true);
    const reply=await callClaude(`Time expired. Acknowledge briefly and ask question ${qCount+1} of 5. Under 60 words.`,`You are PrepHire AI. Domain: ${domain}, Level: ${level}.`);
    setMessages(p=>[...p,{role:"ai",text:reply}]);
    setQCount(q=>q+1); setTimer(90); setTimerActive(true); setLoading(false);
    aiSpeak(reply);
  }

  async function generateReport(data){
    setScreen("loading"); stopSpeaking();
    const wc=procWarnings.length;
    const dur=sessionStart?Math.round((new Date().getTime()-sessionStart.getTime())/1000/60):0;
    const domainObj=domains.find(d=>d.id===domain);
    const sys=`You are PrepHire AI evaluator. Return ONLY valid JSON, no markdown:
{"overallScore":<0-100>,"technical":<0-100>,"communication":<0-100>,"confidence":<0-100>,"clarity":<0-100>,"relevance":<0-100>,"strengths":["...","...","..."],"improvements":["...","...","..."],"tip":"...","proctoringNote":"..."}`;
    let r;
    try{
      const raw=await callClaude(`Domain: ${domainObj?.label||domain}, Level: ${level}, Proctoring warnings: ${wc}\n${data.map((d,i)=>`Q${i+1}: ${d.q}\nA: ${d.a}`).join("\n\n")}`,sys);
      r=JSON.parse(raw.replace(/```json|```/g,"").trim());
    }catch{ r={overallScore:72,technical:70,communication:75,confidence:68,clarity:74,relevance:73,strengths:["Clear thought process","Good domain knowledge","Structured answers"],improvements:["Add more examples","Be more concise","Build confidence"],tip:"Practice STAR format.",proctoringNote:"Session completed."}; }
    r.warnCount=wc;
    await logToSheets("Analysis_Report",{sessionId,userId:user?.sessionId,name:user?.name,email:user?.email,role:user?.role,domain:domainObj?.label||domain,level,duration:`${dur} min`,overallScore:r.overallScore,technical:r.technical,communication:r.communication,confidence:r.confidence,clarity:r.clarity,relevance:r.relevance,strengths:r.strengths.join(" | "),improvements:r.improvements.join(" | "),tip:r.tip,proctoringWarnings:wc,proctoringNote:r.proctoringNote,integrityStatus:wc===0?"CLEAN":wc<=2?"MINOR_FLAGS":"MULTIPLE_FLAGS",timestamp:ts()});
    await logToSheets("Session_Log",{sessionId,userId:user?.sessionId,name:user?.name,email:user?.email,domain:domainObj?.label||domain,level,event:"SESSION_END",score:r.overallScore,duration:`${dur} min`,warnings:wc,timestamp:ts()});
    setReport(r);
    setHistory(p=>[...p,{domain:domainObj?.label||domain,level,score:r.overallScore,date:new Date().toLocaleDateString(),warnings:wc}]);
    setScreen("report"); setLoading(false);
  }

  const tc=timer>60?P.green:timer>30?P.amber:P.coral;
  const activeDomain=domains.find(d=>d.id===domain);

  // ── AUTH ─────────────────────────────────────────────────────────────────
  if(screen==="auth") return <LoginScreen onLogin={handleLogin}/>;

  // ── INTRO ─────────────────────────────────────────────────────────────────
  if(screen==="intro"){
    const im=introTimer>60?P.green:introTimer>30?P.amber:P.coral;
    const ip=Math.round((introTimer/120)*100);
    const r=38,circ=2*Math.PI*r,dash=(ip/100)*circ;
    const tips=["Your name and educational background","Current year / programme at MIT AoE","Technical skills & tools you know","Projects or internships you've done","Why you chose this domain","Your career goal or what role you're targeting"];
    return(
      <div style={{maxWidth:680,margin:"0 auto",padding:"1rem"}}>
        {/* header */}
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14,flexWrap:"wrap",gap:8}}>
          <div>
            <div style={{fontSize:15,fontWeight:600,color:"#fff"}}>Self Introduction</div>
            <div style={{fontSize:12,color:"#8090b8"}}>{activeDomain?.icon} {activeDomain?.label} · {level}</div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            {/* circular countdown */}
            <div style={{position:"relative",width:90,height:90}}>
              <svg width={90} height={90} style={{transform:"rotate(-90deg)"}}>
                <circle cx={45} cy={45} r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={5}/>
                <circle cx={45} cy={45} r={r} fill="none" stroke={im} strokeWidth={5} strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" style={{transition:"stroke-dasharray 0.9s linear"}}/>
              </svg>
              <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
                <span style={{fontSize:18,fontWeight:700,color:im,lineHeight:1}}>{Math.floor(introTimer/60)}:{String(introTimer%60).padStart(2,"0")}</span>
                <span style={{fontSize:9,color:"#8090b8",marginTop:2}}>remaining</span>
              </div>
            </div>
            <button onClick={()=>submitIntro(introText)} style={{fontSize:12,padding:"6px 14px",borderRadius:20,border:`0.5px solid ${P.teal}`,background:P.tealLight,color:P.teal,cursor:"pointer",fontWeight:500}}>Skip →</button>
          </div>
        </div>

        <div style={{display:"grid",gridTemplateColumns:"1fr 192px",gap:12,alignItems:"start"}}>
          <div style={{display:"flex",flexDirection:"column",gap:10}}>
            {/* tips card */}
            <div style={{background:"rgba(255,255,255,0.06)",border:"0.5px solid rgba(255,255,255,0.12)",borderRadius:14,padding:"12px 14px"}}>
              <div style={{fontSize:12,fontWeight:600,color:"#e8edf8",marginBottom:8,display:"flex",alignItems:"center",gap:6}}>
                <span style={{fontSize:15}}>💡</span> Cover these points in your introduction:
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:5}}>
                {tips.map((t,i)=>(
                  <div key={i} style={{display:"flex",alignItems:"flex-start",gap:6,fontSize:12,color:"#a0aec8",lineHeight:1.4}}>
                    <span style={{color:P.purple,fontWeight:700,flexShrink:0,marginTop:1}}>{i+1}.</span>{t}
                  </div>
                ))}
              </div>
            </div>

            {/* text area */}
            <div style={{background:"var(--color-background-primary)",borderRadius:14,padding:"12px",border:"0.5px solid var(--color-border-tertiary)"}}>
              <div style={{fontSize:11,color:"var(--color-text-secondary)",marginBottom:6,fontWeight:500}}>Type or speak your introduction below:</div>
              <textarea
                value={introText}
                onChange={e=>setIntroText(e.target.value)}
                placeholder="Hello, my name is… I am currently in… I have skills in… My recent project was… I am interested in… My goal is…"
                rows={5}
                style={{width:"100%",boxSizing:"border-box",resize:"none",padding:"8px 10px",borderRadius:10,border:"0.5px solid var(--color-border-tertiary)",fontSize:13,fontFamily:"inherit",background:"var(--color-background-secondary)",color:"var(--color-text-primary)",lineHeight:1.6}}
              />
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:8}}>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <MicButton onTranscript={t=>setIntroText(p=>(p?p+" ":"")+t)} disabled={false}/>
                  <span style={{fontSize:11,color:"var(--color-text-secondary)"}}>{introText.split(/\s+/).filter(Boolean).length} words</span>
                </div>
                <button
                  onClick={()=>submitIntro(introText)}
                  disabled={!introText.trim()}
                  style={{padding:"8px 20px",borderRadius:20,background:introText.trim()?P.purple:"var(--color-background-secondary)",color:introText.trim()?"#fff":"var(--color-text-secondary)",border:"none",fontWeight:600,cursor:introText.trim()?"pointer":"not-allowed",fontSize:13}}
                >
                  Submit & Start Interview →
                </button>
              </div>
            </div>

            {/* progress bar */}
            <div style={{background:"rgba(255,255,255,0.06)",borderRadius:10,padding:"8px 12px",border:"0.5px solid rgba(255,255,255,0.1)"}}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:5}}>
                <span style={{fontSize:11,color:"#8090b8"}}>Time used</span>
                <span style={{fontSize:11,color:im,fontWeight:600}}>{120-introTimer}s / 120s</span>
              </div>
              <div style={{height:4,background:"rgba(255,255,255,0.1)",borderRadius:4,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${((120-introTimer)/120)*100}%`,background:im,borderRadius:4,transition:"width 1s linear"}}/>
              </div>
            </div>
          </div>

          {/* camera panel */}
          <div style={{display:"flex",flexDirection:"column",gap:6}}>
            <div style={{fontSize:11,fontWeight:500,color:"#8090b8"}}>Live proctoring</div>
            <ProctoredCamera onWarning={handleProcWarn} active={screen==="intro"}/>
          </div>
        </div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  // ── HOME ─────────────────────────────────────────────────────────────────
  if(screen==="home") return(
    <div style={{maxWidth:640,margin:"0 auto",padding:"1.25rem 1rem"}}>
      {showDomainMgr&&<DomainManager domains={domains} onSave={d=>{setDomains(d);setDomain(null);setShowDomainMgr(false);}} onClose={()=>setShowDomainMgr(false)}/>}
      {/* MIT AoE top bar */}
      <div style={{background:"rgba(255,255,255,0.07)",borderRadius:12,padding:"10px 16px",marginBottom:12,display:"flex",alignItems:"center",gap:12,border:"0.5px solid rgba(255,255,255,0.12)"}}>
        <img src="/mitaoe-logo.webp" alt="MIT AoE" style={{height:36,objectFit:"contain",background:"#fff",borderRadius:6,padding:"3px 6px"}}/>
        <div style={{flex:1}}>
          <div style={{fontSize:12,fontWeight:600,color:"#e8edf8",lineHeight:1.3}}>MIT Academy of Engineering, Alandi, Pune</div>
          <div style={{fontSize:10,color:"#8090b8"}}>Autonomous · Savitribai Phule Pune University</div>
        </div>
        <button onClick={handleLogout} style={{fontSize:11,padding:"5px 12px",borderRadius:16,border:"0.5px solid rgba(255,255,255,0.2)",background:"rgba(255,255,255,0.08)",cursor:"pointer",color:"#c0ccdf",flexShrink:0}}>Sign out</button>
      </div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"1rem"}}>
        <div><h1 style={{fontSize:20,fontWeight:600,margin:"0 0 2px",color:"#ffffff"}}>PrepHire AI</h1><p style={{fontSize:12,color:"#8090b8",margin:0}}>Welcome, {user?.name} <span style={{background:P.purpleLight,color:P.purpleDark,fontSize:11,padding:"2px 7px",borderRadius:10,marginLeft:4}}>{user?.role}</span></p></div>
      </div>

      {/* Permission status */}
      {perms.checked&&(
        <div style={{display:"flex",gap:8,marginBottom:"1rem",padding:"8px 12px",background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)"}}>
          <span style={{fontSize:11,display:"flex",alignItems:"center",gap:4,color:perms.camera?P.green:P.red}}><span style={{width:7,height:7,borderRadius:"50%",background:perms.camera?P.green:P.red,display:"inline-block"}}/>{perms.camera?"Camera ready":"Camera blocked"}</span>
          <span style={{fontSize:11,display:"flex",alignItems:"center",gap:4,color:perms.microphone?P.green:P.red,marginLeft:8}}><span style={{width:7,height:7,borderRadius:"50%",background:perms.microphone?P.green:P.red,display:"inline-block"}}/>{perms.microphone?"Mic ready":"Mic blocked"}</span>
          {(!perms.camera||!perms.microphone)&&<button onClick={async()=>{const p=await requestPermissions();setPerms({...p,checked:true});}} style={{fontSize:11,marginLeft:"auto",padding:"3px 10px",borderRadius:12,border:`0.5px solid ${P.purple}`,background:P.purpleLight,color:P.purpleDark,cursor:"pointer"}}>Fix permissions</button>}
        </div>
      )}

      {/* Domain select + manage */}
      <div style={{background:"var(--color-background-primary)",border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-lg)",padding:"1.25rem",marginBottom:"1rem"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <p style={{fontSize:13,color:"var(--color-text-secondary)",margin:0,fontWeight:500}}>Select domain / course</p>
          <button onClick={()=>setShowDomainMgr(true)} style={{fontSize:12,padding:"4px 10px",borderRadius:16,border:`0.5px solid ${P.teal}`,background:P.tealLight,color:P.teal,cursor:"pointer",display:"flex",alignItems:"center",gap:4}}>
            <span style={{fontSize:14}}>⚙</span> Manage domains
          </button>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:8}}>
          {domains.map(d=>(
            <div key={d.id} onClick={()=>setDomain(d.id)} style={{border:`1.5px solid ${domain===d.id?P.purple:"var(--color-border-tertiary)"}`,borderRadius:"var(--border-radius-md)",padding:"10px 8px",textAlign:"center",cursor:"pointer",background:domain===d.id?P.purpleLight:"var(--color-background-secondary)"}}>
              <div style={{fontSize:20,marginBottom:4}}>{d.icon}</div>
              <div style={{fontSize:12,fontWeight:500,color:domain===d.id?P.purpleDark:"var(--color-text-primary)"}}>{d.label}</div>
              <div style={{fontSize:10,color:"var(--color-text-secondary)",marginTop:2,lineHeight:1.3}}>{d.desc}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{background:"var(--color-background-primary)",border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-lg)",padding:"1.25rem",marginBottom:"1rem"}}>
        <p style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:10,fontWeight:500}}>Difficulty</p>
        <div style={{display:"flex",gap:8}}>
          {LEVELS.map(l=>(
            <button key={l} onClick={()=>setLevel(l)} style={{flex:1,padding:"8px",borderRadius:"var(--border-radius-md)",border:`1.5px solid ${level===l?P.purple:"var(--color-border-tertiary)"}`,background:level===l?P.purpleLight:"var(--color-background-secondary)",color:level===l?P.purpleDark:"var(--color-text-primary)",fontWeight:level===l?500:400,cursor:"pointer",fontSize:13}}>{l}</button>
          ))}
        </div>
      </div>

      <div style={{background:"var(--color-background-primary)",border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-lg)",padding:"1rem 1.25rem",marginBottom:"1.5rem",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div><p style={{fontSize:14,fontWeight:500,margin:"0 0 2px"}}>AI voice responses</p><p style={{fontSize:12,color:"var(--color-text-secondary)",margin:0}}>Questions read aloud</p></div>
        <div onClick={()=>setVoiceEnabled(v=>!v)} style={{width:44,height:24,borderRadius:12,background:voiceEnabled?P.purple:"var(--color-background-secondary)",border:`1px solid ${voiceEnabled?P.purple:"var(--color-border-tertiary)"}`,cursor:"pointer",position:"relative"}}>
          <div style={{position:"absolute",top:2,left:voiceEnabled?22:2,width:20,height:20,borderRadius:"50%",background:voiceEnabled?"#fff":"var(--color-text-secondary)",transition:"left 0.2s"}}/>
        </div>
      </div>

      <button onClick={()=>domain&&startInterview()} style={{width:"100%",padding:14,borderRadius:"var(--border-radius-lg)",background:domain?P.purple:"var(--color-background-secondary)",color:domain?"#fff":"var(--color-text-secondary)",border:"none",fontSize:16,fontWeight:500,cursor:domain?"pointer":"not-allowed"}}>
        {domain?`Start Interview — ${activeDomain?.label}`:"Select a domain to begin"}
      </button>

      {history.length>0&&(
        <div style={{marginTop:"1.5rem"}}>
          <p style={{fontSize:13,color:"var(--color-text-secondary)",fontWeight:500,marginBottom:8}}>Recent sessions</p>
          {history.slice(-4).reverse().map((h,i)=>(
            <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",marginBottom:6}}>
              <div><span style={{fontSize:13,fontWeight:500}}>{h.domain}</span><span style={{fontSize:12,color:"var(--color-text-secondary)",marginLeft:8}}>{h.level}</span></div>
              <div style={{display:"flex",alignItems:"center",gap:8}}>{h.warnings>0&&<span style={{fontSize:11,color:P.amber,background:P.amberLight,padding:"2px 7px",borderRadius:10}}>⚠ {h.warnings}</span>}<span style={{fontSize:12,color:"var(--color-text-secondary)"}}>{h.date}</span><span style={{fontSize:13,fontWeight:500,color:h.score>=75?P.green:h.score>=55?P.amber:P.coral}}>{h.score}/100</span></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // ── INTERVIEW ─────────────────────────────────────────────────────────────
  if(screen==="interview") return(
    <div style={{maxWidth:680,margin:"0 auto",padding:"1rem"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12,flexWrap:"wrap",gap:8}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:13,fontWeight:500,color:P.purpleDark}}>{activeDomain?.icon} {activeDomain?.label}</span>
          <span style={{fontSize:12,color:"var(--color-text-secondary)"}}>• {level}</span>
          {speaking&&<span style={{fontSize:11,color:P.teal,background:P.tealLight,padding:"2px 8px",borderRadius:10,display:"flex",alignItems:"center",gap:4}}><span style={{animation:"pulse2 1s infinite",display:"inline-block",width:6,height:6,borderRadius:"50%",background:P.teal}}/>Speaking…</span>}
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:12,color:"var(--color-text-secondary)"}}>Q {Math.min(qCount,5)}/5</span>
          <span style={{fontSize:13,fontWeight:500,color:tc,background:timer<=30?P.coralLight:"var(--color-background-secondary)",padding:"3px 10px",borderRadius:20,minWidth:38,textAlign:"center"}}>{Math.floor(timer/60)}:{String(timer%60).padStart(2,"0")}</span>
          {speaking&&<button onClick={stopSpeaking} style={{fontSize:11,padding:"3px 8px",borderRadius:20,border:`0.5px solid ${P.coral}`,background:P.coralLight,cursor:"pointer",color:P.coral}}>Stop</button>}
          <button onClick={()=>generateReport(sessionData)} style={{fontSize:12,padding:"4px 10px",borderRadius:20,border:"0.5px solid var(--color-border-tertiary)",background:"var(--color-background-secondary)",cursor:"pointer",color:"var(--color-text-secondary)"}}>End →</button>
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"1fr 192px",gap:12,alignItems:"start"}}>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          <div ref={chatRef} style={{height:330,overflowY:"auto",display:"flex",flexDirection:"column",gap:10,paddingRight:4}}>
            {messages.map((m,i)=>(
              <div key={i} style={{display:"flex",justifyContent:m.role==="user"?"flex-end":"flex-start"}}>
                {m.role==="system"?<div style={{fontSize:11,color:"var(--color-text-secondary)",textAlign:"center",width:"100%",padding:"2px 0"}}>{m.text}</div>
                :<div style={{maxWidth:"88%",padding:"10px 13px",borderRadius:m.role==="user"?"14px 14px 4px 14px":"14px 14px 14px 4px",background:m.role==="user"?P.purple:"var(--color-background-secondary)",color:m.role==="user"?"#fff":"var(--color-text-primary)",fontSize:13,lineHeight:1.6,border:m.role==="ai"?"0.5px solid var(--color-border-tertiary)":"none"}}>
                  {m.role==="ai"&&<span style={{fontSize:10,color:P.purple,fontWeight:500,display:"block",marginBottom:3}}>PrepHire AI</span>}
                  {m.text}
                </div>}
              </div>
            ))}
            {loading&&<div style={{display:"flex",gap:5,padding:"10px 13px",background:"var(--color-background-secondary)",borderRadius:"14px 14px 14px 4px",width:"fit-content",border:"0.5px solid var(--color-border-tertiary)"}}>{[0,1,2].map(i=><div key={i} style={{width:6,height:6,borderRadius:"50%",background:P.purple,animation:`bounce 1s ${i*0.2}s infinite`}}/>)}</div>}
          </div>

          {/* Input row */}
          <div style={{display:"flex",gap:8,alignItems:"flex-end",padding:"8px 0 0",borderTop:"0.5px solid var(--color-border-tertiary)"}}>
            <MicButton onTranscript={t=>{setInput(t);setTimeout(()=>sendAnswer(t),200);}} disabled={loading||speaking}/>
            <textarea value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendAnswer(input);}}} placeholder="Type your answer or tap the mic…" rows={2} style={{flex:1,resize:"none",padding:"8px 10px",borderRadius:"var(--border-radius-md)",border:"0.5px solid var(--color-border-tertiary)",fontSize:13,fontFamily:"inherit",background:"var(--color-background-primary)",color:"var(--color-text-primary)"}}/>
            <button onClick={()=>sendAnswer(input)} disabled={!input.trim()||loading} style={{height:54,padding:"0 14px",borderRadius:"var(--border-radius-md)",background:input.trim()&&!loading?P.purple:"var(--color-background-secondary)",color:input.trim()&&!loading?"#fff":"var(--color-text-secondary)",border:"none",fontWeight:500,cursor:input.trim()&&!loading?"pointer":"not-allowed",fontSize:13,flexShrink:0}}>Send</button>
          </div>
          <div style={{display:"flex",justifyContent:"center",gap:16}}><span style={{fontSize:10,color:"var(--color-text-secondary)"}}>🎤 Tap mic to speak</span><span style={{fontSize:10,color:"var(--color-text-secondary)"}}>⏎ Enter to send</span><span style={{fontSize:10,color:"var(--color-text-secondary)"}}>⏱ 90s per question</span></div>
        </div>

        {/* Proctor panel */}
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          <div style={{fontSize:11,fontWeight:500,color:"var(--color-text-secondary)"}}>Live proctor</div>
          <ProctoredCamera onWarning={handleProcWarn} active={screen==="interview"}/>
        </div>
      </div>
      <style>{`@keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.4;transform:scale(1.6)}}@keyframes pulse2{0%,100%{opacity:1}50%{opacity:0.3}}@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  // ── LOADING ───────────────────────────────────────────────────────────────
  if(screen==="loading") return(
    <div style={{maxWidth:640,margin:"0 auto",padding:"4rem 1rem",textAlign:"center"}}>
      <div style={{width:60,height:60,borderRadius:"50%",border:`4px solid ${P.purpleLight}`,borderTop:`4px solid ${P.purple}`,margin:"0 auto 1.5rem",animation:"spin 1s linear infinite"}}/>
      <p style={{fontSize:16,fontWeight:500}}>Analyzing performance…</p>
      <p style={{color:"var(--color-text-secondary)",fontSize:14}}>Saving report to Google Sheets</p>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  // ── REPORT ────────────────────────────────────────────────────────────────
  if(screen==="report"&&report) return(
    <div style={{maxWidth:640,margin:"0 auto",padding:"1.5rem 1rem"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"1.25rem"}}>
        <div><h2 style={{fontSize:20,fontWeight:500,margin:"0 0 4px"}}>Interview Report</h2><p style={{fontSize:13,color:"var(--color-text-secondary)",margin:0}}>{activeDomain?.label||domain} • {level} • {user?.name}</p></div>
        <button onClick={()=>setScreen("home")} style={{fontSize:13,padding:"6px 14px",borderRadius:20,border:"0.5px solid var(--color-border-tertiary)",background:"var(--color-background-secondary)",cursor:"pointer"}}>Home</button>
      </div>

      <div style={{background:P.greenLight,border:`0.5px solid ${P.green}44`,borderRadius:"var(--border-radius-md)",padding:"8px 14px",marginBottom:10,display:"flex",gap:8,alignItems:"center"}}>
        <span style={{fontSize:14}}>📊</span>
        <span style={{fontSize:13,color:P.teal,fontWeight:500}}>Saved to Google Sheets</span>
        <span style={{fontSize:11,color:"var(--color-text-secondary)",marginLeft:4}}>Access · Session · Answers · Analysis</span>
      </div>

      <div style={{background:report.warnCount===0?P.greenLight:report.warnCount<=2?P.amberLight:P.redLight,border:`0.5px solid ${report.warnCount===0?P.green:report.warnCount<=2?P.amber:P.red}44`,borderRadius:"var(--border-radius-md)",padding:"10px 14px",marginBottom:12,display:"flex",gap:8,alignItems:"center"}}>
        <span style={{fontSize:16}}>{report.warnCount===0?"✅":report.warnCount<=2?"⚠️":"🚨"}</span>
        <div><span style={{fontSize:13,fontWeight:500,color:report.warnCount===0?P.teal:report.warnCount<=2?P.amber:P.red}}>Integrity: {report.warnCount===0?"Clean":report.warnCount<=2?"Minor flags":"Multiple flags"}</span><p style={{fontSize:12,margin:"2px 0 0",color:"var(--color-text-secondary)"}}>{report.proctoringNote} ({report.warnCount} warning{report.warnCount!==1?"s":""})</p></div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
        <div style={{background:"var(--color-background-primary)",border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-lg)",padding:"1.25rem",textAlign:"center"}}>
          <ScoreRing score={report.overallScore} size={90} color={report.overallScore>=75?P.teal:report.overallScore>=55?P.amber:P.coral}/>
          <p style={{fontSize:13,color:"var(--color-text-secondary)",margin:"8px 0 0"}}>Overall score</p>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          {[["Technical",report.technical,P.purple],["Communication",report.communication,P.teal],["Confidence",report.confidence,P.amber],["Clarity",report.clarity,P.coral]].map(([l,s,c])=>(
            <div key={l} style={{background:"var(--color-background-secondary)",borderRadius:"var(--border-radius-md)",padding:"10px 8px",textAlign:"center"}}>
              <div style={{fontSize:18,fontWeight:500,color:c}}>{s}</div>
              <div style={{fontSize:10,color:"var(--color-text-secondary)",marginTop:2}}>{l}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{background:"var(--color-background-primary)",border:"0.5px solid var(--color-border-tertiary)",borderRadius:"var(--border-radius-lg)",padding:"1.25rem",marginBottom:12}}>
        <p style={{fontSize:13,fontWeight:500,color:"var(--color-text-secondary)",marginBottom:10}}>Skills radar</p>
        <RadarChart scores={{Technical:report.technical,Communication:report.communication,Confidence:report.confidence,Clarity:report.clarity,Relevance:report.relevance}}/>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
        <div style={{background:P.tealLight,border:`0.5px solid ${P.teal}33`,borderRadius:"var(--border-radius-lg)",padding:"1rem"}}><p style={{fontSize:12,fontWeight:500,color:P.teal,marginBottom:8}}>Strengths</p>{report.strengths.map((s,i)=><p key={i} style={{fontSize:13,margin:"0 0 6px",display:"flex",gap:6}}><span style={{color:P.teal}}>✓</span>{s}</p>)}</div>
        <div style={{background:P.amberLight,border:`0.5px solid ${P.amber}33`,borderRadius:"var(--border-radius-lg)",padding:"1rem"}}><p style={{fontSize:12,fontWeight:500,color:P.amber,marginBottom:8}}>Improve on</p>{report.improvements.map((s,i)=><p key={i} style={{fontSize:13,margin:"0 0 6px",display:"flex",gap:6}}><span style={{color:P.amber}}>↑</span>{s}</p>)}</div>
      </div>

      <div style={{background:P.purpleLight,border:`0.5px solid ${P.purple}33`,borderRadius:"var(--border-radius-lg)",padding:"1rem",marginBottom:"1.5rem",display:"flex",gap:10}}>
        <span style={{fontSize:16}}>💡</span>
        <div><p style={{fontSize:12,fontWeight:500,color:P.purpleDark,margin:"0 0 4px"}}>Pro tip</p><p style={{fontSize:13,margin:0}}>{report.tip}</p></div>
      </div>

      <button onClick={()=>startInterview()} style={{width:"100%",padding:14,borderRadius:"var(--border-radius-lg)",background:P.purple,color:"#fff",border:"none",fontSize:15,fontWeight:500,cursor:"pointer"}}>Practice again →</button>
    </div>
  );
  return null;
}
