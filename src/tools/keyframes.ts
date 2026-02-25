/**
 * tools/keyframes.ts
 * Feature: Managing keyframes (part of "Managing layers and keyframes")
 */

import { executeInAE } from '../ae-runner.js';
import type { EasingType, KeyframeInfo, ScriptResult } from '../types.js';

// ─── Tool definitions ──────────────────────────────────────────────────────────

export const keyframeToolDefinitions = [
  {
    name: 'add_keyframe',
    description:
      'Add a keyframe to a layer property at a specific time. Supported property paths: "Position", "Scale", "Rotation", "Opacity", "Anchor Point", or a full ADBE path.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index.' },
        property: { type: 'string', description: 'Property name, e.g. "Position", "Opacity", "Scale".' },
        time: { type: 'number', description: 'Time in seconds at which to set the keyframe.' },
        value: {
          description: 'Keyframe value. A number for scalar properties; [x,y] or [x,y,z] array for vector properties.',
        },
        easing: {
          type: 'string',
          enum: ['linear', 'easeIn', 'easeOut', 'easeInOut', 'hold'],
          description: 'Interpolation type for the keyframe. Defaults to "linear".',
        },
      },
      required: ['compName', 'layerIndex', 'property', 'time', 'value'],
    },
  },
  {
    name: 'modify_keyframe',
    description: 'Modify the value and/or easing of an existing keyframe by its index.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index.' },
        property: { type: 'string', description: 'Property name.' },
        keyframeIndex: { type: 'number', description: '1-based keyframe index.' },
        value: { description: 'New value for the keyframe.' },
        time: { type: 'number', description: 'Move the keyframe to this time in seconds.' },
        easing: {
          type: 'string',
          enum: ['linear', 'easeIn', 'easeOut', 'easeInOut', 'hold'],
          description: 'New interpolation type.',
        },
      },
      required: ['compName', 'layerIndex', 'property', 'keyframeIndex'],
    },
  },
  {
    name: 'delete_keyframe',
    description: 'Delete a keyframe from a layer property.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index.' },
        property: { type: 'string', description: 'Property name.' },
        keyframeIndex: { type: 'number', description: '1-based keyframe index.' },
      },
      required: ['compName', 'layerIndex', 'property', 'keyframeIndex'],
    },
  },
  {
    name: 'list_keyframes',
    description: 'List all keyframes for a specific layer property.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index.' },
        property: { type: 'string', description: 'Property name.' },
      },
      required: ['compName', 'layerIndex', 'property'],
    },
  },
  {
    name: 'set_keyframe_easing',
    description: 'Set the easing/interpolation type for one or more keyframes on a property.',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        layerIndex: { type: 'number', description: '1-based layer index.' },
        property: { type: 'string', description: 'Property name.' },
        keyframeIndices: {
          type: 'array',
          items: { type: 'number' },
          description: '1-based keyframe indices to update. If omitted, applies to all keyframes.',
        },
        easing: {
          type: 'string',
          enum: ['linear', 'easeIn', 'easeOut', 'easeInOut', 'hold'],
          description: 'Interpolation type to apply.',
        },
      },
      required: ['compName', 'layerIndex', 'property', 'easing'],
    },
  },
  {
    name: 'copy_keyframes',
    description: 'Copy all keyframes from one property to another property (must be the same type).',
    inputSchema: {
      type: 'object',
      properties: {
        compName: { type: 'string', description: 'Composition name.' },
        sourceLayerIndex: { type: 'number', description: '1-based source layer index.' },
        sourceProperty: { type: 'string', description: 'Source property name.' },
        targetLayerIndex: { type: 'number', description: '1-based target layer index.' },
        targetProperty: { type: 'string', description: 'Target property name.' },
        timeOffset: {
          type: 'number',
          description: 'Optional time offset in seconds to shift the copied keyframes.',
        },
      },
      required: ['compName', 'sourceLayerIndex', 'sourceProperty', 'targetLayerIndex', 'targetProperty'],
    },
  },
];

// ─── Handlers ─────────────────────────────────────────────────────────────────

export async function handleKeyframeTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case 'add_keyframe':
      return addKeyframe(args);
    case 'modify_keyframe':
      return modifyKeyframe(args);
    case 'delete_keyframe':
      return deleteKeyframe(
        args.compName as string,
        args.layerIndex as number,
        args.property as string,
        args.keyframeIndex as number
      );
    case 'list_keyframes':
      return listKeyframes(
        args.compName as string,
        args.layerIndex as number,
        args.property as string
      );
    case 'set_keyframe_easing':
      return setKeyframeEasing(args);
    case 'copy_keyframes':
      return copyKeyframes(args);
    default:
      throw new Error(`Unknown keyframe tool: ${name}`);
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

