// Mounted after requireUser and requireVerified in the dashboard router only.
r.get('/workspace/activity', wrap(async (req,res)=>{
  const range=z.enum(['7','30','90']).parse(req.query.days ?? '30');
  const channel=z.enum(['all','broadcasts','direct']).parse(req.query.channel ?? 'all');
  // The session owns the report. No target user or account can be passed by the client.
  const days=await q(`WITH calendar AS (
      SELECT (now() AT TIME ZONE 'UTC')::date AS today
    ), period AS (
      SELECT today - ($2::int - 1) AS first_day, today FROM calendar
    ), activity AS (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*)::int AS total,
        count(*) FILTER (WHERE status IN ('sent','delivered','complained'))::int AS sent,
        count(*) FILTER (WHERE status = 'delivered')::int AS delivered,
        count(*) FILTER (WHERE opened_at IS NOT NULL)::int AS opened,
        count(*) FILTER (WHERE clicked_at IS NOT NULL)::int AS clicked,
        count(*) FILTER (WHERE status = 'bounced')::int AS bounced,
        count(*) FILTER (WHERE status = 'failed')::int AS failed,
        count(*) FILTER (WHERE status = 'complained')::int AS complained
      FROM emails CROSS JOIN period
      WHERE user_id=$1 AND created_at >= (first_day::timestamp AT TIME ZONE 'UTC')
        AND created_at <= now()
        AND ($3::text='all' OR ($3='broadcasts' AND broadcast_id IS NOT NULL)
                           OR ($3='direct' AND broadcast_id IS NULL))
      GROUP BY 1
    )
    SELECT to_char(first_day+i,'YYYY-MM-DD') AS day, COALESCE(total,0) AS total,
      COALESCE(sent,0) AS sent, COALESCE(delivered,0) AS delivered,
      COALESCE(opened,0) AS opened, COALESCE(clicked,0) AS clicked,
      COALESCE(bounced,0) AS bounced, COALESCE(failed,0) AS failed,
      COALESCE(complained,0) AS complained
    FROM period CROSS JOIN generate_series(0,$2::int-1) AS series(i)
    LEFT JOIN activity ON day=first_day+i
    ORDER BY i`,[req.user.id,Number(range),channel]);
  res.set('Cache-Control','private, no-store');
  res.json({channel,range:Number(range),timeZone:'UTC',days});
}));
