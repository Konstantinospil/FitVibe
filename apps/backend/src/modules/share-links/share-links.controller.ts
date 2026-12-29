import type { Request, Response } from "express";
import { requireUserId } from "../../utils/http.js";
import { handleIdempotentRequest } from "../common/idempotency.helpers.js";
import {
  SHARE_TOKEN_HEADER,
  createShareLinkSchema,
  listShareLinksSchema,
  shareLinkIdSchema,
} from "./share-links.schemas.js";
import {
  createShareLink,
  listShareLinks,
  openShareLink,
  revokeShareLink,
} from "./share-links.service.js";

const STATUS_OK = 200;
const STATUS_CREATED = 201;
const STATUS_NO_CONTENT = 204;

/** POST /share-links: 201 with a new link, 200 with the open one the workout has. */
export async function createShareLinkHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const parsed = createShareLinkSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const run = async () => {
    const { link, created } = await createShareLink(userId, parsed.data.session_id);
    return { status: created ? STATUS_CREATED : STATUS_OK, body: link };
  };
  const handled = await handleIdempotentRequest(req, res, userId, parsed.data, run);
  if (!handled) {
    const { status, body } = await run();
    res.status(status).json(body);
  }
}

export async function listShareLinksHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const parsed = listShareLinksSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  res.json(await listShareLinks(userId, parsed.data.limit, parsed.data.offset));
}

export async function revokeShareLinkHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const parsed = shareLinkIdSchema.safeParse(req.params.id);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  await revokeShareLink(userId, parsed.data);
  res.status(STATUS_NO_CONTENT).send();
}

/** GET /share-links/open, with the token in the `X-Share-Token` header. */
export async function openShareLinkHandler(req: Request, res: Response): Promise<void> {
  res.json(await openShareLink(requireUserId(req), req.get(SHARE_TOKEN_HEADER) ?? ""));
}
