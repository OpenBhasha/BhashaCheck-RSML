import { readDoc } from "@/lib/docs";
import { describeSchema, type JsonSchema } from "./schema";

type Content = { content?: { "application/json": { schema: JsonSchema } } };

type Operation = {
  tags: string[];
  summary: string;
  description: string;
  parameters?: { name: string; in: string; required: boolean; schema: JsonSchema }[];
  requestBody?: Content;
  responses: Record<string, Content & { description: string }>;
};

type OpenApi = {
  tags: { name: string }[];
  paths: Record<string, Record<string, Operation>>;
};

type Endpoint = Operation & { method: string; path: string };

function Shape({ title, body }: { title: string; body: Content }) {
  const schema = body.content?.["application/json"].schema;
  if (!schema) return null;
  return (
    <>
      <h4>{title}</h4>
      <pre>{describeSchema(schema)}</pre>
    </>
  );
}

function EndpointDetails({ endpoint }: { endpoint: Endpoint }) {
  const responses = Object.entries(endpoint.responses);
  return (
    <details className="docs-endpoint">
      <summary>
        <span className="docs-method">{endpoint.method.toUpperCase()}</span>
        <code>{endpoint.path}</code>
        <span className="muted">{endpoint.summary}</span>
      </summary>
      <p>{endpoint.description.replaceAll("**", "")}</p>
      {endpoint.parameters ? (
        <>
          <h4>Parameters</h4>
          <pre>
            {endpoint.parameters
              .map(
                (parameter) =>
                  `${parameter.name}${parameter.required ? "" : "?"} (${parameter.in}): ${describeSchema(parameter.schema)}`,
              )
              .join("\n")}
          </pre>
        </>
      ) : null}
      {endpoint.requestBody ? <Shape title="Request body" body={endpoint.requestBody} /> : null}
      {responses
        .filter(([status]) => status.startsWith("2"))
        .map(([status, response]) => (
          <Shape key={status} title={`Response ${status}`} body={response} />
        ))}
      <h4>Status codes</h4>
      <ul>
        {responses.map(([status, response]) => (
          <li key={status}>
            {status}: {response.description}
          </li>
        ))}
      </ul>
    </details>
  );
}

export default async function ReferencePage() {
  const spec = JSON.parse(await readDoc("openapi.json")) as OpenApi;
  const endpoints: Endpoint[] = Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({ ...operation, method, path })),
  );
  return (
    <>
      <h1>API reference</h1>
      <p className="muted">Paths are relative to /api/v1.</p>
      {spec.tags.map(({ name }) => (
        <section key={name}>
          <h2>{name}</h2>
          {endpoints
            .filter((endpoint) => endpoint.tags.includes(name))
            .map((endpoint) => (
              <EndpointDetails key={`${endpoint.method} ${endpoint.path}`} endpoint={endpoint} />
            ))}
        </section>
      ))}
    </>
  );
}
