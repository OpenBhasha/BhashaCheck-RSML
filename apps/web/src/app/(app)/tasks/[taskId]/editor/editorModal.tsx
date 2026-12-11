import { type ReactNode, useEffect } from "react";

export function EditorModal({
  title,
  className,
  onClose,
  footer,
  children,
}: {
  title: string;
  className?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <div
        className={`shortcuts-modal ${className ?? ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="shortcuts-modal-head">
          <strong>{title}</strong>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <i className="bi bi-x-lg" />
          </button>
        </div>
        <div className="shortcuts-modal-body">{children}</div>
        {footer ? <div className="speaker-modal-foot">{footer}</div> : null}
      </div>
    </>
  );
}
