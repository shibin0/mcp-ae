/**
 * tools/batch.ts
 * Feature: Batch processing operations
 */

import { executeInAE, runAERender } from '../ae-runner.js';
import type { BatchRenderItem, BatchSettingsItem, ScriptResult } from '../types.js';

// ─── Tool definitions ──────────────────────────────────────────────────────────

export const batchToolDefinitions = [
  {
    name: 'batch_render',
    description:
      'Render multiple compositions from a project in sequence using aerender. Each item can have its own output path and settings.',
    inputSchema: {
      type: 'object',
      properties: {
        projectPath: {
          type: 'string',
          description: 'Absolute path to the saved .aep project file.',
        },
        items: {
          type: 'array',
          description: 'List of compositions to render.',
          items: {
            type: 'object',
            properties: {
              compName: { type: 'string', description: 'Composition name.' },
              outputPath: { type: 'string', description: 'Absolute output file path.' },
              renderSettings: { type: 'string', description: 'Render settings template name.' },
              outputModule: { type: 'string', description: 'Output module template name.' },
            },
            required: ['compName', 'outputPath'],
          },
        },
        stopOnError: {
          type: 'boolean',
          description: 'If true, stop the batch if any render fails. Defaults to false.',
        },
      },
      required: ['projectPath', 'items'],
    },
  },
  {
    name: 'batch_apply_composition_settings',
    description:
      'Apply the same settings (width, height, frameRate, duration, etc.) to multiple compositions at once.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'List of compositions and the settings to apply to each.',
          items: {
            type: 'object',
            properties: {
              compName: { type: 'string', description: 'Composition name.' },
              settings: {
                type: 'object',
                description: 'Settings to apply.',
                properties: {
                  width: { type: 'number' },
                  height: { type: 'number' },
                  frameRate: { type: 'number' },
                  duration: { type: 'number' },
                  pixelAspect: { type: 'number' },
                },
              },
            },
            required: ['compName', 'settings'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'batch_import_footage',
    description: 'Import multiple footage files into the project at once.',
    inputSchema: {
      type: 'object',
      properties: {
        filePaths: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of absolute file paths to import.',
        },
        asSequences: {
          type: 'boolean',
          description: 'If true, attempt to import each as an image sequence.',
        },
      },
      required: ['filePaths'],
    },
  },
  {
    name: 'batch_add_to_render_queue',
    description:
      'Add multiple compositions to the After Effects render queue in one operation.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'Compositions to add to the render queue.',
          items: {
            type: 'object',
            properties: {
              compName: { type: 'string', description: 'Composition name.' },
              outputPath: { type: 'string', description: 'Absolute output path.' },
              renderSettings: { type: 'string' },
              outputModule: { type: 'string' },
            },
            required: ['compName', 'outputPath'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'batch_set_layer_property',
    description:
      'Set the same property value on a specified layer across multiple compositions.',
    inputSchema: {
      type: 'object',
      properties: {
        compNames: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of composition names to update.',
        },
        layerName: {
          type: 'string',
          description: 'Name of the layer to update in each composition.',
        },
        property: {
          type: 'string',
          description: 'Property name (e.g. "Opacity", "Position").',
        },
        value: {
          description: 'Value to set. Number for scalars, array for vectors.',
        },
      },
      required: ['compNames', 'layerName', 'property', 'value'],
    },
  },
  {
    name: 'batch_replace_footage',
    description:
      'Replace a footage item across all compositions that reference it with a new file.',
    inputSchema: {
      type: 'object',
      properties: {
        footageName: {
          type: 'string',
          description: 'Name of the existing footage item in the project.',
        },
        newFilePath: {
          type: 'string',
          description: 'Absolute path to the replacement footage file.',
        },
      },
      required: ['footageName', 'newFilePath'],
    },
  },
];

// ─── Handlers ─────────────────────────────────────────────────────────────────

export async function handleBatchTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case 'batch_render':
      return batchRender(args);
    case 'batch_apply_composition_settings':
      return batchApplyCompositionSettings(args.items as BatchSettingsItem[]);
    case 'batch_import_footage':
      return batchImportFootage(
        args.filePaths as string[],
        Boolean(args.asSequences)
      );
    case 'batch_add_to_render_queue':
      return batchAddToRenderQueue(args.items as BatchRenderItem[]);
    case 'batch_set_layer_property':
      return batchSetLayerProperty(args);
    case 'batch_replace_footage':
      return batchReplaceFootage(
        args.footageName as string,
        args.newFilePath as string
      );
    default:
      throw new Error(`Unknown batch tool: ${name}`);
  }
}

