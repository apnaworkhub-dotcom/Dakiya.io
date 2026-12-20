import fs from 'node:fs';
const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
const blob='const page='+JSON.stringify(read('index.html'))+';\nconst workspace='+JSON.stringify(read('dashboard.html'))+';\n'+read('localize.mjs').split('export {getRates,regionalPage};')[0]+read('platform.mjs').replaceAll(/^export /gm,'')+read('preview.mjs');
fs.writeFileSync(new URL('worker.mjs',import.meta.url),blob);
