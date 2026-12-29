import pino, { type DestinationStream, type LoggerOptions } from "pino";

import { cleanLogFields, cleanLogText } from "./log-privacy.js";

const loggerOptions: LoggerOptions = {
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  // Errors are already turned into plain fields by cleanLogFields.
  serializers: { err: (error: unknown) => error },
  hooks: {
    // The only way into the log: nothing is written that has not been cleaned (ADR-077).
    logMethod(args, method) {
      const cleaned = (args as unknown[]).map((argument) => {
        if (argument instanceof Error) {
          return cleanLogFields({ err: argument });
        }
        if (typeof argument === "object" && argument !== null) {
          return cleanLogFields(argument);
        }
        return typeof argument === "string" ? cleanLogText(argument) : argument;
      });
      method.apply(this, cleaned as Parameters<typeof method>);
    },
  },
};

/** Logs as one JSON object per line, for people only while developing. */
export function createLogger(destination?: DestinationStream): pino.Logger {
  if (destination) {
    return pino(loggerOptions, destination);
  }
  if (process.env.NODE_ENV === "development" && process.env.CI !== "true") {
    return pino({
      ...loggerOptions,
      transport: {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "SYS:standard", singleLine: true },
      },
    });
  }
  return pino(loggerOptions);
}

export const logger = createLogger();
