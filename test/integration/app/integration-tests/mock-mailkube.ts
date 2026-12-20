import { createServer, type IncomingHttpHeaders, type Server } from "node:http";

/** One request the mock received. */
export interface Recorded {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: Record<string, any> | undefined;
}

/** One canned answer. */
export interface Canned {
  status?: number;
  headers?: Record<string, string>;
  body?: unknown;
  /** Milliseconds to wait before answering. */
  delayMs?: number;
}

type Responder = Canned | ((request: Recorded) => Canned);

export const MOCK_PORT = 4010;

/**
 * A stand-in for the Mailkube API on 127.0.0.1:4010: it records every request and answers from a
 * queue of canned answers (one per request, in order), then from `fallback`. The provider's SDK
 * builds and sends real HTTP requests to it through Node's real `fetch`.
 */
export function createMock() {
  const requests: Recorded[] = [];
  let queue: Responder[] = [];
  let counter = 0;
  let fallback: Responder = () => ({
    body: { id: `em_mock_${++counter}`, message_id: `<em_mock_${counter}@mailkube.test>` },
  });
  let server: Server | undefined;

  return {
    requests,
    /** Answer the next requests with these, in order. */
    respondWith(...responders: Responder[]) {
      queue = [...responders];
    },
    /** Answer every request the queue does not cover. */
    respondAlwaysWith(responder: Responder) {
      fallback = responder;
    },
    /** Forget the recorded requests and any queued answer. */
    reset() {
      requests.length = 0;
      queue = [];
      counter = 0;
    },
    start(): Promise<void> {
      server = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          const recorded: Recorded = {
            method: req.method ?? "",
            path: req.url ?? "",
            headers: req.headers,
            body: raw ? JSON.parse(raw) : undefined,
          };
          requests.push(recorded);
          const responder = queue.shift() ?? fallback;
          const canned = typeof responder === "function" ? responder(recorded) : responder;
          setTimeout(() => {
            res.writeHead(canned.status ?? 200, {
              "content-type": "application/json",
              ...canned.headers,
            });
            res.end(JSON.stringify(canned.body ?? {}));
          }, canned.delayMs ?? 0);
        });
      });
      return new Promise((resolve, reject) => {
        server?.once("error", reject);
        server?.listen(MOCK_PORT, "127.0.0.1", () => resolve());
      });
    },
    stop(): Promise<void> {
      return new Promise((resolve) => {
        if (!server) return resolve();
        server.closeAllConnections();
        server.close(() => resolve());
      });
    },
  };
}
