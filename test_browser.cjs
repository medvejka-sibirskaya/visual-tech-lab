"use strict";
// Launches a fresh isolated headless Chrome for THIS local app's regression test.
// Does not attach to any personal browser profile.
const fs=require("node:fs");
const path=require("node:path");
const cp=require("node:child_process");
const assert=require("node:assert/strict");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ROOT=__dirname, OUT=path.join(ROOT,".test-output");
const PORT=8787, app="http://127.0.0.1:"+PORT+"/";
const chromeCandidates=[
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
];
async function until(fn,delay=150,tries=80){
  let err;
  for(let i=0;i<tries;i++){try{const result=await fn();if(result)return result;}catch(e){err=e;}await sleep(delay);}
  throw err||Error("Timed out");
}
function cdp(address){
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(address), pending=new Map(), listeners=[], errors=[];
    let id=0;
    ws.addEventListener("error",reject,{once:true});
    ws.addEventListener("message",ev=>{
      const msg=JSON.parse(String(ev.data));
      if(msg.id&&pending.has(msg.id)){
        const {res,rej}=pending.get(msg.id);pending.delete(msg.id);
        if(msg.error)rej(Error(msg.error.message));else res(msg.result);
      }else if(msg.method){for(const listener of listeners)listener(msg);}
    });
    ws.addEventListener("open",()=>{
      resolve({
        send(method,params={}){
          const n=++id;
          return new Promise((res,rej)=>{
            pending.set(n,{res,rej});ws.send(JSON.stringify({id:n,method,params}));
            setTimeout(()=>{if(pending.delete(n))rej(Error("CDP timeout: "+method));},15000).unref();
          });
        },
        on(fn){listeners.push(fn);},
        close(){ws.close();}
      });
    },{once:true});
  });
}
async function main(){
  const exe=chromeCandidates.find(p=>fs.existsSync(p));
  assert(exe,"Chrome or Edge not present");
  fs.mkdirSync(OUT,{recursive:true});
  const profile=fs.mkdtempSync(path.join(OUT,"test-profile-"));
  let python,chromium,page,browser;
  try{
    python=cp.spawn("python",["-B","server.py","--port",String(PORT)],{cwd:ROOT,windowsHide:true,stdio:"ignore"});
    await until(async()=>{if(python.exitCode!==null)throw Error("Server failed to start");const r=await fetch(app+"health",{signal:AbortSignal.timeout(600)});return r.ok&&(await r.json()).app==="visual-tech-lab-v1";});
    chromium=cp.spawn(exe,["--headless=new","--disable-gpu","--disable-background-networking","--disable-component-update",
      "--disable-sync","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+profile,
      "--window-size=1365,900","about:blank"],{windowsHide:true,stdio:"ignore"});
    const port=await until(()=>{const f=path.join(profile,"DevToolsActivePort");if(!fs.existsSync(f))return null;return fs.readFileSync(f,"utf8").split(/\r?\n/)[0];});
    const addr="http://127.0.0.1:"+port;
    const version=await (await fetch(addr+"/json/version")).json();
    browser=await cdp(version.webSocketDebuggerUrl);
    const targets=await (await fetch(addr+"/json/list")).json();
    const target=targets.find(t=>t.type==="page");
    assert(target);
    page=await cdp(target.webSocketDebuggerUrl);
    const errors=[];
    page.on(msg=>{if(msg.method==="Runtime.exceptionThrown")errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);});
    await page.send("Runtime.enable");await page.send("Page.enable");
    await page.send("Emulation.setDeviceMetricsOverride",{width:1365,height:900,deviceScaleFactor:1,mobile:false});
    async function evaluate(expression){
      const r=await page.send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
      return r.result.value;
    }
    await page.send("Page.navigate",{url:app});
    await until(()=>evaluate("document.querySelectorAll('.course-tab').length===6 && !document.getElementById('workspace').hidden"));
    const baseline=await evaluate("({title:document.querySelector('h1').innerText,modules:document.querySelectorAll('.course-tab').length})");
    assert.equal(baseline.modules,6);
    // Verify every lesson through actual visible navigation and step controls.
    const all={lessons:0,steps:0,variants:0,nodes:0,opens:0,bad:[]};
    for(let i=0;i<6;i++){
      const section=await evaluate(`(()=>{
        let lessons=0,steps=0,variants=0,nodes=0,opens=0; const bad=[];
        document.querySelectorAll('.course-tab')[${i}].click();
        const count=document.querySelectorAll('.lesson-button').length;
        for(let j=0;j<count;j++){
          document.querySelectorAll('.lesson-button')[j].click(); lessons++;
          const title=document.querySelector('h1').textContent;
          if(!document.querySelector('.glossary-term'))bad.push(title+' / no glossary');
          const check=()=>{
            const expected=currentLesson.beginner, raw=stepsForTest()[stepIndex];
            const rendered=[...document.querySelectorAll('#diagram .node-group')];
            const tag=title+' / '+scenarioIndex+'/'+stepIndex;
            if(rendered.length<2 || rendered.length!==raw.nodes.length)bad.push(tag+' / nodes');
            if(!document.getElementById('step-text').innerText)bad.push(tag+' / no step text');
            if(document.getElementById('beginner-step').hidden ||
               document.getElementById('beginner-step-text').textContent!==expected.steps[scenarioIndex][stepIndex])bad.push(tag+' / simple step');
            nodes+=rendered.length;
            rendered.forEach((g,k)=>{
              const n=raw.nodes[k], over=expected.nodeOverrides?.[scenarioIndex]?.[stepIndex]?.[n.id];
              const hint=over||expected.nodes[n.id];
              if(!g.classList.contains('has-beginner-hint')||!hint)bad.push(tag+' / missing hint '+n.id);
              if(k===0||over){
                g.dispatchEvent(new PointerEvent('pointerenter'));
                opens++;
                if(document.getElementById('beginner-tooltip').hidden||
                   document.getElementById('beginner-tooltip-body').textContent!==hint.body||
                   document.getElementById('beginner-tooltip-title').textContent!==n.label)bad.push(tag+' / wrong hint '+n.id);
                document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
              }
            });
            steps++;
          };
          const stepsForTest=()=>scenarioIndex===0?currentLesson.steps:currentLesson.scenarios[scenarioIndex-1].steps;
          check();
          while(!document.getElementById('next').disabled){document.getElementById('next').click();check();}
          const select=document.getElementById('scenario');
          for(let k=1;k<select.options.length;k++){
            select.value=String(k);select.dispatchEvent(new Event('change'));variants++;check();
            while(!document.getElementById('next').disabled){document.getElementById('next').click();check();}
          }
        }
        return {lessons,steps,variants,nodes,opens,bad};
      })()`);
      for(const key of ['lessons','steps','variants','nodes','opens'])all[key]+=section[key];
      all.bad.push(...section.bad);
    }
    assert.equal(all.lessons,63);assert.equal(all.steps,322);assert.equal(all.variants,35);assert.equal(all.bad.length,0,JSON.stringify(all.bad));
    // Real pointer, focus, viewport, dismissal, pause and cross-lesson navigation.
    await evaluate("document.querySelectorAll('.course-tab')[0].click();document.querySelectorAll('.lesson-button')[0].click()");
    assert.equal(await evaluate("document.getElementById('speed').value"),"8000");
    assert.deepEqual(await evaluate("[...document.getElementById('speed').options].map(x=>x.value)"),["12000","8000","4500"]);
    assert(await evaluate("document.querySelectorAll('#diagram .node-group.has-beginner-hint').length===5 && !document.getElementById('beginner-step').hidden"));
    const point=await evaluate("(()=>{const r=document.querySelector('#diagram .node-group').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
    await page.send("Input.dispatchMouseEvent",{type:"mouseMoved",...point});
    assert(await evaluate("!document.getElementById('beginner-tooltip').hidden && document.getElementById('beginner-tooltip-title').textContent==='Браузер'"));
    assert(await evaluate("(()=>{let r=document.getElementById('beginner-tooltip').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight})()"));
    const hintShot=await page.send("Page.captureScreenshot",{format:"png"});fs.writeFileSync(path.join(OUT,"beginner-hint.png"),Buffer.from(hintShot.data,"base64"));
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
    assert(await evaluate("document.getElementById('beginner-tooltip').hidden"));
    await evaluate("document.getElementById('next').click();document.querySelector('#step-text .glossary-term').focus()");
    assert(await evaluate("!document.getElementById('beginner-tooltip').hidden && !!document.querySelector('#step-text .glossary-term[aria-describedby]')"));
    await evaluate("document.getElementById('play').focus();document.getElementById('play').click();document.querySelector('#diagram .node-group').dispatchEvent(new PointerEvent('pointermove'))");
    assert(await evaluate("document.getElementById('play').innerText.includes('Пуск')"));
    const pilotCoverage=await evaluate("(()=>{let n=0,steps=0;const check=()=>{steps++;n+=document.querySelectorAll('#diagram .node-group.has-beginner-hint').length;if(document.getElementById('beginner-step').hidden)throw Error('missing simple step');};document.getElementById('reset').click();check();while(!document.getElementById('next').disabled){document.getElementById('next').click();check();}document.getElementById('scenario').value='1';document.getElementById('scenario').dispatchEvent(new Event('change'));check();while(!document.getElementById('next').disabled){document.getElementById('next').click();check();}return {n,steps};})()");
    assert.deepEqual(pilotCoverage,{n:35,steps:7});
    await evaluate("document.querySelectorAll('.lesson-button')[1].click()");
    assert(await evaluate("!document.getElementById('beginner-step').hidden && document.getElementById('beginner-tooltip').hidden && !!document.querySelector('.glossary-term')"));
    // A real focus interaction and screenshot in each additional discipline.
    for(let i=1;i<6;i++){
      await evaluate(`document.querySelectorAll('.course-tab')[${i}].click();document.querySelectorAll('.lesson-button')[0].click();document.querySelector('#diagram .node-group').focus()`);
      assert(await evaluate("!document.getElementById('beginner-tooltip').hidden"));
      const sample=await page.send("Page.captureScreenshot",{format:"png"});
      fs.writeFileSync(path.join(OUT,"beginner-section-"+i+".png"),Buffer.from(sample.data,"base64"));
    }
    // Architecture screen screenshot.
    await evaluate("document.querySelectorAll('.course-tab')[0].click();document.querySelectorAll('.lesson-button')[0].click();document.getElementById('next').click()");
    const shot=await page.send("Page.captureScreenshot",{format:"png"});
    fs.writeFileSync(path.join(OUT,"desktop.png"),Buffer.from(shot.data,"base64"));
    // Quiz wrong and correct answers, actual persistence across page reload.
    const check=await evaluate("(()=>{const buttons=[...document.querySelectorAll('.answer')];let correct=-1;for(let i=0;i<buttons.length;i++){buttons[i].click();if(buttons[i].classList.contains('correct')){correct=i;break;}}if(correct<0)return false;const wrong=(correct+1)%buttons.length;buttons[wrong].click();const bad=buttons[wrong].classList.contains('incorrect')&&document.getElementById('complete').disabled;buttons[correct].click();document.getElementById('complete').click();return bad&&document.getElementById('complete').innerText.includes('пройден');})()");
    assert(check,"quiz and progression");
    const beforeReload=await evaluate("performance.timeOrigin");
    await page.send("Page.reload");
    await until(()=>evaluate("performance.timeOrigin!=="+beforeReload+" && document.querySelectorAll('.course-tab').length===6 && !document.getElementById('workspace').hidden"));
    assert(await evaluate("document.getElementById('complete').innerText.includes('пройден')"));
    // Run authentic SQL using the first available practice lesson.
    await evaluate("(()=>{[...document.querySelectorAll('.course-tab')].find(x=>x.innerText.includes('SQL')).click();for(const b of document.querySelectorAll('.lesson-button')){b.click();if(!document.getElementById('sql-lab').hidden)break;}document.getElementById('query').value='SELECT COUNT(*) AS n FROM customers';document.getElementById('run-query').click();})()");
    await until(()=>evaluate("document.querySelector('#query-result table') !== null"));
    assert.equal(await evaluate("document.querySelector('#query-result tbody td').innerText"),"5");
    await evaluate("document.getElementById('query').value='DROP TABLE customers';document.getElementById('run-query').click()");
    await until(()=>evaluate("document.getElementById('query-status').classList.contains('query-error')"));
    await evaluate("document.getElementById('query-reset').click();document.getElementById('run-query').click()");
    await until(()=>evaluate("document.querySelector('#query-result table') !== null"));
    // Narrow layout with real browser viewport.
    await page.send("Emulation.setDeviceMetricsOverride",{width:420,height:850,deviceScaleFactor:1,mobile:false});
    await evaluate("document.querySelectorAll('.course-tab')[0].click();window.scrollTo(0,0)");
    await sleep(350);
    const responsive=await evaluate("({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})");
    assert(responsive.scroll<=responsive.w+2,JSON.stringify(responsive));
    await page.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
    await evaluate("document.querySelector('#diagram .node-group').scrollIntoView({block:'center'})");
    await sleep(350);
    const tap=await evaluate("(()=>{const r=document.querySelector('#diagram .node-group').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
    await page.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[tap]});
    await page.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert(await evaluate("!document.getElementById('beginner-tooltip').hidden"),"touch opens hint");
    const mobile=await page.send("Page.captureScreenshot",{format:"png"});
    fs.writeFileSync(path.join(OUT,"mobile.png"),Buffer.from(mobile.data,"base64"));
    assert.equal(errors.length,0,JSON.stringify(errors));
    console.log(JSON.stringify({status:"PASS",...all,responsive,sql:"11 backend examples separately checked; browser query + denied mutation + reset pass",errors,profile}));
    await browser.send("Browser.close").catch(()=>{});
  }finally{
    try{page?.close();browser?.close();}catch{}
    if(chromium&&chromium.exitCode===null)chromium.kill();
    if(python&&python.exitCode===null)python.kill();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
