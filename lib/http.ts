import { ApiError } from "./contract";

export function failure(error: unknown): Response {
  return Response.json(
    { error: error instanceof ApiError ? error.code : "service_unavailable" },
    {
      status: error instanceof ApiError ? error.status : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
