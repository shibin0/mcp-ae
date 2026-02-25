/**
 * Project management tools — new/open/close projects, project panel items,
 * folders, and project-level settings.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runScript, type BridgeOptions } from "../ae-bridge.js";

export function registerProjectTools(server: McpServer, opts: BridgeOptions): void {
  // ── New project ──────────────────────────────────────────────────────────
  server.tool(
    "ae_new_project",
    "Create a new blank After Effects project (closes the current one)",
    {},
    async () => {
      const res = await runScript(`app.newProject(); return JSON.stringify({ success: true });`, opts);
      return { content: [{ type: "text", text: res.success ? "New project created." : `Error: ${res.error}` }] };
    }
  );

  // ── Open project ─────────────────────────────────────────────────────────
  server.tool(
    "ae_open_project",
    "Open an existing After Effects project file (.aep or .aepx)",
    {
      file_path: z.string().describe("Absolute path to the .aep file"),
    },
    async ({ file_path }) => {
      const res = await runScript(
        `
        var f = new File(${JSON.stringify(file_path)});
        if (!f.exists) return JSON.stringify({ error: "File not found: " + ${JSON.stringify(file_path)} });
        app.open(f);
        return JSON.stringify({
          success: true,
          name: app.project.file ? app.project.file.name : "Unknown",
          path: app.project.file ? app.project.file.fsName : null
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Opened project: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Close project ────────────────────────────────────────────────────────
  server.tool(
    "ae_close_project",
    "Close the current After Effects project",
    {
      save: z.boolean().default(false).describe("Save before closing"),
    },
    async ({ save }) => {
      const res = await runScript(
        `
        if (!app.project) return JSON.stringify({ error: "No project is open" });
        var name = app.project.file ? app.project.file.name : "Unsaved";
        if (${save}) { app.project.save(); }
        app.newProject();
        return JSON.stringify({ success: true, closed: name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Project closed: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── List project items ───────────────────────────────────────────────────
  server.tool(
    "ae_list_project_items",
    "List all items in the After Effects project panel (compositions, footage, folders)",
    {},
    async () => {
      const res = await runScript(
        `
        if (!app.project) return JSON.stringify([]);
        var items = [];
        for (var i = 1; i <= app.project.numItems; i++) {
          var item = app.project.item(i);
          var entry = {
            id: item.id,
            name: item.name,
            type: item instanceof CompItem ? "Composition"
                : item instanceof FootageItem ? "Footage"
                : item instanceof FolderItem ? "Folder"
                : "Unknown",
            parentFolder: (item.parentFolder && item.parentFolder !== app.project.rootFolder)
              ? item.parentFolder.name : null
          };
          if (item instanceof FootageItem) {
            entry.duration = item.duration;
            entry.hasVideo = item.hasVideo;
            entry.hasAudio = item.hasAudio;
          }
          items.push(entry);
        }
        return JSON.stringify(items);
        `,
        opts
      );
      if (!res.success) return { content: [{ type: "text", text: `Error: ${res.error}` }] };
      let items: Array<Record<string, unknown>> = [];
      try { items = JSON.parse(res.result ?? "[]") as Array<Record<string, unknown>>; } catch { /* empty */ }
      if (items.length === 0) return { content: [{ type: "text", text: "Project panel is empty." }] };
      const lines = items.map(
        (item) => `[${String(item.type).padEnd(12)}] ${String(item.name)}${item.parentFolder ? ` (in: ${String(item.parentFolder)})` : ""}`
      );
      return { content: [{ type: "text", text: `Project items (${items.length}):\n${lines.join("\n")}` }] };
    }
  );

  // ── Create folder ────────────────────────────────────────────────────────
  server.tool(
    "ae_create_folder",
    "Create a folder in the After Effects project panel",
    {
      name: z.string().describe("Folder name"),
      parent_folder: z.string().nullable().default(null).describe("Parent folder name (null = project root)"),
    },
    async ({ name, parent_folder }) => {
      const res = await runScript(
        `
        var folderName = ${JSON.stringify(name)};
        var parentName = ${parent_folder ? JSON.stringify(parent_folder) : "null"};
        var parent = app.project.rootFolder;
        if (parentName) {
          for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof FolderItem && it.name === parentName) { parent = it; break; }
          }
        }
        var folder = parent.items.addFolder(folderName);
        return JSON.stringify({ id: folder.id, name: folder.name });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Folder created: ${res.result}` : `Error: ${res.error}` }] };
    }
  );

  // ── Move item to folder ──────────────────────────────────────────────────
  server.tool(
    "ae_move_to_folder",
    "Move a project item into a folder",
    {
      item_name: z.string().describe("Name of the item to move"),
      folder_name: z.string().describe("Destination folder name"),
    },
    async ({ item_name, folder_name }) => {
      const res = await runScript(
        `
        var itemName = ${JSON.stringify(item_name)};
        var folderName = ${JSON.stringify(folder_name)};
        var target = null, dest = null;
        for (var i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it.name === itemName && !target) target = it;
          if (it instanceof FolderItem && it.name === folderName) dest = it;
        }
        if (!target) return JSON.stringify({ error: "Item not found: " + itemName });
        if (!dest) return JSON.stringify({ error: "Folder not found: " + folderName });
        target.parentFolder = dest;
        return JSON.stringify({ success: true });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Moved "${item_name}" → "${folder_name}"` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Delete project item ──────────────────────────────────────────────────
  server.tool(
    "ae_delete_project_item",
    "Delete an item from the After Effects project panel",
    {
      item_name: z.string().describe("Name of the item to delete"),
    },
    async ({ item_name }) => {
      const res = await runScript(
        `
        var itemName = ${JSON.stringify(item_name)};
        for (var i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it.name === itemName) { it.remove(); return JSON.stringify({ success: true }); }
        }
        return JSON.stringify({ error: "Item not found: " + itemName });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Deleted: ${item_name}` : `Error: ${res.error}` }] };
    }
  );

  // ── Set project settings ─────────────────────────────────────────────────
  server.tool(
    "ae_set_project_settings",
    "Configure After Effects project settings (color depth, linear blending)",
    {
      bits_per_channel: z
        .enum(["8", "16", "32"])
        .optional()
        .describe("Color depth per channel: 8, 16, or 32"),
      linear_blending: z.boolean().optional().describe("Enable linear color blending"),
    },
    async ({ bits_per_channel, linear_blending }) => {
      const bitsLine = bits_per_channel ? `app.project.bitsPerChannel = ${bits_per_channel};` : "";
      const blendLine = linear_blending !== undefined ? `app.project.linearBlending = ${linear_blending};` : "";
      const res = await runScript(
        `
        if (!app.project) return JSON.stringify({ error: "No project open" });
        ${bitsLine}
        ${blendLine}
        return JSON.stringify({
          bitsPerChannel: app.project.bitsPerChannel,
          linearBlending: app.project.linearBlending
        });
        `,
        opts
      );
      return { content: [{ type: "text", text: res.success ? `Project settings updated: ${res.result}` : `Error: ${res.error}` }] };
    }
  );
}
