// What the window may ask the main process. Nothing is listed here by hand: the types are read from the functions that
// answer, so a call with a wrong name, too many arguments or a wrong one is an error in `npm run typecheck` (ADR 181).
export type Api = import('../electron/main.cjs').Api;
export type CallName = keyof Api;
export type CallArgs<K extends CallName> = Parameters<Api[K]>;
/** Bytes leave the main process as a Buffer and arrive in the window as a plain Uint8Array. */
export type Answer<K extends CallName> = Awaited<ReturnType<Api[K]>> extends Uint8Array ? Uint8Array<ArrayBuffer> : Awaited<ReturnType<Api[K]>>;

/** What the main process sends by itself. */
export type Channel = 'job' | 'stream' | 'files-changed' | 'update' | 'focus' | 'studio' | 'flush' | 'open-novel' | 'undo' | 'changed';

/** The only bridge between the window and the main process (electron/preload.cjs). */
export interface Bridge {
  invoke(name: string, args: unknown[]): Promise<{ ok: boolean; value?: any; error?: string; code?: string; cancelled?: boolean }>;
  dropped(files: Iterable<File>): Promise<any>;
  on(channel: Channel, fn: (data: any) => void): () => void;
}
