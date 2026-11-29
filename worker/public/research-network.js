// Deterministic membership tree, not a dependency graph. Local layout only.
export function networkLayout(groups){
 const nodes=[],edges=[];let y=24;
 for(const [index,g] of groups.entries()){
  const top=y;
  for(const [i,item] of g.items.entries()){
   const x=430+(i%3)*240, rowY=top+Math.floor(i/3)*86;
   nodes.push({kind:'milestone',id:item.id,x,y:rowY,width:216,height:64});
   edges.push({x1:388,y1:top+32,x2:x,y2:rowY+32});
  }
  nodes.push({kind:'track',index,x:192,y:top,width:196,height:64});
  edges.push({x1:160,y1:56,x2:192,y2:top+32});
  y+=Math.max(1,Math.ceil(g.items.length/3))*86+34;
 }
 nodes.push({kind:'root',x:16,y:24,width:144,height:64});
 return {width:1140,height:Math.max(112,y),nodes,edges};
}
export function clampNetworkZoom(value){return Number.isFinite(value)?Math.min(1.75,Math.max(.5,value)):1;}
export function mountResearchNetwork({host,groups,repository,makeNode,el,button}){
 const layout=networkLayout(groups), controls=el('div',undefined,'rp-network-controls');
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
 controls.append(minus,indicator,plus,reset);
 host.append(controls,el('p','Scroll or swipe to pan. Use zoom controls to change scale.','muted small'),viewport);
 setZoom(1);
}
