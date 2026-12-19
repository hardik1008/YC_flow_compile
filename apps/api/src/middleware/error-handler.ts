import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export const errorHandler = (
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction
) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      error: "invalid_request",
      message: "The request body did not match the expected schema.",
      issues: error.issues,
      requestId: response.locals.requestId
    });
    return;
  }
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error("Request failed", {
    requestId: response.locals.requestId,
    message
  });
  response.status(503).json({
    error: "compiler_unavailable",
    message,
    requestId: response.locals.requestId
  });
};
