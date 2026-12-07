import { SVC_COLORS } from '../config.js';
import { jsonForScript } from '../shared/security.js';
import { ICONS, SVC_ICONS, icon } from './icons.js';

// Shared by Active (signs on site) and History: toolbar + grid of order cards (rendered in the browser).
export function ordersBody(rows, kind) {
  return '<div class="toolbar">'
    + '<label class="search" for="fSearch" style="margin:0">' + icon('search')
    + '<input type="text" id="fSearch" placeholder="Search address or notes" autocomplete="off"></label>'
    + '<div class="pills" id="pills" role="group" aria-label="Filter by service"></div></div>'
    + '<div class="grid" id="cards"></div>'
    + cardScript(jsonForScript(rows), kind);
}

export function cardScript(dataVar, kind) {
  const js = `
const I=${jsonForScript(ICONS)};
const C=${jsonForScript(SVC_COLORS)};
const SI=${jsonForScript(SVC_ICONS)};
const KIND=${jsonForScript(kind || 'active')};
function ic(n){return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+(I[n]||"")+'</svg>';}
function E(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function hexA(h,a){var n=parseInt(h.slice(1),16);return "rgba("+(n>>16&255)+","+(n>>8&255)+","+(n&255)+","+a+")";}
function fmt(s){var m=String(s||"").match(/^([A-Za-z]{3,9})\\.?\\s+(\\d{1,2})(?:,?\\s*(\\d{4}))?/);if(!m)return s||"";return m[1].charAt(0).toUpperCase()+m[1].slice(1,3).toLowerCase()+" "+m[2]+(m[3]?", "+m[3]:"");}
window._data=${dataVar};
var svc="";
function colorOf(r){return C[(r.service||"").toLowerCase()]||{stripe:"#888780",label:"#5F5E5A"};}
function iconOf(r){return SI[(r.service||"").toLowerCase()]||"dots";}
function matches(r,q){return !q||(r.address||"").toLowerCase().indexOf(q)>-1||(r.additional||"").toLowerCase().indexOf(q)>-1;}
function pills(q){
  var base=window._data.filter(function(r){return matches(r,q);});
  var counts={},order=[];
  base.forEach(function(r){var k=r.service||"Other";if(!counts[k]){counts[k]=0;order.push(k);}counts[k]++;});
  order.sort(function(a,b){return counts[b]-counts[a];});
  var h='<button type="button" class="pill'+(svc===""?" on":"")+'" data-svc="">All <span class="n">'+base.length+'</span></button>';
  order.forEach(function(k){h+='<button type="button" class="pill'+(svc.toLowerCase()===k.toLowerCase()?" on":"")+'" data-svc="'+E(k)+'">'+E(k)+' <span class="n">'+counts[k]+'</span></button>';});
  document.getElementById("pills").innerHTML=window._data.length>1?h:"";
}
function badge(st){
  if(st==="queue")return '<span class="badge queue">'+ic("clock")+'In queue</span>';
  if(st==="onsite")return '<span class="badge onsite">'+ic("pin")+'On site</span>';
  return '<span class="badge completed">'+ic("check")+'Completed</span>';
}
function card(r){
  var c=colorOf(r);
  var done=r.completed_date?'<div class="done">'+ic("check")+'<span>Completed<b>'+E(fmt(r.completed_date))+'</b></span></div>':"";
  return '<article class="card">'
    +'<div class="hd"><div class="tile" style="background:'+hexA(c.stripe,.15)+';color:'+c.label+'">'+ic(iconOf(r))+'</div>'
    +'<div class="sv" style="color:'+c.label+'">'+E(r.service)+'</div>'+badge(r._status)+'</div>'
    +'<div class="ad">'+E(r.address)+'</div>'
    +'<div class="ppl"><div>'+ic("user")+'<span>'+E(r.agent)+'</span></div><div>'+ic("building")+'<span>'+E(r.office)+'</span></div></div>'
    +(r.additional?'<div class="note" title="Show all">'+E(r.additional)+'</div>':"")
    +(/^https?:[/][/][^ "<>]+[/]f[/][A-Za-z0-9_-]{32}$/.test(r.files||"")?'<a class="fl" href="'+E(r.files)+'" target="_blank" rel="noopener">'+ic("clip")+'Attached files</a>':"")
    +'<div class="dts"><div>'+ic("calendar")+'<span>Requested<b>'+E(fmt(r.date))+'</b></span></div>'+done+'</div>'
    +'</article>';
}
function empty(searching){
  if(searching)return '<div class="empty">'+ic("search")+'<h3>No orders match</h3><p>Try a different address or clear the filters.</p><button class="btn dark" type="button" id="clr">Clear filters</button></div>';
  if(KIND==="queue")return '<div class="empty">'+ic("clock")+'<h3>Nothing in the queue</h3><p>New requests wait here until they are installed.</p><a class="btn" href="/request">'+ic("plus")+'Service request</a></div>';
  if(KIND==="history")return '<div class="empty">'+ic("calendar")+'<h3>No completed orders yet</h3><p>Finished orders will appear here.</p></div>';
  return '<div class="empty">'+ic("sign")+'<h3>No signs on site</h3><p>Signs show up here once they are installed. New requests wait in In Queue.</p><a class="btn" href="/request">'+ic("plus")+'Service request</a></div>';
}
function render(){
  var q=document.getElementById("fSearch").value.toLowerCase().trim();
  pills(q);
  var rows=window._data.filter(function(r){return matches(r,q)&&(!svc||(r.service||"").toLowerCase()===svc.toLowerCase());});
  var el=document.getElementById("cards");
  el.innerHTML=rows.length?rows.map(card).join(""):empty(!!(q||svc));
}
document.getElementById("fSearch").addEventListener("input",render);
document.addEventListener("click",function(e){
  var p=e.target.closest&&e.target.closest(".pill");
  if(p){svc=p.getAttribute("data-svc")||"";render();return;}
  if(e.target.closest&&e.target.closest("#clr")){svc="";document.getElementById("fSearch").value="";render();return;}
  var n=e.target.closest&&e.target.closest(".note");
  if(n)n.classList.toggle("open");
});
render();
`;
  return '<script>' + js + '<\/script>';
}

