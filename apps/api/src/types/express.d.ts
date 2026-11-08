import type { ProjectScope } from "../modules/projects/projects.service";
import type { TaskScope } from "../modules/tasks/tasks.service";
import type { PublicUser } from "../modules/users/users.repository";

declare global {
  namespace Express {
    interface Request {
      auth?: { user: PublicUser };
      projectScope?: ProjectScope;
      taskScope?: TaskScope;
    }
  }
}

export {};
