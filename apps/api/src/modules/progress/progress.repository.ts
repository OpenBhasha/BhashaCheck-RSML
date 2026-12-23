import type { ProgressMetrics, ProgressQuery } from "@bhashacheck/contracts";
import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { Executor } from "../../db/client";
import {
  projectMembers,
  segmentRevisions,
  segments,
  tasks,
  transcriptVersions,
  users,
} from "../../db/schema";
import { LONGEST_ACTIVE_GAP_SECONDS } from "../../lib/activeTime";

export type ProgressReach = {
  projectId?: string | undefined;
  personId?: string | undefined;
  managedProjectIds?: string[] | undefined;
};

export type ProgressRow = ProgressMetrics & {
  id: string | null;
  name: string | null;
  start: string | null;
};

function visible(reach: ProgressReach, actor: SQL): SQL {
  const conditions: SQL[] = [];
  if (reach.projectId) conditions.push(sql`${tasks.projectId} = ${reach.projectId}`);
  if (reach.personId) {
    const own = sql`${actor} = ${reach.personId}`;
    const managed = reach.managedProjectIds?.length
      ? inArray(tasks.projectId, reach.managedProjectIds)
      : undefined;
    conditions.push(sql`(${or(own, managed)})`);
  }
  return conditions.length ? sql.join(conditions, sql` and `) : sql`true`;
}

function within({ from, to, timeZone }: ProgressQuery, moment: SQL): SQL {
  const bounds: SQL[] = [sql`true`];
  if (from) bounds.push(sql`${moment} >= (${from}::date)::timestamp at time zone ${timeZone}`);
  if (to) bounds.push(sql`${moment} < (${to}::date + 1)::timestamp at time zone ${timeZone}`);
  return sql.join(bounds, sql` and `);
}

function periodOf(range: ProgressQuery, moment: SQL): SQL {
  return sql`date_trunc(${range.group}, ${moment} at time zone ${range.timeZone})::date`;
}

function inStage({ stage }: ProgressQuery): SQL {
  if (!stage) return sql`true`;
  const latest = sql`(
    select ${transcriptVersions.event} from ${transcriptVersions}
    where ${transcriptVersions.taskId} = ${segmentRevisions.taskId}
      and ${transcriptVersions.event} in ('submitted', 'sent_back')
      and ${transcriptVersions.createdAt} <= ${segmentRevisions.editedAt}
    order by ${transcriptVersions.createdAt} desc
    limit 1
  )`;
  return stage === "verification"
    ? sql`${latest} = 'submitted'`
    : sql`${latest} is distinct from 'submitted'`;
}

const HANDED_IN = {
  transcription: sql`('submitted')`,
  verification: sql`('approved')`,
};

export type ProgressPerson = { id: string; name: string };

export async function listPeople(
  executor: Executor,
  reach: ProgressReach,
  { stage }: ProgressQuery,
): Promise<ProgressPerson[]> {
  const role = stage === "verification" ? "reviewer" : "annotator";
  const managed = reach.managedProjectIds?.length
    ? inArray(projectMembers.projectId, reach.managedProjectIds)
    : undefined;
  return executor
    .selectDistinct({ id: users.id, name: users.name })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(
      and(
        eq(users.status, "approved"),
        reach.projectId ? eq(projectMembers.projectId, reach.projectId) : undefined,
        reach.personId ? or(eq(users.id, reach.personId), managed) : undefined,
        stage ? sql`${role} = any(${projectMembers.roles})` : undefined,
      ),
    );
}

