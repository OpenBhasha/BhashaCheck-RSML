import { type CSSProperties, type PointerEvent, useRef, useState } from "react";
import { useMathPreview } from "./useMathPreview";
import { type RsmlSettings, useRsmlEditor } from "./useRsmlEditor";

const PLACEHOLDER = "(no transcript yet - click to edit)";
const MIN_HEIGHT = 96;
const MAX_HEIGHT = 800;
const DEFAULT_HEIGHT = 320;

type Drag = { pointerY: number; height: number };

function panesStyle(height: number | null): CSSProperties | undefined {
  return height === null ? undefined : ({ "--panes-h": `${height}px` } as CSSProperties);
}

type PanesProps = {
  rsml: string;
  live: boolean;
  readOnly: boolean;
  settings: RsmlSettings;
  onText: (text: string) => void;
  onActivate: () => void;
};

export function SegmentPanes(props: PanesProps) {
  return props.settings.enabled ? <RsmlPanes {...props} /> : <PlainPane {...props} />;
}

function PlainPane({ rsml, readOnly, onText, onActivate }: PanesProps) {
  return (
    <div className="seg-panes plain">
      <div className="seg-pane seg-editor">
        <div className="pane-label">Transcript</div>
        <textarea
          className="plain-transcript"
          aria-label="Transcript"
          placeholder="(no transcript yet)"
          value={rsml}
          readOnly={readOnly}
          onFocus={onActivate}
          onChange={(event) => onText(event.target.value)}
        />
      </div>
    </div>
  );
}

function RsmlPanes({ rsml, live, readOnly, settings, onText, onActivate }: PanesProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  useRsmlEditor({
    enabled: live,
    readOnly,
    hostRef,
    outputRef,
    value: rsml,
    settings,
    onChange: onText,
  });
  useMathPreview(outputRef, live);

  function startResize(event: PointerEvent<HTMLDivElement>): void {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const host = event.currentTarget.parentElement?.querySelector(".rsml-host");
    const current = host?.getBoundingClientRect().height;
    setDrag({ pointerY: event.clientY, height: current || DEFAULT_HEIGHT });
  }

  function resize(event: PointerEvent<HTMLDivElement>): void {
    if (!drag) return;
    const next = drag.height + event.clientY - drag.pointerY;
    setHeight(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, next)));
  }

  function endResize(event: PointerEvent<HTMLDivElement>): void {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDrag(null);
  }

  return (
    <div className="seg-panes" style={panesStyle(height)}>
      <div className="seg-pane seg-editor">
        <div className="pane-label">RSML Transcription</div>
        {live ? (
          <div key="live" className="rsml-host" ref={hostRef} />
        ) : (
          <div key="plain" className="rsml-host">
            <div className={`rsml-plain${rsml ? "" : " is-empty"}`} onClick={onActivate}>
              {rsml || PLACEHOLDER}
            </div>
          </div>
        )}
      </div>
      <div className="seg-pane seg-preview">
        <div className="pane-label">Preview</div>
        {live ? (
          <div key="live" className="rsml-output" ref={outputRef} />
        ) : (
          <div key="plain" className="rsml-output">
            {rsml}
          </div>
        )}
      </div>
      <div
        className={`panes-resize${drag ? " dragging" : ""}`}
        title="Drag to resize"
        onPointerDown={startResize}
        onPointerMove={resize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
      />
    </div>
  );
}
