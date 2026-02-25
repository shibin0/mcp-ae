/**
 * Adobe After Effects Bridge
 *
 * Communicates with After Effects via:
 * - macOS: AppleScript (osascript) calling AE's DoScript
 * - Windows: COM automation via cscript/wscript
 * - File-based: Writes script to watched temp file (cross-platform fallback)
 */

import { exec } from "child_process";
import { promisify } from "util";
import { writeFile, readFile, unlink, mkdtemp } from "fs/promises";
import { join } from "path";
import { tmpdir, platform } from "os";

const execAsync = promisify(exec);

export interface AEResult {
  success: boolean;
  result?: string;
  error?: string;
}

export interface AEComposition {
  id: number;
  name: string;
  width: number;
  height: number;
  duration: number;
  frameRate: number;
  numLayers: number;
}

export interface AELayer {
  index: number;
  name: string;
  type: string;
  enabled: boolean;
  startTime: number;
  duration: number;
}

export interface AERenderJob {
  compName: string;
  outputPath: string;
  outputModule?: string;
  renderSettings?: string;
}

/**
 * Wraps an ExtendScript snippet in a result-returning envelope.
 * AE's DoScript returns the last evaluated expression as a string.
 */
function wrapScript(script: string): string {
  return `
(function() {
  try {
    var __result__ = (function() {
      ${script}
    })();
    return JSON.stringify({ success: true, result: __result__ !== undefined ? String(__result__) : null });
  } catch(e) {
    return JSON.stringify({ success: false, error: e.message });
  }
})();
`.trim();
}

