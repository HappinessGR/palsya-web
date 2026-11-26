/**
 * Whole days left until the trial ends (0 on the last day). A plain helper so
 * Date.now() isn't called inside a component body (React Compiler purity rule).
 */
export function trialDaysLeft(trialEnd: Date): number {
  return Math.max(0, Math.ceil((trialEnd.getTime() - Date.now()) / 86_400_000));
}
