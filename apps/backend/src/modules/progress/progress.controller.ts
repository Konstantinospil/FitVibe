import type { Request, Response } from "express";
import { z } from "zod";
import {
  buildProgressReport,
  getExerciseBreakdown,
  getPersonalRecords,
  getPlans,
  getSummary,
  getTrends,
  getVibeBalance,
  getVibePoints,
  renderProgressReportCsv,
} from "./progress.service.js";
import { checkRangeQuery, rangeQueryShape, resolveRange } from "./progress.range.js";
import { TREND_GROUPINGS } from "./progress.types.js";

const groupByEnum = z.enum(TREND_GROUPINGS);

/** A progress range: `period`, or `from` and `to`. */
const rangeOnlyQuery = z.object(rangeQueryShape).superRefine(checkRangeQuery);
const trendsQuery = z
  .object({ ...rangeQueryShape, group_by: groupByEnum.default("day") })
  .superRefine(checkRangeQuery);
const monthsEnum = z
  .enum(["3", "6", "12", "18", "24"])
  .transform((v) => parseInt(v, 10))
  .default(12);

function requireUserId(req: Request, res: Response): string | null {
  const userId = req.user?.sub;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  return userId;
}

export async function summaryHandler(req: Request, res: Response): Promise<void> {
  const parsed = rangeOnlyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }
  const result = await getSummary(userId, resolveRange(parsed.data));
  res.json(result);
}

export async function trendsHandler(req: Request, res: Response): Promise<void> {
  const parsed = trendsQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }
  const result = await getTrends(userId, resolveRange(parsed.data), parsed.data.group_by);
  res.json(result);
}

/** The type breakdown has always defaulted to the longest preset. */
const EXERCISES_DEFAULT_PERIOD_DAYS = 90;

export async function exercisesHandler(req: Request, res: Response): Promise<void> {
  const parsed = rangeOnlyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }
  const result = await getExerciseBreakdown(
    userId,
    resolveRange(parsed.data, EXERCISES_DEFAULT_PERIOD_DAYS),
  );
  res.json(result);
}

export async function plansHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }
  const result = await getPlans(userId);
  res.json(result);
}

export async function personalRecordsHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }
  res.json(await getPersonalRecords(userId));
}

export async function vibePointsHandler(req: Request, res: Response): Promise<void> {
  const parsed = z.object({ months: monthsEnum }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }
  const result = await getVibePoints(userId, parsed.data.months);
  res.json(result);
}

export async function vibeBalanceHandler(req: Request, res: Response): Promise<void> {
  const parsed = rangeOnlyQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }
  res.json(await getVibeBalance(userId, resolveRange(parsed.data)));
}

/** `include_private=true` counts private workouts; any other value leaves them out. */
const includePrivateFlag = z
  .enum(["true", "false"])
  .transform((value) => value === "true")
  .default(false);

const exportParams = z
  .object({
    ...rangeQueryShape,
    format: z.enum(["json", "csv"]).default("json"),
    group_by: groupByEnum.default("week"),
    include_private: includePrivateFlag,
  })
  .strict()
  .superRefine(checkRangeQuery);

/** `2026-11-01_2026-11-30`: the export's calendar dates (UTC), for its file name. */
const ISO_DATE_LENGTH = "YYYY-MM-DD".length;
const fileRange = (report: { from: string; to: string }) =>
  `${report.from.slice(0, ISO_DATE_LENGTH)}_${report.to.slice(0, ISO_DATE_LENGTH)}`;

export async function exportHandler(req: Request, res: Response): Promise<void> {
  const parsed = exportParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const userId = requireUserId(req, res);
  if (!userId) {
    return;
  }

  const { group_by: groupBy, format, include_private: includePrivate } = parsed.data;
  const report = await buildProgressReport(
    userId,
    { range: resolveRange(parsed.data), includePrivate },
    groupBy,
  );

  if (format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="progress-report-${fileRange(report)}-${groupBy}.csv"`,
    );
    res.send(renderProgressReportCsv(report));
    return;
  }

  res.json(report);
}