async function runOnMac(script: string): Promise<AEResult> {
  const escaped = script.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
  const appleScript = `tell application "Adobe After Effects" to DoScript "${escaped}"`;

  try {
    const { stdout } = await execAsync(`osascript -e '${appleScript.replace(/'/g, "'\\''")}'`);
    const raw = stdout.trim();
    try {
      return JSON.parse(raw) as AEResult;
    } catch {
      return { success: true, result: raw };
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}

async function runOnWindows(script: string): Promise<AEResult> {
  // Write VBScript that uses COM to talk to After Effects
  const tmpDir = await mkdtemp(join(tmpdir(), "mcp-ae-"));
  const jsxPath = join(tmpDir, "script.jsx");
  const vbsPath = join(tmpDir, "run.vbs");
  const resultPath = join(tmpDir, "result.json");

  // Embed result write into the script
  const wrappedScript = `
${script}
var __file__ = new File("${resultPath.replace(/\\/g, "\\\\")}");
__file__.open("w");
__file__.write(JSON.stringify({ success: true, result: typeof __result__ !== "undefined" ? String(__result__) : null }));
__file__.close();
`;

  const vbs = `
Set aeApp = GetObject(, "AfterEffects.Application")
aeApp.DoScript "${jsxPath.replace(/\\/g, "\\\\")}"
`;

  try {
    await writeFile(jsxPath, wrappedScript, "utf8");
    await writeFile(vbsPath, vbs, "utf8");
    await execAsync(`cscript //NoLogo "${vbsPath}"`);
    const raw = await readFile(resultPath, "utf8");
    return JSON.parse(raw) as AEResult;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  } finally {
    await unlink(jsxPath).catch(() => {});
    await unlink(vbsPath).catch(() => {});
    await unlink(resultPath).catch(() => {});
  }
}

/**
 * File-based approach: write a .jsx script, execute it via AE's command-line interface.
 * Works when AE is started with -noUI or via aerender.
 */
async function runViaFile(script: string, aerenderPath?: string): Promise<AEResult> {
  const tmpDir = await mkdtemp(join(tmpdir(), "mcp-ae-"));
  const jsxPath = join(tmpDir, "script.jsx");
  const resultPath = join(tmpDir, "result.json");

  const fullScript = `
${script}
var __out__ = new File("${resultPath.replace(/\\/g, "\\\\")}");
__out__.open("w");
__out__.write(JSON.stringify({ success: true, result: null }));
__out__.close();
`;

  const aerender =
    aerenderPath ||
    (platform() === "darwin"
      ? "/Applications/Adobe After Effects 2024/aerender"
      : "C:\\Program Files\\Adobe\\Adobe After Effects 2024\\Support Files\\aerender.exe");

  try {
    await writeFile(jsxPath, fullScript, "utf8");
    await execAsync(`"${aerender}" -script "${jsxPath}"`);
    try {
      const raw = await readFile(resultPath, "utf8");
      return JSON.parse(raw) as AEResult;
    } catch {
      return { success: true, result: "Script executed (no return value captured)" };
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  } finally {
    await unlink(jsxPath).catch(() => {});
    await unlink(resultPath).catch(() => {});
  }
}

export type BridgeMode = "auto" | "applescript" | "com" | "aerender";

export interface BridgeOptions {
  mode?: BridgeMode;
  aerenderPath?: string;
}

/**
 * Primary entry point — runs an ExtendScript snippet in After Effects.
 */
export async function runScript(
  script: string,
  options: BridgeOptions = {}
): Promise<AEResult> {
  const { mode = "auto", aerenderPath } = options;
  const wrapped = wrapScript(script);
  const os = platform();

  if (mode === "applescript" || (mode === "auto" && os === "darwin")) {
    return runOnMac(wrapped);
  }

  if (mode === "com" || (mode === "auto" && os === "win32")) {
    return runOnWindows(wrapped);
  }

  if (mode === "aerender") {
    return runViaFile(wrapped, aerenderPath);
  }

  // Fallback for Linux or unknown platforms
  return runViaFile(wrapped, aerenderPath);
}

// ---------------------------------------------------------------------------
// High-level helpers used by MCP tools
// ---------------------------------------------------------------------------

export async function getProjectInfo(opts: BridgeOptions): Promise<AEResult> {
  return runScript(
    `
    if (!app.project) return "No project open";
    var p = app.project;
    return JSON.stringify({
      name: p.file ? p.file.name : "Unsaved",
      path: p.file ? p.file.fsName : null,
      numItems: p.numItems,
      bitsPerChannel: p.bitsPerChannel,
      linearBlending: p.linearBlending
    });
    `,
    opts
  );
}

export async function listCompositions(opts: BridgeOptions): Promise<AEResult> {
  return runScript(
    `
    if (!app.project) return "[]";
    var comps = [];
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem) {
        comps.push({
          id: item.id,
          name: item.name,
          width: item.width,
          height: item.height,
          duration: item.duration,
          frameRate: item.frameRate,
          numLayers: item.numLayers
        });
      }
    }
    return JSON.stringify(comps);
    `,
    opts
  );
}

export async function getCompositionLayers(
  compName: string,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) {
        comp = item;
        break;
      }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });
    var layers = [];
    for (var j = 1; j <= comp.numLayers; j++) {
      var layer = comp.layer(j);
      layers.push({
        index: j,
        name: layer.name,
        enabled: layer.enabled,
        startTime: layer.startTime,
        inPoint: layer.inPoint,
        outPoint: layer.outPoint,
        type: layer instanceof CameraLayer ? "Camera"
            : layer instanceof LightLayer ? "Light"
            : layer instanceof TextLayer ? "Text"
            : layer instanceof ShapeLayer ? "Shape"
            : layer instanceof AVLayer ? "AV"
            : "Unknown"
      });
    }
    return JSON.stringify(layers);
    `,
    opts
  );
}

export async function createComposition(
  name: string,
  width: number,
  height: number,
  pixelAspect: number,
  duration: number,
  frameRate: number,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    if (!app.project) { app.newProject(); }
    var comp = app.project.items.addComp(
      ${JSON.stringify(name)},
      ${width},
      ${height},
      ${pixelAspect},
      ${duration},
      ${frameRate}
    );
    return JSON.stringify({
      id: comp.id,
      name: comp.name,
      width: comp.width,
      height: comp.height,
      duration: comp.duration,
      frameRate: comp.frameRate
    });
    `,
    opts
  );
}

export async function addTextLayer(
  compName: string,
  text: string,
  fontSize: number,
  color: [number, number, number],
  position: [number, number],
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) { comp = item; break; }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

    var textLayer = comp.layers.addText(${JSON.stringify(text)});
    var textDoc = textLayer.property("Source Text").value;
    textDoc.fontSize = ${fontSize};
    textDoc.fillColor = [${color[0]}, ${color[1]}, ${color[2]}];
    textDoc.applyFill = true;
    textLayer.property("Source Text").setValue(textDoc);
    textLayer.property("Position").setValue([${position[0]}, ${position[1]}]);

    return JSON.stringify({
      index: textLayer.index,
      name: textLayer.name
    });
    `,
    opts
  );
}

export async function addSolidLayer(
  compName: string,
  layerName: string,
  width: number,
  height: number,
  color: [number, number, number],
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) { comp = item; break; }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

    var solid = comp.layers.addSolid(
      [${color[0]}, ${color[1]}, ${color[2]}],
      ${JSON.stringify(layerName)},
      ${width},
      ${height},
      1.0
    );
    return JSON.stringify({
      index: solid.index,
      name: solid.name
    });
    `,
    opts
  );
}

