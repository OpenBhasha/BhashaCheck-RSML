import { EditorModal } from "./editorModal";

const SHORTCUTS: { keys: string[][]; action: string }[] = [
  { keys: [["Shift", "Space"]], action: "Play / pause" },
  { keys: [["Ctrl", "Shift", "Space"]], action: "Play active segment from its start" },
  {
    keys: [["Ctrl/Cmd", "Shift", "["], ["]"]],
    action: "Seek 2 seconds back / forward",
  },
  { keys: [["Tab"], ["Shift", "Tab"]], action: "Next / previous segment" },
  {
    keys: [["Shift", "Enter"]],
    action: "Verify (reviewer: tick reviewed), move to next; on the last one, next task",
  },
  { keys: [["Ctrl", "Shift", ">"], ["<"]], action: "Speed up / down" },
  { keys: [["Ctrl", "/"]], action: "Toggle this panel" },
];

function Keys({ combo }: { combo: string[] }) {
  return combo.map((key, index) => (
    <span key={key}>
      {index > 0 ? " + " : null}
      <kbd>{key}</kbd>
    </span>
  ));
}

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  return (
    <EditorModal title="Keyboard shortcuts" onClose={onClose}>
      <dl className="shortcuts">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.action}>
            <dt>
              {shortcut.keys.map((combo, index) => (
                <span key={combo.join("+")}>
                  {index > 0 ? " / " : null}
                  <Keys combo={combo} />
                </span>
              ))}
            </dt>
            <dd>{shortcut.action}</dd>
          </div>
        ))}
      </dl>
    </EditorModal>
  );
}
