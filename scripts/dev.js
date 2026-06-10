const { spawn } = require("node:child_process");
const path = require("node:path");

const args = [];
const input = process.argv.slice(2);

for (let index = 0; index < input.length; index += 1) {
  const arg = input[index];

  if (arg === "--host") {
    args.push("-H");
    if (input[index + 1]) {
      args.push(input[index + 1]);
      index += 1;
    }
    continue;
  }

  args.push(arg);
}

const nextBin = path.join(process.cwd(), "node_modules", ".bin", "next");
const child = spawn(nextBin, ["dev", ...args], {
  stdio: "inherit",
  env: process.env
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});
