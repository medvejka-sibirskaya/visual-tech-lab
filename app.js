"use strict";

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = String(value ?? ""); };
const el = (tag, cls, value) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value !== undefined) node.textContent = String(value);
  return node;
};
const SVG = "http://www.w3.org/2000/svg";
const sv = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};
const STATES = new Set(["normal","active","done","error","muted"]);
const STORAGE = "visual-tech-lab-progress-v1";
const NAV_STORAGE = "visual-tech-lab-nav-v1";
let modules = [], currentModule = null, currentLesson = null, stepIndex = 0, scenarioIndex = 0;
let timer = null, quizPassed = false, queryToken = 0, progress = new Set();
const historyLoad = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
  catch (_) { return fallback; }
};
function persist() {
  try {
    localStorage.setItem(STORAGE, JSON.stringify([...progress]));
    if (currentModule && currentLesson) localStorage.setItem(NAV_STORAGE,
      JSON.stringify({module: currentModule.id, lesson: currentLesson.id}));
  } catch (_) { text("status","Браузер блокирует сохранение прогресса; экспортируй его файлом."); }
}
function lessonKey(module, lesson) { return module.id + "/" + lesson.id; }
function progressCount(module) { return module.lessons.filter(l => progress.has(lessonKey(module,l))).length; }
function renderProgress() {
  const done = progressCount(currentModule), all = currentModule.lessons.length;
  const totalDone = modules.reduce((n,m)=> n + progressCount(m),0);
  const total = modules.reduce((n,m)=> n + m.lessons.length,0);
  text("course-progress", "Пройдено " + done + " из " + all);
  text("total-progress", "Всего " + totalDone + "/" + total);
  $("progress-fill").style.width = (all ? 100*done/all : 0) + "%";
  const complete = progress.has(lessonKey(currentModule,currentLesson));
  $("complete").disabled = complete || !quizPassed;
  text("complete",complete ? "✓ Урок пройден" : "Отметить урок пройденным");
}
function renderCourses() {
  $("courses").replaceChildren();
  modules.forEach((module, i) => {
    const b = el("button","course-tab" + (module === currentModule ? " selected":""));
    b.type = "button";
    b.append(el("span","",String(i+1).padStart(2,"0")),el("span","",module.title));
    if (module === currentModule) b.setAttribute("aria-current","page");
    b.addEventListener("click",()=> selectModule(module.id));
    $("courses").append(b);
  });
}
function renderLessonList() {
  const filter = $("search").value.trim().toLocaleLowerCase("ru");
  $("lesson-list").replaceChildren();
  currentModule.lessons.forEach((lesson,i) => {
    if (filter && !(lesson.title+" "+lesson.goal).toLocaleLowerCase("ru").includes(filter)) return;
    const li = el("li");
    const b = el("button","lesson-button" + (lesson===currentLesson?" selected":""));
    b.type = "button";
    b.append(el("span","n",String(i+1).padStart(2,"0")),el("span","",lesson.title),
      el("span","mark",progress.has(lessonKey(currentModule,lesson)) ? "✓":"·"));
    if (lesson===currentLesson) b.setAttribute("aria-current","page");
    b.addEventListener("click",()=>selectLesson(lesson.id));
    li.append(b); $("lesson-list").append(li);
  });
  if (!$("lesson-list").children.length) $("lesson-list").append(el("li","","Ничего не найдено"));
}
function selectModule(id, lessonId) {
  const module = modules.find(m=>m.id===id);
  if (!module) return;
  currentModule = module;
  $("search").value = "";
  text("course-title",module.title); text("course-desc",module.description);
  renderCourses(); selectLesson(lessonId || module.lessons[0].id);
}
// Beginner layer: the approved technical wording stays intact.
let hintAnchor=null, hintHideTimer=null;
function hideBeginnerHint(){
  if(hintHideTimer!==null){clearTimeout(hintHideTimer);hintHideTimer=null;}
  if(hintAnchor)hintAnchor.removeAttribute("aria-describedby");
  hintAnchor=null;
  $("beginner-tooltip").hidden=true;
}
function deferBeginnerHint(anchor=hintAnchor){
  if(!anchor || anchor!==hintAnchor)return;
  if(hintHideTimer!==null)clearTimeout(hintHideTimer);
  hintHideTimer=setTimeout(()=>{
    hintHideTimer=null;
    if(hintAnchor!==anchor)return;
    if(document.activeElement===anchor || anchor.matches(":hover") || $("beginner-tooltip").matches(":hover"))return;
    hideBeginnerHint();
  },300);
}
function showBeginnerHint(anchor,hint){
  if(!hint || !anchor.isConnected)return;
  if(timer!==null)stopPlay(); // keep the diagram still while reading
  if(hintHideTimer!==null){clearTimeout(hintHideTimer);hintHideTimer=null;}
  if(hintAnchor && hintAnchor!==anchor)hintAnchor.removeAttribute("aria-describedby");
  hintAnchor=anchor;
  const tip=$("beginner-tooltip");
  text("beginner-tooltip-title",hint.title);
  text("beginner-tooltip-body",hint.body);
  tip.hidden=false;
  anchor.setAttribute("aria-describedby","beginner-tooltip");
  positionBeginnerHint();
}
function positionBeginnerHint(){
  const anchor=hintAnchor, tip=$("beginner-tooltip");
  if(!anchor || !anchor.isConnected || tip.hidden)return;
  tip.style.left="0px";tip.style.top="0px";
  const r=anchor.getBoundingClientRect(), box=tip.getBoundingClientRect();
  const left=Math.max(10,Math.min(window.innerWidth-box.width-10,r.left+(r.width-box.width)/2));
  const above=r.top-box.height-12;
  const below=r.bottom+12;
  tip.style.left=left+"px";
  tip.style.top=Math.max(8,Math.min(window.innerHeight-box.height-8,above>=8?above:below))+"px";
}
function bindBeginnerHint(anchor,hint){
  if(!hint)return;
  anchor.classList.add("has-beginner-hint");
  anchor.addEventListener("pointerenter",()=>{
    // Keyboard focus can scroll the page under a stationary mouse.
    // Preserve the focused explanation until a real pointer move.
    if(hintAnchor && document.activeElement===hintAnchor && hintAnchor!==anchor)return;
    showBeginnerHint(anchor,hint);
  });
  anchor.addEventListener("pointermove",()=>{
    if(hintAnchor!==anchor)showBeginnerHint(anchor,hint);
  });
  anchor.addEventListener("pointerleave",()=>deferBeginnerHint(anchor));
  anchor.addEventListener("focus",()=>showBeginnerHint(anchor,hint));
  anchor.addEventListener("blur",()=>deferBeginnerHint(anchor));
  anchor.addEventListener("click",()=>showBeginnerHint(anchor,hint));
}
const escapeHintRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function glossaryHint(value){
  const needle=String(value??"").toLocaleLowerCase("ru");
  return (currentLesson?.beginner?.glossary||[]).find(h=>h.forms.some(f=>f.toLocaleLowerCase("ru")===needle));
}
function renderGlossary(id,value){
  const target=typeof id==="string"?$(id):id, content=String(value??"");
  const forms=(currentLesson?.beginner?.glossary||[]).flatMap(h=>h.forms).sort((a,b)=>b.length-a.length);
  if(!forms.length){target.textContent=content;return;}
  const re=new RegExp("(?<![\\p{L}\\p{N}])("+forms.map(escapeHintRegex).join("|")+")(?![\\p{L}\\p{N}])","giu");
  target.replaceChildren();
  let end=0;
  for(const match of content.matchAll(re)){
    target.append(document.createTextNode(content.slice(end,match.index)));
    const b=el("button","glossary-term",match[0]);b.type="button";
    bindBeginnerHint(b,glossaryHint(match[0]));
    target.append(b);end=match.index+match[0].length;
  }
  target.append(document.createTextNode(content.slice(end)));
}
function renderBeginnerStep(){
  const plain=currentLesson?.beginner?.steps?.[scenarioIndex]?.[stepIndex];
  $("beginner-step").hidden=!plain;
  text("beginner-step-text",plain);
}

