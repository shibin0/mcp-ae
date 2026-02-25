/**
 * tools/render.ts
 * Feature: Rendering compositions
 */

import { executeInAE, runAERender } from '../ae-runner.js';
import type { RenderQueueItemInfo, ScriptResult } from '../types.js';

// ─── Tool definitions ──────────────────────────────────────────────────────────

export const renderToolDefinitions = [
  {
    name: 'render_composition',
    description:
      'Render a composition via aerender (headless). The project must be saved to disk first. Produces an output file at the specified path.',
    inputSchema: {
      type: 'object',
      properties: {
        projectPath: {
          type: 'string',
          description: 'Absolute path to the saved .aep project file.',
        },
        compName: {
          type: 'string',
          description: 'Name of the composition to render.',
        },
        outputPath: {
          type: 'string',
          description: 'Absolute path for the output file (e.g. /output/video.mp4).',
        },
        renderSettings: {
          type: 'string',
          description: 'Render settings template name (e.g. "Best Settings"). Defaults to AE default.',
        },
        outputModule: {
          type: 'string',
          description: 'Output module template name (e.g. "H.264"). Defaults to AE default.',
        },
        startFrame: {
          type: 'number',
          description: 'Start frame number. Defaults to composition start.',
        },
        endFrame: {
          type: 'number',
          description: 'End frame number. Defaults to composition end.',
        },
      },
      required: ['projectPath', 'compName', 'outputPath'],
    },
  },
  {
    name: 'add_to_render_queue',
    description:
      'Add a composition to the After Effects render queue (requires AE to be open).',
    inputSchema: {
      type: 'object',
      properties: {
        compName: {
          type: 'string',
          description: 'Name of the composition to add.',
        },
        outputPath: {
          type: 'string',
          description: 'Absolute output file path.',
        },
        renderSettings: {
          type: 'string',
          description: 'Render settings template name.',
        },
        outputModule: {
          type: 'string',
          description: 'Output module template name.',
        },
      },
      required: ['compName', 'outputPath'],
    },
  },
  {
    name: 'render_queue',
    description:
      'Start rendering all queued items in the After Effects render queue (requires AE to be open).',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_render_queue',
    description: 'Get the current state of all items in the render queue.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'remove_from_render_queue',
    description: 'Remove an item from the render queue by its 1-based index.',
    inputSchema: {
      type: 'object',
      properties: {
        itemIndex: {
          type: 'number',
          description: '1-based index of the render queue item to remove.',
        },
      },
      required: ['itemIndex'],
    },
  },
  {
    name: 'clear_render_queue',
    description: 'Remove all items from the render queue.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

// ─── Handlers ─────────────────────────────────────────────────────────────────

export async function handleRenderTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case 'render_composition':
      return renderComposition(args);
    case 'add_to_render_queue':
      return addToRenderQueue(args);
    case 'render_queue':
      return startRenderQueue();
    case 'get_render_queue':
      return getRenderQueue();
    case 'remove_from_render_queue':
      return removeFromRenderQueue(args.itemIndex as number);
    case 'clear_render_queue':
      return clearRenderQueue();
    default:
      throw new Error(`Unknown render tool: ${name}`);
  }
}

// ─── Implementations ───────────────────────────────────────────────────────────

async function renderComposition(args: Record<string, unknown>): Promise<string> {
  const result = await runAERender({
    projectPath: args.projectPath as string,
    compName: args.compName as string,
    outputPath: args.outputPath as string,
    renderSettings: args.renderSettings as string | undefined,
    outputModule: args.outputModule as string | undefined,
    startFrame: args.startFrame as number | undefined,
    endFrame: args.endFrame as number | undefined,
  });

  if (!result.success) {
    throw new Error(result.error ?? 'Render failed');
  }

  return JSON.stringify(
    {
      message: `Composition "${args.compName}" rendered to "${args.outputPath}".`,
      data: result.data,
    },
    null,
    2
  );
}