/** Returns ExtendScript to resolve a property object from a layer. */
function resolvePropScript(propName: string): string {
  // Try Transform sub-group first, then direct lookup
  return `
    var _prop = null;
    try { _prop = _layer.property("Transform").property("${propName}"); } catch(e) {}
    if (!_prop) {
      try { _prop = _layer.property("${propName}"); } catch(e) {}
    }
    if (!_prop) throw new Error("Property not found: ${propName}");
  `;
}

/** Maps easing type string to AE KeyframeInterpolationType constant name. */
function easingToInterp(easing: EasingType): string {
  switch (easing) {
    case 'linear': return 'KeyframeInterpolationType.LINEAR';
    case 'easeIn': return 'KeyframeInterpolationType.BEZIER';
    case 'easeOut': return 'KeyframeInterpolationType.BEZIER';
    case 'easeInOut': return 'KeyframeInterpolationType.BEZIER';
    case 'hold': return 'KeyframeInterpolationType.HOLD';
    default: return 'KeyframeInterpolationType.LINEAR';
  }
}

/** Returns ExtendScript to apply Easy Ease on a bezier keyframe. */
function applyEasingScript(easing: EasingType, kfIndexVar: string, propVar = '_prop'): string {
  if (easing === 'linear' || easing === 'hold') return '';
  switch (easing) {
    case 'easeInOut':
      return `${propVar}.setTemporalEaseAtKey(${kfIndexVar}, [new KeyframeEase(0.5, 33.33)], [new KeyframeEase(0.5, 33.33)]);`;
    case 'easeIn':
      return `${propVar}.setTemporalEaseAtKey(${kfIndexVar}, [new KeyframeEase(0.5, 33.33)], [new KeyframeEase(0, 33.33)]);`;
    case 'easeOut':
      return `${propVar}.setTemporalEaseAtKey(${kfIndexVar}, [new KeyframeEase(0, 33.33)], [new KeyframeEase(0.5, 33.33)]);`;
    default:
      return '';
  }
}

// ─── Implementations ───────────────────────────────────────────────────────────

async function addKeyframe(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const layerIndex = args.layerIndex as number;
  const property = args.property as string;
  const time = args.time as number;
  const value = args.value;
  const easing = (args.easing as EasingType | undefined) ?? 'linear';

  const valueExpr = Array.isArray(value) ? `[${(value as number[]).join(', ')}]` : String(value);
  const interpType = easingToInterp(easing);

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    ${resolvePropScript(property)}
    var _kfIdx = _prop.addKey(${time});
    _prop.setValueAtKey(_kfIdx, ${valueExpr});
    _prop.setInterpolationTypeAtKey(_kfIdx, ${interpType});
    ${applyEasingScript(easing, '_kfIdx')}
    return { keyframeIndex: _kfIdx, time: _prop.keyTime(_kfIdx), value: ${valueExpr} };
  `;

  const result = await executeInAE<KeyframeInfo>(script);
  return formatResult(result, `Keyframe added to "${property}" at t=${time}s.`);
}

async function modifyKeyframe(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const layerIndex = args.layerIndex as number;
  const property = args.property as string;
  const keyframeIndex = args.keyframeIndex as number;

  const mods: string[] = [];

  if (args.value !== undefined) {
    const val = args.value;
    const valueExpr = Array.isArray(val) ? `[${(val as number[]).join(', ')}]` : String(val);
    mods.push(`_prop.setValueAtKey(${keyframeIndex}, ${valueExpr});`);
  }

  if (args.time !== undefined) {
    mods.push(`_prop.setKeyTime(${keyframeIndex}, ${args.time});`);
  }

  if (args.easing !== undefined) {
    const easing = args.easing as EasingType;
    const interp = easingToInterp(easing);
    mods.push(`_prop.setInterpolationTypeAtKey(${keyframeIndex}, ${interp});`);
    const easeScript = applyEasingScript(easing, String(keyframeIndex));
    if (easeScript) mods.push(easeScript);
  }

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    ${resolvePropScript(property)}
    if (${keyframeIndex} > _prop.numKeys) throw new Error("Keyframe index out of range: ${keyframeIndex}");
    ${mods.join('\n    ')}
    return { keyframeIndex: ${keyframeIndex}, time: _prop.keyTime(${keyframeIndex}) };
  `;

  const result = await executeInAE<{ keyframeIndex: number; time: number }>(script);
  return formatResult(result, `Keyframe ${keyframeIndex} on "${property}" modified.`);
}

