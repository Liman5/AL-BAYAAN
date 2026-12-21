export const REFRESH_PULL_THRESHOLD = 80;

export function isRefreshPull(horizontal: number, downward: number, minimum = 12) {
  return downward >= minimum && downward >= Math.abs(horizontal) * 1.35;
}
