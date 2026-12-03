export type Handler<T = any> = (payload: T) => void;

/** Tiny typed emitter. */
export class Emitter<E extends Record<string, any> = Record<string, any>> {
  private map = new Map<keyof E, Set<Handler>>();
  on<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    let set = this.map.get(type);
    if (!set) this.map.set(type, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }
  once<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }
  emit<K extends keyof E>(type: K, payload?: E[K]): void {
    const set = this.map.get(type);
    if (set) for (const fn of [...set]) fn(payload as E[K]);
  }
}
