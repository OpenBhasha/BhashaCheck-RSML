import type { Theme } from "react-select";

export function selectTheme(theme: Theme): Theme {
  return {
    ...theme,
    borderRadius: 6,
    colors: {
      ...theme.colors,
      primary: "#5b3cc4",
      primary75: "#7a5fd6",
      primary50: "#d9cffb",
      primary25: "#efeaff",
    },
  };
}
