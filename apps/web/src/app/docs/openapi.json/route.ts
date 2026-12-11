import { readDoc } from "@/lib/docs";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return new Response(await readDoc("openapi.json"), {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
