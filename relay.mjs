import {isIP} from 'node:net';
import ipaddr from 'ipaddr.js';
import {createTransport} from 'nodemailer';

// Provisioned by the operator after owner approval. Never accept a destination from the submission.
export function customerRelay(conf,transport=createTransport){
 const r=conf.outboundRelay;
 if(!Object.hasOwn(conf,'outboundRelay'))return null;
 if(!r||!isIP(r.address)||r.address.includes('%')||ipaddr.parse(r.address).range()!=='unicast'||
   !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(r.hostname)||!(r.hostname===conf.domain||r.hostname.endsWith('.'+conf.domain))||
   typeof r.user!=='string'||!r.user||typeof r.password!=='string'||!r.password||r.ownershipVerified!==true)
  throw Error('Customer relay requires an approved public endpoint, account credentials and domain-bound TLS name');
 const client=transport({host:r.address,port:465,secure:true,auth:{user:r.user,pass:r.password},
  tls:{servername:r.hostname,rejectUnauthorized:true,minVersion:'TLSv1.2'},name:conf.domain,
  connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true,logger:false,debug:false});
 return {
  route:'smtp:'+r.address+':'+r.hostname+':'+r.user,
  async submit(m,content,headers){
   const messageId='<'+m.id+'@'+conf.domain+'>';
   const info=await client.sendMail({messageId,from:m.sender,to:m.recipient,envelope:{from:m.sender,to:[m.recipient]},
     subject:m.subject,[m.format]:content,headers,disableFileAccess:true,disableUrlAccess:true});
   if(info.accepted?.length!==1)throw Error('Relay did not confirm acceptance');
   return 'relay:'+m.id;
  }
 };
}
