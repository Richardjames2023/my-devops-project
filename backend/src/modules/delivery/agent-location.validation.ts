import { z } from "zod";

export const agentLocationUpdateSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyM: z.number().finite().positive().max(200),
  heading: z.number().finite().min(0).lt(360).nullable().optional(),
  speedMps: z.number().finite().min(0).max(100).nullable().optional(),
  recordedAt: z.iso.datetime({ offset: true }),
});

export type AgentLocationUpdateInput = z.infer<typeof agentLocationUpdateSchema>;
