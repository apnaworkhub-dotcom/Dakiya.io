import {isIP} from 'node:net';
import ipaddr from 'ipaddr.js';

function ip(s){
 if(typeof s!=='string'||s.includes('%')||!isIP(s))throw Error('Expected an IPv4 or IPv6 address');
 return ipaddr.process(s)
}
function rule(value){
 if(typeof value!=='string')throw Error('Invalid source IP policy');
 const [raw,bits,...extra]=value.split('/');
 const addr=ip(raw),width=addr.kind()==='ipv4'?32:128;
 if(extra.length||bits!==undefined&&(!/^[1-9][0-9]{0,2}$/.test(bits)||Number(bits)>width||raw.includes(':')&&width===32))throw Error('Invalid source IP prefix');
 return [addr,bits===undefined?width:Number(bits)];
}
export function sourcePolicy(settings={}){
 const owners=new Map();
 for(const [owner,c] of Object.entries(settings)){
  if(!Object.hasOwn(c,'allowedSources'))continue;
  const policy=c.allowedSources;
  if(!policy||typeof policy!=='object'||Array.isArray(policy)||!Object.keys(policy).length)throw Error('Invalid allowedSources');
  const rules=new Map();
  for(const [channel,values] of Object.entries(policy)){
   if(!['api','dashboard','smtp'].includes(channel)||!Array.isArray(values))throw Error('Invalid allowedSources channel');
   rules.set(channel,values.map(rule));
  }
  owners.set(owner,rules);
 }
 return (owner,channel,address)=>{
  let source;
  try{source=ip(address)}catch{return false}
  const rules=owners.get(owner)?.get(channel);
  return !rules||rules.some(([network,bits])=>network.kind()===source.kind()&&source.match(network,bits));
 };
}
export function httpPeer(req,behindProxy){
 try{
  const peer=ip(req.socket.remoteAddress);
  if(!behindProxy)return peer.toString();
  if(peer.range()!=='loopback')return null;
  // The local proxy must overwrite XFF with one address. Reject chains and missing headers.
  const client=ip(req.get('x-forwarded-for'));
  return client.toString();
 }catch{return null}
}
export function smtpWindows(){
 const counts=new Map();
 let end=0;
 return (raw,op,now=Date.now())=>{
  if(now>=end){counts.clear();end=now+60000}
  let addr;try{addr=ip(raw)}catch{return false}
  const network=addr.kind()==='ipv6'?addr.parts.slice(0,4).join(':'):addr.toString();
  const k=op+'|'+network;
  if(counts.size>=20000&&!counts.has(k))return false;
  const n=(counts.get(k)||0)+1;counts.set(k,n);
  return n<=(op==='auth'?30:100)
 };
}
