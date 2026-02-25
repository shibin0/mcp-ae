/**
 * tools/projects.ts
 * Feature: Creating and managing projects
 */

import { executeInAE } from '../ae-runner.js';
import type { ProjectInfo, ScriptResult } from '../types.js';

// ─── Tool definitions ──────────────────────────────────────────────────────────

export const projectToolDefinitions = [
  {
    name: 'create_project',
    description:
      'Create a new blank After Effects project. Optionally save it immediately to a file path.',
    inputSchema: {
      type: 'object',
      properties: {
        savePath: {
          type: 'string',
          description: 'Absolute path where the .aep file should be saved. If omitted the project is created but not saved to disk.',
        },
      },
    },
  },
  {
    name: 'open_project',
    description: 'Open an existing After Effects project (.aep) file.',
    inputSchema: {
      type: 'object',
      properties: {
        projectPath: {
          type: 'string',
          description: 'Absolute path to the .aep file to open.',
        },
      },
      required: ['projectPath'],
    },
  },
  {
    name: 'save_project',
    description:
      'Save the currently open After Effects project. Optionally save to a new path (Save As).',
    inputSchema: {
      type: 'object',
      properties: {
        savePath: {
          type: 'string',
          description: 'If provided, saves the project to this new path (Save As). Otherwise saves to the current path.',
        },
      },
    },
  },
  {
    name: 'close_project',
    description: 'Close the currently open After Effects project.',
    inputSchema: {
      type: 'object',
      properties: {
        saveFirst: {
          type: 'boolean',
          description: 'Whether to save the project before closing. Defaults to false.',
        },
      },
    },
  },
  {
    name: 'get_project_info',
    description:
      'Return metadata about the currently open After Effects project: file name, path, number of items, and whether it has unsaved changes.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'list_project_items',
    description:
      'List all items (footage, compositions, folders) in the currently open project.',
    inputSchema: {
      type: 'object',
      properties: {
        itemType: {
          type: 'string',
          enum: ['all', 'composition', 'footage', 'folder'],
          description: 'Filter by item type. Defaults to "all".',
        },
      },
    },
  },
  {
    name: 'import_footage',
    description: 'Import a footage file (video, image, audio, image sequence) into the project.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: {
          type: 'string',
          description: 'Absolute path to the footage file to import.',
        },
        asSequence: {
          type: 'boolean',
          description: 'If true, import as an image sequence (for numbered image files).',
        },
        sequenceFrameRate: {
          type: 'number',
          description: 'Frame rate to use when importing as a sequence.',
        },
      },
      required: ['filePath'],
    },
  },
];

// ─── Handlers ─────────────────────────────────────────────────────────────────

export async function handleProjectTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case 'create_project':
      return createProject(args.savePath as string | undefined);
    case 'open_project':
      return openProject(args.projectPath as string);
    case 'save_project':
      return saveProject(args.savePath as string | undefined);
    case 'close_project':
      return closeProject(Boolean(args.saveFirst));
    case 'get_project_info':
      return getProjectInfo();
    case 'list_project_items':
      return listProjectItems((args.itemType as string) ?? 'all');
    case 'import_footage':
      return importFootage(
        args.filePath as string,
        Boolean(args.asSequence),
        args.sequenceFrameRate as number | undefined
      );
    default:
      throw new Error(`Unknown project tool: ${name}`);
  }
}

// ─── Implementations ───────────────────────────────────────────────────────────

async function createProject(savePath?: string): Promise<string> {
  const script = `
    app.newProject();
    ${savePath ? `app.project.save(new File("${savePath.replace(/\\/g, '\\\\')}"));` : ''}
    return {
      name: app.project.file ? app.project.file.name : "Untitled Project",
      path: app.project.file ? app.project.file.fsName : "",
      numItems: app.project.numItems,
      isDirty: app.project.dirty
    };
  `;

  const result = await executeInAE<ProjectInfo>(script);
  return formatResult(result, 'Project created successfully.');
}

