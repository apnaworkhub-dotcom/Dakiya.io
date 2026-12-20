// Original vector illustrations. Regenerate locally with Node, Inkscape and ImageMagick.
// Deployment copies the PNGs, so the server needs no graphics tools.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
const dir=fileURLToPath(new URL('.',import.meta.url));
const tmp=mkdtempSync(tmpdir()+'/dk-art-');
const sparkle=(x,y,s,c)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 -9Q1 -1 9 0Q1 1 0 9Q-1 1 -9 0Q-1 -1 0 -9" fill="${c}"/>`;
const defs=`<defs>
<linearGradient id="violet" x2=".2" y2="1"><stop stop-color="#9389ff"/><stop offset="1" stop-color="#5142db"/></linearGradient>
<linearGradient id="edge" x2="1" y2="1"><stop stop-color="#beb5ff"/><stop offset="1" stop-color="#7566ed"/></linearGradient>
<linearGradient id="aqua" x2=".6" y2="1"><stop stop-color="#44e4c5"/><stop offset="1" stop-color="#008d86"/></linearGradient>
<linearGradient id="paper" x2=".1" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#e4e9ff"/></linearGradient>
<linearGradient id="gold" x2="0" y2="1"><stop stop-color="#ffdb81"/><stop offset="1" stop-color="#ffa643"/></linearGradient>
</defs>`;
const route=`<path d="M-12 88 C40 27 107 101 150 72 C190 46 140 30 141 55 C142 74 181 85 214 64 M289 74 C326 40 379 57 368 78 C355 102 326 61 383 44 S456 55 515 21" stroke="#8073db" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="4 6" fill="none" opacity=".76"/>`;
const check=`<circle r="17" cy="2" fill="#177973"/><circle r="17" fill="url(#aqua)" stroke="#fff" stroke-width="2.4"/><path d="M-7 0l5 5L8 -6" fill="none" stroke="white" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const icons={
 welcome:`<g transform="translate(246 63) rotate(-8)">
 <path d="M-59 -11L60 -34 8 39 -10 17 -26 30 -26 3Z" fill="#4633b9" transform="translate(0 4)"/>
 <path d="M-59 -11L60 -34 -26 3Z" fill="url(#paper)" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>
 <path d="M-26 3L60 -34 -26 29Z" fill="#4933bd"/><path d="M-26 29L-13 7 60 -34Z" fill="#35268d"/>
 <path d="M-12 8L60 -34 8 39Z" fill="url(#violet)" stroke="#5945df" stroke-width="1.5" stroke-linejoin="round"/>
 <path d="M-26 3L60 -34 -12 8 -26 29Z" fill="url(#edge)"/>
 <path d="M-12 8L60 -34" stroke="#eeeaff" stroke-width="2" stroke-linecap="round"/></g>
 <g stroke="#7764df" stroke-width="2.7" stroke-linecap="round"><path d="M204 86l-18 8M214 92l-14 7"/></g>`,
 notice:`<g transform="translate(248 65) rotate(-7)">
 <rect x="-44" y="-27" rx="9" width="88" height="62" fill="#4832b8"/>
 <rect x="-44" y="-31" rx="9" width="88" height="62" fill="url(#violet)"/>
 <path d="M-42 26L-4 -5Q0 -9 4 -5L42 26Q40 31 34 31H-34Q-39 31 -42 26" fill="url(#edge)"/>
 <path d="M-43 -20L-6 9Q0 14 6 9L43 -20Q42 -30 34 -30H-34Q-43 -30 -43 -20" fill="#4933ba"/>
 <path d="M-43 -24L-5 4Q0 8 5 4L43 -24Q42 -31 34 -31H-34Q-43 -31 -43 -24" fill="url(#paper)"/>
 <g transform="translate(39 20)">${check}</g></g>`,
 checkout:`<g transform="translate(246 62)">
 <g transform="translate(12 -7) rotate(12)"><rect x="-37" y="-30" width="79" height="54" rx="9" fill="#c4baff"/><rect x="-37" y="-34" width="79" height="54" rx="9" fill="url(#paper)"/><path d="M-24 -19H25M-24 -9H9" stroke="#a59aed" stroke-width="5" stroke-linecap="round"/></g>
 <g transform="translate(-9 10) rotate(-9)"><rect x="-40" y="-24" width="80" height="54" rx="9" fill="#39289d"/><rect x="-40" y="-27" width="80" height="54" rx="9" fill="url(#violet)"/><rect x="-29" y="-16" width="17" height="13" rx="3" fill="url(#gold)"/><path d="M-28 13h7m8 0h7m8 0h7" stroke="white" stroke-width="4" stroke-linecap="round"/></g>
 <g transform="translate(37 17)"><circle r="17" cy="2" fill="#03827b"/><circle r="17" fill="url(#aqua)" stroke="white" stroke-width="2"/><path d="M-7 0h14M1 -6L7 0 1 6" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g></g>`,
 offer:`<g transform="translate(250 64) rotate(-13)">
 <path id="ticket" d="M-46 -27H44Q50 -27 50 -21V-9A9 9 0 0 0 50 9V21Q50 27 44 27H-46Q-52 27 -52 21V9A9 9 0 0 0 -52 -9V-21Q-52 -27 -46 -27" fill="url(#violet)" stroke="#3e2ab0" stroke-width="2" transform="translate(0 4)"/>
 <use href="#ticket" transform="translate(0 -4)"/><path d="M23 -22V26" stroke="#d2caff" stroke-width="2" stroke-dasharray="4 4"/>
 <g fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"><circle r="5" cx="-23" cy="-7"/><circle r="5" cx="-3" cy="11"/><path d="M-24 15L-2 -11"/></g></g>${sparkle(294,23,1.35,'#ffa133')}`,
 security:`<g transform="translate(250 65) rotate(-5)">
 <path d="M-21 -4V-18a21 21 0 0 1 42 0V-4" fill="none" stroke="#5643ba" stroke-width="11"/>
 <path d="M-21 -4V-20a21 21 0 0 1 42 0V-4" fill="none" stroke="url(#edge)" stroke-width="8"/>
 <rect x="-35" y="-12" width="70" height="51" rx="12" fill="#4129ab"/><rect x="-35" y="-16" width="70" height="51" rx="12" fill="url(#violet)"/>
 <circle cy="6" r="7" fill="white"/><path d="M0 6V19" stroke="white" stroke-width="7" stroke-linecap="round"/><g transform="translate(35 20) scale(.86)">${check}</g></g>`
};
function sky(type){
 const [a,b,c]=({offer:['#f2e7ff','#ffe8cf','#ffa54e'],checkout:['#e5e5ff','#d3f7ff','#45cdbd'],security:['#e9e3ff','#dceaff','#7d74ef'],welcome:['#e9e2ff','#c7efff','#ffb65a'],notice:['#e3e2ff','#cef6ec','#33c3b1']})[type];
 return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="500" height="128">${defs}
 <defs><linearGradient id="sky" x2="1" y2=".55"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
 <rect width="500" height="128" fill="url(#sky)"/>
 <circle cx="418" cy="79" r="43" fill="${c}" opacity=".45"/><circle cx="418" cy="79" r="37" fill="${c}"/>
 <path d="M0 60Q42 32 71 84Q113 67 139 107Q200 82 236 128H0M275 128Q301 91 344 100Q360 69 397 85Q432 45 465 58Q476 41 500 42V128" fill="white" opacity=".53"/>
 ${route}
 <path d="M0 81Q29 72 47 94Q98 84 109 117Q149 105 178 128H0M323 128Q346 103 382 110Q408 77 442 92Q462 59 500 76V128" fill="#fff" opacity=".86"/>
 <ellipse cx="250" cy="111" rx="42" ry="4" opacity=".19" fill="#7866d5"/>
 ${sparkle(92,33,1.08,'#fff')}${sparkle(174,34,.8,'#6756d8')}${sparkle(326,29,1.05,'#fff')}${sparkle(318,90,.85,'#7664e7')}${sparkle(385,20,.48,'#7064d6')}${sparkle(111,91,.55,'#ffad3e')}
 <circle cx="114" cy="50" r="3.2" fill="#2fc5ae"/><circle cx="348" cy="36" r="2.9" fill="#8c76e3"/><circle cx="192" cy="22" r="3" fill="#ffb746"/>
 ${icons[type].replace('<use href=','<use xlink:href=')}</svg>`;
}
try {
 for(const type of Object.keys(icons)){
   writeFileSync(tmp+'/source.svg',sky(type));
   execFileSync('inkscape',[tmp+'/source.svg','--export-width=1000','--export-filename='+tmp+'/art.png']);
   execFileSync('convert',[tmp+'/art.png','-strip','+dither','-colors','240','PNG8:'+dir+type+'.png']);
 }
}finally{rmSync(tmp,{recursive:true,force:true})}
