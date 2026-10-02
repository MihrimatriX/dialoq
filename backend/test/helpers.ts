import { io as connect, Socket } from "socket.io-client";
import { createVadidenServer, VadidenServerOptions } from "../src/server";

export const silentLogger = { log() {}, warn() {}, error() {} };

export interface TestUser {
  id?: string;
  name: string;
  avatar: string;
  profession: string;
  bio: string;
}

export const makeUser = (name: string, profession = "Student"): TestUser => ({
  id: `id-${name}`,
  name,
  avatar: "🙂",
  profession,
  bio: `${name} bio`,
});

export async function startServer(options: VadidenServerOptions = {}) {
  const server = createVadidenServer({
    logger: silentLogger,
    roomsBroadcastDelayMs: 10,
    ...options,
  });
  const port = await server.listen(0, "127.0.0.1");
  const url = `http://127.0.0.1:${port}`;
  const clients: Socket[] = [];

  const client = (): Promise<Socket> =>
    new Promise((resolve, reject) => {
      const socket = connect(url, { transports: ["websocket"], forceNew: true, reconnection: false });
      clients.push(socket);
      socket.once("connect", () => resolve(socket));
      socket.once("connect_error", reject);
    });

  const stop = async () => {
    clients.forEach((c) => c.disconnect());
    await server.close();
  };

  return { server, url, client, stop };
}

export function waitFor<T = any>(socket: Socket, event: string, timeoutMs = 1500): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for "${event}"`));
    }, timeoutMs);
    const handler = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, handler);
  });
}

/** Resolves true if the event is NOT received within `ms`. */
export function expectSilence(socket: Socket, event: string, ms = 200): Promise<boolean> {
  return new Promise((resolve) => {
    const handler = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      socket.off(event, handler);
      resolve(true);
    }, ms);
    socket.once(event, handler);
  });
}

/** Waits until a roomStateUpdated payload satisfies the predicate. */
export function waitForRoomState(
  socket: Socket,
  predicate: (room: any) => boolean,
  timeoutMs = 1500,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("roomStateUpdated", handler);
      reject(new Error("Timed out waiting for matching roomStateUpdated"));
    }, timeoutMs);
    const handler = (room: any) => {
      if (!predicate(room)) return;
      clearTimeout(timer);
      socket.off("roomStateUpdated", handler);
      resolve(room);
    };
    socket.on("roomStateUpdated", handler);
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
