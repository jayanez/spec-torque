// What counts as network or child-process use, shared by tests/privacy-surface.test.ts and verify-claude-package.mjs.
// A module name after from, a side-effect import, import(, require( or process.getBuiltinModule( covers static, dynamic, CommonJS and built-in
// loading; a bare string would also match URI scheme names. Specifiers may use ', " or a template literal (\x60).
//
// Known limit, accepted: this reads source text. It does not see a module name or a host assembled at runtime (for example
// `import(name)` or `fetcher(config.baseUrl)`); tests/privacy-surface.test.ts therefore also pins the literal hosts of the documented modules.
// What the runtime host (Node, Claude Code, the browser) does on its own is outside what a source check can establish.
const loader = modules => String.raw`(?:\bfrom|\bimport|\bimport\s*\(|\b(?:__)?require\s*\(|\bgetBuiltinModule\s*\()\s*['"\x60](?:node:)?(?:${modules})['"\x60]`;
const NETWORK_MODULES = String.raw`https?|http2|net|tls|dgram|dns(?:/promises)?|undici|ws|axios|node-fetch`;
export const NETWORK = new RegExp([
  String.raw`\bfetch\s*\(`, String.raw`[=:(,]\s*fetch\b`, String.raw`\b(?:return|await|yield)\s+fetch\b`, String.raw`\bfetcher\s*\(`,
  String.raw`\bglobalThis\s*(?:\.\s*fetch\b|\[\s*['"\x60]fetch['"\x60]\s*\])`,
  loader(NETWORK_MODULES),
  String.raw`\b(?:WebSocket|EventSource|XMLHttpRequest|sendBeacon)\b`,
].join('|'), 'u');
export const CHILD_PROCESS = new RegExp(loader('child_process'), 'u');
