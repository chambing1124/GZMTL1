/**
 * 统一错误登记：把原本被静默吞掉的异常收敛成「控制台 warn + 全局计数」，
 * 线上出问题时可以在控制台看 __gzl1Errors 知道哪个模块在吞错。
 */
export const errorCounts: Record<string, number> = Object.create(null);

export function swallow(tag: string, e: unknown): void {
  errorCounts[tag] = (errorCounts[tag] ?? 0) + 1;
  console.warn('[gzl1:' + tag + ']', e);
  (globalThis as any).__gzl1Errors = errorCounts;
}

/** 只登记、不打印（高频路径用，避免刷屏） */
export function swallowQuiet(tag: string): void {
  errorCounts[tag] = (errorCounts[tag] ?? 0) + 1;
  (globalThis as any).__gzl1Errors = errorCounts;
}

/** 安装全局兜底：未捕获异常与未处理 Promise 也进同一张表 */
export function installErrorSink(): void {
  (globalThis as any).__gzl1Errors = errorCounts;
  addEventListener('error', (ev) => swallow('window.error', (ev as ErrorEvent).error ?? (ev as ErrorEvent).message));
  addEventListener('unhandledrejection', (ev) => swallow('window.rejection', (ev as PromiseRejectionEvent).reason));
}
