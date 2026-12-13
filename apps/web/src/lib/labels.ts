import type {
  MemberRole,
  SpeakerGender,
  TaskStage,
  TaskStatus,
  UserRole,
  UserStatus,
} from "@bhashacheck/contracts";

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  unassigned: "Unassigned",
  assigned: "Assigned",
  in_progress: "In progress",
  completed: "Completed",
};

export const TASK_STAGE_LABELS: Record<TaskStage, string> = {
  transcription: "Transcription",
  verification: "Verification",
};

export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  admin: "Admin",
  annotator: "Annotator",
  reviewer: "Reviewer",
  viewer: "Viewer",
};

export const GENDER_LABELS: Record<SpeakerGender, string> = {
  male: "Male",
  female: "Female",
  other: "Other",
  unspecified: "Unspecified",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super admin",
  admin: "Admin",
  annotator: "Annotator",
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  pending: "Awaiting approval",
  approved: "Approved",
  rejected: "Rejected",
  deactivated: "Deactivated",
};
