import { agentUpdateFields } from "@/lib/update-fields";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  notExists,
  sql,
} from "drizzle-orm";

import { db } from "@/db";
import { agents, meetings } from "@/db/schema";
import { containsPattern } from "@/lib/like-pattern";
import { streamVideo } from "@/lib/stream-video";
import { createTRPCRouter, workspaceProcedure } from "@/trpc/init";
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MIN_PAGE_SIZE,
} from "@/constants";

import { agentGetOneSchema, agentsInsertSchema, agentsUpdateSchema } from "../schemas";
import { redactMeetingMediaFields } from "@/modules/meetings/server/media-access";
import { MeetingStatus } from "@/modules/meetings/types";

export const agentsRouter = createTRPCRouter({
  update: workspaceProcedure("manage")
    .input(agentsUpdateSchema)
    .mutation(async ({ ctx, input }) => {
      const [updatedAgent] = await db
        .update(agents)
        .set(agentUpdateFields(input))
        .where(
          and(eq(agents.id, input.id), eq(agents.workspaceId, ctx.workspace.id))
        )
        .returning();

      if (!updatedAgent) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Agent not found" });
      }
      return updatedAgent;
    }),

  remove: workspaceProcedure("delete")
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [removeAgent] = await db
        .delete(agents)
        .where(
          and(
            eq(agents.id, input.id),
            eq(agents.workspaceId, ctx.workspace.id),
            notExists(
              db
                .select({ id: meetings.id })
                .from(meetings)
                .where(
                  and(
                    eq(meetings.agentId, input.id),
                    inArray(meetings.status, ["active", "processing"])
                  )
                )
            )
          )
        )
        .returning();

      if (!removeAgent) {
        const [existingAgent] = await db
          .select({ id: agents.id })
          .from(agents)
          .where(
            and(eq(agents.id, input.id), eq(agents.workspaceId, ctx.workspace.id))
          );

        if (!existingAgent) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Agent not found",
          });
        }

        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Cannot delete an agent with active or processing meetings.",
        });
      }

      try {
        await streamVideo.deleteUsers({ user_ids: [removeAgent.id] });
      } catch (error) {
        console.error("Failed to delete Stream Video user for agent", {
          agentId: removeAgent.id,
          error,
        });
      }

      return removeAgent;
    }),
  getOne: workspaceProcedure("view")
    .input(agentGetOneSchema)
    .query(async ({ input, ctx }) => {
      const { page, pageSize, search, status } = input;
      const [existingAgent] = await db
        .select({
          ...getTableColumns(agents),
          totalMeetings: db.$count(
            meetings,
            and(
              eq(agents.id, meetings.agentId),
              eq(meetings.workspaceId, ctx.workspace.id)
            )
          ),
          completedMeetings: db.$count(
            meetings,
            and(
              eq(agents.id, meetings.agentId),
              eq(meetings.workspaceId, ctx.workspace.id),
              eq(meetings.status, MeetingStatus.Completed)
            )
          ),
          upcomingMeetings: db.$count(
            meetings,
            and(
              eq(agents.id, meetings.agentId),
              eq(meetings.workspaceId, ctx.workspace.id),
              eq(meetings.status, MeetingStatus.Upcoming)
            )
          ),
          cancelledMeetings: db.$count(
            meetings,
            and(
              eq(agents.id, meetings.agentId),
              eq(meetings.workspaceId, ctx.workspace.id),
              eq(meetings.status, MeetingStatus.Cancelled)
            )
          ),
          totalCallDuration: sql<number>`coalesce((
            select sum(extract(epoch from (m.ended_at - m.started_at)))
            from meetings m
            where m.agent_id = ${agents.id}
              and m.workspace_id = ${ctx.workspace.id}
              and m.status = ${MeetingStatus.Completed}
              and m.started_at is not null
              and m.ended_at is not null
          ), 0)`,
        })
        .from(agents)
        .where(
          and(eq(agents.id, input.id), eq(agents.workspaceId, ctx.workspace.id))
        );

      if (!existingAgent) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Agent not found" });
      }

      const meetingConditions = and(
        eq(meetings.agentId, input.id),
        eq(meetings.workspaceId, ctx.workspace.id),
        search ? ilike(meetings.name, containsPattern(search)) : undefined,
        status ? eq(meetings.status, status) : undefined
      );

      const meetingItems = await db
        .select({
          ...getTableColumns(meetings),
          duration: sql<number | null>`extract(epoch from (ended_at - started_at))`,
        })
        .from(meetings)
        .where(meetingConditions)
        .orderBy(desc(meetings.createdAt), desc(meetings.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      const [meetingTotal] = await db
        .select({ count: count() })
        .from(meetings)
        .where(meetingConditions);

      return {
        ...existingAgent,
        meetingCount: existingAgent.totalMeetings,
        meetings: {
          items: meetingItems.map(row => redactMeetingMediaFields(row)),
          total: meetingTotal.count,
          totalPages: Math.ceil(meetingTotal.count / pageSize),
        },
      };
    }),

  getMany: workspaceProcedure("view")
    .input(
      z.object({
        page: z.number().default(DEFAULT_PAGE),
        pageSize: z
          .number()
          .min(MIN_PAGE_SIZE)
          .max(MAX_PAGE_SIZE)
          .default(DEFAULT_PAGE_SIZE),
        search: z.string().nullish(),
      })
    )
    .query(async ({ ctx, input }) => {
      const { search, page, pageSize } = input;

      const data = await db
        .select({
          ...getTableColumns(agents),
          meetingCount: db.$count(meetings, eq(agents.id, meetings.agentId)),
        })
        .from(agents)
        .where(
          and(
            eq(agents.workspaceId, ctx.workspace.id),
            search ? ilike(agents.name, containsPattern(search)) : undefined
          )
        )
        .orderBy(desc(agents.createdAt), desc(agents.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      const [total] = await db
        .select({ count: count() })
        .from(agents)
        .where(
          and(
            eq(agents.workspaceId, ctx.workspace.id),
            search ? ilike(agents.name, containsPattern(search)) : undefined
          )
        );

      const totalPages = Math.ceil(total.count / pageSize);
      return {
        items: data,
        total: total.count,
        totalPages,
      };
    }),

  create: workspaceProcedure("create")
    .input(agentsInsertSchema)
    .mutation(async ({ input, ctx }) => {
      const [createdAgent] = await db
        .insert(agents)
        .values({
          ...input,
          userId: ctx.workspace.ownerUserId,
          workspaceId: ctx.workspace.id,
        })
        .returning();

      return createdAgent;
    }),
});
