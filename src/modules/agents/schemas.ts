import { z } from "zod";

import { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, MIN_PAGE_SIZE } from "@/constants";
import { MeetingStatus } from "@/modules/meetings/types";

export const AGENT_VOICES = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "sage",
  "shimmer",
  "verse",
] as const;

export const agentVoiceSchema = z.enum(AGENT_VOICES);

export const AGENT_NAME_MAX_LENGTH = 100;
export const AGENT_INSTRUCTIONS_MAX_LENGTH = 4_000;

export const agentsInsertSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: "Name is required" })
    .max(AGENT_NAME_MAX_LENGTH, {
      message: `Name must be ${AGENT_NAME_MAX_LENGTH.toLocaleString("en-US")} characters or fewer`,
    }),
  instructions: z
    .string()
    .trim()
    .min(1, { message: "Instructions are required" })
    .max(AGENT_INSTRUCTIONS_MAX_LENGTH, {
      message: `Instructions must be ${AGENT_INSTRUCTIONS_MAX_LENGTH.toLocaleString("en-US")} characters or fewer`,
    }),
  voice: agentVoiceSchema.default("alloy"),
});

export const agentsUpdateSchema = agentsInsertSchema.extend({
  id: z.string().min(1, { message: "Id is required" }),
});

export const agentGetOneSchema = z.object({
  id: z.string().min(1),
  page: z.number().int().min(1).default(DEFAULT_PAGE),
  pageSize: z.number().int().min(MIN_PAGE_SIZE).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  search: z.string().nullish(),
  status: z.nativeEnum(MeetingStatus).nullish(),
});

export const agentsGetManySchema = agentGetOneSchema.pick({
  page: true,
  pageSize: true,
  search: true,
});

export const agentVersionsSchema = z.object({
  agentId: z.string().min(1),
});

export const agentRestoreVersionSchema = z.object({
  agentId: z.string().min(1),
  versionId: z.string().min(1),
});
