import { fileURLToPath } from 'node:url';

export const origin = 'https://jayanez.github.io';
export const basePath = '/spec-torque/';
export const repository = 'https://github.com/jayanez/spec-torque';
export const stableFiles = repository + '/blob/main/';
export const outputDirectory = fileURLToPath(new URL('dist', import.meta.url));

export const languages = ['en', 'es'] as const;
export type SiteLanguage = typeof languages[number];
export const languagePath = { en: basePath, es: basePath + 'es/' };
export const bookingReportPath = (language: SiteLanguage, format: 'md' | 'json') =>
  'assets/examples/booking-' + language + '.' + format;
export const planningReportPath = (language: SiteLanguage) => 'assets/examples/planning-' + language + '.json';
/** The page for the hosted MCP server, in each language. */
export const hostedPath = { en: basePath + 'hosted-mcp/', es: basePath + 'es/hosted-mcp/' };
/** The terms of use of the hosted MCP server, in each language. */
export const termsPath = { en: basePath + 'terms/', es: basePath + 'es/terms/' };
export const hostedServerUrl = 'https://mcp.spectorque.dev/mcp';
