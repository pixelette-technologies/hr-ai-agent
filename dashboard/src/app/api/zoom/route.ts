import { handleZoomPost } from "@/features/zoom/handle";
import { zoomWebhookSecret } from "@/features/zoom/secret";
import { insertZoomEvent, loadActiveEmployees } from "@/features/zoom/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  try {
    const result = await handleZoomPost({
      rawBody,
      timestamp: request.headers.get("x-zm-request-timestamp"),
      signature: request.headers.get("x-zm-signature"),
      requestId: request.headers.get("x-zm-request-id"),
      secret: zoomWebhookSecret(),
      loadEmployees: loadActiveEmployees,
      insertEvent: insertZoomEvent,
    });
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error ? String(error.code) : "unknown";
    console.error(`zoom store failed: ${code}`);
    return Response.json({ error: "store_failed" }, { status: 500 });
  }
}
