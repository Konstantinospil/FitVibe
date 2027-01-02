import path from "node:path";

/**
 * Whether `target` lies below `root`. Compares whole path segments, so a sibling such as
 * `/app/storage-x` is not inside `/app/storage`. The root itself is not inside itself.
 */
export function isInsideDirectory(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}
