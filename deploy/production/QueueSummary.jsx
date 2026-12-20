import {num} from '@/lib/api';

const states=[['waiting','Waiting'],['active','Sending'],['delayed','Delayed'],['failed','Failed']];
export default function QueueSummary({queue}){
  const known=states.every(([k])=>Number.isInteger(queue?.[k])&&queue[k]>=0);
  if(!known)return <section className="dk-queue"><h2>Sending queue</h2><p role="status">Queue counts are currently unavailable.</p></section>;
  const total=states.reduce((n,[key])=>n+queue[key],0);
  return <section className="dk-queue">
    <div className="dk-axis"><h2>Sending queue</h2><span className="muted small">At page load</span></div>
    <div className="dk-track" aria-hidden="true">{states.map(([key])=><i key={key} style={{width:(total?100*queue[key]/total:0)+'%'}}/>)}</div>
    <div className="dk-counts">{states.map(([key,title])=><div key={key}><i aria-hidden="true"/><span>{title}</span><b>{num(queue[key])}</b></div>)}</div>
  </section>;
}
