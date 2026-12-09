import path from "node:path";
import { mkdir, realpath, rm } from "node:fs/promises";

function contains(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(root + path.sep);
}
export function danceLiveStorageRoot(): string {
  const media = path.resolve(
    process.env.MEDIA_STORAGE_PATH?.trim() ||
      path.join(process.cwd(), ".public-media"),
  );
  const root = path.resolve(
    process.env.DANCE_LIVE_STORAGE_PATH?.trim() ||
      (process.env.MEDIA_STORAGE_PATH?.trim()
        ? path.join(path.dirname(media), "dance-live-private")
        : path.join(process.cwd(), ".dance-live-private")),
  );
  const publicRoots = [
    media,
    path.join(process.cwd(), "client/public"),
    path.join(process.cwd(), "dist/public"),
  ].map((p) => path.resolve(p));
  if (publicRoots.some((p) => contains(p, root) || contains(root, p)))
    throw new Error(
      "D&L storage must be separate from public media directories",
    );
  return root;
}
export async function ensurePrivateStorage(): Promise<string> {
  const root = danceLiveStorageRoot();
  await mkdir(root, { recursive: true, mode: 0o700 });
  const actual = await realpath(root);
  for (const candidate of [
    process.env.MEDIA_STORAGE_PATH,
    path.join(process.cwd(), "client/public"),
    path.join(process.cwd(), "dist/public"),
  ]) {
    if (!candidate) continue;
    const publicRoot = await realpath(path.resolve(candidate)).catch(() =>
      path.resolve(candidate),
    );
    if (contains(publicRoot, actual) || contains(actual, publicRoot))
      throw new Error("D&L storage symlink overlaps public media");
  }
  return actual;
}
export function clipMediaPaths(
  fileKey: string,
  root = danceLiveStorageRoot(),
): { directory: string; video: string; thumbnail: string } {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      fileKey,
    )
  )
    throw new Error("Invalid clip storage key");
  const directory = path.join(root, fileKey);
  return {
    directory,
    video: path.join(directory, "video.mp4"),
    thumbnail: path.join(directory, "thumbnail.jpg"),
  };
}
export async function removeClipMedia(fileKey: string): Promise<void> {
  const root = await ensurePrivateStorage();
  await rm(clipMediaPaths(fileKey, root).directory, {
    recursive: true,
    force: true,
  });
}
export function clipMediaUrls(clipId: number) {
  return {
    videoUrl: `/api/dance-live/media/${clipId}/video`,
    thumbnailUrl: `/api/dance-live/media/${clipId}/thumbnail`,
  };
}
