import path from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { MediaConfig } from "../../config/env";
import { createLimiter } from "../../lib/limiter";
import type { Logger } from "../../lib/logger";
import type { ObjectStorage } from "../../lib/storage";
import { computePeaks } from "../../lib/waveformPeaks";

const compress = promisify(gzip);

export type WaveformsService = {
  generate: (audioKey: string) => Promise<string | null>;
};

export function peaksKeyFor(audioKey: string): string {
  const audioDir = path.posix.dirname(audioKey);
  const { name } = path.posix.parse(audioKey);
  return path.posix.join(path.posix.dirname(audioDir), "peaks", `${name}.json`);
}

export function createWaveformsService({
  storage,
  media,
  logger,
}: {
  storage: ObjectStorage;
  media: MediaConfig;
  logger: Logger;
}): WaveformsService {
  const limit = createLimiter(media.ffmpegConcurrency);
  return {
    generate: async (audioKey) => {
      const peaksKey = peaksKeyFor(audioKey);
      try {
        const source = await storage.presignInternalRead(audioKey);
        const peaks = await limit(() => computePeaks(media.ffmpegPath, source));
        const body = await compress(JSON.stringify(peaks));
        await storage.putBytes(peaksKey, body, {
          contentType: "application/json",
          contentEncoding: "gzip",
        });
        return peaksKey;
      } catch (err) {
        logger.warn({ err, audioKey }, "waveform peaks not generated; the editor will decode");
        return null;
      }
    },
  };
}