function selectLesson(id) {
  const lesson = currentModule.lessons.find(l=>l.id===id) || currentModule.lessons[0];
  stopPlay(); hideBeginnerHint(); queryToken++;
  currentLesson = lesson; stepIndex=0; scenarioIndex=0; quizPassed=false;
  text("status","");
  text("section-number","РАЗДЕЛ " + String(modules.indexOf(currentModule)+1).padStart(2,"0"));
  text("lesson-number","УРОК " + String(currentModule.lessons.indexOf(lesson)+1).padStart(2,"0"));
  renderGlossary("lesson-title",lesson.title); renderGlossary("goal",lesson.goal); renderGlossary("explain",lesson.explain);
  $("beginner-legend").hidden=!lesson.beginner;
  const variants = Array.isArray(lesson.scenarios) ? lesson.scenarios : [];
  $("scenario").replaceChildren(new Option("Основной пример","0"),
       ...variants.map((v,i)=>new Option(v.label,String(i+1))));
  $("scenario-label").hidden = !variants.length;
  $("scenario").value = "0";
  $("workspace").hidden=false;
  $("practice").hidden=false;
  renderLessonList(); renderQuiz(); renderSources(); renderSql(); renderStep(); renderProgress(); persist();
  $("next-lesson").disabled = currentModule.lessons.indexOf(lesson)===currentModule.lessons.length-1 &&
    modules.indexOf(currentModule)===modules.length-1;
}
function steps() {
  if (scenarioIndex===0) return currentLesson.steps;
  return currentLesson.scenarios[scenarioIndex-1].steps;
}
function stopPlay() {
  if (timer!==null) clearInterval(timer);
  timer=null; text("play","▶ Пуск"); $("play").setAttribute("aria-label","Воспроизвести шаги");
}
function advance(amount) {
  const next = Math.max(0, Math.min(steps().length-1,stepIndex+amount));
  stepIndex=next; renderStep();
  if (stepIndex===steps().length-1) stopPlay();
}
function togglePlay() {
  if (timer!==null) { stopPlay(); return; }
  if (stepIndex===steps().length-1) { stepIndex=0; renderStep(); }
  text("play","Ⅱ Пауза"); $("play").setAttribute("aria-label","Пауза");
  timer=setInterval(()=>advance(1), Number($("speed").value));
}

