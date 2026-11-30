// Deterministic membership layout with a separate explicit prerequisite overlay.
export function networkLayout(groups){
 const nodes=[],edges=[];let y=24;
 for(const [index,g] of groups.entries()){
  const top=y;
  const height=166+44*Math.max(0,...g.items.map(i=>Math.min(4,(i.progressEvidence?.length||0)+(i.livePulls?.length||0)+(Number.isSafeInteger(i.pr)?1:0))-1));
  const pitch=height+22;
  for(const [i,item] of g.items.entries()){
   const x=430+(i%3)*240, rowY=top+Math.floor(i/3)*pitch;
   nodes.push({kind:'milestone',id:item.id,x,y:rowY,width:216,height});
   edges.push({x1:388,y1:top+32,x2:x,y2:rowY+32});
  }
  nodes.push({kind:'track',index,x:192,y:top,width:196,height:64});
  edges.push({x1:160,y1:56,x2:192,y2:top+32});
  y+=Math.max(1,Math.ceil(g.items.length/3))*pitch+34;
 }
 nodes.push({kind:'root',x:16,y:24,width:144,height:64});
 return {width:1140,height:Math.max(112,y),nodes,edges};
}
// Count hidden endpoints instead of inventing edges or silently treating filters as independence.
export function networkDependencyEdges(groups,allGroups=groups){
 const visible=new Set(groups.flatMap(g=>g.items.map(i=>i.id)));
 const items=allGroups.flatMap(g=>g.items),byId=new Map(items.map(i=>[i.id,i]));
 const edges=[];let hidden=0;
 for(const item of items)for(const from of item.dependsOn||[]){
  if(!byId.has(from)||from===item.id)continue;
  const a=visible.has(from),b=visible.has(item.id);
  if(a&&b)edges.push({from,to:item.id,state:byId.get(from).state==='merged'?'merged':'pending'});
  else if(a||b)hidden++;
 }
 return {edges,hidden};
}
// Route along gaps below/above milestone rows and a dedicated right-hand gutter.
// The line terminates just above the target node; arrowhead is drawn explicitly.
export function dependencyRoute(from,to,lane=0){
 const sx=from.x+from.width/2,sy=from.y+from.height;
 const tx=to.x+to.width/2,ty=to.y;
 const gutter=1160+(lane%12)*8,below=sy+8,above=ty-8;
 return {d:'M'+sx+' '+sy+' V'+below+' H'+gutter+' V'+above+' H'+tx+' V'+ty,tx,ty};
}
export function clampNetworkZoom(value){return Number.isFinite(value)?Math.min(1.75,Math.max(.5,value)):1;}
export function mountResearchNetwork({host,groups,allGroups=groups,repository,makeNode,el,button}){
 const layout=networkLayout(groups), controls=el('div',undefined,'rp-network-controls');
 const dependency=networkDependencyEdges(groups,allGroups);
 if(dependency.edges.length)layout.width=1270;
 const viewport=el('div',undefined,'rp-network-viewport');
 viewport.tabIndex=0;viewport.setAttribute('role','region');viewport.setAttribute('aria-label','Scrollable research network');
 const surface=el('div',undefined,'rp-network-surface'),scene=el('div',undefined,'rp-network-scene');
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 '+layout.width+' '+layout.height);svg.setAttribute('aria-hidden','true');svg.classList.add('rp-network-edges');
 for(const e of layout.edges){
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  const mid=(e.x1+e.x2)/2;
  path.setAttribute('d','M'+e.x1+' '+e.y1+' H'+mid+' V'+e.y2+' H'+e.x2);
  svg.append(path);
 }
 const overlay=document.createElementNS('http://www.w3.org/2000/svg','g');
 overlay.setAttribute('class','rp-dependency-overlay');
 const positions=new Map(layout.nodes.filter(n=>n.kind==='milestone').map(n=>[n.id,n]));
 for(const [index,e] of dependency.edges.entries()){
  const r=dependencyRoute(positions.get(e.from),positions.get(e.to),index);
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d',r.d);path.setAttribute('class','rp-dependency-edge');
  path.setAttribute('data-state',e.state);path.setAttribute('data-from',e.from);path.setAttribute('data-to',e.to);
  const arrow=document.createElementNS('http://www.w3.org/2000/svg','polygon');
  arrow.setAttribute('points',(r.tx-4)+','+(r.ty-7)+' '+(r.tx+4)+','+(r.ty-7)+' '+r.tx+','+r.ty);
  arrow.setAttribute('class','rp-dependency-arrow');arrow.setAttribute('data-state',e.state);
  overlay.append(path,arrow);
 }
 svg.append(overlay);
 scene.append(svg);
 const items=new Map(groups.flatMap(g=>g.items.map(i=>[i.id,i])));
 for(const n of layout.nodes){
  const node=n.kind==='milestone'?makeNode(items.get(n.id)):el('div',n.kind==='root'?repository:groups[n.index].title,'rp-network-heading');
  node.classList.add('rp-network-position');
  Object.assign(node.style,{left:n.x+'px',top:n.y+'px',width:n.width+'px',height:n.height+'px'});
  scene.append(node);
 }
 surface.append(scene);viewport.append(surface);
 let zoom=1;
 const indicator=el('span','100%','muted small');
 indicator.setAttribute('role','status');
 function setZoom(value){
  const next=clampNetworkZoom(value);
  const x=viewport.scrollLeft/zoom,y=viewport.scrollTop/zoom;
  zoom=next;
  Object.assign(surface.style,{width:Math.ceil(layout.width*zoom)+'px',height:Math.ceil(layout.height*zoom)+'px'});
  Object.assign(scene.style,{width:layout.width+'px',height:layout.height+'px',transform:'scale('+zoom+')'});
  viewport.scrollLeft=x*zoom;viewport.scrollTop=y*zoom;
  indicator.textContent=Math.round(zoom*100)+'%';
  minus.disabled=zoom<=.5;plus.disabled=zoom>=1.75;
 }
 const minus=button('−',()=>setZoom(zoom-.25)),plus=button('+',()=>setZoom(zoom+.25));
 minus.setAttribute('aria-label','Zoom out');plus.setAttribute('aria-label','Zoom in');
 const reset=button('Reset view',()=>{setZoom(1);viewport.scrollLeft=0;viewport.scrollTop=0;});
 const toggle=button('Hide dependencies',()=>{
  const hiding=toggle.getAttribute('aria-pressed')==='true';
  toggle.setAttribute('aria-pressed',String(!hiding));
  overlay.setAttribute('display',hiding?'none':'inline');
  toggle.textContent=hiding?'Show dependencies':'Hide dependencies';
 });
 toggle.setAttribute('aria-pressed','true');toggle.disabled=!dependency.edges.length;
 controls.append(minus,indicator,plus,reset,toggle);
 const legend=el('div',undefined,'rp-network-legend');
 legend.append(el('span','Gray solid: track membership'),el('span','Cyan dashed arrow: declared prerequisite with verified merge'),el('span','Amber dashed arrow: declared prerequisite without verified merge'));
 const summary=el('p',dependency.edges.length+' visible dependency links; '+dependency.hidden+' additional links touch hidden milestones. Missing declarations do not imply independence.','muted small');
 summary.setAttribute('role','status');
 host.append(legend,summary);
 host.append(controls,el('p','Scroll or swipe to pan. Use zoom controls to change scale.','muted small'),viewport);
 setZoom(1);
}
