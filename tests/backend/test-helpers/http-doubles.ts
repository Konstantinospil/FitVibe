import { jest } from "@jest/globals";
import type { Request, Response } from "express";

/** A request of a signed-in athlete, for calling a handler without a server. */
export const athleteRequest = (userId: string, parts: Partial<Request> = {}): Request =>
  ({
    user: { sub: userId, role: "athlete" },
    params: {},
    query: {},
    headers: {},
    get: () => undefined,
    ...parts,
  }) as unknown as Request;

/** A response that remembers its status and body. */
export function responseDouble(): Response {
  const response = {} as Response;
  response.status = jest.fn(() => response) as unknown as Response["status"];
  response.json = jest.fn(() => response) as unknown as Response["json"];
  response.send = jest.fn(() => response) as unknown as Response["send"];
  return response;
}
