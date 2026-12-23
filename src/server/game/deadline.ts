import { z } from 'zod';

/** `endsAt` is the end in ms since 1970. While frozen it is null and `leftMs` holds the time left. `ms` is the full length. */
export const deadlineSchema = z.union([
  z.object({ endsAt: z.number(), leftMs: z.null(), ms: z.number() }),
  z.object({ endsAt: z.null(), leftMs: z.number(), ms: z.number() }),
]);
export type Deadline = z.infer<typeof deadlineSchema>;

export const startDeadline = (ms: number, nowMs: number, frozen = false): Deadline =>
  frozen ? { endsAt: null, leftMs: ms, ms } : { endsAt: nowMs + ms, leftMs: null, ms };

export const isFrozen = (deadline: Deadline): boolean => deadline.endsAt === null;

/** A frozen deadline comes back as it is. */
export const freezeDeadline = <D extends Deadline>(deadline: D, nowMs: number): D =>
  deadline.endsAt === null
    ? deadline
    : {
        ...deadline,
        endsAt: null,
        leftMs: Math.max(0, deadline.endsAt - nowMs),
      };

/** A running deadline comes back as it is. */
export const resumeDeadline = <D extends Deadline>(deadline: D, nowMs: number): D =>
  deadline.endsAt === null ? { ...deadline, endsAt: nowMs + deadline.leftMs, leftMs: null } : deadline;

/** In ms, never below 0. */
export const timeLeft = (deadline: Deadline, nowMs: number): number =>
  deadline.endsAt === null ? deadline.leftMs : Math.max(0, deadline.endsAt - nowMs);

/** Never true while frozen. */
export const isOver = (deadline: Deadline, nowMs: number): boolean =>
  deadline.endsAt !== null && nowMs >= deadline.endsAt;