function renderStep() {
  hideBeginnerHint();
  const all=steps(), step=all[stepIndex];
  text("step-name",step.title); renderGlossary("step-heading",step.title); renderGlossary("step-text",step.text);
  renderBeginnerStep();
  text("step-counter",(stepIndex+1)+" / "+all.length);
  $("prev").disabled=stepIndex===0; $("next").disabled=stepIndex===all.length-1;
  $("timeline").replaceChildren();
  all.forEach((s,i)=>{
    const b=el("button",i===stepIndex?"now":i<stepIndex?"past":"");
    b.type="button"; b.title=s.title; b.setAttribute("aria-label","Шаг "+(i+1)+": "+s.title);
    if(i===stepIndex)b.setAttribute("aria-current","step");
    b.addEventListener("click",()=>{stopPlay();stepIndex=i;renderStep();});
    $("timeline").append(b);
  });
  $("metrics").replaceChildren();
  (step.metrics||[]).forEach(m=>{
    const row=el("div"); row.append(el("dt","",m.label),el("dd","",m.value)); $("metrics").append(row);
  });
  $("code-box").hidden=!(typeof step.code==="string" && step.code.trim());
  text("code",step.code);
  text("node-note",currentLesson.beginner?"Наведи на узел или подпись стрелки: появится простое объяснение. Нажми на узел для технической детали.":"Нажми на узел схемы, чтобы узнать его роль.");
  renderGraph(step);
}

