/**
 * Keyframe management tools — list, delete, set interpolation/easing,
 * add sequences in bulk, and time-remap layers.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runScript, type BridgeOptions } from "../ae-bridge.js";

/** Inline ExtendScript to resolve a property by dotted path on a layer. */
const resolveProperty = `
  var parts = propertyPath.split(".");
  var prop = layer;
  for (var __p = 0; __p < parts.length; __p++) {
    prop = prop.property(parts[__p]);
    if (!prop) return JSON.stringify({ error: "Property not found: " + parts[__p] });
  }
`;

const findCompAndLayer = `
  var comp = null;
  for (var __i = 1; __i <= app.project.numItems; __i++) {
    var __it = app.project.item(__i);
    if (__it instanceof CompItem && __it.name === compName) { comp = __it; break; }
  }
  if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });
  var layer = comp.layer(layerName);
  if (!layer) return JSON.stringify({ error: "Layer not found: " + layerName });
`;

export function registerKeyframeTools(server: McpServer, opts: BridgeOptions): void {
  // ── Get keyframes ────────────────────────────────────────────────────────
  server.tool(
    "ae_get_keyframes",
    "List all keyframes for a layer property",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      property_path: z
        .string()
        .describe("Property path (e.g. 'Transform.Position', 'Transform.Opacity')"),
    },
    async ({ comp_name, layer_name, property_path }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        var propertyPath = ${JSON.stringify(property_path)};
        ${findCompAndLayer}
        ${resolveProperty}
        if (prop.numKeys === 0) return JSON.stringify([]);
        var keys = [];
        for (var k = 1; k <= prop.numKeys; k++) {
          keys.push({
            index: k,
            time: prop.keyTime(k),
            value: String(prop.keyValue(k)),
            inInterp: String(prop.keyInInterpolationType(k)),
            outInterp: String(prop.keyOutInterpolationType(k))
          });
        }
        return JSON.stringify(keys);
        `,
        opts
      );
      if (!res.success) return { content: [{ type: "text", text: `Error: ${res.error}` }] };
      let keys: Array<Record<string, unknown>> = [];
      try { keys = JSON.parse(res.result ?? "[]") as Array<Record<string, unknown>>; } catch { /* empty */ }
      if (keys.length === 0) return { content: [{ type: "text", text: `No keyframes on "${property_path}"` }] };
      const lines = keys.map(
        (k) => `  [${String(k.index).padStart(2)}] t=${String(k.time).padEnd(8)} val=${String(k.value).padEnd(24)} in=${k.inInterp} out=${k.outInterp}`
      );
      return { content: [{ type: "text", text: `Keyframes on "${property_path}" (${keys.length}):\n${lines.join("\n")}` }] };
    }
  );

  // ── Delete keyframe ──────────────────────────────────────────────────────
  server.tool(
    "ae_delete_keyframe",
    "Delete a specific keyframe from a layer property by index (1-based)",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      property_path: z.string().describe("Property path"),
      keyframe_index: z.number().int().positive().describe("1-based keyframe index to delete"),
    },
    async ({ comp_name, layer_name, property_path, keyframe_index }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        var propertyPath = ${JSON.stringify(property_path)};
        ${findCompAndLayer}
        ${resolveProperty}
        if (${keyframe_index} < 1 || ${keyframe_index} > prop.numKeys) {
          return JSON.stringify({ error: "Keyframe index out of range. Property has " + prop.numKeys + " keyframes." });
        }
        prop.removeKey(${keyframe_index});
        return JSON.stringify({ success: true, remainingKeys: prop.numKeys });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Keyframe ${keyframe_index} deleted. ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Set keyframe interpolation ───────────────────────────────────────────
  server.tool(
    "ae_set_keyframe_interpolation",
    "Set the interpolation type (easing) for a keyframe",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      property_path: z.string().describe("Property path"),
      keyframe_index: z.number().int().positive().describe("1-based keyframe index"),
      in_type: z
        .enum(["linear", "bezier", "hold", "auto", "auto_bezier"])
        .default("bezier")
        .describe("Incoming interpolation type"),
      out_type: z
        .enum(["linear", "bezier", "hold", "auto", "auto_bezier"])
        .default("bezier")
        .describe("Outgoing interpolation type"),
    },
    async ({ comp_name, layer_name, property_path, keyframe_index, in_type, out_type }) => {
      const interpMap: Record<string, string> = {
        linear: "KeyframeInterpolationType.LINEAR",
        bezier: "KeyframeInterpolationType.BEZIER",
        hold: "KeyframeInterpolationType.HOLD",
        auto: "KeyframeInterpolationType.CLAMPED_AUTO",
        auto_bezier: "KeyframeInterpolationType.AUTO_BEZIER",
      };
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        var propertyPath = ${JSON.stringify(property_path)};
        ${findCompAndLayer}
        ${resolveProperty}
        if (${keyframe_index} < 1 || ${keyframe_index} > prop.numKeys) {
          return JSON.stringify({ error: "Keyframe index out of range" });
        }
        prop.setInterpolationTypeAtKey(${keyframe_index}, ${interpMap[in_type]}, ${interpMap[out_type]});
        return JSON.stringify({ success: true });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success
            ? `Keyframe ${keyframe_index} interpolation: in=${in_type}, out=${out_type}`
            : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Easy ease keyframes ──────────────────────────────────────────────────
  server.tool(
    "ae_easy_ease_keyframes",
    "Apply Easy Ease to all keyframes of a property (smooth in/out easing)",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      property_path: z.string().describe("Property path"),
      ease_type: z
        .enum(["ease_in_out", "ease_in", "ease_out"])
        .default("ease_in_out")
        .describe("Which side(s) to apply easing to"),
    },
    async ({ comp_name, layer_name, property_path, ease_type }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        var propertyPath = ${JSON.stringify(property_path)};
        var easeType = ${JSON.stringify(ease_type)};
        ${findCompAndLayer}
        ${resolveProperty}
        if (prop.numKeys === 0) return JSON.stringify({ error: "No keyframes on this property" });
        for (var k = 1; k <= prop.numKeys; k++) {
          if (easeType === "ease_in_out" || easeType === "ease_out") {
            prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
          }
          if (easeType === "ease_in_out" || easeType === "ease_in") {
            prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
          }
        }
        // Apply ease via temporal ease
        var easeVal = new KeyframeEase(33.33, 33.33);
        for (var k2 = 1; k2 <= prop.numKeys; k2++) {
          try {
            if (prop.propertyValueType === PropertyValueType.TwoD ||
                prop.propertyValueType === PropertyValueType.ThreeD) {
              var easeArr = [];
              var dimCount = prop.propertyValueType === PropertyValueType.TwoD ? 2 : 3;
              for (var d = 0; d < dimCount; d++) easeArr.push(easeVal);
              if (easeType !== "ease_in") prop.setTemporalEaseAtKey(k2, easeArr, easeArr);
              else prop.setTemporalEaseAtKey(k2, easeArr, prop.keyOutTemporalEase(k2));
            } else {
              if (easeType !== "ease_in") prop.setTemporalEaseAtKey(k2, [easeVal], [easeVal]);
              else prop.setTemporalEaseAtKey(k2, [easeVal], prop.keyOutTemporalEase(k2));
            }
          } catch(e) {}
        }
        return JSON.stringify({ success: true, keyframesEased: prop.numKeys });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Easy ease applied to ${res.result} keyframes` : `Error: ${res.error}` }] };
    }
  );

  // ── Add keyframe sequence ────────────────────────────────────────────────
  server.tool(
    "ae_add_keyframe_sequence",
    "Add multiple keyframes at once to a layer property",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      property_path: z.string().describe("Property path (e.g. 'Transform.Opacity')"),
      keyframes: z
        .array(
          z.object({
            time: z.number().describe("Time in seconds"),
            value: z
              .union([z.number(), z.array(z.number())])
              .describe("Value at this keyframe"),
          })
        )
        .min(1)
        .describe("Array of keyframe objects with time and value"),
    },
    async ({ comp_name, layer_name, property_path, keyframes }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        var propertyPath = ${JSON.stringify(property_path)};
        var keyframes = ${JSON.stringify(keyframes)};
        ${findCompAndLayer}
        ${resolveProperty}
        for (var k = 0; k < keyframes.length; k++) {
          prop.setValueAtTime(keyframes[k].time, keyframes[k].value);
        }
        return JSON.stringify({ success: true, totalKeys: prop.numKeys });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success
            ? `Added ${keyframes.length} keyframes. Total keyframes: ${res.result}`
            : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Enable time remapping ────────────────────────────────────────────────
  server.tool(
    "ae_enable_time_remap",
    "Enable time remapping on an AV layer",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
    },
    async ({ comp_name, layer_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        if (!(layer instanceof AVLayer)) {
          return JSON.stringify({ error: "Time remapping only applies to AV layers" });
        }
        layer.timeRemapEnabled = true;
        var remap = layer.property("Time Remap");
        return JSON.stringify({
          success: true,
          numKeys: remap.numKeys,
          duration: layer.outPoint - layer.inPoint
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Time remap enabled: ${res.result}` : `Error: ${res.error}` }] };
    }
  );
}
