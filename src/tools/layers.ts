/**
 * tools/layers.ts
 * Feature: Managing layers (part of "Managing layers and keyframes")
 */

import { executeInAE } from '../ae-runner.js';
import type { LayerInfo, ScriptResult } from '../types.js';

// ─── Tool definitions ──────────────────────────────────────────────────────────

export const layerToolDefinitions = [
  {
    name: 'add_solid_layer',
    description: 'Add a solid color layer to a composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Target composition name.' },
        name: { type: 'string', description: 'Layer name.' },
        color: {
          type: 'array',
          items: { type: 'number' },
          minItems: 3,
          maxItems: 3,
          description: 'Color as [R, G, B] in 0–1 range.',
        },
        width: { type: 'number', description: 'Width in pixels. Defaults to comp width.' },
        height: { type: 'number', description: 'Height in pixels. Defaults to comp height.' },
        startTime: { type: 'number', description: 'Layer start time in seconds.' },
        duration: { type: 'number', description: 'Layer duration in seconds. Defaults to comp duration.' },
      },
      required: ['compName', 'color'],
    },
  },
  {
    name: 'add_text_layer',
    description: 'Add a text layer to a composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Target composition name.' },
        text: { type: 'string', description: 'The text content.' },
        name: { type: 'string', description: 'Layer name.' },
        fontSize: { type: 'number', description: 'Font size in pixels. Defaults to 50.' },
        fontFamily: { type: 'string', description: 'Font family name. Defaults to system default.' },
        fillColor: {
          type: 'array',
          items: { type: 'number' },
          minItems: 3,
          maxItems: 3,
          description: 'Fill color as [R, G, B] in 0–1 range. Defaults to white.',
        },
        startTime: { type: 'number', description: 'Layer start time in seconds.' },
        duration: { type: 'number', description: 'Layer duration in seconds.' },
        position: {
          type: 'array',
          items: { type: 'number' },
          minItems: 2,
          maxItems: 3,
          description: 'Position as [x, y] or [x, y, z].',
        },
      },
      required: ['compName', 'text'],
    },
  },
  {
    name: 'add_null_layer',
    description: 'Add a null object layer to a composition (useful for parenting and control rigs).',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Target composition name.' },
        name: { type: 'string', description: 'Layer name.' },
        startTime: { type: 'number', description: 'Layer start time in seconds.' },
        duration: { type: 'number', description: 'Layer duration in seconds.' },
      },
      required: ['compName'],
    },
  },
  {
    name: 'add_shape_layer',
    description: 'Add an empty shape layer to a composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Target composition name.' },
        name: { type: 'string', description: 'Layer name.' },
        startTime: { type: 'number', description: 'Layer start time in seconds.' },
        duration: { type: 'number', description: 'Layer duration in seconds.' },
      },
      required: ['compName'],
    },
  },
  {
    name: 'add_footage_layer',
    description: 'Add a footage item from the project to a composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Target composition name.' },
        footageName: { type: 'string', description: 'Name of the footage item in the project panel.' },
        name: { type: 'string', description: 'Optional layer name override.' },
        startTime: { type: 'number', description: 'Layer start time in seconds.' },
      },
      required: ['compName', 'footageName'],
    },
  },
  {
    name: 'modify_layer',
    description: 'Modify properties of an existing layer such as position, scale, rotation, opacity, name, or in/out points.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index.' },
        name: { type: 'string', description: 'New layer name.' },
        position: {
          type: 'array',
          items: { type: 'number' },
          minItems: 2,
          maxItems: 3,
          description: 'Position as [x, y] or [x, y, z].',
        },
        scale: {
          type: 'array',
          items: { type: 'number' },
          minItems: 2,
          maxItems: 3,
          description: 'Scale as [x%, y%] or [x%, y%, z%].',
        },
        rotation: { type: 'number', description: 'Rotation in degrees.' },
        opacity: { type: 'number', description: 'Opacity 0–100.' },
        startTime: { type: 'number', description: 'Layer start time in seconds.' },
        inPoint: { type: 'number', description: 'In point in seconds.' },
        outPoint: { type: 'number', description: 'Out point in seconds.' },
        enabled: { type: 'boolean', description: 'Toggle layer visibility.' },
        solo: { type: 'boolean', description: 'Toggle solo state.' },
        locked: { type: 'boolean', description: 'Toggle locked state.' },
        shy: { type: 'boolean', description: 'Toggle shy state.' },
        parentIndex: { type: 'number', description: '1-based index of parent layer (0 to remove parent).' },
        blendingMode: {
          type: 'string',
          description: 'Blending mode key, e.g. "NORMAL", "ADD", "MULTIPLY", "SCREEN", "OVERLAY".',
        },
      },
      required: ['compName', 'layerIndex'],
    },
  },
  {
    name: 'delete_layer',
    description: 'Delete a layer from a composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index.' },
      },
      required: ['compName', 'layerIndex'],
    },
  },
  {
    name: 'list_layers',
    description: 'List all layers in a composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
      },
      required: ['compName'],
    },
  },
  {
    name: 'reorder_layer',
    description: 'Move a layer to a new position in the layer stack.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: 'Current 1-based layer index.' },
        newIndex: { type: 'number', description: 'Target 1-based layer index.' },
      },
      required: ['compName', 'layerIndex', 'newIndex'],
    },
  },
  {
    name: 'duplicate_layer',
    description: 'Duplicate a layer within a composition.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index to duplicate.' },
      },
      required: ['compName', 'layerIndex'],
    },
  },
];