function splitText(value, width, maxLines) {
  const words = String(value??"").split(/\s+/).filter(Boolean);
  const lines=[]; let current="";
  for (let word of words) {
    // narrow long identifiers are clipped with an ellipsis, complete text remains in the node detail.
    if(word.length>width+5) word=word.slice(0,width+4)+"…";
    if(current && current.length + word.length + 1>width) {lines.push(current); current=word;}
    else current += (current?" ":"")+word;
  }
  if(current)lines.push(current);
  const cut = lines.slice(0,maxLines);
  if(lines.length>maxLines)cut[maxLines-1]+="…";
  return cut;
}
function svgText(parent, x, y, value, cls) {
  const t=sv("text",{x,y,class:cls}); t.textContent=value; parent.append(t); return t;
}
function renderGraph(step) {
  const svg=$("diagram"); svg.replaceChildren();
  const title=sv("title",{id:"diagram-title"});title.textContent=step.title;svg.append(title);
  const defs=sv("defs"), arr1=sv("marker",{id:"arrow",markerWidth:7,markerHeight:7,refX:6,refY:3.5,orient:"auto",markerUnits:"strokeWidth"});
  arr1.append(sv("path",{d:"M0 0 L7 3.5 L0 7 Z",fill:"#879c86"}));
  const arr2=sv("marker",{id:"arrow-active",markerWidth:5,markerHeight:5,refX:4.5,refY:2.5,orient:"auto",markerUnits:"strokeWidth"});
  arr2.append(sv("path",{d:"M0 0 L5 2.5 L0 5 Z",fill:"#b46b3c"}));defs.append(arr1,arr2);svg.append(defs);
  const input=Array.isArray(step.nodes)?step.nodes:[];
  const W=1000,H=550, nw=input.length>=7?122:142, nh=80;
  const nodeMap=new Map();
  input.forEach((n,i)=>{
    const x=Number(n.x),y=Number(n.y);
    const posX = Number.isFinite(x)?x:12+76*(i%4)/3;
    const posY = Number.isFinite(y)?y:25+50*Math.floor(i/4);
    nodeMap.set(n.id,{...n,X:Math.min(W-nw/2-6,Math.max(nw/2+6,posX*10)),
      Y:Math.min(H-nh/2-8,Math.max(nh/2+8,posY*5.5))});
  });
  (step.edges||[]).forEach(e=>{
    const a=nodeMap.get(e.from),b=nodeMap.get(e.to);
    if(!a||!b || a===b) return;
    const dx=b.X-a.X,dy=b.Y-a.Y;
    if(Math.abs(dx)+Math.abs(dy)<1) return;
    const factor=Math.min((nw/2+4)/Math.max(Math.abs(dx),0.01),(nh/2+4)/Math.max(Math.abs(dy),0.01));
    const ax=a.X+dx*factor,ay=a.Y+dy*factor,bx=b.X-dx*factor,by=b.Y-dy*factor;
    const active=e.active===true;
    const path=sv("path",{d:"M"+ax+" "+ay+" L"+bx+" "+by,
       class:active?"edge active":"edge","marker-end":"url(#"+(active?"arrow-active":"arrow")+")"});
    svg.append(path);
    if(e.label){
      const label=svgText(svg,(ax+bx)/2,(ay+by)/2-8,String(e.label).slice(0,35),active?"edge-label active":"edge-label");
      if(currentLesson?.beginner){
        const hint=glossaryHint(e.label)||{title:String(e.label),body:"На этом шаге связь между узлами «"+a.label+"» и «"+b.label+"» отмечена так: "+e.label+". Она помогает проследить показанное действие или отношение между элементами. Дополнительное объяснение текущего шага находится рядом со схемой."};
        label.setAttribute("tabindex","0");label.setAttribute("role","button");label.setAttribute("aria-label",hint.title);
        bindBeginnerHint(label,hint);
        bindBeginnerHint(path,hint);
        label.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();showBeginnerHint(label,hint);}});
      }
    }
  });
  nodeMap.forEach(n=>{
    const state=STATES.has(n.state)?n.state:"normal";
    const g=sv("g",{class:"node-group",role:"button",tabindex:0,
        "aria-label":[n.label,n.value,n.detail].filter(Boolean).join(". ")});
    const rect=sv("rect",{x:n.X-nw/2,y:n.Y-nh/2,width:nw,height:nh,rx:9,
      class:"node-box "+state});g.append(rect);
    const labels=splitText(n.label,16,2),values=splitText(n.value,19,2);
    const total=labels.length*17+values.length*14;
    let cursor=n.Y-total/2+14;
    labels.forEach(line=>{svgText(g,n.X,cursor,line,"node-label");cursor+=17;});
    values.forEach(line=>{svgText(g,n.X,cursor+1,line,"node-value");cursor+=14;});
    const beginner=currentLesson?.beginner;
      const plain=beginner?.nodeOverrides?.[scenarioIndex]?.[stepIndex]?.[n.id]||beginner?.nodes?.[n.id];
      const hint=plain?{title:n.label,body:plain.body}:null;
    if(hint)bindBeginnerHint(g,hint);
    else{const tooltip=sv("title");tooltip.textContent=[n.label,n.value,n.detail].filter(Boolean).join(" — ");g.append(tooltip);}
    const showNode=()=>text("node-note",[n.label,n.value,n.detail].filter(Boolean).join(" · "));
    g.addEventListener("click",showNode);
    g.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();showNode();}});
    svg.append(g);
  });
}

