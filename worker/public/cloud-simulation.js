// Local, synthetic demonstration only. No transport, storage, credentials or authorization.
// Virtual time advances on user action; no background timers or actual retry jobs.
export const SIM_INTERVAL=30*60*1000;
export const SIM_MAX=8;
export function simulate(s,action){
 if(action==='start')return s&&['waiting','running'].includes(s.phase)?s:{phase:'waiting',attempts:0,elapsed:0,nextAt:0};
 if(!s)return null;
 if(action==='stop')return ['waiting','running'].includes(s.phase)?{...s,phase:'stopped',nextAt:null}:s;
 if(action!=='advance'||!['waiting','running'].includes(s.phase))return s;
 if(s.phase==='waiting')return {...s,phase:'running',elapsed:s.nextAt,attempts:s.attempts+1,nextAt:null};
 // Demonstrate repeated capacity failures, then synthetic success at attempt three.
 if(s.attempts===3)return {...s,phase:'succeeded'};
 if(s.attempts>=SIM_MAX||s.elapsed+SIM_INTERVAL>=24*60*60*1000)return {...s,phase:'exhausted'};
 return {...s,phase:'waiting',nextAt:s.elapsed+SIM_INTERVAL};
}
let reset=()=>{};
export function clearCloudSimulation(){reset();}
export function initCloudSimulation({repository,isActive}){
 const $=id=>document.getElementById(id);
 const start=$('cloud-sim-start'),stop=$('cloud-sim-stop'),advance=$('cloud-sim-advance'),output=$('cloud-sim-status');
 let run=null,scope=null;
 function render(){
  const active=Boolean(isActive()&&repository());
  const running=Boolean(run&&['waiting','running'].includes(run.phase));
  start.disabled=!active||Boolean(running);stop.disabled=!active||!running;advance.disabled=!active||!running;
  const labels={waiting:'Waiting for simulated attempt',running:'Synthetic Plan / Apply in progress',stopped:'Simulation stopped',succeeded:'Synthetic success — no server created',exhausted:'Simulation limit reached'};
  output.textContent=run?labels[run.phase]+' · Attempt '+run.attempts+'/'+SIM_MAX+' · Virtual elapsed '+run.elapsed/60000+' min'+(run.nextAt!==null?' · Next attempt in '+(run.nextAt-run.elapsed)/60000+' virtual min':''):'Simulation idle. No live jobs.';
 }
 reset=()=>{run=null;scope=null;render();};
 function handle(action){
  if(!isActive()||!repository()){reset();return;}
  if(scope!==repository()){run=null;scope=repository();}
  run=simulate(run,action);render();
 }
 start.onclick=()=>handle('start');stop.onclick=()=>handle('stop');advance.onclick=()=>handle('advance');
 render();
 return {refresh:render};
}
