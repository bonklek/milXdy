// A local, single-request bridge. Only the operator chooses the executable.
// Exchange one JSON object on stdin and stdout. Never log the input or audio.
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { resolve } from "node:path";

const executable = process.argv[2];
if (!executable) throw new Error("Pass the path to a trusted local speech adapter");
const port = Number(process.env.PORT || 8787);
const address = "127.0.0.1";
let busy = false;

function allowedOrigin(origin) {
  return !origin || /^((chrome|moz)-extension:\/\/[a-z0-9-]+|https:\/\/(x\.com|twitter\.com))$/.test(origin);
}

async function readInput(request) {
  let body = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16384) throw new Error();
  }
  const { text, rate = 1, voiceURI = null, volume = 1 } = JSON.parse(body);
  if (typeof text !== "string" || !text.trim() || text.length > 1200 ||
      !Number.isFinite(rate) || rate <= 0 || rate > 10 ||
      !Number.isFinite(volume) || volume < 0 || volume > 1 ||
      (voiceURI !== null && typeof voiceURI !== "string")) throw new Error();
  return JSON.stringify({ text, rate, volume, voiceURI });
}

function render(input, response) {
  busy = true;
  const child = execFile(resolve(executable), [], {
    timeout: 27000, maxBuffer: 28 * 1024 * 1024, killSignal: "SIGKILL",
  }, (error, stdout) => {
    busy = false;
    if (response.destroyed) return;
    if (error) return response.writeHead(502).end();
    response.writeHead(200, { "Content-Type": "application/json" }).end(stdout);
  });
  child.stdin.on("error", () => child.kill());
  child.stdin.end(input);
  response.on("close", () => {
    if (!response.writableEnded) child.kill();
  });
}

const server = createServer({ requestTimeout: 10000 }, async (req, res) => {
  const { origin, host } = req.headers;
  res.setHeader("Cache-Control", "no-store");
  if (host !== `${address}:${port}` || req.url !== "/speak" || !allowedOrigin(origin)) {
    return res.writeHead(403).end();
  }
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  if (req.method === "OPTIONS") {
    return res.writeHead(204, { "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" }).end();
  }
  if (req.method !== "POST" || req.headers["content-type"]?.split(";")[0] !== "application/json") {
    return res.writeHead(415).end();
  }
  try {
    const input = await readInput(req);
    if (busy) return res.writeHead(429).end();
    render(input, res);
  } catch {
    res.writeHead(400).end();
  }
});
server.listen(port, address, () => console.log(`Local speech endpoint http://${address}:${port}/speak`));
