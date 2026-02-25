/**
 * tools/compositions.ts
 * Feature: Creating and modifying compositions
 */

import { executeInAE } from '../ae-runner.js';
import type { CompositionInfo, CompositionSettings, ScriptResult } from '../types.js';

// ─── Tool definitions ──────────────────────────────────────────────────────────

export const compositionToolDefinitions = [
  {
    name: 'create_composition',
    description:
      'Create a new composition in the currently open project.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name of the new composition.' },
        width: { type: 'number', description: 'Width in pixels (e.g. 1920).' },
        height: { type: 'number', description: 'Height in pixels (e.g. 1080).' },
        frameRate: { type: 'number', description: 'Frames per second (e.g. 29.97 or 24).' },
        duration: { type: 'number', description: 'Duration in seconds.' },
        pixelAspect: { type: 'number', description: 'Pixel aspect ratio. Defaults to 1.0 (square pixels).' },
        backgroundColor: {
          type: 'array',
          items: { type: 'number' },
          minItems: 3,
          maxItems: 3,
          description: 'Background color as [R, G, B] values in 0–1 range. Defaults to black [0,0,0].',
        },
      },
      required: ['name', 'width', 'height', 'frameRate', 'duration'],
    },
  },
  {
    name: 'modify_composition',
    description: 'Modify the settings of an existing composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Name of the composition to modify.' },
        newName: { type: 'string', description: 'New name for the composition.' },
        width: { type: 'number', description: 'New width in pixels.' },
        height: { type: 'number', description: 'New height in pixels.' },
        frameRate: { type: 'number', description: 'New frame rate.' },
        duration: { type: 'number', description: 'New duration in seconds.' },
        pixelAspect: { type: 'number', description: 'New pixel aspect ratio.' },
        backgroundColor: {
          type: 'array',
          items: { type: 'number' },
          minItems: 3,
          maxItems: 3,
          description: 'New background color as [R, G, B] in 0–1 range.',
        },
      },
      required: ['compName'],
    },
  },
  {
    name: 'list_compositions',
    description: 'List all compositions in the currently open project.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_composition_info',
    description: 'Get detailed information about a specific composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Name of the composition.' },
      },
      required: ['compName'],
    },
  },
  {
    name: 'delete_composition',
    description: 'Delete a composition from the project.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Name of the composition to delete.' },
      },
      required: ['compName'],
    },
  },
  {
    name: 'duplicate_composition',
    description: 'Duplicate an existing composition, optionally giving it a new name.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Name of the composition to duplicate.' },
        newName: { type: 'string', description: 'Name for the duplicate. Defaults to "<original> copy".' },
      },
      required: ['compName'],
    },
  },
  {
    name: 'set_active_composition',
    description: 'Set a composition as the active/open item in the After Effects timeline.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Name of the composition to activate.' },
      },
      required: ['compName'],
    },
  },
];

// ─── Handlers ─────────────────────────────────────────────────────────────────

export async function handleCompositionTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case 'create_composition':
      return createComposition(args as unknown as CompositionSettings);
    case 'modify_composition':
      return modifyComposition(
        args.compName as string,
        args as unknown as Partial<CompositionSettings> & { newName?: string }
      );
    case 'list_compositions':
      return listCompositions();
    case 'get_composition_info':
      return getCompositionInfo(args.compName as string);
    case 'delete_composition':
      return deleteComposition(args.compName as string);
    case 'duplicate_composition':
      return duplicateComposition(args.compName as string, args.newName as string | undefined);
    case 'set_active_composition':
      return setActiveComposition(args.compName as string);
    default:
      throw new Error(`Unknown composition tool: ${name}`);
  }
}

// ─── Helper: find comp by name ─────────────────────────────────────────────────

const findCompScript = (compName: string) => `
  var _comp = null;
  for (var _i = 1; _i <= app.project.numItems; _i++) {
    if (app.project.items[_i] instanceof CompItem && app.project.items[_i].name === "${compName.replace(/"/g, '\\"')}") {
      _comp = app.project.items[_i];
      break;
    }
  }
  if (!_comp) throw new Error("Composition not found: ${compName.replace(/"/g, '\\"')}");
`;

// ─── Implementations ───────────────────────────────────────────────────────────

async function createComposition(settings: CompositionSettings): Promise<string> {
  const bg = settings.backgroundColor ?? [0, 0, 0];
  const pa = settings.pixelAspect ?? 1.0;

  const script = `
    var comp = app.project.items.addComp(
      "${settings.name.replace(/"/g, '\\"')}",
      ${settings.width},
      ${settings.height},
      ${pa},
      ${settings.duration},
      ${settings.frameRate}
    );
    comp.bgColor = [${bg[0]}, ${bg[1]}, ${bg[2]}];
    return {
      id: comp.id,
      name: comp.name,
      width: comp.width,
      height: comp.height,
      frameRate: comp.frameRate,
      duration: comp.duration,
      pixelAspect: comp.pixelAspect,
      numLayers: comp.numLayers,
      currentTime: comp.time
    };
  `;

  const result = await executeInAE<CompositionInfo>(script);
  return formatResult(result, `Composition "${settings.name}" created.`);
}

