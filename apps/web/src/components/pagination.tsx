import { useState } from "react";

const PAGE_SIZES = [10, 25, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 25;
const PAGE_WINDOW = 2;

export type Paging<T> = {
  rows: T[];
  page: number;
  pages: number;
  size: number;
  total: number;
  setPage: (page: number) => void;
  setSize: (size: number) => void;
};

export function usePagination<T>(items: readonly T[]): Paging<T> {
  const [wanted, setPage] = useState(0);
  const [size, setSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(wanted, pages - 1);
  return {
    rows: items.slice(page * size, (page + 1) * size),
    page,
    pages,
    size,
    total: items.length,
    setPage,
    setSize: (next) => {
      setSize(next);
      setPage(0);
    },
  };
}

function pageNumbers(page: number, pages: number): number[] {
  return Array.from({ length: pages }, (_, index) => index).filter(
    (index) => index === 0 || index === pages - 1 || Math.abs(index - page) <= PAGE_WINDOW,
  );
}

export function Pagination<T>({ paging }: { paging: Paging<T> }) {
  const { page, pages, size, total, setPage, setSize } = paging;
  if (total <= PAGE_SIZES[0]) return null;
  return (
    <div className="pager">
      <span className="small muted" role="status">
        {page * size + 1}–{Math.min(total, (page + 1) * size)} of {total}
      </span>
      <select
        className="form-select form-select-sm"
        aria-label="Rows per page"
        value={size}
        onChange={(event) => setSize(Number(event.target.value))}
      >
        {PAGE_SIZES.map((option) => (
          <option key={option} value={option}>
            {option} per page
          </option>
        ))}
      </select>
      <nav className="btn-group" aria-label="Pages">
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          aria-label="Previous page"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          <i className="bi bi-chevron-left" aria-hidden="true" />
        </button>
        {pageNumbers(page, pages).map((index) => (
          <button
            key={index}
            type="button"
            className={`btn btn-sm ${index === page ? "btn-primary" : "btn-outline-secondary"}`}
            aria-current={index === page ? "page" : undefined}
            onClick={() => setPage(index)}
          >
            {index + 1}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          aria-label="Next page"
          disabled={page === pages - 1}
          onClick={() => setPage(page + 1)}
        >
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
