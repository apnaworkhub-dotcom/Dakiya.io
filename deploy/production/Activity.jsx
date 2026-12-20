'use client';
import {useEffect,useState} from 'react';
import {api,num} from '@/lib/api';

const columns=['total','sent','delivered','opened','clicked','bounced','failed','complained'];
const metrics={total:'Emails',sent:'Sent',delivered:'Delivered',opened:'Opened',clicked:'Clicked',bounced:'Bounced',failed:'Failed',complained:'Complaints'};
function download(report){
  const csv=[['date_utc',...columns].join(','),...report.days.map(d=>[d.day,...columns.map(c=>Number(d[c]))].join(','))].join('\r\n');
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.href=url;a.download='dakiya-'+report.channel+'-'+report.range+'d-'+report.days.at(-1).day+'.csv';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function Plot({days,metric}){
  const [pos,setPos]=useState(null);
  const max=Math.max(1,...days.map(d=>d[metric]));
  const value=days[pos]||days.at(-1);
  const xy=days.map((d,i)=>[4+i*792/(days.length-1),137-(d[metric]/max*126)]);
  const points=xy.map(v=>v.join(',')).join(' ');
  const [x,y]=xy[pos]||xy.at(-1);
  function point(event){
    const box=event.currentTarget.getBoundingClientRect();
    const i=Math.round((event.clientX-box.left)/box.width*(days.length-1));
    setPos(Math.max(0,Math.min(days.length-1,i)));
  }
  return <>
    <div className="dk-axis"><strong>{metrics[metric]} per day</strong><span>{value.day} · {num(value[metric])}</span></div>
    <div className="dk-draw" onPointerMove={point} onPointerDown={point} onPointerLeave={()=>setPos(null)}>
      <svg viewBox="0 0 800 144" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
        <defs><linearGradient id="dk-fill" x2="0" y2="1"><stop stopColor="#7661ed" stopOpacity=".36"/><stop offset="1" stopColor="#7661ed" stopOpacity=".02"/></linearGradient></defs>
        {[11,53,95,137].map(v=><line key={v} x1="0" x2="800" y1={v} y2={v} stroke="#e4e6f3" strokeDasharray="4 4"/>)}
        <polygon points={'4,138 '+points+' 796,138'} fill="url(#dk-fill)"/>
        <polyline points={points} strokeLinejoin="round" stroke="#5841d9" strokeWidth="3" vectorEffect="non-scaling-stroke" fill="none"/>
        <line x1={x} x2={x} y1={y} y2="138" stroke="#7960e3" strokeDasharray="3 2"/>
      </svg>
      <i style={{top:y*100/144+'%',left:x/8+'%'}}/>
    </div>
    <div className="dk-axis small muted"><span>{days[0].day}</span><span>Today · UTC</span></div>
    <details><summary>Daily breakdown</summary><div className="dk-table"><table><thead><tr><th>Date (UTC)</th>{columns.map(c=><th key={c}>{metrics[c]}</th>)}</tr></thead>
    <tbody>{[...days].reverse().map(d=><tr key={d.day}><td>{d.day}</td>{columns.map(c=><td key={c}>{num(d[c])}</td>)}</tr>)}</tbody></table></div></details>
  </>;
}
export default function Activity(){
  const [range,period]=useState(30),[channel,source]=useState('all'),[metric,select]=useState('total');
  const [report,set]=useState(null),[retry,reload]=useState(0),[error,fail]=useState(false);
  useEffect(()=>{
    let active=true;
    set(null);fail(false);
    api('/workspace/activity?days='+range+'&channel='+channel)
      .then(r=>{if(active){if(r.days?.length!==range)throw Error('Incomplete report');set(r)}})
      .catch(()=>{if(active)fail(true)});
    return ()=>{active=false};
  },[range,channel,retry]);
  const ready=report?.range===range&&report?.channel===channel;
  const totals=ready?Object.fromEntries(columns.map(c=>[c,report.days.reduce((n,d)=>n+Number(d[c]),0)])):{};
  return <section className="dk-activity" aria-label="Email activity">
    <div className="dk-tools"><h2>Email activity</h2>
      <select aria-label="Sending channel" value={channel} onChange={e=>source(e.target.value)}>
        <option value="all">All emails</option><option value="direct">Outside broadcasts</option><option value="broadcasts">Broadcasts</option>
      </select>
      <select aria-label="Report period" value={range} onChange={e=>period(Number(e.target.value))}>
        {[7,30,90].map(d=><option key={d} value={d}>Last {d} days</option>)}
      </select>
      <button type="button" disabled={!ready} onClick={()=>download(report)}>Export CSV ↓</button>
    </div>
    {error?<p role="alert">Activity is unavailable. <button type="button" onClick={()=>reload(n=>n+1)}>Try again</button></p>:
    !ready?<p role="status">Loading activity…</p>:<>
      <div className="dk-metrics">{columns.map(c=><button type="button" key={c} aria-pressed={metric===c} onClick={()=>select(c)}>
        <span>{metrics[c]}</span><strong>{num(totals[c])}</strong>
        {c!=='total'&&totals.total>0?<small>{(100*totals[c]/totals.total).toFixed(1)}%</small>:null}
      </button>)}</div>
      <div className="dk-chart">
        {totals.total===0?<div className="dk-zero"><strong>No emails in this view</strong><p>Try a different period or channel, or <a href="/docs">send your first email</a>.</p></div>:
        <Plot days={report.days} key={range+channel+metric} metric={metric}/>}
        <p className="muted small">Rates use all emails in the selected period. Sent includes delivered and reported messages. Delivered counts confirmed delivery only.</p>
      </div>
    </>}
  </section>;
}