async function modifyComposition(
  compName: string,
  changes: Partial<CompositionSettings> & { newName?: string }
): Promise<string> {
  const modifications: string[] = [];
  if (changes.newName) modifications.push(`_comp.name = "${changes.newName.replace(/"/g, '\\"')}";`);
  if (changes.width !== undefined) modifications.push(`_comp.width = ${changes.width};`);
  if (changes.height !== undefined) modifications.push(`_comp.height = ${changes.height};`);
  if (changes.frameRate !== undefined) modifications.push(`_comp.frameRate = ${changes.frameRate};`);
  if (changes.duration !== undefined) modifications.push(`_comp.duration = ${changes.duration};`);
  if (changes.pixelAspect !== undefined) modifications.push(`_comp.pixelAspect = ${changes.pixelAspect};`);
  if (changes.backgroundColor !== undefined) {
    const bg = changes.backgroundColor;
    modifications.push(`_comp.bgColor = [${bg[0]}, ${bg[1]}, ${bg[2]}];`);
  }

  if (modifications.length === 0) {
    return JSON.stringify({ message: 'No changes specified.', data: null }, null, 2);
  }

  const script = `
    ${findCompScript(compName)}
    ${modifications.join('\n    ')}
    return {
      id: _comp.id,
      name: _comp.name,
      width: _comp.width,
      height: _comp.height,
      frameRate: _comp.frameRate,
      duration: _comp.duration,
      pixelAspect: _comp.pixelAspect,
      numLayers: _comp.numLayers
    };
  `;

  const result = await executeInAE<CompositionInfo>(script);
  return formatResult(result, `Composition "${compName}" modified.`);
}

async function listCompositions(): Promise<string> {
  const script = `
    var comps = [];
    for (var i = 1; i <= app.project.numItems; i++) {
      if (app.project.items[i] instanceof CompItem) {
        var c = app.project.items[i];
        comps.push({
          id: c.id,
          name: c.name,
          width: c.width,
          height: c.height,
          frameRate: c.frameRate,
          duration: c.duration,
          numLayers: c.numLayers
        });
      }
    }
    return comps;
  `;

  const result = await executeInAE<CompositionInfo[]>(script);
  return formatResult(result, 'Compositions listed.');
}

async function getCompositionInfo(compName: string): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    return {
      id: _comp.id,
      name: _comp.name,
      width: _comp.width,
      height: _comp.height,
      frameRate: _comp.frameRate,
      duration: _comp.duration,
      pixelAspect: _comp.pixelAspect,
      numLayers: _comp.numLayers,
      currentTime: _comp.time,
      backgroundColor: [_comp.bgColor[0], _comp.bgColor[1], _comp.bgColor[2]]
    };
  `;

  const result = await executeInAE<CompositionInfo>(script);
  return formatResult(result, `Composition info for "${compName}".`);
}

async function deleteComposition(compName: string): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    _comp.remove();
    return { deleted: true, name: "${compName.replace(/"/g, '\\"')}" };
  `;

  const result = await executeInAE<{ deleted: boolean; name: string }>(script);
  return formatResult(result, `Composition "${compName}" deleted.`);
}

async function duplicateComposition(
  compName: string,
  newName?: string
): Promise<string> {
  const resolvedName = newName ?? `${compName} copy`;
  const script = `
    ${findCompScript(compName)}
    var _dup = _comp.duplicate();
    _dup.name = "${resolvedName.replace(/"/g, '\\"')}";
    return {
      id: _dup.id,
      name: _dup.name,
      width: _dup.width,
      height: _dup.height,
      frameRate: _dup.frameRate,
      duration: _dup.duration,
      numLayers: _dup.numLayers
    };
  `;

  const result = await executeInAE<CompositionInfo>(script);
  return formatResult(result, `Composition "${compName}" duplicated as "${resolvedName}".`);
}

async function setActiveComposition(compName: string): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    _comp.openInViewer();
    return { active: _comp.name };
  `;

  const result = await executeInAE<{ active: string }>(script);
  return formatResult(result, `Composition "${compName}" set as active.`);
}

// ─── Shared formatting ────────────────────────────────────────────────────────

function formatResult(result: ScriptResult<unknown>, successMsg: string): string {
  if (!result.success) {
    throw new Error(result.error ?? 'Unknown After Effects error');
  }
  return JSON.stringify({ message: successMsg, data: result.data }, null, 2);
}
