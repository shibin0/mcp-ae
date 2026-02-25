/**
 * Batch processing tools — render multiple compositions, import multiple files,
 * apply effects/properties across many layers, replace footage, and collect files.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runScript, type BridgeOptions } from "../ae-bridge.js";

export function registerBatchTools(server: McpServer, opts: BridgeOptions): void {
  // ── Batch render ─────────────────────────────────────────────────────────
  server.tool(
    "ae_batch_render",
    "Queue multiple compositions for rendering in a single operation",
    {
      jobs: z
        .array(
          z.object({
            comp_name: z.string().describe("Composition name"),
            output_path: z.string().describe("Absolute output file path"),
            output_template: z.string().optional().describe("Output module template name"),
          })
        )
        .min(1)
        .describe("List of render jobs"),
      start_render: z
        .boolean()
        .default(true)
        .describe("Start rendering immediately after queuing all items"),
    },
    async ({ jobs, start_render }) => {
      const res = await runScript(
        `
        var jobs = ${JSON.stringify(jobs)};
        var queued = [];
        var errors = [];
        for (var j = 0; j < jobs.length; j++) {
          var job = jobs[j];
          var comp = null;
          for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === job.comp_name) { comp = it; break; }
          }
          if (!comp) { errors.push("Not found: " + job.comp_name); continue; }
          var rqItem = app.project.renderQueue.items.add(comp);
          var om = rqItem.outputModules[1];
          if (job.output_template) { try { om.applyTemplate(job.output_template); } catch(e) {} }
          om.file = new File(job.output_path);
          queued.push({ comp: job.comp_name, index: rqItem.index, output: job.output_path });
        }
        if (${start_render} && queued.length > 0) {
          app.project.renderQueue.render();
        }
        return JSON.stringify({ queued: queued, errors: errors, renderStarted: ${start_render} && queued.length > 0 });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Batch render result:\n${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Batch import files ───────────────────────────────────────────────────
  server.tool(
    "ae_batch_import",
    "Import multiple files into the After Effects project at once",
    {
      file_paths: z
        .array(z.string())
        .min(1)
        .describe("List of absolute file paths to import"),
      destination_folder: z
        .string()
        .nullable()
        .default(null)
        .describe("Project panel folder to import into (null = root)"),
      import_as_sequence: z
        .boolean()
        .default(false)
        .describe("Import numbered image files as a sequence"),
    },
    async ({ file_paths, destination_folder, import_as_sequence }) => {
      const res = await runScript(
        `
        var filePaths = ${JSON.stringify(file_paths)};
        var folderName = ${destination_folder ? JSON.stringify(destination_folder) : "null"};
        var asSequence = ${import_as_sequence};
        var imported = [];
        var errors = [];

        // Find destination folder
        var destFolder = app.project.rootFolder;
        if (folderName) {
          for (var fi = 1; fi <= app.project.numItems; fi++) {
            var fit = app.project.item(fi);
            if (fit instanceof FolderItem && fit.name === folderName) { destFolder = fit; break; }
          }
        }

        for (var i = 0; i < filePaths.length; i++) {
          try {
            var f = new File(filePaths[i]);
            if (!f.exists) { errors.push("File not found: " + filePaths[i]); continue; }
            var io = new ImportOptions(f);
            io.sequence = asSequence;
            var item = app.project.importFile(io);
            item.parentFolder = destFolder;
            imported.push({
              name: item.name,
              type: item instanceof FootageItem ? "Footage"
                  : item instanceof CompItem ? "Comp"
                  : "Unknown"
            });
          } catch(e) {
            errors.push(filePaths[i] + ": " + e.message);
          }
        }
        return JSON.stringify({ imported: imported, errors: errors });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Batch import result:\n${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Batch apply effect ───────────────────────────────────────────────────
  server.tool(
    "ae_batch_apply_effect",
    "Apply an effect to all layers (or filtered by type) in a composition",
    {
      comp_name: z.string().describe("Composition name"),
      effect_match_name: z
        .string()
        .describe("Effect match name (e.g. 'ADBE Gaussian Blur 2')"),
      layer_type_filter: z
        .enum(["all", "text", "shape", "av", "solid"])
        .default("all")
        .describe("Only apply to layers of this type"),
      skip_locked: z.boolean().default(true).describe("Skip locked layers"),
    },
    async ({ comp_name, effect_match_name, layer_type_filter, skip_locked }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var effectName = ${JSON.stringify(effect_match_name)};
        var typeFilter = ${JSON.stringify(layer_type_filter)};
        var skipLocked = ${skip_locked};

        var comp = null;
        for (var i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it instanceof CompItem && it.name === compName) { comp = it; break; }
        }
        if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

        var applied = [];
        var skipped = [];
        for (var j = 1; j <= comp.numLayers; j++) {
          var layer = comp.layer(j);
          if (skipLocked && layer.locked) { skipped.push(layer.name + " (locked)"); continue; }
          var matches = typeFilter === "all"
            || (typeFilter === "text" && layer instanceof TextLayer)
            || (typeFilter === "shape" && layer instanceof ShapeLayer)
            || (typeFilter === "av" && layer instanceof AVLayer && !(layer instanceof TextLayer) && !(layer instanceof ShapeLayer))
            || (typeFilter === "solid" && layer instanceof AVLayer && layer.source instanceof SolidSource);
          if (!matches) continue;
          try {
            layer.Effects.addProperty(effectName);
            applied.push(layer.name);
          } catch(e) {
            skipped.push(layer.name + " (" + e.message + ")");
          }
        }
        return JSON.stringify({ applied: applied, skipped: skipped });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Batch effect result:\n${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Batch set property ───────────────────────────────────────────────────
  server.tool(
    "ae_batch_set_property",
    "Set a property value on multiple layers in a composition at once",
    {
      comp_name: z.string().describe("Composition name"),
      layer_names: z
        .array(z.string())
        .min(1)
        .describe("Layer names to update (use ['*'] to target all layers)"),
      property_path: z
        .string()
        .describe("Property path (e.g. 'Transform.Opacity')"),
      value: z
        .union([z.number(), z.string(), z.array(z.number())])
        .describe("The value to set"),
      time: z
        .number()
        .nullable()
        .default(null)
        .describe("Time in seconds (null = set value without keyframe)"),
    },
    async ({ comp_name, layer_names, property_path, value, time }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var targetNames = ${JSON.stringify(layer_names)};
        var propertyPath = ${JSON.stringify(property_path)};
        var value = ${JSON.stringify(value)};
        var time = ${time !== null ? time : "null"};
        var allLayers = targetNames.length === 1 && targetNames[0] === "*";

        var comp = null;
        for (var i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it instanceof CompItem && it.name === compName) { comp = it; break; }
        }
        if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

        var updated = [], errors = [];
        for (var j = 1; j <= comp.numLayers; j++) {
          var layer = comp.layer(j);
          if (!allLayers && targetNames.indexOf(layer.name) === -1) continue;
          try {
            var parts = propertyPath.split(".");
            var prop = layer;
            for (var p = 0; p < parts.length; p++) {
              prop = prop.property(parts[p]);
              if (!prop) throw new Error("Property not found: " + parts[p]);
            }
            if (time !== null) { prop.setValueAtTime(time, value); }
            else { prop.setValue(value); }
            updated.push(layer.name);
          } catch(e) {
            errors.push(layer.name + ": " + e.message);
          }
        }
        return JSON.stringify({ updated: updated, errors: errors });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Batch set property result:\n${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Replace footage ──────────────────────────────────────────────────────
  server.tool(
    "ae_replace_footage",
    "Replace the source file of a footage item in the project (all uses update automatically)",
    {
      footage_name: z.string().describe("Name of the footage item in the project panel"),
      new_file_path: z.string().describe("Absolute path to the replacement file"),
    },
    async ({ footage_name, new_file_path }) => {
      const res = await runScript(
        `
        var footageName = ${JSON.stringify(footage_name)};
        var newPath = ${JSON.stringify(new_file_path)};
        var footage = null;
        for (var i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it instanceof FootageItem && it.name === footageName) { footage = it; break; }
        }
        if (!footage) return JSON.stringify({ error: "Footage not found: " + footageName });
        var newFile = new File(newPath);
        if (!newFile.exists) return JSON.stringify({ error: "Replacement file not found: " + newPath });
        footage.replace(new ImportOptions(newFile));
        return JSON.stringify({ success: true, name: footage.name, path: footage.file ? footage.file.fsName : null });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Footage replaced: ${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Batch create compositions from template ───────────────────────────────
  server.tool(
    "ae_batch_create_compositions",
    "Create multiple compositions based on a common size/fps template",
    {
      compositions: z
        .array(
          z.object({
            name: z.string().describe("Composition name"),
            duration: z.number().positive().describe("Duration in seconds"),
          })
        )
        .min(1)
        .describe("Compositions to create"),
      width: z.number().int().positive().default(1920).describe("Width in pixels"),
      height: z.number().int().positive().default(1080).describe("Height in pixels"),
      frame_rate: z.number().positive().default(30).describe("Frame rate (fps)"),
      destination_folder: z
        .string()
        .nullable()
        .default(null)
        .describe("Project panel folder to put new comps in"),
    },
    async ({ compositions, width, height, frame_rate, destination_folder }) => {
      const res = await runScript(
        `
        var comps = ${JSON.stringify(compositions)};
        var w = ${width}, h = ${height}, fps = ${frame_rate};
        var folderName = ${destination_folder ? JSON.stringify(destination_folder) : "null"};
        if (!app.project) app.newProject();

        var destFolder = app.project.rootFolder;
        if (folderName) {
          for (var fi = 1; fi <= app.project.numItems; fi++) {
            var fit = app.project.item(fi);
            if (fit instanceof FolderItem && fit.name === folderName) { destFolder = fit; break; }
          }
        }

        var created = [];
        for (var i = 0; i < comps.length; i++) {
          var c = app.project.items.addComp(comps[i].name, w, h, 1.0, comps[i].duration, fps);
          c.parentFolder = destFolder;
          created.push({ id: c.id, name: c.name, duration: c.duration });
        }
        return JSON.stringify({ created: created });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Created ${compositions.length} compositions:\n${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Collect files (consolidate project) ──────────────────────────────────
  server.tool(
    "ae_collect_files",
    "Collect all project assets into a single folder (like AE's 'Collect Files' command)",
    {
      output_folder: z.string().describe("Absolute path to the destination folder"),
    },
    async ({ output_folder }) => {
      const res = await runScript(
        `
        if (!app.project) return JSON.stringify({ error: "No project open" });
        var dest = new Folder(${JSON.stringify(output_folder)});
        if (!dest.exists) dest.create();
        app.project.consolidateFootage();
        app.project.reduceProject([]);
        // Save a copy to the output folder
        var projectName = app.project.file ? app.project.file.name : "project.aep";
        var outFile = new File(${JSON.stringify(output_folder)} + "/" + projectName);
        app.project.save(outFile);
        return JSON.stringify({ success: true, savedTo: outFile.fsName });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Files collected: ${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );

  // ── Export frames (still image sequence) ────────────────────────────────
  server.tool(
    "ae_export_frames",
    "Export a range of frames from a composition to the render queue as still images",
    {
      comp_name: z.string().describe("Composition name"),
      output_folder: z.string().describe("Output folder for the frame images"),
      filename_prefix: z.string().default("frame_").describe("Filename prefix for each frame"),
      start_time: z.number().min(0).describe("Start time in seconds"),
      end_time: z.number().min(0).describe("End time in seconds"),
      output_template: z
        .string()
        .default("Photoshop")
        .describe("Output module template for stills (e.g. 'Photoshop', 'TIFF Sequence')"),
    },
    async ({ comp_name, output_folder, filename_prefix, start_time, end_time, output_template }) => {
      const res = await runScript(
        `
        var compName = ${JSON.stringify(comp_name)};
        var comp = null;
        for (var i = 1; i <= app.project.numItems; i++) {
          var it = app.project.item(i);
          if (it instanceof CompItem && it.name === compName) { comp = it; break; }
        }
        if (!comp) return JSON.stringify({ error: "Composition not found: " + compName });

        var rqItem = app.project.renderQueue.items.add(comp);
        rqItem.timeSpanStart = ${start_time};
        rqItem.timeSpanDuration = ${end_time} - ${start_time};

        var om = rqItem.outputModules[1];
        try { om.applyTemplate(${JSON.stringify(output_template)}); } catch(e) {}
        om.file = new File(${JSON.stringify(output_folder)} + "/" + ${JSON.stringify(filename_prefix)} + "[#####]");

        return JSON.stringify({
          success: true,
          queueIndex: rqItem.index,
          outputPattern: ${JSON.stringify(output_folder)} + "/" + ${JSON.stringify(filename_prefix)} + "[#####]"
        });
        `,
        opts
      );
      return {
        content: [{
          type: "text",
          text: res.success ? `Frame export queued: ${res.result}` : `Error: ${res.error}`,
        }],
      };
    }
  );
}