// ─── Handlers ─────────────────────────────────────────────────────────────────

export async function handleLayerTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case 'add_solid_layer':
      return addSolidLayer(args);
    case 'add_text_layer':
      return addTextLayer(args);
    case 'add_null_layer':
      return addNullLayer(args);
    case 'add_shape_layer':
      return addShapeLayer(args);
    case 'add_footage_layer':
      return addFootageLayer(args);
    case 'modify_layer':
      return modifyLayer(args);
    case 'delete_layer':
      return deleteLayer(args.compName as string, args.layerIndex as number);
    case 'list_layers':
      return listLayers(args.compName as string);
    case 'reorder_layer':
      return reorderLayer(args.compName as string, args.layerIndex as number, args.newIndex as number);
    case 'duplicate_layer':
      return duplicateLayer(args.compName as string, args.layerIndex as number);
    default:
      throw new Error(`Unknown layer tool: ${name}`);
  }
}

// ─── Shared scripts ────────────────────────────────────────────────────────────

const findCompScript = (compName: string) => `
  var _comp = null;
  for (var _ci = 1; _ci <= app.project.numItems; _ci++) {
    if (app.project.items[_ci] instanceof CompItem && app.project.items[_ci].name === "${compName.replace(/"/g, '\\"')}") {
      _comp = app.project.items[_ci];
      break;
    }
  }
  if (!_comp) throw new Error("Composition not found: ${compName.replace(/"/g, '\\"')}");
`;

function layerInfoScript(varName: string): string {
  return `{
    index: ${varName}.index,
    name: ${varName}.name,
    enabled: ${varName}.enabled,
    solo: ${varName}.solo,
    shy: ${varName}.shy,
    locked: ${varName}.locked,
    inPoint: ${varName}.inPoint,
    outPoint: ${varName}.outPoint,
    startTime: ${varName}.startTime
  }`;
}

// ─── Implementations ───────────────────────────────────────────────────────────

