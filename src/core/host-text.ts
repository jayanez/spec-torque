// The Claude pane's browser-safe bundle (dist/presentation.js, #166): a Mods hooks module has no Node, so it renders with
// the shared presentation text and scope helpers from here, and runs the CLI for everything else.
export * from './presentation.js';
export * from './host-scope.js';
