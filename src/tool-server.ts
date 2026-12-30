// The tool envelope both MCP servers share, so they cannot drift: annotations, result and error. Core-only, because the hosted server imports it.
// Tool names, descriptions and server instructions stay in each server.
import type { McpServer } from '@modelcontextprotocol/server';
import type { z } from 'zod';

type Tool = { title?: string; description: string; inputSchema: z.ZodObject };

/** Registers a read-only, closed-world tool. A title is set both on the tool and in its annotations, so clients that read either show it. */
export function registerTool(server: McpServer, name: string, { title, description, inputSchema }: Tool, handler: (input: any) => unknown): void {
  const titled = title === undefined ? {} : { title };
  server.registerTool(name, { ...titled, description, inputSchema, annotations: { ...titled, readOnlyHint: true, destructiveHint: false, openWorldHint: false } }, async input => {
    // The message of a refusal (a bad line, a rewrite that drops a number) is the answer; arguments and results are never logged.
    try {
      const value = await handler(input);
      return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: { result: value } };
    } catch (error) { return { isError: true, content: [{ type: 'text' as const, text: error instanceof Error ? error.message : 'Operation failed.' }] }; }
  });
}
