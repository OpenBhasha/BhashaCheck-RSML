import type { PublicUser } from "../modules/users/users.repository";

declare global {
  namespace Express {
    interface Request {
      auth?: { user: PublicUser };
    }
  }
}

export {};
