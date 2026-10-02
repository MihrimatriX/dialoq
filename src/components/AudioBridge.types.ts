export interface AudioBridgeHandle {
  /**
   * Runs a script inside the audio page. Scripts sent before the page has
   * finished booting are queued and flushed in order once it is ready, so
   * signals and state updates are never lost to a loading race.
   */
  inject: (script: string) => void;
}

export interface AudioBridgeProps {
  /** Full HTML document; it must post `{ type: "__ready" }` once its API is installed. */
  html: string;
  onMessage: (message: { type: string; [key: string]: any }) => void;
}

export const READY_MESSAGE = "__ready";

export function parseBridgeMessage(raw: unknown): { type: string; [key: string]: any } | null {
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return data && typeof data === "object" && typeof data.type === "string" ? data : null;
  } catch {
    return null;
  }
}

/** Serializes a value so it can be embedded in an injected script safely. */
export const toScriptLiteral = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
