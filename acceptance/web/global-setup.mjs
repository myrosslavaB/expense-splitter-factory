// Wait until the adapter accepts connections on 127.0.0.1:5180 (at most 20 seconds).
import net from "node:net";

const connect = () => new Promise((resolve) => {
  const s = net.connect({ host: "127.0.0.1", port: 5180 });
  s.once("connect", () => { s.destroy(); resolve(true); });
  s.once("error", () => resolve(false));
});

export default async function globalSetup() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await connect()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("the web adapter did not accept connections on 127.0.0.1:5180 within 20 seconds");
}
