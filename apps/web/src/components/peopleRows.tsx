import { type MemberUser, TASK_ROLES, type TaskRole } from "@bhashacheck/contracts";
import { MEMBER_ROLE_LABELS } from "@/lib/labels";

export type AccessChoice = "edit" | "view" | "admin";

export type PersonDraft = { user: MemberUser; access: AccessChoice; roles: TaskRole[] };

const ACCESS_LABELS: Record<AccessChoice, string> = {
  edit: "Can edit",
  view: "View only",
  admin: "Project admin",
};

export function isComplete(person: PersonDraft): boolean {
  return person.access !== "edit" || person.roles.length > 0;
}

export function PeopleRows({
  people,
  choices,
  roleDisabled,
  note,
  onChange,
}: {
  people: PersonDraft[];
  choices: (user: MemberUser) => AccessChoice[];
  roleDisabled?: (person: PersonDraft, role: TaskRole) => boolean;
  note?: (person: PersonDraft) => string | null;
  onChange: (person: PersonDraft) => void;
}) {
  return (
    <ul className="people-rows">
      {people.map((person) => {
        const { user, access, roles } = person;
        const warning = isComplete(person)
          ? (note?.(person) ?? null)
          : "Tick Annotator or Reviewer, or choose View only.";
        return (
          <li key={user.id}>
            <div className="people-rows-who">
              <div>{user.name}</div>
              <div className="small muted">{user.email}</div>
            </div>
            <select
              className="form-select form-select-sm"
              aria-label={`Access for ${user.name}`}
              value={access}
              onChange={(event) => {
                const next = choices(user).find((choice) => choice === event.target.value);
                if (next) onChange({ ...person, access: next });
              }}
            >
              {choices(user).map((choice) => (
                <option key={choice} value={choice}>
                  {ACCESS_LABELS[choice]}
                </option>
              ))}
            </select>
            <div className="d-flex gap-3">
              {TASK_ROLES.map((role) => (
                <label key={role} className="form-check mb-0">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    checked={access === "edit" && roles.includes(role)}
                    disabled={access !== "edit" || (roleDisabled?.(person, role) ?? false)}
                    onChange={(event) =>
                      onChange({
                        ...person,
                        roles: event.target.checked
                          ? [...roles, role]
                          : roles.filter((other) => other !== role),
                      })
                    }
                  />
                  <span className="form-check-label">{MEMBER_ROLE_LABELS[role]}</span>
                </label>
              ))}
            </div>
            {warning ? <div className="small muted people-rows-note">{warning}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}
