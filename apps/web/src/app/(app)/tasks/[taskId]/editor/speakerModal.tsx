import {
  type CreateSpeakerRequest,
  SPEAKER_GENDERS,
  type Speaker,
  type SpeakerGender,
  speakerGenderSchema,
} from "@bhashacheck/contracts";
import { useState } from "react";
import Select from "react-select";
import { GENDER_LABELS } from "@/lib/labels";
import { selectTheme } from "@/lib/selectTheme";
import { EditorModal } from "./editorModal";
import { speakerLabel } from "./labels";

type LanguageOption = { value: string; label: string };

function languageOptions(
  languages: Record<string, string>,
  selected: string | null,
): LanguageOption[] {
  const options = Object.keys(languages)
    .sort()
    .map((code) => ({ value: code, label: `${languages[code] ?? code} (${code})` }));
  if (selected && !(selected in languages)) {
    options.unshift({ value: selected, label: `${selected} (removed)` });
  }
  return options;
}

export function SpeakerModal({
  speaker,
  languages,
  onSave,
  onClose,
}: {
  speaker: Speaker | null;
  languages: Record<string, string>;
  onSave: (input: CreateSpeakerRequest) => void;
  onClose: () => void;
}) {
  const [gender, setGender] = useState<SpeakerGender>(speaker?.gender ?? SPEAKER_GENDERS[0]);
  const [language, setLanguage] = useState<string | null>(speaker?.language ?? null);
  const options = languageOptions(languages, language);

  return (
    <EditorModal
      title={speaker ? `Edit ${speakerLabel(speaker)}` : "Add speaker"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onSave({ gender, language })}
          >
            {speaker ? "Save" : "Add speaker"}
          </button>
        </>
      }
    >
      <div className="speaker-modal-field">
        <label className="form-label small mb-1" htmlFor="speaker-modal-gender">
          Gender
        </label>
        <select
          id="speaker-modal-gender"
          className="form-select form-select-sm"
          value={gender}
          onChange={(event) => setGender(speakerGenderSchema.parse(event.target.value))}
        >
          {SPEAKER_GENDERS.map((value) => (
            <option key={value} value={value}>
              {GENDER_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="form-label small mb-1" htmlFor="speaker-modal-lang">
          Language
        </label>
        <Select<LanguageOption>
          inputId="speaker-modal-lang"
          options={options}
          value={options.find((option) => option.value === language) ?? null}
          onChange={(option) => setLanguage(option?.value ?? null)}
          isClearable
          placeholder="Not set"
          noOptionsMessage={() => "No languages yet: open a segment first"}
          theme={selectTheme}
          menuPortalTarget={document.body}
          styles={{ menuPortal: (base) => ({ ...base, zIndex: 90 }) }}
        />
      </div>
    </EditorModal>
  );
}
