import {
  TAG_DEFAULT_KEYS,
  type TagDefaultKey,
  type TagDefaults,
  type TagOverrides,
} from "@bhashacheck/contracts";
import { useId } from "react";
import { accentsOf, vocabularyOf } from "@/lib/tagSets";

const LABELS: Record<TagDefaultKey, string> = {
  defaultDialect: "Default dialect",
  defaultAccent: "Default accent",
  defaultDomain: "Default domain",
};

export function TagDefaultSelects({
  value,
  inherited,
  tagOverrides,
  disabled,
  onChange,
}: {
  value: TagDefaults;
  inherited?: TagDefaults;
  tagOverrides: TagOverrides;
  disabled: boolean;
  onChange: (patch: Partial<TagDefaults>) => void;
}) {
  const id = useId();
  const { dialects, domains } = vocabularyOf(tagOverrides);
  const options: Record<TagDefaultKey, Record<string, string>> = {
    defaultDialect: dialects,
    defaultAccent: accentsOf(tagOverrides),
    defaultDomain: domains,
  };

  return TAG_DEFAULT_KEYS.map((key) => {
    const current = value[key];
    const fallback = inherited?.[key];
    const codes = new Set(Object.keys(options[key]));
    if (current) codes.add(current);
    return (
      <div key={key} className="mb-3">
        <label className="form-label small mb-1" htmlFor={`${id}-${key}`}>
          {LABELS[key]}
        </label>
        <select
          id={`${id}-${key}`}
          className="form-select form-select-sm"
          value={current ?? ""}
          disabled={disabled}
          onChange={(event) => onChange({ [key]: event.target.value || null })}
        >
          <option value="">{fallback ? `Project default (${fallback})` : "None"}</option>
          {[...codes].sort().map((code) => {
            const label = options[key][code];
            return (
              <option key={code} value={code}>
                {label && label !== code ? `${code} – ${label}` : code}
              </option>
            );
          })}
        </select>
      </div>
    );
  });
}
