'use strict';
(function(root){
const KEY='keepInvisible.sunrise.v1';
function validLocation(p){return p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<90&&Math.abs(p.lng)<=180}
function nextSunrise(after,location,solar=root.SunCalc){if(!validLocation(location)||!Number.isFinite(after))return null;for(let day=-1;day<370;day++){const t=solar.getTimes(new Date(after+day*86400000),location.lat,location.lng).sunrise;const n=t instanceof Date?t.getTime():NaN;if(Number.isFinite(n)&&n>after)return n;}return null}
class SunriseGate{
 constructor(storage,clock=()=>Date.now(),solar=root.SunCalc){this.storage=storage;this.clock=clock;this.solar=solar;this.available=true;this.record={version:1,location:null,lock:null};try{storage.setItem(KEY+'.probe','1');storage.removeItem(KEY+'.probe');this.reload()}catch{this.available=false}}
 reload(){try{const r=JSON.parse(this.storage.getItem(KEY)||'null');if(r&&r.version===1){this.record={version:1,location:validLocation(r.location)?r.location:null,lock:null};if(r.lock&&Number.isFinite(r.lock.diedAt)&&r.lock.state&&Number.isInteger(r.lock.state.scene)&&r.lock.state.scene>=0&&r.lock.state.scene<7&&Number.isFinite(r.lock.state.x)&&Number.isFinite(r.lock.state.time)){this.record.lock={...r.lock,unlockAt:Number.isFinite(r.lock.unlockAt)?r.lock.unlockAt:null};}}}catch{this.available=false}return this}
 save(){try{this.storage.setItem(KEY,JSON.stringify(this.record));return true}catch{this.available=false;return false}}
 setLocation(lat,lng){const p={lat:Math.round(lat*100)/100,lng:Math.round(lng*100)/100};if(!validLocation(p))throw Error('Location unavailable');this.record.location=p;const l=this.record.lock;if(l&&(!l.location||!l.unlockAt)){l.location=p;l.unlockAt=nextSunrise(l.diedAt,p,this.solar)}this.save();return p}
 lock(game){if(this.record.lock&&this.isLocked())return this.record.lock;const diedAt=this.clock(),location=this.record.location;this.record.lock={diedAt,location,unlockAt:location?nextSunrise(diedAt,location,this.solar):null,state:{scene:game.scene,x:game.x,time:game.time,puddles:game.puddles.slice(-90)}};this.save();return this.record.lock}
 isLocked(){if(!this.available)return true;const l=this.record.lock;return Boolean(l&&(!l.unlockAt||this.clock()<l.unlockAt))}
 canRestart(){return this.available&&!this.isLocked()}
 clear(){if(!this.canRestart())return false;this.record.lock=null;return this.save()}
 restore(game){const l=this.record.lock;if(!l)return false;if(!this.isLocked()){this.clear();return false}Object.assign(game,{scene:l.state.scene,x:l.state.x,time:l.state.time,melt:1,gone:true,goneTime:2.1,walking:false,speed:0,burst:0,puddles:Array.isArray(l.state.puddles)?l.state.puddles.slice(-90):[]});return true}
 remaining(){const l=this.record.lock;return l&&l.unlockAt?Math.max(0,l.unlockAt-this.clock()):null}
}
root.SunriseGate=SunriseGate;root.KeepInvisibleSunrise={nextSunrise,validLocation,key:KEY};
})(globalThis);
