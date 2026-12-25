import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const apiDir = join(root, "api");
const webDir = join(root, "web");
const venvDir = join(apiDir, ".venv");
const venvPython = join(
  venvDir,
  process.platform === "win32" ? "Scripts" : "bin",
  process.platform === "win32" ? "python.exe" : "python",
);
const python = process.platform === "win32" ? "python" : "python3";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const nextCli = join(webDir, "node_modules", "next", "dist", "bin", "next");

function runSetup(label, command, args, cwd) {
  const isWindowsCommand = process.platform === "win32" && command.endsWith(".cmd");
  const executable = isWindowsCommand ? process.env.ComSpec ?? "cmd.exe" : command;
  const commandArgs = isWindowsCommand
    ? ["/d", "/s", "/c", `${command} ${args.join(" ")}`]
    : args;
  const result = spawnSync(executable, commandArgs, {
    cwd,
    stdio: "inherit",
  });
  if (result.error) {
    throw new Error(`${label} failed: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} exited with code ${result.status ?? "unknown"}.`);
  }
}

function startService(label, command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: "inherit", shell: false });
  child.on("error", (error) => {
    console.error(`${label} could not start: ${error.message}`);
    stopServices(1);
  });
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(
        `${label} stopped unexpectedly (code ${code ?? "none"}${signal ? `, signal ${signal}` : ""}).`,
      );
      stopServices(code && code > 0 ? code : 1);
    }
    finishIfStopped();
  });
  return child;
}

let services = [];
let stopping = false;
let exitCode = 0;

function finishIfStopped() {
  if (
    stopping &&
    services.every(
      (service) => service.exitCode !== null || service.signalCode !== null,
    )
  ) {
    process.exitCode = exitCode;
  }
}

function stopServices(code = 0) {
  if (stopping) {
    if (code !== 0) exitCode = code;
    return;
  }
  stopping = true;
  exitCode = code;
  for (const service of services) {
    if (service.exitCode === null && service.signalCode === null) service.kill();
  }
  finishIfStopped();
}

process.on("SIGINT", () => {
  console.log("\nStopping RelayOps services…");
  stopServices();
});
process.on("SIGTERM", () => stopServices());

try {
  if (!existsSync(venvPython)) {
    console.log("Creating the API virtual environment…");
    runSetup("Python virtual environment setup", python, ["-m", "venv", venvDir], apiDir);
  }

  console.log("Checking API dependencies…");
  runSetup(
    "API dependency installation",
    venvPython,
    ["-m", "pip", "install", "-e", ".[dev]"],
    apiDir,
  );

  console.log("Checking dashboard dependencies…");
  runSetup("Dashboard dependency installation", npm, ["install"], webDir);

  if (!existsSync(nextCli)) {
    throw new Error(`Next.js CLI was not found at ${nextCli}.`);
  }

  console.log("Starting API at http://127.0.0.1:8000");
  services.push(
    startService(
      "RelayOps API",
      venvPython,
      ["-m", "uvicorn", "relayops_api.main:app", "--host", "127.0.0.1", "--port", "8000"],
      apiDir,
    ),
  );
  console.log("Starting dashboard at http://127.0.0.1:3000");
  services.push(
    startService(
      "RelayOps dashboard",
      process.execPath,
      [nextCli, "dev", "--hostname", "127.0.0.1", "--port", "3000"],
      webDir,
    ),
  );
  console.log("Keep this terminal open. Press Ctrl+C to stop both services.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  stopServices(1);
}
