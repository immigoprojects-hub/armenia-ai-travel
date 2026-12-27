import { createFileRoute } from "@tanstack/react-router";
import { nativePreflight, withNativeCors } from "../../../lib/api-guard.server";
import { toursRequest } from "../../../lib/tours.server";

export const Route = createFileRoute("/api/public/tours")({
  server: {
    handlers: {
      GET: async ({ request }) => withNativeCors(request, await toursRequest(request)),
      OPTIONS: ({ request }) => nativePreflight(request),
    },
  },
});
