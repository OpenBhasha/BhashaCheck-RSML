import bcrypt from "bcrypt";

export type PasswordHasher = {
  hash: (password: string) => Promise<string>;
  verify: (password: string, hash: string | null) => Promise<boolean>;
};

export function createPasswordHasher(rounds: number): PasswordHasher {
  const timingEqualiser = bcrypt.hashSync("timing-equaliser", rounds);
  return {
    hash: (password) => bcrypt.hash(password, rounds),
    verify: async (password, hash) => {
      const matches = await bcrypt.compare(password, hash ?? timingEqualiser);
      return hash !== null && matches;
    },
  };
}