// ─── Implementations ───────────────────────────────────────────────────────────

async function batchRender(args: Record<string, unknown>): Promise<string> {
  const projectPath = args.projectPath as string;
  const items = args.items as BatchRenderItem[];
  const stopOnError = Boolean(args.stopOnError);

  const results: Array<{
    compName: string;
    outputPath: string;
    success: boolean;
    error?: string;
  }> = [];

  for (const item of items) {
    const renderResult = await runAERender({
      projectPath,
      compName: item.compName,
      outputPath: item.outputPath,
      renderSettings: item.renderSettings,
      outputModule: item.outputModule,
    });

    results.push({
      compName: item.compName,
      outputPath: item.outputPath,
      success: renderResult.success,
      error: renderResult.error,
    });

    if (!renderResult.success && stopOnError) {
      break;
    }
  }

  const succeeded = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;

  return JSON.stringify(
    {
      message: `Batch render complete: ${succeeded} succeeded, ${failed} failed.`,
      data: results,
    },
    null,
    2
  );
}

async function batchApplyCompositionSettings(
  items: BatchSettingsItem[]
): Promise<string> {
  const ops = items
    .map((item) => {
      const s = item.settings;
      const changes: string[] = [];
      if (s.width !== undefined) changes.push(`_c.width = ${s.width};`);
      if (s.height !== undefined) changes.push(`_c.height = ${s.height};`);
      if (s.frameRate !== undefined) changes.push(`_c.frameRate = ${s.frameRate};`);
      if (s.duration !== undefined) changes.push(`_c.duration = ${s.duration};`);
      if (s.pixelAspect !== undefined) changes.push(`_c.pixelAspect = ${s.pixelAspect};`);

      return `
        (function() {
          var _c = null;
          for (var _i = 1; _i <= app.project.numItems; _i++) {
            if (app.project.items[_i] instanceof CompItem && app.project.items[_i].name === "${item.compName.replace(/"/g, '\\"')}") {
              _c = app.project.items[_i]; break;
            }
          }
          if (_c) { ${changes.join(' ')} _results.push({ compName: "${item.compName.replace(/"/g, '\\"')}", success: true }); }
          else { _results.push({ compName: "${item.compName.replace(/"/g, '\\"')}", success: false, error: "Not found" }); }
        })();`;
    })
    .join('\n');

  const script = `
    var _results = [];
    ${ops}
    return _results;
  `;

  const result = await executeInAE<unknown[]>(script);
  return formatResult(result, `Settings applied to ${items.length} composition(s).`);
}

async function batchImportFootage(
  filePaths: string[],
  asSequences: boolean
): Promise<string> {
  const importOps = filePaths
    .map((p) => {
      const escaped = p.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `
        (function() {
          try {
            var _io = new ImportOptions(new File("${escaped}"));
            _io.importAs = ImportAsType.FOOTAGE;
            ${asSequences ? '_io.sequence = true;' : ''}
            var _item = app.project.importFile(_io);
            _results.push({ path: "${escaped}", name: _item.name, success: true });
          } catch(e) {
            _results.push({ path: "${escaped}", success: false, error: e.toString() });
          }
        })();`;
    })
    .join('\n');

  const script = `
    var _results = [];
    ${importOps}
    return _results;
  `;

  const result = await executeInAE<unknown[]>(script);
  return formatResult(result, `${filePaths.length} footage file(s) import attempted.`);
}

