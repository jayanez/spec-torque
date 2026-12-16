// What counts as network or child-process use, shared by tests/privacy-surface.test.ts and verify-claude-package.mjs.
// A module name after from, import( or require( covers static, dynamic and CommonJS loading; a bare string would also match URI scheme names.
export const NETWORK = new RegExp([
  String.raw`\bfetch\s*\(`, String.raw`[=:(]\s*fetch\b`, String.raw`\bfetcher\s*\(`, String.raw`\bglobalThis\.fetch\b`,
  String.raw`(?:\bfrom|\bimport\s*\(|\b(?:__)?require\s*\()\s*['"](?:node:)?(?:https?|http2|net|tls|dgram|dns(?:/promises)?|undici|ws|axios|node-fetch)['"]`,
  String.raw`\b(?:WebSocket|EventSource|XMLHttpRequest|sendBeacon)\b`,
].join('|'), 'u');
export const CHILD_PROCESS = /(?:\bfrom|\bimport\s*\(|\b(?:__)?require\s*\()\s*['"](?:node:)?child_process['"]/u;
