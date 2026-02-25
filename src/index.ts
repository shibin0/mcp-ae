/**
 * MCP Server for Adobe After Effects
 *
 * Exposes After Effects automation as MCP tools so Claude (or any MCP client)
 * can create, modify, and render AE compositions via natural language.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { BridgeOptions } from "./ae-bridge.js";
import {
  getProjectInfo,
  listCompositions,
  getCompositionLayers,
  createComposition,
  addTextLayer,
  addSolidLayer,
  addNullLayer,
  setLayerProperty,
  addKeyframe,
  addToRenderQueue,
  startRender,
  saveProject,
  runCustomScript,
  applyEffect,
  importFile,
} from "./ae-bridge.js";

// ---------------------------------------------------------------------------
// Config from environment variables
// ---------------------------------------------------------------------------
const bridgeOpts: BridgeOptions = {
  mode: (process.env.AE_BRIDGE_MODE as BridgeOptions["mode"]) ?? "auto",
  aerenderPath: process.env.AE_RENDER_PATH,
};

// ---------------------------------------------------------------------------
// Server setup
// ---------------------------------------------------------------------------
const server = new McpServer({
  name: "mcp-after-effects",
  version: "1.0.0",
});

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

server.tool(
  "ae_get_project_info",
  "Get information about the currently open After Effects project",
  {},
  async () => {
    const res = await getProjectInfo(bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Project info:\n${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_list_compositions",
  "List all compositions in the current After Effects project",
  {},
  async () => {
    const res = await listCompositions(bridgeOpts);
    if (!res.success) {
      return { content: [{ type: "text", text: `Error: ${res.error}` }] };
    }
    let comps: unknown[] = [];
    try {
      comps = JSON.parse(res.result ?? "[]") as unknown[];
    } catch {
      return { content: [{ type: "text", text: res.result ?? "" }] };
    }
    if (!Array.isArray(comps) || comps.length === 0) {
      return { content: [{ type: "text", text: "No compositions found in the project." }] };
    }
    const lines = (comps as Array<Record<string, unknown>>).map(
      (c) =>
        `• ${String(c.name)} — ${String(c.width)}×${String(c.height)} @ ${String(c.frameRate)}fps, ${String(c.duration)}s, ${String(c.numLayers)} layers`
    );
    return { content: [{ type: "text", text: `Compositions:\n${lines.join("\n")}` }] };
  }
);

server.tool(
  "ae_get_composition_layers",
  "Get all layers in a specific After Effects composition",
  {
    comp_name: z.string().describe("The name of the composition"),
  },
  async ({ comp_name }) => {
    const res = await getCompositionLayers(comp_name, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Layers in "${comp_name}":\n${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_create_composition",
  "Create a new composition in the current After Effects project",
  {
    name: z.string().describe("Name of the new composition"),
    width: z.number().int().positive().default(1920).describe("Width in pixels"),
    height: z.number().int().positive().default(1080).describe("Height in pixels"),
    pixel_aspect: z.number().positive().default(1).describe("Pixel aspect ratio (1 = square pixels)"),
    duration: z.number().positive().default(10).describe("Duration in seconds"),
    frame_rate: z.number().positive().default(30).describe("Frame rate (fps)"),
  },
  async ({ name, width, height, pixel_aspect, duration, frame_rate }) => {
    const res = await createComposition(name, width, height, pixel_aspect, duration, frame_rate, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Created composition: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_add_text_layer",
  "Add a text layer to a composition",
  {
    comp_name: z.string().describe("Target composition name"),
    text: z.string().describe("The text content"),
    font_size: z.number().positive().default(72).describe("Font size in pixels"),
    color_r: z.number().min(0).max(1).default(1).describe("Red channel (0-1)"),
    color_g: z.number().min(0).max(1).default(1).describe("Green channel (0-1)"),
    color_b: z.number().min(0).max(1).default(1).describe("Blue channel (0-1)"),
    position_x: z.number().default(960).describe("X position in pixels"),
    position_y: z.number().default(540).describe("Y position in pixels"),
  },
  async ({ comp_name, text, font_size, color_r, color_g, color_b, position_x, position_y }) => {
    const res = await addTextLayer(
      comp_name,
      text,
      font_size,
      [color_r, color_g, color_b],
      [position_x, position_y],
      bridgeOpts
    );
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Added text layer: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_add_solid_layer",
  "Add a solid color layer to a composition",
  {
    comp_name: z.string().describe("Target composition name"),
    layer_name: z.string().describe("Name for the solid layer"),
    width: z.number().int().positive().default(1920).describe("Width in pixels"),
    height: z.number().int().positive().default(1080).describe("Height in pixels"),
    color_r: z.number().min(0).max(1).default(0).describe("Red channel (0-1)"),
    color_g: z.number().min(0).max(1).default(0).describe("Green channel (0-1)"),
    color_b: z.number().min(0).max(1).default(0).describe("Blue channel (0-1)"),
  },
  async ({ comp_name, layer_name, width, height, color_r, color_g, color_b }) => {
    const res = await addSolidLayer(comp_name, layer_name, width, height, [color_r, color_g, color_b], bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Added solid layer: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_add_null_layer",
  "Add a null (control) layer to a composition",
  {
    comp_name: z.string().describe("Target composition name"),
    layer_name: z.string().describe("Name for the null layer"),
  },
  async ({ comp_name, layer_name }) => {
    const res = await addNullLayer(comp_name, layer_name, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Added null layer: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_set_layer_property",
  "Set a property value on a layer (e.g. opacity, position, scale). Use dot notation for nested properties like 'Transform.Opacity'.",
  {
    comp_name: z.string().describe("Composition name"),
    layer_name: z.string().describe("Layer name"),
    property_path: z
      .string()
      .describe(
        "Property path using dot notation, e.g. 'Transform.Position', 'Transform.Opacity', 'Transform.Scale'"
      ),
    value: z
      .union([z.number(), z.string(), z.array(z.number())])
      .describe("The value to set (number, string, or array of numbers)"),
    time: z
      .number()
      .nullable()
      .default(null)
      .describe("Time in seconds to set the value (null = no keyframe, just set value)"),
  },
  async ({ comp_name, layer_name, property_path, value, time }) => {
    const res = await setLayerProperty(comp_name, layer_name, property_path, value, time, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Property set successfully`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_add_keyframe",
  "Add a keyframe to a layer property at a specific time",
  {
    comp_name: z.string().describe("Composition name"),
    layer_name: z.string().describe("Layer name"),
    property_path: z.string().describe("Property path using dot notation"),
    time: z.number().describe("Time in seconds for the keyframe"),
    value: z
      .union([z.number(), z.string(), z.array(z.number())])
      .describe("The value at this keyframe"),
  },
  async ({ comp_name, layer_name, property_path, time, value }) => {
    const res = await addKeyframe(comp_name, layer_name, property_path, time, value, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Keyframe added: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_apply_effect",
  "Apply an effect to a layer using its match name (e.g. 'ADBE Gaussian Blur 2')",
  {
    comp_name: z.string().describe("Composition name"),
    layer_name: z.string().describe("Layer name"),
    effect_match_name: z
      .string()
      .describe(
        "The effect's internal match name, e.g. 'ADBE Gaussian Blur 2', 'ADBE Drop Shadow', 'ADBE Brightness & Contrast 2'"
      ),
  },
  async ({ comp_name, layer_name, effect_match_name }) => {
    const res = await applyEffect(comp_name, layer_name, effect_match_name, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Effect applied: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_import_file",
  "Import a file (video, image, audio, AEP) into the current After Effects project",
  {
    file_path: z.string().describe("Absolute path to the file to import"),
  },
  async ({ file_path }) => {
    const res = await importFile(file_path, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Imported: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_add_to_render_queue",
  "Add a composition to the After Effects render queue with a specified output path",
  {
    comp_name: z.string().describe("Composition name to render"),
    output_path: z.string().describe("Absolute output file path (e.g. /path/to/output.mp4)"),
  },
  async ({ comp_name, output_path }) => {
    const res = await addToRenderQueue(comp_name, output_path, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Added to render queue: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_start_render",
  "Start rendering all queued items in the After Effects render queue",
  {},
  async () => {
    const res = await startRender(bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Render started successfully`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_save_project",
  "Save the current After Effects project",
  {
    output_path: z
      .string()
      .nullable()
      .default(null)
      .describe("Optional: save to a new path. Leave null to save in place."),
  },
  async ({ output_path }) => {
    const res = await saveProject(output_path, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Project saved: ${res.result}`
            : `Error: ${res.error}`,
        },
      ],
    };
  }
);

server.tool(
  "ae_run_script",
  "Run a raw ExtendScript snippet directly in After Effects. Use this for advanced operations not covered by other tools.",
  {
    script: z
      .string()
      .describe(
        "ExtendScript (JavaScript for After Effects) code to execute. The last evaluated expression is returned as a string."
      ),
  },
  async ({ script }) => {
    const res = await runCustomScript(script, bridgeOpts);
    return {
      content: [
        {
          type: "text",
          text: res.success
            ? `Script result:\n${res.result ?? "(no return value)"}`
            : `Script error:\n${res.error}`,
        },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// Prompts — reusable workflow templates
// ---------------------------------------------------------------------------

server.prompt(
  "ae_create_simple_animation",
  "Generate a step-by-step plan to create a simple animation in After Effects",
  {
    description: z.string().describe("Describe the animation you want to create"),
  },
  ({ description }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `I want to create the following animation in Adobe After Effects: "${description}".

Please help me by:
1. Creating a suitable composition
2. Adding the necessary layers
3. Setting up keyframes for the animation
4. Optionally adding effects

Use the available After Effects MCP tools to build this step by step.`,
        },
      },
    ],
  })
);

server.prompt(
  "ae_render_workflow",
  "Set up a complete render workflow for a composition",
  {
    comp_name: z.string().describe("Name of the composition to render"),
    output_path: z.string().describe("Where to save the rendered file"),
  },
  ({ comp_name, output_path }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Please set up and start a render for the composition "${comp_name}" and save it to "${output_path}".

Steps:
1. Verify the composition exists
2. Add it to the render queue
3. Start the render
4. Report the status`,
        },
      },
    ],
  })
);

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("MCP After Effects server running on stdio");