async function deleteKeyframe(
  compName: string,
  layerIndex: number,
  property: string,
  keyframeIndex: number
): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    ${resolvePropScript(property)}
    if (${keyframeIndex} > _prop.numKeys) throw new Error("Keyframe index out of range: ${keyframeIndex}");
    _prop.removeKey(${keyframeIndex});
    return { deleted: true, keyframeIndex: ${keyframeIndex} };
  `;

  const result = await executeInAE<{ deleted: boolean; keyframeIndex: number }>(script);
  return formatResult(result, `Keyframe ${keyframeIndex} deleted from "${property}".`);
}

async function listKeyframes(
  compName: string,
  layerIndex: number,
  property: string
): Promise<string> {
  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    ${resolvePropScript(property)}
    var _kfs = [];
    for (var _ki = 1; _ki <= _prop.numKeys; _ki++) {
      _kfs.push({
        index: _ki,
        time: _prop.keyTime(_ki),
        value: _prop.keyValue(_ki)
      });
    }
    return _kfs;
  `;

  const result = await executeInAE<KeyframeInfo[]>(script);
  return formatResult(result, `Keyframes on "${property}" for layer ${layerIndex} listed.`);
}

async function setKeyframeEasing(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const layerIndex = args.layerIndex as number;
  const property = args.property as string;
  const easing = args.easing as EasingType;
  const keyframeIndices = args.keyframeIndices as number[] | undefined;

  const interp = easingToInterp(easing);
  const loopScript = keyframeIndices
    ? `var _indices = [${keyframeIndices.join(',')}];
       for (var _ei = 0; _ei < _indices.length; _ei++) {
         var _ki = _indices[_ei];
         _prop.setInterpolationTypeAtKey(_ki, ${interp});
         ${applyEasingScript(easing, '_ki')}
       }`
    : `for (var _ki = 1; _ki <= _prop.numKeys; _ki++) {
         _prop.setInterpolationTypeAtKey(_ki, ${interp});
         ${applyEasingScript(easing, '_ki')}
       }`;

  const script = `
    ${findCompScript(compName)}
    var _layer = _comp.layers[${layerIndex}];
    if (!_layer) throw new Error("Layer not found at index ${layerIndex}");
    ${resolvePropScript(property)}
    ${loopScript}
    return { easing: "${easing}", numKeys: _prop.numKeys };
  `;

  const result = await executeInAE<{ easing: string; numKeys: number }>(script);
  return formatResult(result, `Easing set to "${easing}" on "${property}".`);
}

async function copyKeyframes(args: Record<string, unknown>): Promise<string> {
  const compName = args.compName as string;
  const srcLayerIdx = args.sourceLayerIndex as number;
  const srcProp = args.sourceProperty as string;
  const tgtLayerIdx = args.targetLayerIndex as number;
  const tgtProp = args.targetProperty as string;
  const timeOffset = (args.timeOffset as number | undefined) ?? 0;

  // Build a helper prop resolution for source and target
  const findSrcProp = resolvePropScript(srcProp).replace(/_prop/g, '_srcProp').replace(/_layer/g, '_srcLayer');
  const findTgtProp = resolvePropScript(tgtProp).replace(/_prop/g, '_tgtProp').replace(/_layer/g, '_tgtLayer');

  const script = `
    ${findCompScript(compName)}
    var _srcLayer = _comp.layers[${srcLayerIdx}];
    if (!_srcLayer) throw new Error("Source layer not found at index ${srcLayerIdx}");
    var _tgtLayer = _comp.layers[${tgtLayerIdx}];
    if (!_tgtLayer) throw new Error("Target layer not found at index ${tgtLayerIdx}");
    ${findSrcProp}
    ${findTgtProp}
    var _copied = 0;
    for (var _ki = 1; _ki <= _srcProp.numKeys; _ki++) {
      var _t = _srcProp.keyTime(_ki) + ${timeOffset};
      var _v = _srcProp.keyValue(_ki);
      var _newKi = _tgtProp.addKey(_t);
      _tgtProp.setValueAtKey(_newKi, _v);
      _copied++;
    }
    return { copied: _copied };
  `;

  const result = await executeInAE<{ copied: number }>(script);
  return formatResult(result, `Keyframes copied from layer ${srcLayerIdx}:"${srcProp}" to layer ${tgtLayerIdx}:"${tgtProp}".`);
}

// ─── Shared formatting ────────────────────────────────────────────────────────

function formatResult(result: ScriptResult<unknown>, successMsg: string): string {
  if (!result.success) {
    throw new Error(result.error ?? 'Unknown After Effects error');
  }
  return JSON.stringify({ message: successMsg, data: result.data }, null, 2);
}
