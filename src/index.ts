#!/usr/bin/env node
/**
 * mcp-ae — Adobe After Effects MCP Server
 *
 * Start the server over stdio so it can be consumed by any MCP-compatible host
 * (Claude Desktop, Claude Code, etc.).
 *
 * Usage:
 *   node dist/index.js
 *
 * Environment variables:
 *   AE_VERSION     – After Effects year suffix, default "2024"
 *   AE_PATH        – Full path to AfterFX.exe (Windows only)
 *   AERENDER_PATH  – Full path to aerender binary
 *   AE_DRY_RUN     – Set to "1" to skip actual AE execution (useful for testing)
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

async function main(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Server is now running — it will process requests until the process exits.
}

main().catch((err) => {
  console.error('[mcp-ae] Fatal error:', err);
  process.exit(1);
});
