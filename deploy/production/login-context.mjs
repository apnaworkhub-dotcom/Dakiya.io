import maxmind from 'maxmind';
import geo from 'geoip-lite';
import {fileURLToPath} from 'node:url';
const db=await maxmind.open(fileURLToPath(new URL('./city.mmdb',import.meta.url)));
const countries=new Intl.DisplayNames(['en'],{type:'region'});
export function locationFor(ip){
  let main,extra;
  try{main=geo.lookup(ip)}catch{}
  try{extra=db.get(ip)}catch{}
  const code=main?.country||extra?.country?.iso_code;
  const match=code&&code===extra?.country?.iso_code;
  const town=main?.city?.trim()||(match&&extra?.city?.names?.en?.trim());
  let country;
  try{if(code)country=countries.of(code)}catch{}
  return [town,country].filter(Boolean).join(', ')||'Unavailable';
}
export function browserFor(headers){
  const ua=headers['user-agent']||'';
  const platform=String(headers['sec-ch-ua-platform']||'').replaceAll('"','');
  const browser=[[/Edg(A|iOS)?\//,'Edge'],[/SamsungBrowser/,'Samsung Internet'],[/OPR\/|Opera/,'Opera'],[/Firefox|FxiOS/,'Firefox'],[/Chrome|CriOS/,'Chrome'],[/Safari/,'Safari']].find(([re])=>re.test(ua))?.[1]||'Browser';
  const os=/Android/i.test(ua)||platform==='Android'?'Android':/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)?'iPad':platform==='iOS'?'iOS':/Windows/.test(ua)?'Windows':/CrOS/.test(ua)?'ChromeOS':/Macintosh/.test(ua)?'Mac':headers['sec-ch-ua-mobile']==='?1'?'mobile':'';
  return os?browser+' on '+os:browser;
}