export async function addNullLayer(
  compName: string,
  layerName: string,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) { comp = item; break; }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

    var nullLayer = comp.layers.addNull();
    nullLayer.name = ${JSON.stringify(layerName)};
    return JSON.stringify({ index: nullLayer.index, name: nullLayer.name });
    `,
    opts
  );
}

export async function setLayerProperty(
  compName: string,
  layerName: string,
  propertyPath: string,
  value: unknown,
  time: number | null,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var layerName = ${JSON.stringify(layerName)};
    var propertyPath = ${JSON.stringify(propertyPath)};
    var value = ${JSON.stringify(value)};
    var time = ${time !== null ? time : "null"};

    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) { comp = item; break; }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

    var layer = comp.layer(layerName);
    if (!layer) return JSON.stringify({ error: "Layer not found: " + layerName });

    var parts = propertyPath.split(".");
    var prop = layer;
    for (var p = 0; p < parts.length; p++) {
      prop = prop.property(parts[p]);
      if (!prop) return JSON.stringify({ error: "Property not found: " + parts[p] });
    }

    if (time !== null) {
      prop.setValueAtTime(time, value);
    } else {
      prop.setValue(value);
    }
    return JSON.stringify({ success: true });
    `,
    opts
  );
}

export async function addKeyframe(
  compName: string,
  layerName: string,
  propertyPath: string,
  time: number,
  value: unknown,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var layerName = ${JSON.stringify(layerName)};
    var propertyPath = ${JSON.stringify(propertyPath)};
    var time = ${time};
    var value = ${JSON.stringify(value)};

    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) { comp = item; break; }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

    var layer = comp.layer(layerName);
    if (!layer) return JSON.stringify({ error: "Layer not found: " + layerName });

    var parts = propertyPath.split(".");
    var prop = layer;
    for (var p = 0; p < parts.length; p++) {
      prop = prop.property(parts[p]);
      if (!prop) return JSON.stringify({ error: "Property not found: " + parts[p] });
    }

    prop.setValueAtTime(time, value);
    return JSON.stringify({ success: true, keyframeCount: prop.numKeys });
    `,
    opts
  );
}

export async function addToRenderQueue(
  compName: string,
  outputPath: string,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var outputPath = ${JSON.stringify(outputPath)};

    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) { comp = item; break; }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

    var rqItem = app.project.renderQueue.items.add(comp);
    var om = rqItem.outputModules[1];
    om.file = new File(outputPath);

    return JSON.stringify({
      renderQueueIndex: rqItem.index,
      outputPath: outputPath,
      status: String(rqItem.status)
    });
    `,
    opts
  );
}

export async function startRender(opts: BridgeOptions): Promise<AEResult> {
  return runScript(
    `
    app.project.renderQueue.render();
    return JSON.stringify({ success: true, message: "Render started" });
    `,
    opts
  );
}

export async function saveProject(outputPath: string | null, opts: BridgeOptions): Promise<AEResult> {
  return runScript(
    `
    var outputPath = ${outputPath ? JSON.stringify(outputPath) : "null"};
    if (outputPath) {
      app.project.save(new File(outputPath));
    } else {
      app.project.save();
    }
    return JSON.stringify({
      success: true,
      path: app.project.file ? app.project.file.fsName : null
    });
    `,
    opts
  );
}

export async function runCustomScript(script: string, opts: BridgeOptions): Promise<AEResult> {
  return runScript(script, opts);
}

export async function applyEffect(
  compName: string,
  layerName: string,
  effectMatchName: string,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var compName = ${JSON.stringify(compName)};
    var layerName = ${JSON.stringify(layerName)};
    var effectMatchName = ${JSON.stringify(effectMatchName)};

    var comp = null;
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === compName) { comp = item; break; }
    }
    if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

    var layer = comp.layer(layerName);
    if (!layer) return JSON.stringify({ error: "Layer not found: " + layerName });

    var effect = layer.Effects.addProperty(effectMatchName);
    return JSON.stringify({ success: true, effectName: effect.name });
    `,
    opts
  );
}

export async function importFile(
  filePath: string,
  opts: BridgeOptions
): Promise<AEResult> {
  return runScript(
    `
    var filePath = ${JSON.stringify(filePath)};
    var importOptions = new ImportOptions(new File(filePath));
    var item = app.project.importFile(importOptions);
    return JSON.stringify({
      id: item.id,
      name: item.name,
      type: item instanceof FootageItem ? "Footage"
          : item instanceof CompItem ? "Comp"
          : item instanceof FolderItem ? "Folder"
          : "Unknown"
    });
    `,
    opts
  );
}
