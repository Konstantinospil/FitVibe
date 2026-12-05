import type { Request, Response } from "express";
import { requireUser } from "../../utils/http.js";
import { UpdateVibeformPreferencesSchema } from "./vibeforms.schemas.js";
import { getVibeformProfile, updateVibeformPreferences } from "./vibeforms.service.js";

export async function getMyVibeform(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  res.json(await getVibeformProfile(userId));
}

export async function updateMyVibeformPreferences(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const parsed = UpdateVibeformPreferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid Vibeform preferences",
        details: parsed.error.flatten(),
        requestId: res.locals.requestId,
      },
    });
    return;
  }

  res.json(await updateVibeformPreferences(userId, parsed.data));
}