// Map page (On Site): Leaflet is served by this Worker itself (/assets/leaflet.js),
// tiles come from OpenStreetMap, and addresses are located by /geo (cached in KV).
export function onSiteBody(rows, tok) {
  return '<div class="mapwrap">'
    + '<div class="mapcard"><div id="map" role="application" aria-label="Map of signs on site"></div>'
    + '<div class="mapmsg" id="mapmsg" role="status">' + icon('pin') + '<span>Loading map</span></div></div>'
    + '<aside class="maplist"><div class="mh"><b>Signs on site</b><div id="mapstat">' + rows.length + (rows.length === 1 ? ' sign' : ' signs') + '</div></div>'
    + '<div class="mlist" id="mlist"></div></aside></div>'
    + '<script src="/assets/leaflet.js?v=1.9.4"><\/script>'
    + mapScript(jsonForScript(rows), jsonForScript(tok));
}

export function mapScript(dataVar, tokVar) {
  const js = `
const I=${jsonForScript(ICONS)};
const C=${jsonForScript(SVC_COLORS)};
const SI=${jsonForScript(SVC_ICONS)};
function ic(n){return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+(I[n]||"")+'</svg>';}
function E(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function hexA(h,a){var n=parseInt(h.slice(1),16);return "rgba("+(n>>16&255)+","+(n>>8&255)+","+(n&255)+","+a+")";}
function fmt(s){var m=String(s||"").match(/^([A-Za-z]{3,9})\\.?\\s+(\\d{1,2})(?:,?\\s*(\\d{4}))?/);if(!m)return s||"";return m[1].charAt(0).toUpperCase()+m[1].slice(1,3).toLowerCase()+" "+m[2]+(m[3]?", "+m[3]:"");}
var DATA=${dataVar};var TOK=${tokVar};
var msg=document.getElementById("mapmsg"),stat=document.getElementById("mapstat"),list=document.getElementById("mlist");
function say(t,busy){if(!t){msg.hidden=true;return;}msg.hidden=false;msg.querySelector("span").textContent=t;}
function colorOf(r){return C[(r.service||"").toLowerCase()]||{stripe:"#888780",label:"#5F5E5A"};}
function iconOf(r){return SI[(r.service||"").toLowerCase()]||"dots";}
function norm(a){return String(a||"").toLowerCase().replace(/\\s+/g," ").trim();}
var items=[],byKey={};
DATA.forEach(function(r,i){var k=norm(r.address);var it={r:r,key:k,i:i,state:"wait",marker:null};items.push(it);(byKey[k]=byKey[k]||[]).push(it);});
function row(it){
  var c=colorOf(it.r);
  return '<button type="button" class="mi" data-i="'+it.i+'"><div class="tile" style="background:'+hexA(c.stripe,.15)+';color:'+c.label+'">'+ic(iconOf(it.r))+'</div>'
    +'<div class="tx"><div class="a">'+E(it.r.address)+'</div><div class="s">'+E(it.r.service)+(it.r.completed_date?', since '+E(fmt(it.r.completed_date)):'')+'</div>'+(it.state==="none"&&it.why?'<div class="s" style="color:#a1a1a6">'+E(it.why)+'</div>':'')+'</div>'
    +(it.state==="none"?'<span class="off">Not on map</span>':(it.state==="busy"?'<span class="off">Retry later</span>':''))+'</button>';
}
function paint(){list.innerHTML=items.length?items.map(row).join(""):'<div class="empty" style="box-shadow:none;padding:40px 16px">'+ic("sign")+'<h3>No signs on site</h3><p>Signs that are installed will appear here.</p></div>';}
paint();
if(typeof L==="undefined"){say("The map could not load. Your signs are listed on the right.");}
else if(!items.length){
  var m0=L.map("map",{zoomControl:true}).setView([49.8951,-97.1384],11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(m0);
  say("");
}else{
  var map=L.map("map",{zoomControl:true}).setView([49.8951,-97.1384],11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  var group=L.featureGroup().addTo(map);
  function place(it,lat,lng){
    var c=colorOf(it.r);
    var icon=L.divIcon({className:"pin",html:'<span style="--c:'+c.stripe+'"></span>',iconSize:[20,20],iconAnchor:[10,10],popupAnchor:[0,-10]});
    var mk=L.marker([lat,lng],{icon:icon,title:it.r.address}).addTo(group);
    mk.bindPopup('<div class="pp"><b>'+E(it.r.address)+'</b><span>'+E(it.r.service)+'</span>'+(it.r.completed_date?'<span>On site since '+E(fmt(it.r.completed_date))+'</span>':'')+'</span></div>');
    it.marker=mk;it.state="ok";
  }
  function summary(){
    var ok=0,none=0,wait=0;items.forEach(function(i){if(i.state==="ok")ok++;else if(i.state==="none"||i.state==="busy")none++;else wait++;});
    stat.textContent=ok+(ok===1?" sign":" signs")+" on the map"+(none?", "+none+" could not be placed":"")+(wait?", locating "+wait+"...":"");
    return {ok:ok,none:none,wait:wait};
  }
  list.addEventListener("click",function(e){
    var b=e.target.closest&&e.target.closest(".mi");if(!b)return;
    var it=items[+b.getAttribute("data-i")];
    if(it&&it.marker){map.flyTo(it.marker.getLatLng(),16,{duration:.6});it.marker.openPopup();}
  });
  var uniq=[];Object.keys(byKey).forEach(function(k){uniq.push(byKey[k][0].r.address);});
  var tries=0,fitted=false;
  function fit(){var b=group.getBounds();if(b.isValid())map.fitBounds(b,{padding:[48,48],maxZoom:16});}
  function step(){
    var batch=uniq.filter(function(a){var its=byKey[norm(a)];return its[0].state==="wait";}).slice(0,4);
    if(!batch.length){var s=summary();say("");paint();items.forEach(function(it){if(it.marker){}});fit();return;}
    say("Locating "+summary().wait+" of "+items.length+" signs");
    fetch("/geo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({addresses:batch,all:uniq,tok:TOK}),credentials:"same-origin"})
      .then(function(r){if(!r.ok)throw new Error("geo "+r.status);return r.json();})
      .then(function(res){
        var retry=0;
        res.forEach(function(g){
          var its=byKey[norm(g.address)]||[];
          if(g.status==="ok"){its.forEach(function(it){place(it,g.lat,g.lng);});}
          else if(g.status==="none"||g.status==="skip"){its.forEach(function(it){it.state="none";it.why=g.why||"";});}
          else{retry++;}
        });
        paint();summary();
        if(!fitted&&group.getLayers().length){fitted=true;fit();}
        if(retry){tries++;if(tries>12){uniq.forEach(function(a){byKey[norm(a)].forEach(function(it){if(it.state==="wait")it.state="busy";});});paint();summary();say("The map service is busy. Reload in a minute to finish.");return;}setTimeout(step,1500);}
        else{step();}
      })
      .catch(function(){tries++;if(tries>5){say("Some signs could not be located right now. Try again in a few minutes.");return;}setTimeout(step,2000);});
  }
  say("Locating signs");
  step();
}
`;
  return '<script>' + js + '<\/script>';
}
