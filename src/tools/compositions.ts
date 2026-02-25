/**
 * Composition management tools — create, modify, duplicate, delete,
 * rename, precompose, set work area and background color.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runScript, type BridgeOptions } from "../ae-bridge.js";

/** Inline ExtendScript snippet to find a comp by name. */
const findComp = `
  var comp = null;
  for (var __i = 1; __i <= app.project.numItems; __i++) {
    var __it = app.project.item(__i);
    if (__it instanceof CompItem && __it.name === compName) { comp = __it; break; }
  }
  if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });
`;

export function registerCompositionTools(server: McpServer, opts: BridgeOptions): void {
  // ── Get composition settings ─────────────────────────────────────────────
  server.tool(
    "ae_get_composition_settings",
    "Get all settings of a composition (size, fps, duration, bg color, work area, etc.)",
    {
      comp_name: z.string().describe("Composition name"),
    },
    async ({ comp_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        return JSON.stringify({
          id: comp.id,
          name: comp.name,
          width: comp.width,
          height: comp.height,
          pixelAspect: comp.pixelAspect,
          duration: comp.duration,
          frameRate: comp.frameRate,
          numLayers: comp.numLayers,
          bgColor: comp.bgColor,
          workAreaStart: comp.workAreaStart,
          workAreaDuration: comp.workAreaDuration,
          motionBlur: comp.motionBlur,
          draft3d: comp.draft3d,
          renderer: comp.renderer,
          hideShyLayers: comp.hideShyLayers,
          resolutionFactor: comp.resolutionFactor
        });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Settings for "${comp_name}":\n${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Modify composition ───────────────────────────────────────────────────
  server.tool(
    "ae_modify_composition",
    "Modify settings of an existing composition (width, height, duration, frame rate, pixel aspect)",
    {
      comp_name: z.string().describe("Composition name"),
      width: z.number().int().positive().optional().describe("New width in pixels"),
      height: z.number().int().positive().optional().describe("New height in pixels"),
      duration: z.number().positive().optional().describe("New duration in seconds"),
      frame_rate: z.number().positive().optional().describe("New frame rate (fps)"),
      pixel_aspect: z.number().positive().optional().describe("New pixel aspect ratio (1 = square)"),
    },
    async ({ comp_name, width, height, duration, frame_rate, pixel_aspect }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        ${width !== undefined ? `comp.width = ${width};` : ""}
        ${height !== undefined ? `comp.height = ${height};` : ""}
        ${duration !== undefined ? `comp.duration = ${duration};` : ""}
        ${frame_rate !== undefined ? `comp.frameRate = ${frame_rate};` : ""}
        ${pixel_aspect !== undefined ? `comp.pixelAspect = ${pixel_aspect};` : ""}
        return JSON.stringify({
          name: comp.name, width: comp.width, height: comp.height,
          duration: comp.duration, frameRate: comp.frameRate
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Composition updated: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Duplicate composition ────────────────────────────────────────────────
  server.tool(
    "ae_duplicate_composition",
    "Duplicate a composition",
    {
      comp_name: z.string().describe("Name of the composition to duplicate"),
      new_name: z.string().optional().describe("Name for the copy (default: 'Copy of <name>')"),
    },
    async ({ comp_name, new_name }) => {
      const nameExpr = new_name ? JSON.stringify(new_name) : `"Copy of " + comp.name`;
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        var dup = comp.duplicate();
        dup.name = ${nameExpr};
        return JSON.stringify({ id: dup.id, name: dup.name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Duplicated: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Rename composition ───────────────────────────────────────────────────
  server.tool(
    "ae_rename_composition",
    "Rename a composition",
    {
      comp_name: z.string().describe("Current name"),
      new_name: z.string().describe("New name"),
    },
    async ({ comp_name, new_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        comp.name = ${JSON.stringify(new_name)};
        return JSON.stringify({ success: true, name: comp.name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Renamed to "${new_name}"` : `Error: ${res.error}` }] };
    }
  );

  // ── Delete composition ───────────────────────────────────────────────────
  server.tool(
    "ae_delete_composition",
    "Permanently delete a composition from the project",
    {
      comp_name: z.string().describe("Composition name to delete"),
    },
    async ({ comp_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        comp.remove();
        return JSON.stringify({ success: true });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Deleted composition: "${comp_name}"` : `Error: ${res.error}` }] };
    }
  );

  // ── Set background color ─────────────────────────────────────────────────
  server.tool(
    "ae_set_comp_background_color",
    "Set the background color of a composition",
    {
      comp_name: z.string().describe("Composition name"),
      color_r: z.number().min(0).max(1).describe("Red (0–1)"),
      color_g: z.number().min(0).max(1).describe("Green (0–1)"),
      color_b: z.number().min(0).max(1).describe("Blue (0–1)"),
    },
    async ({ comp_name, color_r, color_g, color_b }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        comp.bgColor = [${color_r}, ${color_g}, ${color_b}];
        return JSON.stringify({ success: true, bgColor: comp.bgColor });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Background color set.` : `Error: ${res.error}` }] };
    }
  );

  // ── Set work area ────────────────────────────────────────────────────────
  server.tool(
    "ae_set_work_area",
    "Set the work area (render region) start and end time of a composition",
    {
      comp_name: z.string().describe("Composition name"),
      start: z.number().min(0).describe("Work area start in seconds"),
      end: z.number().min(0).describe("Work area end in seconds"),
    },
    async ({ comp_name, start, end }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        if (${end} > comp.duration) return JSON.stringify({ error: "End time exceeds composition duration (" + comp.duration + "s)" });
        comp.workAreaStart = ${start};
        comp.workAreaDuration = ${end} - ${start};
        return JSON.stringify({
          success: true,
          start: comp.workAreaStart,
          end: comp.workAreaStart + comp.workAreaDuration
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Work area set: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Precompose layers ────────────────────────────────────────────────────
  server.tool(
    "ae_precompose_layers",
    "Precompose a set of layers into a new nested composition",
    {
      comp_name: z.string().describe("Source composition name"),
      layer_names: z.array(z.string()).min(1).describe("Names of layers to precompose"),
      new_comp_name: z.string().describe("Name for the new precomposition"),
      move_all_attributes: z
        .boolean()
        .default(true)
        .describe("Move all attributes into new comp (true) or keep in parent (false)"),
    },
    async ({ comp_name, layer_names, new_comp_name, move_all_attributes }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerNames = ${JSON.stringify(layer_names)};
        var newName = ${JSON.stringify(new_comp_name)};
        ${findComp}
        var indices = [];
        for (var j = 0; j < layerNames.length; j++) {
          for (var k = 1; k <= comp.numLayers; k++) {
            if (comp.layer(k).name === layerNames[j]) { indices.push(k); break; }
          }
        }
        if (indices.length === 0) return JSON.stringify({ error: "No matching layers found" });
        comp.layers.precompose(indices, newName, ${move_all_attributes});
        return JSON.stringify({ success: true, newComp: newName, layersPrecomposed: indices.length });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Precomposed ${layer_names.length} layers into "${new_comp_name}"` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Enable/disable motion blur ───────────────────────────────────────────
  server.tool(
    "ae_set_comp_motion_blur",
    "Enable or disable motion blur for a composition",
    {
      comp_name: z.string().describe("Composition name"),
      enabled: z.boolean().describe("Enable motion blur"),
      shutter_angle: z.number().min(0).max(720).optional().describe("Shutter angle in degrees (0–720)"),
      shutter_phase: z.number().min(-360).max(360).optional().describe("Shutter phase in degrees"),
    },
    async ({ comp_name, enabled, shutter_angle, shutter_phase }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        comp.motionBlur = ${enabled};
        ${shutter_angle !== undefined ? `comp.shutterAngle = ${shutter_angle};` : ""}
        ${shutter_phase !== undefined ? `comp.shutterPhase = ${shutter_phase};` : ""}
        return JSON.stringify({
          success: true,
          motionBlur: comp.motionBlur,
          shutterAngle: comp.shutterAngle,
          shutterPhase: comp.shutterPhase
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Motion blur updated: ${res.result}` : `Error: ${res.error}` }] };
    }
  );
}