async function addSolidLayer(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const color = args.color as [number, number, number];
  const name = (args.name as string | undefined) ?? 'Solid';
  const width = args.width as number | undefined;
  const height = args.height as number | undefined;

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers.addSolid(
      [${color[0]}, ${color[1]}, ${color[2]}],
      "${name.replace(/"/g, '\\"')}",
      ${width ?? '_comp.width'},
      ${height ?? '_comp.height'},
      1.0
    );
    ${args.startTime !== undefined ? `_layer.startTime = ${args.startTime};` : ''}
    ${args.duration !== undefined ? `_layer.outPoint = _layer.inPoint + ${args.duration};` : ''}
    return ${layerInfoScript('_layer')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Solid layer "${name}" added to "${compName}".`);
}

async function addTextLayer(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const text = args.text as string;
  const name = (args.name as string | undefined) ?? text.slice(0, 30);
  const fontSize = (args.fontSize as number | undefined) ?? 50;
  const fontFamily = args.fontFamily as string | undefined;
  const fillColor = (args.fillColor as [number, number, number] | undefined) ?? [1, 1, 1];
  const position = args.position as number[] | undefined;

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers.addText("${text.replace(/"/g, '\\"').replace(/\n/g, '\\n')}");
    _layer.name = "${name.replace(/"/g, '\\"')}";
    var _textProp = _layer.property("ADBE Text Properties").property("ADBE Text Document");
    var _doc = _textProp.value;
    _doc.fontSize = ${fontSize};
    ${fontFamily ? `_doc.font = "${fontFamily.replace(/"/g, '\\"')}";` : ''}
    _doc.fillColor = [${fillColor[0]}, ${fillColor[1]}, ${fillColor[2]}];
    _doc.applyFill = true;
    _textProp.setValue(_doc);
    ${position ? `_layer.property("Transform").property("Position").setValue([${position.join(', ')}]);` : ''}
    ${args.startTime !== undefined ? `_layer.startTime = ${args.startTime};` : ''}
    ${args.duration !== undefined ? `_layer.outPoint = _layer.inPoint + ${args.duration};` : ''}
    return ${layerInfoScript('_layer')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Text layer "${name}" added to "${compName}".`);
}

async function addNullLayer(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const name = (args.name as string | undefined) ?? 'Null';

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers.addNull();
    _layer.name = "${name.replace(/"/g, '\\"')}";
    ${args.startTime !== undefined ? `_layer.startTime = ${args.startTime};` : ''}
    ${args.duration !== undefined ? `_layer.outPoint = _layer.inPoint + ${args.duration};` : ''}
    return ${layerInfoScript('_layer')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Null layer "${name}" added to "${compName}".`);
}