async function addToRenderQueue(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const outputPath = args.outputPath as string;
  const renderSettings = args.renderSettings as string | undefined;
  const outputModule = args.outputModule as string | undefined;

  const script = `
    var _comp = null;
    for (var _ci = 1; _ci <= app.project.numItems; _ci++) {
      if (app.project.items[_ci] instanceof CompItem && app.project.items[_ci].name === "${compName.replace(/"/g, '\\"')}") {
        _comp = app.project.items[_ci];
        break;
      }
    }
    if (!_comp) throw new Error("Composition not found: ${compName.replace(/"/g, '\\"')}");

    var _rqItem = app.project.renderQueue.items.add(_comp);
    ${renderSettings ? `_rqItem.applyTemplate("${renderSettings.replace(/"/g, '\\"')}");` : ''}

    var _om = _rqItem.outputModule(1);
    ${outputModule ? `_om.applyTemplate("${outputModule.replace(/"/g, '\\"')}");` : ''}
    _om.file = new File("${outputPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}");

    return {
      index: _rqItem.index,
      compName: _rqItem.comp.name,
      outputPath: "${outputPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}",
      status: "queued"
    };
  `;

  const result = await executeInAE<RenderQueueItemInfo>(script);
  return formatResult(result, `"${compName}" added to render queue.`);
}

async function startRenderQueue(): Promise<string> {
  const script = `
    app.project.renderQueue.render();
    var _items = [];
    for (var _ri = 1; _ri <= app.project.renderQueue.numItems; _ri++) {
      var _item = app.project.renderQueue.items[_ri];
      _items.push({
        index: _item.index,
        compName: _item.comp ? _item.comp.name : "unknown",
        status: _item.status.toString()
      });
    }
    return { rendered: true, items: _items };
  `;

  const result = await executeInAE<{ rendered: boolean; items: unknown[] }>(script);
  return formatResult(result, 'Render queue started.');
}

async function getRenderQueue(): Promise<string> {
  const script = `
    var _items = [];
    for (var _ri = 1; _ri <= app.project.renderQueue.numItems; _ri++) {
      var _item = app.project.renderQueue.items[_ri];
      var _outputPath = "";
      try { _outputPath = _item.outputModule(1).file ? _item.outputModule(1).file.fsName : ""; } catch(e) {}
      _items.push({
        index: _item.index,
        compName: _item.comp ? _item.comp.name : "unknown",
        outputPath: _outputPath,
        status: _item.status.toString()
      });
    }
    return _items;
  `;

  const result = await executeInAE<RenderQueueItemInfo[]>(script);
  return formatResult(result, 'Render queue retrieved.');
}

async function removeFromRenderQueue(itemIndex: number): Promise<string> {
  const script = `
    var _item = app.project.renderQueue.items[${itemIndex}];
    if (!_item) throw new Error("Render queue item not found at index ${itemIndex}");
    _item.remove();
    return { removed: true, index: ${itemIndex} };
  `;

  const result = await executeInAE<{ removed: boolean; index: number }>(script);
  return formatResult(result, `Render queue item ${itemIndex} removed.`);
}

async function clearRenderQueue(): Promise<string> {
  const script = `
    var _count = app.project.renderQueue.numItems;
    while (app.project.renderQueue.numItems > 0) {
      app.project.renderQueue.items[1].remove();
    }
    return { cleared: true, count: _count };
  `;

  const result = await executeInAE<{ cleared: boolean; count: number }>(script);
  return formatResult(result, 'Render queue cleared.');
}

// ─── Shared formatting ────────────────────────────────────────────────────────

function formatResult(result: ScriptResult<unknown>, successMsg: string): string {
  if (!result.success) {
    throw new Error(result.error ?? 'Unknown After Effects error');
  }
  return JSON.stringify({ message: successMsg, data: result.data }, null, 2);
}