async function openProject(projectPath: string): Promise<string> {
  const script = `
    var projectFile = new File("${projectPath.replace(/\\/g, '\\\\')}");
    if (!projectFile.exists) {
      throw new Error("File not found: ${projectPath.replace(/\\/g, '\\\\')}");
    }
    app.open(projectFile);
    return {
      name: app.project.file ? app.project.file.name : "Untitled",
      path: app.project.file ? app.project.file.fsName : "",
      numItems: app.project.numItems,
      isDirty: false
    };
  `;

  const result = await executeInAE<ProjectInfo>(script);
  return formatResult(result, `Project opened: ${projectPath}`);
}

async function saveProject(savePath?: string): Promise<string> {
  const script = savePath
    ? `app.project.save(new File("${savePath.replace(/\\/g, '\\\\')}"));
       return { name: app.project.file.name, path: app.project.file.fsName };`
    : `app.project.save();
       return { name: app.project.file ? app.project.file.name : "Untitled", path: app.project.file ? app.project.file.fsName : "" };`;

  const result = await executeInAE<{ name: string; path: string }>(script);
  return formatResult(result, 'Project saved.');
}

async function closeProject(saveFirst: boolean): Promise<string> {
  const script = `
    if (${saveFirst} && app.project.file) {
      app.project.save();
    }
    app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    return { closed: true };
  `;

  const result = await executeInAE<{ closed: boolean }>(script);
  return formatResult(result, 'Project closed.');
}

async function getProjectInfo(): Promise<string> {
  const script = `
    return {
      name: app.project.file ? app.project.file.name : "Untitled Project",
      path: app.project.file ? app.project.file.fsName : "",
      numItems: app.project.numItems,
      isDirty: app.project.dirty
    };
  `;

  const result = await executeInAE<ProjectInfo>(script);
  return formatResult(result, 'Project info retrieved.');
}

async function listProjectItems(itemType: string): Promise<string> {
  const script = `
    var items = [];
    for (var i = 1; i <= app.project.numItems; i++) {
      var item = app.project.items[i];
      var type = "unknown";
      if (item instanceof CompItem) type = "composition";
      else if (item instanceof FootageItem) type = "footage";
      else if (item instanceof FolderItem) type = "folder";

      if ("${itemType}" !== "all" && type !== "${itemType}") continue;

      var info = { id: item.id, name: item.name, type: type };
      if (item instanceof CompItem) {
        info.width = item.width;
        info.height = item.height;
        info.duration = item.duration;
        info.frameRate = item.frameRate;
      }
      items.push(info);
    }
    return items;
  `;

  const result = await executeInAE<unknown[]>(script);
  return formatResult(result, 'Project items listed.');
}

async function importFootage(
  filePath: string,
  asSequence: boolean,
  sequenceFrameRate?: number
): Promise<string> {
  const script = `
    var io = new ImportOptions(new File("${filePath.replace(/\\/g, '\\\\')}"));
    io.importAs = ImportAsType.FOOTAGE;
    ${asSequence ? 'io.sequence = true;' : ''}
    ${asSequence && sequenceFrameRate ? `io.forceAlphabetical = false; io.frameRate = ${sequenceFrameRate};` : ''}
    var item = app.project.importFile(io);
    return { id: item.id, name: item.name, type: "footage", path: "${filePath.replace(/\\/g, '\\\\')}" };
  `;

  const result = await executeInAE<unknown>(script);
  return formatResult(result, `Footage imported: ${filePath}`);
}

// ─── Shared formatting ────────────────────────────────────────────────────────

function formatResult(result: ScriptResult<unknown>, successMsg: string): string {
  if (!result.success) {
    throw new Error(result.error ?? 'Unknown After Effects error');
  }
  return JSON.stringify({ message: successMsg, data: result.data }, null, 2);
}