async function addShapeLayer(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const name = (args.name as string | undefined) ?? 'Shape Layer';

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers.addShape();
    _layer.name = "${name.replace(/"/g, '\\"')}";
    ${args.startTime !== undefined ? `_layer.startTime = ${args.startTime};` : ''}
    ${args.duration !== undefined ? `_layer.outPoint = _layer.inPoint + ${args.duration};` : ''}
    return ${layerInfoScript('_layer')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Shape layer "${name}" added to "${compName}".`);
}

async function addFootageLayer(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const footageName = args.footageName as string;
  const name = args.name as string | undefined;

  const script = `
    ${findCompScript(compName)}
    var _footage = null;
    for (var _fi = 1; _fi <= app.project.numItems; _fi++) {
      if (app.project.items[_fi] instanceof FootageItem && app.project.items[_fi].name === "${footageName.replace(/"/g, '\\"')}") {
        _footage = app.project.items[_fi];
        break;
      }
    }
    if (!_footage) throw new Error("Footage not found: ${footageName.replace(/"/g, '\\"')}");
    var _layer = _comp.layers.add(_footage);
    ${name ? `_layer.name = "${name.replace(/"/g, '\\"')}";` : ''}
    ${args.startTime !== undefined ? `_layer.startTime = ${args.startTime};` : ''}
    return ${layerInfoScript('_layer')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Footage layer "${footageName}" added to "${compName}".`);
}

async function modifyLayer(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const layerIndex = args.layerIndex as number;

  const mods: string[] = [];
  if (args.name !== undefined) mods.push(`_layer.name = "${(args.name as string).replace(/"/g, '\\"')}";`);
  if (args.enabled !== undefined) mods.push(`_layer.enabled = ${args.enabled};`);
  if (args.solo !== undefined) mods.push(`_layer.solo = ${args.solo};`);
  if (args.locked !== undefined) mods.push(`_layer.locked = ${args.locked};`);
  if (args.shy !== undefined) mods.push(`_layer.shy = ${args.shy};`);
  if (args.startTime !== undefined) mods.push(`_layer.startTime = ${args.startTime};`);
  if (args.inPoint !== undefined) mods.push(`_layer.inPoint = ${args.inPoint};`);
  if (args.outPoint !== undefined) mods.push(`_layer.outPoint = ${args.outPoint};`);
  if (args.position !== undefined) {
    mods.push(`_layer.property("Transform").property("Position").setValue([${(args.position as number[]).join(', ')}]);`);
  }
  if (args.scale !== undefined) {
    mods.push(`_layer.property("Transform").property("Scale").setValue([${(args.scale as number[]).join(', ')}]);`);
  }
  if (args.rotation !== undefined) {
    mods.push(`_layer.property("Transform").property("Rotation").setValue(${args.rotation});`);
  }
  if (args.opacity !== undefined) {
    mods.push(`_layer.property("Transform").property("Opacity").setValue(${args.opacity});`);
  }
  if (args.parentIndex !== undefined) {
    const pi = args.parentIndex as number;
    mods.push(pi === 0
      ? `_layer.parent = null;`
      : `_layer.parent = _comp.layers[${pi}];`
    );
  }
  if (args.blendingMode !== undefined) {
    mods.push(`_layer.blendingMode = BlendingMode.${args.blendingMode};`);
  }

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    ${mods.join('\n    ')}
    return ${layerInfoScript('_layer')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Layer ${layerIndex} in "${compName}" modified.`);
}

async function deleteLayer(compName: string, layerIndex: number): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    var _name = _layer.name;
    _layer.remove();
    return { deleted: true, name: _name };
  `;

  const result = await executeInAE<{ deleted: boolean; name: string }>(script);
  return formatResult(result, `Layer ${layerIndex} deleted from "${compName}".`);
}

async function listLayers(compName: string): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    var _layers = [];
    for (var _li = 1; _li <= _comp.numLayers; _li++) {
      var _l = _comp.layers[_li];
      var _type = "unknown";
      if (_l instanceof TextLayer) _type = "text";
      else if (_l instanceof ShapeLayer) _type = "shape";
      else if (_l instanceof AVLayer) {
        if (_l.nullLayer) _type = "null";
        else if (_l.adjustmentLayer) _type = "adjustment";
        else _type = "footage";
      } else if (_l instanceof CameraLayer) _type = "camera";
      else if (_l instanceof LightLayer) _type = "light";
      _layers.push({
        index: _l.index,
        name: _l.name,
        type: _type,
        enabled: _l.enabled,
        solo: _l.solo,
        shy: _l.shy,
        locked: _l.locked,
        inPoint: _l.inPoint,
        outPoint: _l.outPoint,
        startTime: _l.startTime,
        parentIndex: _l.parent ? _l.parent.index : null
      });
    }
    return _layers;
  `;

  const result = await executeInAE<LayerInfo[]>(script);
  return formatResult(result, `Layers in "${compName}" listed.`);
}

async function reorderLayer(
  compName: string,
  layerIndex: number,
  newIndex: number
): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    _layer.moveToIndex(${newIndex});
    return ${layerInfoScript('_layer')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Layer moved from index ${layerIndex} to ${newIndex} in "${compName}".`);
}

async function duplicateLayer(compName: string, layerIndex: number): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    var _dup = _layer.duplicate();
    return ${layerInfoScript('_dup')};
  `;

  const result = await executeInAE<LayerInfo>(script);
  return formatResult(result, `Layer ${layerIndex} duplicated in "${compName}".`);
}

// ─── Shared formatting ────────────────────────────────────────────────────────

function formatResult(result: ScriptResult<unknown>, successMsg: string): string {
  if (!result.success) {
    throw new Error(result.error ?? 'Unknown After Effects error');
  }
  return JSON.stringify({ message: successMsg, data: result.data }, null, 2);
}
