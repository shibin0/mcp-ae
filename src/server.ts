/**
 * server.ts
 *
 * MCP server for Adobe After Effects — v1
 *
 * Registers all tools across five feature areas:
 *   1. Creating and managing projects
 *   2. Creating and modifying compositions
 *   3. Managing layers and keyframes
 *   4. Rendering compositions
 *   5. Batch processing operations
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { projectToolDefinitions, handleProjectTool } from './tools/projects.js';
import { compositionToolDefinitions, handleCompositionTool } from './tools/compositions.js';
import { layerToolDefinitions, handleLayerTool } from './tools/layers.js';
import { keyframeToolDefinitions, handleKeyframeTool } from './tools/keyframes.js';
import { renderToolDefinitions, handleRenderTool } from './tools/render.js';
import { batchToolDefinitions, handleBatchTool } from './tools/batch.js';

// ─── Tool registry ─────────────────────────────────────────────────────────────

const ALL_TOOLS = [
  ...projectToolDefinitions,
  ...compositionToolDefinitions,
  ...layerToolDefinitions,
  ...keyframeToolDefinitions,
  ...renderToolDefinitions,
  ...batchToolDefinitions,
];

// Map tool name → handler module
const PROJECT_TOOLS = new Set(projectToolDefinitions.map((t) => t.name));
const COMP_TOOLS = new Set(compositionToolDefinitions.map((t) => t.name));
const LAYER_TOOLS = new Set(layerToolDefinitions.map((t) => t.name));
const KEYFRAME_TOOLS = new Set(keyframeToolDefinitions.map((t) => t.name));
const RENDER_TOOLS = new Set(renderToolDefinitions.map((t) => t.name));
const BATCH_TOOLS = new Set(batchToolDefinitions.map((t) => t.name));

// ─── Server factory ────────────────────────────────────────────────────────────

export function createServer(): Server {
  const server = new Server(
    {
      name: 'mcp-ae',
      version: '1.0.0',
    },
    {
      capabilities: { tools: {} },
    }
  );

  // ── List tools ──────────────────────────────────────────────────────────────
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: ALL_TOOLS,
  }));

  // ── Call tool ───────────────────────────────────────────────────────────────
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;

    try {
      let text: string;

      if (PROJECT_TOOLS.has(name)) {
        text = await handleProjectTool(name, args as Record<string, unknown>);
      } else if (COMP_TOOLS.has(name)) {
        text = await handleCompositionTool(name, args as Record<string, unknown>);
      } else if (LAYER_TOOLS.has(name)) {
        text = await handleLayerTool(name, args as Record<string, unknown>);
      } else if (KEYFRAME_TOOLS.has(name)) {
        text = await handleKeyframeTool(name, args as Record<string, unknown>);
      } else if (RENDER_TOOLS.has(name)) {
        text = await handleRenderTool(name, args as Record<string, unknown>);
      } else if (BATCH_TOOLS.has(name)) {
        text = await handleBatchTool(name, args as Record<string, unknown>);
      } else {
        return {
          content: [{ type: 'text' as const, text: `Unknown tool: ${name}` }],
          isError: true,
        };
      }

      return {
        content: [{ type: 'text' as const, text }],
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: 'text' as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  return server;
}
