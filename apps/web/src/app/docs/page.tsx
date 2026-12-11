import { Markdown } from "@/components/markdown";
import { readDoc } from "@/lib/docs";

const LINKS = { "openapi.json": "/docs/openapi.json" };

export default async function DocsPage() {
  return <Markdown source={await readDoc("api.md")} links={LINKS} />;
}
