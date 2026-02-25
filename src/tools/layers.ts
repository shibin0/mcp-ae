/**
 * Layer management tools — delete, duplicate, rename, reorder, set time,
 * blend mode, solo/lock/visibility, parenting, shape/camera/light layers,
 * expressions, and layer properties inspection.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runScript, type BridgeOptions } from "../ae-bridge.js";

/** Inline ExtendScript to find a comp + layer by name. */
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

/** Inline ExtendScript to find a comp only. */
const findComp = `
  var comp = null;
  for (var __i = 1; __i <= app.project.numItems; __i++) {
    var __it = app.project.item(__i);
    if (__it instanceof CompItem && __it.name === compName) { comp = __it; break; }
  }
  if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });
`;

export function registerLayerTools(server: McpServer, opts: BridgeOptions): void {
  // ── Delete layer ─────────────────────────────────────────────────────────
  server.tool(
    "ae_delete_layer",
    "Delete a layer from a composition",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name to delete"),
    },
    async ({ comp_name, layer_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.remove();
        return JSON.stringify({ success: true });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Deleted layer "${layer_name}"` : `Error: ${res.error}` }] };
    }
  );

  // ── Duplicate layer ──────────────────────────────────────────────────────
  server.tool(
    "ae_duplicate_layer",
    "Duplicate a layer within a composition",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name to duplicate"),
    },
    async ({ comp_name, layer_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        var dup = layer.duplicate();
        return JSON.stringify({ index: dup.index, name: dup.name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Duplicated layer: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Rename layer ─────────────────────────────────────────────────────────
  server.tool(
    "ae_rename_layer",
    "Rename a layer in a composition",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Current layer name"),
      new_name: z.string().describe("New name"),
    },
    async ({ comp_name, layer_name, new_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.name = ${JSON.stringify(new_name)};
        return JSON.stringify({ success: true, name: layer.name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Renamed to "${new_name}"` : `Error: ${res.error}` }] };
    }
  );

  // ── Reorder layer ────────────────────────────────────────────────────────
  server.tool(
    "ae_reorder_layer",
    "Move a layer to a different position in the layer stack (1 = top)",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      new_index: z.number().int().positive().describe("New layer index (1 = topmost)"),
    },
    async ({ comp_name, layer_name, new_index }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.moveToIndex(${new_index});
        return JSON.stringify({ success: true, index: layer.index });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Layer moved to index ${new_index}` : `Error: ${res.error}` }] };
    }
  );

  // ── Set layer time (in/out/start) ────────────────────────────────────────
  server.tool(
    "ae_set_layer_time",
    "Set the in point, out point, or start time of a layer",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      in_point: z.number().optional().describe("In point in seconds"),
      out_point: z.number().optional().describe("Out point in seconds"),
      start_time: z.number().optional().describe("Start time in seconds (shifts the layer in time)"),
    },
    async ({ comp_name, layer_name, in_point, out_point, start_time }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        ${in_point !== undefined ? `layer.inPoint = ${in_point};` : ""}
        ${out_point !== undefined ? `layer.outPoint = ${out_point};` : ""}
        ${start_time !== undefined ? `layer.startTime = ${start_time};` : ""}
        return JSON.stringify({
          inPoint: layer.inPoint,
          outPoint: layer.outPoint,
          startTime: layer.startTime
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Layer timing updated: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Set blend mode ───────────────────────────────────────────────────────
  server.tool(
    "ae_set_layer_blend_mode",
    "Set the blending mode of a layer",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      blend_mode: z
        .enum([
          "normal", "add", "multiply", "screen", "overlay",
          "soft_light", "hard_light", "darken", "lighten",
          "difference", "exclusion", "hue", "saturation",
          "color", "luminosity", "dissolve", "dancing_dissolve",
        ])
        .describe("Blend mode name"),
    },
    async ({ comp_name, layer_name, blend_mode }) => {
      // Map string → BlendingMode enum value
      const modeMap: Record<string, string> = {
        normal: "BlendingMode.NORMAL",
        add: "BlendingMode.ADD",
        multiply: "BlendingMode.MULTIPLY",
        screen: "BlendingMode.SCREEN",
        overlay: "BlendingMode.OVERLAY",
        soft_light: "BlendingMode.SOFT_LIGHT",
        hard_light: "BlendingMode.HARD_LIGHT",
        darken: "BlendingMode.DARKEN",
        lighten: "BlendingMode.LIGHTEN",
        difference: "BlendingMode.DIFFERENCE",
        exclusion: "BlendingMode.EXCLUSION",
        hue: "BlendingMode.HUE",
        saturation: "BlendingMode.SATURATION",
        color: "BlendingMode.COLOR",
        luminosity: "BlendingMode.LUMINOSITY",
        dissolve: "BlendingMode.DISSOLVE",
        dancing_dissolve: "BlendingMode.DANCING_DISSOLVE",
      };
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.blendingMode = ${modeMap[blend_mode]};
        return JSON.stringify({ success: true });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Blend mode set to "${blend_mode}"` : `Error: ${res.error}` }] };
    }
  );

  // ── Toggle solo ──────────────────────────────────────────────────────────
  server.tool(
    "ae_toggle_layer_solo",
    "Enable or disable solo on a layer",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      solo: z.boolean().describe("true = solo on, false = solo off"),
    },
    async ({ comp_name, layer_name, solo }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.solo = ${solo};
        return JSON.stringify({ success: true, solo: layer.solo });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Solo ${solo ? "enabled" : "disabled"}` : `Error: ${res.error}` }] };
    }
  );

  // ── Toggle lock ──────────────────────────────────────────────────────────
  server.tool(
    "ae_toggle_layer_lock",
    "Lock or unlock a layer",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      locked: z.boolean().describe("true = locked, false = unlocked"),
    },
    async ({ comp_name, layer_name, locked }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.locked = ${locked};
        return JSON.stringify({ success: true, locked: layer.locked });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Layer ${locked ? "locked" : "unlocked"}` : `Error: ${res.error}` }] };
    }
  );

  // ── Toggle visibility ────────────────────────────────────────────────────
  server.tool(
    "ae_toggle_layer_visibility",
    "Show or hide a layer (toggle the eye icon)",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      visible: z.boolean().describe("true = visible, false = hidden"),
    },
    async ({ comp_name, layer_name, visible }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.enabled = ${visible};
        return JSON.stringify({ success: true, enabled: layer.enabled });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Layer ${visible ? "shown" : "hidden"}` : `Error: ${res.error}` }] };
    }
  );

  // ── Parent layer ─────────────────────────────────────────────────────────
  server.tool(
    "ae_parent_layer",
    "Set the parent of a layer to another layer (for hierarchical transforms)",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Child layer name"),
      parent_layer_name: z.string().nullable().describe("Parent layer name, or null to clear parenting"),
    },
    async ({ comp_name, layer_name, parent_layer_name }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        ${parent_layer_name
          ? `var parentLayer = comp.layer(${JSON.stringify(parent_layer_name)});
             if (!parentLayer) return JSON.stringify({ error: "Parent layer not found: " + ${JSON.stringify(parent_layer_name)} });
             layer.parent = parentLayer;`
          : `layer.parent = null;`}
        return JSON.stringify({ success: true, parent: layer.parent ? layer.parent.name : null });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success
            ? parent_layer_name ? `"${layer_name}" parented to "${parent_layer_name}"` : `Parenting cleared from "${layer_name}"`
            : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Add shape layer ──────────────────────────────────────────────────────
  server.tool(
    "ae_add_shape_layer",
    "Add a shape layer with a rectangle or ellipse to a composition",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Name for the new shape layer"),
      shape_type: z.enum(["rectangle", "ellipse"]).default("rectangle"),
      width: z.number().positive().default(200).describe("Shape width in pixels"),
      height: z.number().positive().default(200).describe("Shape height in pixels"),
      position_x: z.number().default(0).describe("X position offset from center"),
      position_y: z.number().default(0).describe("Y position offset from center"),
      fill_r: z.number().min(0).max(1).default(1).describe("Fill red (0–1)"),
      fill_g: z.number().min(0).max(1).default(0).describe("Fill green (0–1)"),
      fill_b: z.number().min(0).max(1).default(0).describe("Fill blue (0–1)"),
      fill_opacity: z.number().min(0).max(100).default(100).describe("Fill opacity (0–100)"),
      stroke_width: z.number().min(0).default(0).describe("Stroke width (0 = no stroke)"),
    },
    async ({ comp_name, layer_name, shape_type, width, height, position_x, position_y,
             fill_r, fill_g, fill_b, fill_opacity, stroke_width }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        var shapeLayer = comp.layers.addShape();
        shapeLayer.name = ${JSON.stringify(layer_name)};

        var contents = shapeLayer.property("Contents");
        var shapeGroup = contents.addProperty("ADBE Vector Group");
        shapeGroup.name = ${JSON.stringify(shape_type === "rectangle" ? "Rectangle 1" : "Ellipse 1")};

        var groupContents = shapeGroup.property("Contents");

        // Add shape path
        var shapePath = groupContents.addProperty(${JSON.stringify(
          shape_type === "rectangle" ? "ADBE Vector Shape - Rect" : "ADBE Vector Shape - Ellipse"
        )});
        shapePath.property("Size").setValue([${width}, ${height}]);
        shapePath.property("Position").setValue([${position_x}, ${position_y}]);

        // Add fill
        var fill = groupContents.addProperty("ADBE Vector Graphic - Fill");
        fill.property("Color").setValue([${fill_r}, ${fill_g}, ${fill_b}, 1]);
        fill.property("Opacity").setValue(${fill_opacity});

        // Optional stroke
        if (${stroke_width} > 0) {
          var stroke = groupContents.addProperty("ADBE Vector Graphic - Stroke");
          stroke.property("Stroke Width").setValue(${stroke_width});
        }

        return JSON.stringify({ index: shapeLayer.index, name: shapeLayer.name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Shape layer added: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Add camera layer ─────────────────────────────────────────────────────
  server.tool(
    "ae_add_camera",
    "Add a camera layer to a composition",
    {
      comp_name: z.string().describe("Composition name"),
      camera_name: z.string().default("Camera 1").describe("Camera name"),
      preset: z.enum(["15mm", "20mm", "24mm", "28mm", "35mm", "50mm", "80mm", "135mm", "200mm"])
        .default("50mm")
        .describe("Camera lens preset"),
    },
    async ({ comp_name, camera_name, preset }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        var centerPoint = [comp.width / 2, comp.height / 2];
        var camera = comp.layers.addCamera(${JSON.stringify(camera_name)}, centerPoint);
        // Set zoom based on preset focal length
        var presetMap = {
          "15mm":4800,"20mm":3600,"24mm":3000,"28mm":2571,"35mm":2057,
          "50mm":1440,"80mm":900,"135mm":533,"200mm":360
        };
        var preset = ${JSON.stringify(preset)};
        if (presetMap[preset]) {
          camera.property("Zoom").setValue(presetMap[preset]);
        }
        return JSON.stringify({ index: camera.index, name: camera.name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Camera added: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Add light layer ──────────────────────────────────────────────────────
  server.tool(
    "ae_add_light",
    "Add a light layer to a composition",
    {
      comp_name: z.string().describe("Composition name"),
      light_name: z.string().default("Light 1").describe("Light name"),
      light_type: z
        .enum(["parallel", "spot", "point", "ambient"])
        .default("point")
        .describe("Type of light"),
      intensity: z.number().min(0).max(300).default(100).describe("Light intensity (%)"),
      color_r: z.number().min(0).max(1).default(1).describe("Red (0–1)"),
      color_g: z.number().min(0).max(1).default(1).describe("Green (0–1)"),
      color_b: z.number().min(0).max(1).default(1).describe("Blue (0–1)"),
    },
    async ({ comp_name, light_name, light_type, intensity, color_r, color_g, color_b }) => {
      const typeMap: Record<string, string> = {
        parallel: "LightType.PARALLEL",
        spot: "LightType.SPOT",
        point: "LightType.POINT",
        ambient: "LightType.AMBIENT",
      };
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        ${findComp}
        var centerPoint = [comp.width / 2, comp.height / 2];
        var light = comp.layers.addLight(${JSON.stringify(light_name)}, centerPoint);
        light.lightType = ${typeMap[light_type]};
        light.property("Intensity").setValue(${intensity});
        light.property("Color").setValue([${color_r}, ${color_g}, ${color_b}]);
        return JSON.stringify({ index: light.index, name: light.name, type: String(light.lightType) });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Light added: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Add expression ───────────────────────────────────────────────────────
  server.tool(
    "ae_add_expression",
    "Add an expression to a layer property",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      property_path: z
        .string()
        .describe("Property path (e.g. 'Transform.Position', 'Transform.Opacity')"),
      expression: z.string().describe("The expression code (JavaScript-like ExtendScript expression)"),
    },
    async ({ comp_name, layer_name, property_path, expression }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        var propertyPath = ${JSON.stringify(property_path)};
        ${findCompAndLayer}
        var parts = propertyPath.split(".");
        var prop = layer;
        for (var p = 0; p < parts.length; p++) {
          prop = prop.property(parts[p]);
          if (!prop) return JSON.stringify({ error: "Property not found: " + parts[p] });
        }
        prop.expression = ${JSON.stringify(expression)};
        return JSON.stringify({ success: true, expressionEnabled: prop.expressionEnabled });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Expression added to ${property_path}` : `Error: ${res.error}` }] };
    }
  );

  // ── Remove expression ────────────────────────────────────────────────────
  server.tool(
    "ae_remove_expression",
    "Remove an expression from a layer property",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      property_path: z.string().describe("Property path (e.g. 'Transform.Opacity')"),
    },
    async ({ comp_name, layer_name, property_path }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        var propertyPath = ${JSON.stringify(property_path)};
        ${findCompAndLayer}
        var parts = propertyPath.split(".");
        var prop = layer;
        for (var p = 0; p < parts.length; p++) {
          prop = prop.property(parts[p]);
          if (!prop) return JSON.stringify({ error: "Property not found: " + parts[p] });
        }
        prop.expression = "";
        return JSON.stringify({ success: true });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Expression removed from ${property_path}` : `Error: ${res.error}` }] };
    }
  );

  // ── Get layer properties ─────────────────────────────────────────────────
  server.tool(
    "ae_get_layer_properties",
    "Get the current transform and basic properties of a layer",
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
        var transform = layer.property("Transform");
        var info = {
          index: layer.index,
          name: layer.name,
          enabled: layer.enabled,
          solo: layer.solo,
          locked: layer.locked,
          shy: layer.shy,
          motionBlur: layer.motionBlur,
          startTime: layer.startTime,
          inPoint: layer.inPoint,
          outPoint: layer.outPoint,
          blendingMode: String(layer.blendingMode),
          parent: layer.parent ? layer.parent.name : null,
          type: layer instanceof CameraLayer ? "Camera"
              : layer instanceof LightLayer ? "Light"
              : layer instanceof TextLayer ? "Text"
              : layer instanceof ShapeLayer ? "Shape"
              : layer instanceof AVLayer ? "AV"
              : "Unknown"
        };
        try { info.position = transform.property("Position").value; } catch(e) {}
        try { info.scale = transform.property("Scale").value; } catch(e) {}
        try { info.rotation = transform.property("Rotation").value; } catch(e) {}
        try { info.opacity = transform.property("Opacity").value; } catch(e) {}
        try { info.anchorPoint = transform.property("Anchor Point").value; } catch(e) {}
        return JSON.stringify(info);
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Layer properties:\n${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Enable 3D layer ──────────────────────────────────────────────────────
  server.tool(
    "ae_set_layer_3d",
    "Enable or disable 3D mode on a layer",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      enabled: z.boolean().describe("true = 3D on, false = 2D"),
    },
    async ({ comp_name, layer_name, enabled }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        if (!(layer instanceof AVLayer) && !(layer instanceof TextLayer) && !(layer instanceof ShapeLayer)) {
          return JSON.stringify({ error: "Layer type does not support 3D" });
        }
        layer.threeDLayer = ${enabled};
        return JSON.stringify({ success: true, threeDLayer: layer.threeDLayer });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `3D mode ${enabled ? "enabled" : "disabled"}` : `Error: ${res.error}` }] };
    }
  );

  // ── Set layer quality ────────────────────────────────────────────────────
  server.tool(
    "ae_set_layer_quality",
    "Set the render quality of a layer (best, draft, wireframe)",
    {
      comp_name: z.string().describe("Composition name"),
      layer_name: z.string().describe("Layer name"),
      quality: z.enum(["best", "draft", "wireframe"]).describe("Render quality"),
    },
    async ({ comp_name, layer_name, quality }) => {
      const qualityMap: Record<string, string> = {
        best: "LayerQuality.BEST",
        draft: "LayerQuality.DRAFT",
        wireframe: "LayerQuality.WIREFRAME",
      };
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var layerName = ${JSON.stringify(layer_name)};
        ${findCompAndLayer}
        layer.quality = ${qualityMap[quality]};
        return JSON.stringify({ success: true });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Quality set to "${quality}"` : `Error: ${res.error}` }] };
    }
  );
}
