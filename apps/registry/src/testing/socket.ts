// A fake TCP socket for the probe: it hands the request to `answer` and streams back what that returns.
import type { Dial, Socket } from "../probe";

export type Answer = (request: string) => string | undefined | Promise<string | undefined>;

/** Dials that answer with `answer`; `refuse` makes a dial fail like a closed port, `hang` never answers. */
export function fakeDial(answer: Answer | "refuse" | "hang"): Dial & { calls: string[] } {
  const calls: string[] = [];
  const dial = (hostname: string, port: number): Socket => {
    calls.push(`${hostname}:${port}`);
    let reply: (text: string | undefined) => void = () => {};
    const replied = new Promise<string | undefined>((resolve) => (reply = resolve));
    const writable = new WritableStream<Uint8Array>({
      async write(chunk) {
        if (answer === "refuse") throw Error("connection refused");
        if (answer === "hang") return;
        reply(await answer(new TextDecoder().decode(chunk)));
      },
    });
    const readable = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const text = await replied;
        if (text) controller.enqueue(new TextEncoder().encode(text));
        controller.close();
      },
    });
    return { readable, writable, close: async () => reply(undefined) };
  };
  return Object.assign(dial, { calls });
}

/** The nonce in a status request. */
export const nonceOf = (request: string): string => /nonce=([A-Za-z0-9_-]+)/.exec(request)?.[1] ?? "";

/** An HTTP response holding `body` as JSON. */
export const httpJson = (body: unknown, status = "200 OK"): string => {
  const text = JSON.stringify(body);
  return `HTTP/1.1 ${status}\r\nContent-Type: application/json\r\nContent-Length: ${text.length}\r\nConnection: close\r\n\r\n${text}`;
};
