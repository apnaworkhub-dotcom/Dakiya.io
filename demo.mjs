// Synthetic examples are inserted once, only by the local demo entry point.
export function sampleMail({db,tx}){
 tx(()=>{
  if(db.prepare("SELECT 1 FROM migrations WHERE name='local-samples'").get())return;
  db.prepare("INSERT INTO migrations VALUES('local-samples')").run();
  const insert=db.prepare('INSERT INTO inbox VALUES(?,?,?,?,?,?,?,?)');
  const now=Date.now();
  const samples=[
   ['maya','A quick question about delivery','Can you send the two notebooks together? Thanks for checking.','Orders'],
   ['alex','The new welcome email','The shorter subject line reads well on mobile. Can we use it for the launch?','Team'],
   ['rina','Revised colour palette','The print proof is ready. I saved a copy of the latest colour sheet for you.',''],
   ['dev','Your order is on the way','The courier has collected your parcel. It should arrive on Friday.','Orders'],
   ['leo','Friday’s planning notes','Let’s cover customer feedback first, then review the next release.','Team']];
  samples.forEach(([from,subject,body,label],n)=>{
   const k='sample-'+n;
   insert.run(k,'local-demo',from+'@example.org','hello@example.com',subject,body,now-[4,32,130,410,1740][n]*60000,'<'+k+'@example.org>');
   db.prepare("UPDATE folder_state SET label=?,unread=?,starred=? WHERE owner='local-demo' AND thread=?").run(label,+(n<2),+(n===1),'i-'+k);
  })
 });
}