export async function listProgress(
  executor: Executor,
  reach: ProgressReach,
  range: ProgressQuery,
): Promise<ProgressRow[]> {
  const editedAt = sql`${segmentRevisions.editedAt}`;
  const createdAt = sql`${transcriptVersions.createdAt}`;
  const result = await executor.execute<ProgressRow>(sql`
    with edit as (
      select ${segmentRevisions.editedBy} as person, bucket, ${segmentRevisions.taskId} as task_id,
        ${segmentRevisions.segmentId} as segment_id, ${segmentRevisions.action} as action,
        extract(epoch from ${editedAt} - lag(${editedAt}) over (
          partition by bucket, ${segmentRevisions.editedBy}, ${segmentRevisions.taskId}
          order by ${editedAt}, ${segmentRevisions.id}
        )) as gap,
        ${periodOf(range, editedAt)} as period
      from ${segmentRevisions}
      join ${tasks} on ${tasks.id} = ${segmentRevisions.taskId}
      cross join (values (true), (false)) as split(bucket)
      where ${within(range, editedAt)}
        and ${visible(reach, sql`${segmentRevisions.editedBy}`)}
        and ${inStage(range)}
    ), slice as (
      select case when not everyone then person end as person,
        case when bucket then period end as start, task_id, segment_id, action, gap
      from edit
      cross join (values (true), (false)) as who(everyone)
    ), active as (
      select person, start, round(coalesce(sum(gap) filter (
        where gap <= ${LONGEST_ACTIVE_GAP_SECONDS}), 0) * 1000) as ms
      from slice group by person, start
    ), worked as (
      select person, start, count(distinct task_id) as tasks
      from slice where action <> 'create' group by person, start
    ), cue as (
      select ${segments.id} as id, ${segments.startMs} as start_ms, ${segments.endMs} as end_ms,
        ${segments.verified} as verified,
        coalesce(max(${segments.endMs}) over (
          partition by ${segments.taskId} order by ${segments.startMs}, ${segments.endMs}
          rows between unbounded preceding and 1 preceding
        ), 0) as reach,
        min(${segments.startMs}) filter (where not ${segments.verified}) over (
          partition by ${segments.taskId}
        ) as unverified_from
      from ${segments}
      where ${segments.taskId} in (select task_id from slice)
    ), changed as (
      select t.person, t.start, count(*) as segments,
        sum(cue.end_ms - cue.start_ms) filter (where cue.verified) as speech_ms,
        sum(case
          when not cue.verified then 0
          when cue.unverified_from is null or cue.start_ms < cue.unverified_from
            then greatest(0, cue.end_ms - cue.reach)
          else cue.end_ms - cue.start_ms
        end) as audio_ms
      from (select distinct person, start, segment_id from slice where action <> 'create') as t
      join cue on cue.id = t.segment_id
      group by t.person, t.start
    ), handed as (
      select case when not everyone then ${transcriptVersions.authorId} end as person,
        case when bucket then ${periodOf(range, createdAt)} end as start, count(*) as submitted
      from ${transcriptVersions}
      join ${tasks} on ${tasks.id} = ${transcriptVersions.taskId}
      cross join (values (true), (false)) as split(bucket)
      cross join (values (true), (false)) as who(everyone)
      where ${transcriptVersions.event} in ${range.stage ? HANDED_IN[range.stage] : sql`('submitted', 'approved')`}
        and ${within(range, createdAt)}
        and ${visible(reach, sql`${transcriptVersions.authorId}`)}
      group by 1, 2
    ), keys as (
      select person, start from active union select person, start from handed
    )
    select ${users.id} as id, ${users.name} as name, keys.start::text as start,
      coalesce(active.ms, 0)::float8 as "activeMs",
      coalesce(worked.tasks, 0)::int as tasks,
      coalesce(changed.audio_ms, 0)::float8 as "audioMs",
      coalesce(changed.segments, 0)::int as segments,
      coalesce(changed.speech_ms, 0)::float8 as "speechMs",
      coalesce(handed.submitted, 0)::int as submitted
    from keys
    left join ${users} on ${users.id} = keys.person
    left join active on active.person is not distinct from keys.person and active.start is not distinct from keys.start
    left join worked on worked.person is not distinct from keys.person and worked.start is not distinct from keys.start
    left join changed on changed.person is not distinct from keys.person and changed.start is not distinct from keys.start
    left join handed on handed.person is not distinct from keys.person and handed.start is not distinct from keys.start
    order by ${users.name}, ${users.id}, keys.start desc nulls first
  `);
  return result.rows;
}
