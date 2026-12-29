import { Router } from "express";
import { singleImageUpload } from "../../services/imageUpload.service.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { rateLimit } from "../common/rateLimiter.js";
import { requireAccessToken } from "../auth/auth.middleware.js";
import {
  deleteProgressPhotoHandler,
  listProgressPhotosHandler,
  getProgressPhotoHandler,
  uploadProgressPhotoHandler,
} from "./users.body-progress.controller.js";

export const usersBodyProgressRouter = Router();

usersBodyProgressRouter.get(
  "/me/body-progress/photos",
  rateLimit("user_body_progress_get"),
  requireAccessToken,
  asyncHandler(listProgressPhotosHandler),
);

usersBodyProgressRouter.post(
  "/me/body-progress/photos",
  rateLimit("user_body_progress_photo_upload"),
  requireAccessToken,
  singleImageUpload("photo"),
  asyncHandler(uploadProgressPhotoHandler),
);

usersBodyProgressRouter.get(
  "/me/body-progress/photos/:id",
  rateLimit("user_body_progress_photo_get"),
  requireAccessToken,
  asyncHandler(getProgressPhotoHandler),
);

usersBodyProgressRouter.delete(
  "/me/body-progress/photos/:id",
  rateLimit("user_body_progress_photo_delete"),
  requireAccessToken,
  asyncHandler(deleteProgressPhotoHandler),
);
