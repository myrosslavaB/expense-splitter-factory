// Raw HTTP/1.1 client for the API cases. It sends exactly the bytes given (no URL normalization, any Host header)
// and returns the status, headers and body as received.
import net from "node:net";

export const PORT = 5180;
export const HOST = `127.0.0.1:${PORT}`;

function dechunk(buf) {
  const parts = [];
  let i = 0;
  for (;;) {
    const eol = buf.indexOf("\r\n", i);
    if (eol < 0) throw new Error("bad chunked body");
    const size = parseInt(buf.subarray(i, eol).toString("latin1").split(";")[0], 16);
    if (Number.isNaN(size)) throw new Error("bad chunk size");
    if (size === 0) return Buffer.concat(parts);
    parts.push(buf.subarray(eol + 2, eol + 2 + size));
    i = eol + 2 + size + 2;
  }
}

export function parseResponse(data, method = "GET") {
  const end = data.indexOf("\r\n\r\n");
  if (end < 0) throw new Error(`incomplete response: ${JSON.stringify(data.toString("latin1").slice(0, 200))}`);
  const lines = data.subarray(0, end).toString("latin1").split("\r\n");
  const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(lines[0])?.[1]);
  const headers = {};
  for (const line of lines.slice(1)) {
    const k = line.slice(0, line.indexOf(":")).trim().toLowerCase();
    const v = line.slice(line.indexOf(":") + 1).trim();
    headers[k] = k in headers ? `${headers[k]}, ${v}` : v;
  }
  const rawBody = data.subarray(end + 4);
  let body = rawBody;
  if (method !== "HEAD" && /chunked/i.test(headers["transfer-encoding"] ?? "")) body = dechunk(rawBody);
  else if (method !== "HEAD" && headers["content-length"] !== undefined) body = rawBody.subarray(0, Number(headers["content-length"]));
  return { status, headers, body, text: body.toString("utf8"), rawBody };
}

// Send one request on a new connection with "Connection: close" and read until the server closes it.
export function request({ method = "GET", path = "/", headers = {}, body, chunked = false, timeout = 15_000, port = PORT }) {
  const payload = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
  const all = { Host: `127.0.0.1:${port}`, ...headers, Connection: "close" };
  if (payload && chunked) all["Transfer-Encoding"] = "chunked";
  else if (payload) all["Content-Length"] = String(payload.length);
  let head = `${method} ${path} HTTP/1.1\r\n`;
  for (const [k, v] of Object.entries(all)) if (v !== null) head += `${k}: ${v}\r\n`;
  head += "\r\n";
  let wire = Buffer.from(head, "latin1");
  if (payload && chunked) {
    const parts = [wire];
    for (let i = 0; i < payload.length; i += 8192) {
      const piece = payload.subarray(i, i + 8192);
      parts.push(Buffer.from(`${piece.length.toString(16)}\r\n`, "latin1"), piece, Buffer.from("\r\n", "latin1"));
    }
    parts.push(Buffer.from("0\r\n\r\n", "latin1"));
    wire = Buffer.concat(parts);
  } else if (payload) wire = Buffer.concat([wire, payload]);

  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = net.connect({ host: "127.0.0.1", port });
    const timer = setTimeout(() => { socket.destroy(); reject(new Error(`no complete response within ${timeout} ms`)); }, timeout);
    const done = () => {
      clearTimeout(timer);
      try { resolve(parseResponse(Buffer.concat(chunks), method)); } catch (e) { reject(e); }
    };
    socket.on("data", (d) => chunks.push(d));
    socket.on("end", done);
    socket.on("error", (e) => {
      // A server may reset the connection after answering early (for example 413): keep what arrived.
      if (chunks.length) done();
      else { clearTimeout(timer); reject(e); }
    });
    socket.on("connect", () => socket.write(wire));
  });
}

// Send the head of a request with a declared body and only `partial` body bytes, then keep the connection open
// without sending more. Resolves with the response and the time until it was complete (status line, headers
// and the full Content-Length body), or rejects after `timeout` ms.
export function stalledRequest({ path, headers = {}, declaredLength, partial, timeout }) {
  let head = `POST ${path} HTTP/1.1\r\nHost: ${HOST}\r\n`;
  for (const [k, v] of Object.entries({ ...headers, "Content-Length": String(declaredLength) })) head += `${k}: ${v}\r\n`;
  const wire = Buffer.concat([Buffer.from(`${head}\r\n`, "latin1"), Buffer.from(partial, "utf8")]);
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = net.connect({ host: "127.0.0.1", port: PORT });
    let sentAt = 0;
    let settled = false;
    const finish = (fn) => { if (settled) return; settled = true; clearTimeout(timer); socket.destroy(); fn(); };
    const timer = setTimeout(() => finish(() => reject(new Error(`no complete response within ${timeout} ms; received ${JSON.stringify(Buffer.concat(chunks).toString("latin1").slice(0, 200))}`))), timeout);
    const tryComplete = () => {
      const data = Buffer.concat(chunks);
      const end = data.indexOf("\r\n\r\n");
      if (end < 0) return;
      const length = /\r\ncontent-length:\s*(\d+)/i.exec(data.subarray(0, end).toString("latin1"))?.[1];
      if (length !== undefined && data.length - end - 4 >= Number(length)) finish(() => resolve({ ...parseResponse(data), elapsedMs: Date.now() - sentAt }));
    };
    socket.on("data", (d) => { chunks.push(d); tryComplete(); });
    socket.on("end", () => { if (chunks.length) finish(() => { try { resolve({ ...parseResponse(Buffer.concat(chunks)), elapsedMs: Date.now() - sentAt }); } catch (e) { reject(e); } }); });
    socket.on("error", (e) => { if (chunks.length) socket.emit("end"); else finish(() => reject(e)); });
    socket.on("connect", () => { sentAt = Date.now(); socket.write(wire); });
  });
}