function renderQuiz() {
  const quiz=currentLesson.quiz;
  $("answers").replaceChildren(); $("feedback").replaceChildren();
  renderGlossary("question",quiz.prompt);
  quiz.options.forEach((answer,i)=>{
    const b=el("button","answer");
    b.type="button"; b.append(el("span","letter",String.fromCharCode(65+i)),el("span","",answer));
    b.addEventListener("click",()=>{
      $("answers").querySelectorAll(".answer").forEach(c=>c.classList.remove("correct","incorrect"));
      const ok=i===quiz.correct;
      b.classList.add(ok?"correct":"incorrect");
      const feedback=el("div","feedback"+(ok?"":" bad"));
      renderGlossary(feedback,(ok?"Верно. ":"Не совсем. ")+quiz.why);
      $("feedback").replaceChildren(feedback);
      quizPassed=ok;renderProgress();
    });
    $("answers").append(b);
  });
}
function renderSources() {
  $("sources").replaceChildren();
  for (const src of currentLesson.sources||[]) {
    const li=el("li");
    try {
      const url=new URL(src.url);
      if(url.protocol!=="https:")throw Error("unsupported");
      const a=el("a","",src.label||url.host);a.setAttribute("href",url.href);
      a.target="_blank";a.rel="noopener noreferrer";li.append(a);
    } catch(_) { li.textContent=String(src.label||"Источник"); }
    $("sources").append(li);
  }
  $("sources-box").hidden=false;
  $("sources-box").open=false;
}
function renderTable(target, columns, rows) {
  const container=$(target); container.replaceChildren();
  if(!columns.length){container.append(el("p","","Нет столбцов."));return;}
  const t=el("table"),thead=el("thead"),head=el("tr");
  columns.forEach(c=>head.append(el("th","",c)));thead.append(head);t.append(thead);
  const body=el("tbody");
  for(const row of rows){
    const tr=el("tr");
    row.forEach(v=>tr.append(el("td",v===null?"null":"",v===null?"NULL":v)));
    body.append(tr);
  }
  t.append(body);container.append(t);
  if(!rows.length)container.append(el("p","","Запрос не вернул строк."));
}
function renderDataset(name) {
  const data = currentModule.dataset[name]||[];
  const columns=Object.keys(data[0]||{});
  renderTable("dataset-table",columns,data.map(row=>columns.map(c=>row[c])));
  $("dataset-tabs").querySelectorAll("button").forEach(b=>b.classList.toggle("selected",b.dataset.table===name));
}
function renderSql() {
  $("sql-lab").hidden=!(currentModule.id==="sql" && typeof currentLesson.query==="string"&&currentLesson.query.trim());
  $("query-result").replaceChildren();text("query-status","");$("query-status").classList.remove("query-error");
  $("run-query").disabled=false;
  if($("sql-lab").hidden)return;
  $("query").value=currentLesson.query;
  $("dataset-tabs").replaceChildren();
  for(const name of Object.keys(currentModule.dataset||{})){
    const b=el("button","",name);b.type="button";b.dataset.table=name;
    b.addEventListener("click",()=>renderDataset(name));$("dataset-tabs").append(b);
  }
  const first=Object.keys(currentModule.dataset||{})[0];
  if(first)renderDataset(first);
}
async function runQuery() {
  const token=++queryToken;
  $("run-query").disabled=true;
  $("query-result").replaceChildren();text("query-status","Выполняется…");$("query-status").classList.remove("query-error");
  try{
    const response=await fetch("/api/query",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({query:$("query").value})});
    const result=await response.json();
    if(token!==queryToken)return;
    if(!response.ok)throw Error(result.error||"Ошибка выполнения");
    renderTable("query-result",result.columns,result.rows);
    let status=result.rows.length+" строк"+(result.truncated?" (показано до 200)":"")+" · "+result.ms+" мс на учебной базе";
    const expected=currentLesson.expected;
    if(expected&&Array.isArray(expected.rows)&&!result.truncated){
      const same=JSON.stringify(expected.rows)===JSON.stringify(result.rows);
      status+=same?" · результат совпал с учебным":" · отличается от учебного результата (сравни смысл и порядок строк)";
    }
    text("query-status",status);
  }catch(error){if(token===queryToken){text("query-status",error.message);$("query-status").classList.add("query-error");}}
  finally{if(token===queryToken)$("run-query").disabled=false;}
}