async function batchAddToRenderQueue(items: BatchRenderItem[]): Promise<string> {
  const ops = items
    .map((item) => {
      const outPath = item.outputPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `
        (function() {
          var _c = null;
          for (var _i = 1; _i <= app.project.numItems; _i++) {
            if (app.project.items[_i] instanceof CompItem && app.project.items[_i].name === "${item.compName.replace(/"/g, '\\"')}") {
              _c = app.project.items[_i]; break;
            }
          }
          if (!_c) { _results.push({ compName: "${item.compName.replace(/"/g, '\\"')}", success: false, error: "Comp not found" }); return; }
          var _rq = app.project.renderQueue.items.add(_c);
          ${item.renderSettings ? `try { _rq.applyTemplate("${item.renderSettings.replace(/"/g, '\\"')}"); } catch(e) {}` : ''}
          var _om = _rq.outputModule(1);
          ${item.outputModule ? `try { _om.applyTemplate("${item.outputModule.replace(/"/g, '\\"')}"); } catch(e) {}` : ''}
          _om.file = new File("${outPath}");
          _results.push({ compName: "${item.compName.replace(/"/g, '\\"')}", outputPath: "${outPath}", index: _rq.index, success: true });
        })();`;
    })
    .join('\n');

  const script = `
    var _results = [];
    ${ops}
    return _results;
  `;

  const result = await executeInAE<unknown[]>(script);
  return formatResult(result, `${items.length} item(s) added to render queue.`);
}

async function batchSetLayerProperty(
  args: Record<string, unknown>
): Promise<string> {
  const compNames = args.compNames as string[];
  const layerName = args.layerName as string;
  const property = args.property as string;
  const value = args.value;
  const valueExpr = Array.isArray(value)
    ? `[${(value as number[]).join(', ')}]`
    : String(value);

  const ops = compNames
    .map((compName) => `
      (function() {
        var _c = null;
        for (var _i = 1; _i <= app.project.numItems; _i++) {
          if (app.project.items[_i] instanceof CompItem && app.project.items[_i].name === "${compName.replace(/"/g, '\\"')}") {
            _c = app.project.items[_i]; break;
          }
        }
        if (!_c) { _results.push({ compName: "${compName.replace(/"/g, '\\"')}", success: false, error: "Comp not found" }); return; }
        var _layer = null;
        for (var _li = 1; _li <= _c.numLayers; _li++) {
          if (_c.layers[_li].name === "${layerName.replace(/"/g, '\\"')}") { _layer = _c.layers[_li]; break; }
        }
        if (!_layer) { _results.push({ compName: "${compName.replace(/"/g, '\\"')}", success: false, error: "Layer not found" }); return; }
        try {
          var _prop = null;
          try { _prop = _layer.property("Transform").property("${property}"); } catch(e) {}
          if (!_prop) _prop = _layer.property("${property}");
          _prop.setValue(${valueExpr});
          _results.push({ compName: "${compName.replace(/"/g, '\\"')}", success: true });
        } catch(e) {
          _results.push({ compName: "${compName.replace(/"/g, '\\"')}", success: false, error: e.toString() });
        }
      })();`)
    .join('\n');

  const script = `
    var _results = [];
    ${ops}
    return _results;
  `;

  const result = await executeInAE<unknown[]>(script);
  return formatResult(result, `Property "${property}" set on "${layerName}" across ${compNames.length} composition(s).`);
}

async function batchReplaceFootage(
  footageName: string,
  newFilePath: string
): Promise<string> {
  const escapedPath = newFilePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const script = `
    var _footage = null;
    for (var _i = 1; _i <= app.project.numItems; _i++) {
      if (app.project.items[_i] instanceof FootageItem && app.project.items[_i].name === "${footageName.replace(/"/g, '\\"')}") {
        _footage = app.project.items[_i]; break;
      }
    }
    if (!_footage) throw new Error("Footage not found: ${footageName.replace(/"/g, '\\"')}");
    var _newFile = new File("${escapedPath}");
    if (!_newFile.exists) throw new Error("Replacement file not found: ${escapedPath}");
    _footage.replace(_newFile);
    return { replaced: true, footageName: "${footageName.replace(/"/g, '\\"')}", newPath: "${escapedPath}" };
  `;

  const result = await executeInAE<{ replaced: boolean; footageName: string; newPath: string }>(script);
  return formatResult(result, `Footage "${footageName}" replaced with "${newFilePath}".`);
}

// ─── Shared formatting ────────────────────────────────────────────────────────

function formatResult(result: ScriptResult<unknown>, successMsg: string): string {
  if (!result.success) {
    throw new Error(result.error ?? 'Unknown After Effects error');
  }
  return JSON.stringify({ message: successMsg, data: result.data }, null, 2);
}
