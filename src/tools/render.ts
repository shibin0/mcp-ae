/**
 * Render management tools — inspect and manage the render queue,
 * configure output modules / render settings, headless aerender,
 * and render status reporting.
 */

import { exec } from "child_process";
import { promisify } from "util";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runScript, type BridgeOptions } from "../ae-bridge.js";
import { platform } from "os";

const execAsync = promisify(exec);

export function registerRenderTools(server: McpServer, opts: BridgeOptions): void {
  // ── Get render queue ─────────────────────────────────────────────────────
  server.tool(
    "ae_get_render_queue",
    "Get the current state of the After Effects render queue",
    {},
    async () => {
      const res = await runScript(
        `
        var rq = app.project.renderQueue;
        var items = [];
        for (var i = 1; i <= rq.numItems; i++) {
          var rqItem = rq.item(i);
          var outputs = [];
          for (var j = 1; j <= rqItem.outputModules.length; j++) {
            try {
              var om = rqItem.outputModules[j];
              outputs.push(om.file ? om.file.fsName : "(no file set)");
            } catch(e) {}
          }
          items.push({
            index: rqItem.index,
            comp: rqItem.comp ? rqItem.comp.name : "Unknown",
            status: String(rqItem.status),
            timeSpan: rqItem.timeSpanDuration,
            outputs: outputs
          });
        }
        return JSON.stringify({ numItems: rq.numItems, items: items });
        `,
        opts
      );
      if (!res.success) return { content: [{ type: "text", text: `Error: ${res.error}` }] };
      let data: { numItems: number; items: Array<Record<string, unknown>> } = { numItems: 0, items: [] };
      try { data = JSON.parse(res.result ?? "{}") as typeof data; } catch { /* empty */ }
      if (data.numItems === 0) return { content: [{ type: "text", text: "Render queue is empty." }] };
      const lines = data.items.map(
        (item) =>
          `[${String(item.index)}] ${String(item.comp)} — ${String(item.status)}\n    Output: ${(item.outputs as string[]).join(", ")}`
      );
      return { content: [{ type: "text", text: `Render queue (${data.numItems} items):\n${lines.join("\n")}` }] };
    }
  );

  // ── Remove render queue item ─────────────────────────────────────────────
  server.tool(
    "ae_remove_render_queue_item",
    "Remove an item from the render queue by its index",
    {
      index: z.number().int().positive().describe("1-based render queue item index"),
    },
    async ({ index }) => {
      const res = await runScript(
        `
        var rq = app.project.renderQueue;
        if (${index} > rq.numItems) return JSON.stringify({ error: "Index out of range: " + ${index} });
        var item = rq.item(${index});
        if (String(item.status) === "RQItemStatus.RENDERING") {
          return JSON.stringify({ error: "Cannot remove an item that is currently rendering" });
        }
        item.remove();
        return JSON.stringify({ success: true, remaining: rq.numItems });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Item ${index} removed. ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Clear render queue ───────────────────────────────────────────────────
  server.tool(
    "ae_clear_render_queue",
    "Remove all items from the render queue (skips items currently rendering)",
    {},
    async () => {
      const res = await runScript(
        `
        var rq = app.project.renderQueue;
        var removed = 0;
        for (var i = rq.numItems; i >= 1; i--) {
          var item = rq.item(i);
          if (String(item.status) !== "RQItemStatus.RENDERING") {
            item.remove();
            removed++;
          }
        }
        return JSON.stringify({ removed: removed, remaining: rq.numItems });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Render queue cleared: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Set output module ────────────────────────────────────────────────────
  server.tool(
    "ae_set_output_module",
    "Configure the output module for a render queue item (format, codec, output path)",
    {
      queue_index: z.number().int().positive().describe("1-based render queue item index"),
      output_path: z.string().optional().describe("Absolute path for the output file"),
      template_name: z
        .string()
        .optional()
        .describe(
          "Output module template name (e.g. 'Lossless', 'H.264 - Match Render Settings - 15 Mbps')"
        ),
    },
    async ({ queue_index, output_path, template_name }) => {
      const res = await runScript(
        `
        var rq = app.project.renderQueue;
        if (${queue_index} > rq.numItems) return JSON.stringify({ error: "Queue index out of range" });
        var rqItem = rq.item(${queue_index});
        var om = rqItem.outputModules[1];
        ${template_name ? `om.applyTemplate(${JSON.stringify(template_name)});` : ""}
        ${output_path ? `om.file = new File(${JSON.stringify(output_path)});` : ""}
        return JSON.stringify({
          success: true,
          outputPath: om.file ? om.file.fsName : null
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Output module updated: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Set render settings template ─────────────────────────────────────────
  server.tool(
    "ae_set_render_settings",
    "Apply a render settings template to a render queue item",
    {
      queue_index: z.number().int().positive().describe("1-based render queue item index"),
      template_name: z
        .string()
        .default("Best Settings")
        .describe(
          "Render settings template name (e.g. 'Best Settings', 'Draft Settings', 'DV Settings')"
        ),
      time_span_start: z
        .number()
        .optional()
        .describe("Render start time in seconds (overrides work area)"),
      time_span_duration: z
        .number()
        .optional()
        .describe("Render duration in seconds"),
    },
    async ({ queue_index, template_name, time_span_start, time_span_duration }) => {
      const res = await runScript(
        `
        var rq = app.project.renderQueue;
        if (${queue_index} > rq.numItems) return JSON.stringify({ error: "Queue index out of range" });
        var rqItem = rq.item(${queue_index});
        rqItem.applyTemplate(${JSON.stringify(template_name)});
        ${time_span_start !== undefined ? `rqItem.timeSpanStart = ${time_span_start};` : ""}
        ${time_span_duration !== undefined ? `rqItem.timeSpanDuration = ${time_span_duration};` : ""}
        return JSON.stringify({
          success: true,
          timeSpanStart: rqItem.timeSpanStart,
          timeSpanDuration: rqItem.timeSpanDuration
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Render settings applied: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── List output module templates ─────────────────────────────────────────
  server.tool(
    "ae_list_output_templates",
    "List all available output module templates in After Effects",
    {},
    async () => {
      const res = await runScript(
        `
        var templates = app.project.renderQueue.item(1)
          ? app.project.renderQueue.item(1).outputModules[1].templates
          : [];
        // templates is an array-like of strings
        var list = [];
        for (var i = 0; i < templates.length; i++) list.push(templates[i]);
        return JSON.stringify(list);
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Output templates:\n${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── List render settings templates ───────────────────────────────────────
  server.tool(
    "ae_list_render_templates",
    "List all available render settings templates in After Effects",
    {},
    async () => {
      const res = await runScript(
        `
        var rq = app.project.renderQueue;
        if (rq.numItems === 0) return JSON.stringify({ error: "Add at least one item to the render queue first" });
        var templates = rq.item(1).templates;
        var list = [];
        for (var i = 0; i < templates.length; i++) list.push(templates[i]);
        return JSON.stringify(list);
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Render templates:\n${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Headless render via aerender ─────────────────────────────────────────
  server.tool(
    "ae_render_headless",
    "Render a composition directly via aerender (command-line, no UI required). After Effects does NOT need to be open.",
    {
      project_path: z.string().describe("Absolute path to the .aep project file"),
      comp_name: z.string().describe("Name of the composition to render"),
      output_path: z.string().describe("Absolute output file path (include extension)"),
      start_frame: z.number().int().optional().describe("Start frame (default: first frame)"),
      end_frame: z.number().int().optional().describe("End frame (default: last frame)"),
      output_module: z
        .string()
        .optional()
        .describe("Output module template name (e.g. 'Lossless')"),
      render_settings: z
        .string()
        .optional()
        .describe("Render settings template (e.g. 'Best Settings')"),
      aerender_path: z
        .string()
        .optional()
        .describe("Path to aerender binary (auto-detected if omitted)"),
    },
    async ({
      project_path,
      comp_name,
      output_path,
      start_frame,
      end_frame,
      output_module,
      render_settings,
      aerender_path,
    }) => {
      const defaultAerender =
        aerender_path ??
        opts.aerenderPath ??
        (platform() === "darwin"
          ? "/Applications/Adobe After Effects 2024/aerender"
          : "C:\\Program Files\\Adobe\\Adobe After Effects 2024\\Support Files\\aerender.exe");

      const args: string[] = [
        `-project "${project_path}"`,
        `-comp "${comp_name}"`,
        `-output "${output_path}"`,
      ];
      if (start_frame !== undefined) args.push(`-s ${start_frame}`);
      if (end_frame !== undefined) args.push(`-e ${end_frame}`);
      if (output_module) args.push(`-om "${output_module}"`);
      if (render_settings) args.push(`-rs "${render_settings}"`);

      const cmd = `"${defaultAerender}" ${args.join(" ")}`;
      try {
        const { stdout, stderr } = await execAsync(cmd, { timeout: 3_600_000 }); // 1 hour max
        const combined = [stdout, stderr].filter(Boolean).join("\n").trim();
        return {
          content: [{
            type: "text",
            text: `Render completed.\nCommand: ${cmd}\n\nOutput:\n${combined || "(no output)"}`,
          }],
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text", text: `Render failed.\nCommand: ${cmd}\n\nError: ${msg}` }] };
      }
    }
  );
}