function goNextLesson(){
  const index=currentModule.lessons.indexOf(currentLesson);
  if(index+1<currentModule.lessons.length)selectLesson(currentModule.lessons[index+1].id);
  else if(modules.indexOf(currentModule)+1<modules.length)selectModule(modules[modules.indexOf(currentModule)+1].id);
  window.scrollTo({top:0,behavior:"instant"});
}
function saveProgress(){
  const blob=new Blob([JSON.stringify({version:1,completed:[...progress]},null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob), a=el("a");a.href=url;a.download="tech-lab-progress.json";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function loadProgress(e){
  const file=e.target.files[0];e.target.value="";
  if(!file)return;
  try{
    if(file.size>100000)throw Error("Слишком большой файл прогресса.");
    const data=JSON.parse(await file.text());
    if(data.version!==1||!Array.isArray(data.completed))throw Error("Неверный формат прогресса.");
    const known=new Set(modules.flatMap(m=>m.lessons.map(l=>lessonKey(m,l))));
    let added=0;
    for(const key of data.completed){if(typeof key==="string"&&known.has(key)&&!progress.has(key)){progress.add(key);added++;}}
    persist();renderProgress();renderLessonList();
    text("status","Добавлено отметок: "+added+".");
  }catch(error){text("status",error.message);}
}

async function init(){
  try{
    const response=await fetch("/api/modules");
    modules=await response.json();
    if(!Array.isArray(modules)||!modules.length)throw Error("Учебные материалы пока не загружены.");
    const known=new Set(modules.flatMap(m=>m.lessons.map(l=>lessonKey(m,l))));
    const saved=historyLoad(STORAGE,[]);
    progress=new Set(Array.isArray(saved)?saved.filter(k=>known.has(k)):[]);
    $("search").addEventListener("input",renderLessonList);
    $("mobile-lessons").addEventListener("click",()=>{
      const open=document.querySelector(".sidebar").classList.toggle("open");
      $("mobile-lessons").setAttribute("aria-expanded",String(open));
      text("mobile-lessons",open?"Программа уроков ▴":"Программа уроков ▾");
    });
    $("scenario").addEventListener("change",()=>{stopPlay();scenarioIndex=Number($("scenario").value);stepIndex=0;renderStep();});
    $("prev").addEventListener("click",()=>{stopPlay();advance(-1);});
    $("next").addEventListener("click",()=>{stopPlay();advance(1);});
    $("reset").addEventListener("click",()=>{stopPlay();stepIndex=0;renderStep();});
    $("play").addEventListener("click",togglePlay);
    $("speed").addEventListener("change",()=>{if(timer!==null){stopPlay();togglePlay();}});
    $("beginner-tooltip").addEventListener("pointerenter",()=>{if(hintHideTimer!==null){clearTimeout(hintHideTimer);hintHideTimer=null;}});
    $("beginner-tooltip").addEventListener("pointerleave",()=>deferBeginnerHint());
    document.addEventListener("pointerdown",e=>{if(!e.target.closest?.(".has-beginner-hint")&&!e.target.closest?.("#beginner-tooltip"))hideBeginnerHint();});
    window.addEventListener("scroll",()=>{
      if(hintAnchor && document.activeElement===hintAnchor)positionBeginnerHint();
      else hideBeginnerHint();
    },{passive:true});
    window.addEventListener("resize",hideBeginnerHint);
    document.addEventListener("keydown",e=>{if(e.key==="Escape")hideBeginnerHint();});
    $("complete").addEventListener("click",()=>{if(quizPassed){progress.add(lessonKey(currentModule,currentLesson));persist();renderLessonList();renderProgress();}});
    $("next-lesson").addEventListener("click",goNextLesson);
    $("run-query").addEventListener("click",runQuery);
    $("query-reset").addEventListener("click",()=>{$("query").value=currentLesson.query;queryToken++;$("run-query").disabled=false;$("query-result").replaceChildren();text("query-status","");});
    $("export").addEventListener("click",saveProgress);
    $("import").addEventListener("click",()=>$("import-file").click());
    $("import-file").addEventListener("change",loadProgress);
    document.addEventListener("keydown",e=>{
      if(!currentLesson || !(e.target instanceof Element) || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(e.target.tagName)||e.target.closest(".node-group,.has-beginner-hint"))return;
      if(e.key==="ArrowRight"){e.preventDefault();stopPlay();advance(1);}
      if(e.key==="ArrowLeft"){e.preventDefault();stopPlay();advance(-1);}
    });
    const nav=historyLoad(NAV_STORAGE,{});
    selectModule(modules.some(m=>m.id===nav.module)?nav.module:modules[0].id,nav.lesson);
  }catch(error){text("status",error.message);text("lesson-title","Не удалось загрузить учебник");text("course-title","Загрузка не удалась");}
}
init();
