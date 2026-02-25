/**
 * ae-runner.ts
 *
 * Executes ExtendScript (.jsx) code inside a running instance of Adobe After
 * Effects, and returns the result as parsed JSON.
 *
 * Platform support:
 *   macOS   – osascript DoScript
 *   Windows – AfterFX.exe -r <script>
 *
 * After each script execution the helper reads a temporary JSON file written
 * by the script itself.  This sidesteps encoding issues with osascript's return
 * value.
 *
 * Environment variables:
 *   AE_VERSION     – AE year suffix, e.g. "2024"  (default: "2024")
 *   AE_PATH        – Full path to AfterFX.exe on Windows
 *   AERENDER_PATH  – Full path to aerender binary
 *   AE_DRY_RUN     – If "1", skip actual execution and return mock data
 */

import { exec } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import type { AERenderOptions, ScriptResult } from './types.js';

const execAsync = promisify(exec);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getAEVersion(): string {
  return process.env.AE_VERSION ?? '2024';
}

function getAEPath(): string {
  if (process.env.AE_PATH) return process.env.AE_PATH;
  const ver = getAEVersion();
  if (os.platform() === 'win32') {
    return `C:\\Program Files\\Adobe\\Adobe After Effects ${ver}\\Support Files\\AfterFX.exe`;
  }
  return `/Applications/Adobe After Effects ${ver}/aerender`; // not used on mac for interactive
}

function getAERenderPath(): string {
  if (process.env.AERENDER_PATH) return process.env.AERENDER_PATH;
  const ver = getAEVersion();
  if (os.platform() === 'win32') {
    return `C:\\Program Files\\Adobe\\Adobe After Effects ${ver}\\Support Files\\aerender.exe`;
  }
  return `/Applications/Adobe After Effects ${ver}/aerender`;
}

function isDryRun(): boolean {
  return process.env.AE_DRY_RUN === '1';
}

/** Escape a file path for safe embedding inside a JSX string literal. */
function escapePath(p: string): string {
  return p.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

// ─── Script wrapper ───────────────────────────────────────────────────────────

/**
 * Wraps arbitrary ExtendScript in a try/catch that writes a JSON result to a
 * temp file so we can retrieve it reliably after execution.
 */
function buildWrappedScript(userScript: string, outputPath: string): string {
  return `(function () {
  var _out = new File("${escapePath(outputPath)}");
  try {
    var _result = (function () {
${userScript}
    })();
    _out.open("w");
    _out.write(JSON.stringify({ success: true, data: _result }));
    _out.close();
  } catch (e) {
    _out.open("w");
    _out.write(JSON.stringify({ success: false, error: e.toString() }));
    _out.close();
  }
})();`;
}

// ─── Platform execution ───────────────────────────────────────────────────────

async function executeOnMac(scriptFile: string): Promise<void> {
  const ver = getAEVersion();
  const appName = `Adobe After Effects ${ver}`;
  const posixPath = scriptFile.replace(/\\/g, '/');
  const cmd = `osascript -e 'tell application "${appName}" to DoScript POSIX file "${posixPath}"'`;
  await execAsync(cmd, { timeout: 120_000 });
}

async function executeOnWindows(scriptFile: string): Promise<void> {
  const aePath = getAEPath();
  await execAsync(`"${aePath}" -r "${scriptFile}"`, { timeout: 120_000 });
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Execute a block of ExtendScript code inside the running After Effects
 * application and return the parsed result.
 *
 * The script should `return` a JSON-serialisable value; that value is
 * available as `result.data` on success.
 */
export async function executeInAE<T = unknown>(
  script: string
): Promise<ScriptResult<T>> {
  if (isDryRun()) {
    return { success: true, data: undefined };
  }

  const tmpDir = os.tmpdir();
  const ts = Date.now();
  const scriptFile = path.join(tmpDir, `ae_script_${ts}.jsx`);
  const outputFile = path.join(tmpDir, `ae_output_${ts}.json`);

  const wrappedScript = buildWrappedScript(script, outputFile);

  try {
    await fs.writeFile(scriptFile, wrappedScript, 'utf-8');

    const platform = os.platform();
    if (platform === 'darwin') {
      await executeOnMac(scriptFile);
    } else if (platform === 'win32') {
      await executeOnWindows(scriptFile);
    } else {
      throw new Error(
        'Adobe After Effects is only supported on macOS and Windows.'
      );
    }

    const raw = await fs.readFile(outputFile, 'utf-8');
    return JSON.parse(raw) as ScriptResult<T>;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    await fs.unlink(scriptFile).catch(() => undefined);
    await fs.unlink(outputFile).catch(() => undefined);
  }
}

/**
 * Invoke aerender for headless rendering of an After Effects project.
 * Does not require After Effects to be open.
 */
export async function runAERender(
  options: AERenderOptions
): Promise<ScriptResult<{ stdout: string; stderr: string }>> {
  if (isDryRun()) {
    return {
      success: true,
      data: { stdout: '[dry-run] aerender skipped', stderr: '' },
    };
  }

  const aerenderPath = getAERenderPath();

  const parts: string[] = [
    `"${aerenderPath}"`,
    `-project "${options.projectPath}"`,
  ];

  if (options.compName) parts.push(`-comp "${options.compName}"`);
  if (options.outputPath) parts.push(`-output "${options.outputPath}"`);
  if (options.renderSettings)
    parts.push(`-RStemplate "${options.renderSettings}"`);
  if (options.outputModule)
    parts.push(`-OMtemplate "${options.outputModule}"`);
  if (options.startFrame !== undefined)
    parts.push(`-s ${options.startFrame}`);
  if (options.endFrame !== undefined) parts.push(`-e ${options.endFrame}`);

  const cmd = parts.join(' ');

  try {
    const { stdout, stderr } = await execAsync(cmd, { timeout: 3_600_000 });
    return { success: true, data: { stdout, stderr } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
