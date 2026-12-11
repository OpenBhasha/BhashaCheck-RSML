import type { ReactNode } from "react";

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/;
const LINK = /^\[([^\]]+)\]\(([^)]+)\)$/;
const LIST_ITEM = /^(-|\d+\.) /;
const HEADING = /^(#{1,3}) (.*)$/;

type Links = Readonly<Record<string, string>>;

function inline(text: string, links: Links): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    if (part.startsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    const [, label, href] = LINK.exec(part) ?? [];
    if (!label || !href) return part;
    return (
      <a key={index} href={links[href] ?? href}>
        {label}
      </a>
    );
  });
}

function cells(row: string): string[] {
  return row
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function takeWhile(lines: string[], start: number, keep: (line: string) => boolean): string[] {
  const end = lines.findIndex((line, index) => index >= start && !keep(line));
  return lines.slice(start, end === -1 ? lines.length : end);
}

function table(rows: string[], links: Links, key: number): ReactNode {
  const [head = "", , ...body] = rows;
  return (
    <div className="table-responsive" key={key}>
      <table className="table table-sm table-bordered bg-white">
        <thead>
          <tr>
            {cells(head).map((cell, index) => (
              <th key={index}>{inline(cell, links)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {cells(row).map((cell, index) => (
                <td key={index}>{inline(cell, links)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function list(items: string[], links: Links, key: number): ReactNode {
  const Tag = items[0]?.startsWith("-") ? "ul" : "ol";
  return (
    <Tag key={key}>
      {items.map((item, index) => (
        <li key={index}>{inline(item.replace(LIST_ITEM, ""), links)}</li>
      ))}
    </Tag>
  );
}

function heading(level: number, text: string, links: Links, key: number): ReactNode {
  const Tag = level === 1 ? "h1" : level === 2 ? "h2" : "h3";
  return (
    <Tag key={key} id={slug(text)}>
      {inline(text, links)}
    </Tag>
  );
}

export function Markdown({ source, links = {} }: { source: string; links?: Links }) {
  const lines = source.split("\n");
  const blocks: ReactNode[] = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at] ?? "";
    const [, marks, title] = HEADING.exec(line) ?? [];
    if (line.startsWith("```")) {
      const code = takeWhile(lines, at + 1, (next) => !next.startsWith("```"));
      blocks.push(<pre key={at}>{code.join("\n")}</pre>);
      at += code.length + 2;
    } else if (marks && title) {
      blocks.push(heading(marks.length, title, links, at));
      at += 1;
    } else if (line.startsWith("|")) {
      const rows = takeWhile(lines, at, (next) => next.startsWith("|"));
      blocks.push(table(rows, links, at));
      at += rows.length;
    } else if (LIST_ITEM.test(line)) {
      const items = takeWhile(lines, at, (next) => LIST_ITEM.test(next));
      blocks.push(list(items, links, at));
      at += items.length;
    } else {
      if (line.trim()) blocks.push(<p key={at}>{inline(line, links)}</p>);
      at += 1;
    }
  }
  return <>{blocks}</>;
}
