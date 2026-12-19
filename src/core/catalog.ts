import { render } from './i18n.js';
import type { Role } from './types.js';
export const DIMENSIONS = [
  ['E1', 'Unambiguity', 'Expressive'], ['E2', 'Singularity', 'Expressive'], ['E3', 'Verifiability', 'Expressive'],
  ['P1', 'Dependency control', 'Precise'], ['P2', 'Completeness', 'Precise'],
  ['I1', 'Conformance', 'Interpretable'], ['I2', 'Consistency', 'Interpretable'], ['I3', 'Comprehensibility', 'Interpretable'],
  ['C1', 'Scope discipline', 'Compartmentalized'], ['C2', 'Implementation planning', 'Compartmentalized'],
] as const;
export interface PracticeDefinition {
  id: string; title: string; roles: Role[]; pattern?: RegExp; fix: string;
  /** The deterministic check can report `supported`; every other practice reports `partial` at most (#125). */
  supportable?: true;
}
// H6 (#88): a validation-plan table row with an identifier cell and a test-file reference.
const testFile = /(?:^|[\s|\x60(/])(?:tests?|__tests__)\/[^\s|\x60]+|\btest_[\w-]+\.py\b|\b[\w.-]+(?:_test|_spec|\.test|\.spec)\.\w+\b|\b\w+Tests?\.(?:cs|java|kt|swift)\b/;
const validationRow = new RegExp(String.raw`^(?=\s*\|)(?=.*\|\s*(?:\*\*|\x60)?[A-Z]{1,8}-\d+(?:\*\*|\x60)?\s*\|)(?=.*(?:${testFile.source}))`);
// Spells each ASCII letter as [xX], so one pattern can mix case-insensitive words with case-sensitive IDs. Pass plain
// words only (no escapes, which it would corrupt); non-ASCII letters keep their case.
const anyCase = (source: string) => source.replace(/[a-z]/g, c => `[${c}${c.toUpperCase()}]`);
// The P1.3 verb phrase of engine 0.1.16, unchanged: case-insensitive throughout, IDs included.
const dependencyVerb = String.raw`(?:${anyCase('depends on|depende de|requires|requiere')}).*(?:[A-Za-z]{1,8}-\d+|[Tt]\d+)`;
// H106 (#106, Amendment H106-2): a labeled dependency field ("Dependencies: T001, T003"); `Depends on:` and
// `Depende de:` are already read by the verb phrase. The label starts the line
// (after an optional list marker or bold) or follows `.`, `;`, `|` or `(`, so "Primary Dependencies: …" technology lists
// are not fields. The value is not an absence (none, nothing, no, n/a, sin, a dash), and an uppercase task or
// requirement ID follows before the sentence ends (a dot followed by a space or the end of the line). The padding
// after the colon is matched once (lookahead + backreference), so a long run of spaces or stars cannot backtrack,
// and the ID must come within 200 characters of the label, which keeps a line of repeated labels linear.
const dependencyField = String.raw`(?:^|[.;|(])\s*(?:[-*+]\s+)?(?:\*\*|_)?(?:${anyCase('dependencies|dependency|dependencias|dependencia|blocked by|bloqueado por')})(?:\*\*|_)?\s*:(?=(?<pad>(?:\*\*|_)?\s*))\k<pad>`
  + String.raw`(?![\s*_\x60(]*(?:${anyCase('none|nothing|no|n/a|not applicable|ninguna|ninguno|ningún|nada|sin')})(?![\p{L}\p{N}])|[\s*_]*[—–-])`
  + String.raw`(?:[^.\n]|\.(?=\S)){0,200}?\b(?:[A-Z]{1,8}-\d+|T\d+)\b`;
const s: Role[] = ['spec']; const p: Role[] = ['plan']; const t: Role[] = ['tasks'];
const all: Role[] = ['spec', 'plan', 'tasks', 'instructions', 'context'];
// Each practice's suggestion is `fix.<id>` in en.json (98b, #98), its one English source.
export const PRACTICES: PracticeDefinition[] = ([
  { id: 'E1.1', title: 'Explicit clarification-seeking', roles: all, pattern: /NEEDS CLARIFICATION|PENDIENTE DE ACLARAR|open questions|decisiones pendientes|no unresolved|sin decisiones pendientes/i },
  { id: 'E1.2', title: 'Quantified and measurable requirements', supportable: true, roles: s },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: 'E1.3', title: 'Bounded vocabulary and enumerations', roles: s, pattern: /glossary|glosario|allowed values|valores permitidos|(?:means|significa):|(?:types|tipos|states|estados):.+[,|]/i },
  { id: 'E1.4', title: 'Normative and structural consistency', supportable: true, roles: s },
  { id: 'E1.5', title: 'Scope and verification boundaries', roles: s, pattern: /out of scope|non-goals|fuera de alcance|exclusions|exclusiones|MUST NOT|NO DEBE/i },
  { id: 'E2.1', title: 'Atomic behavioral statements', supportable: true, roles: s },
  { id: 'E2.2', title: 'Singular architecture and design facts', roles: p, pattern: /^\s*(?:[-*]|[A-Z]+-\d+|\d+[.)]).*(?:component|module|service|módulo|componente|servicio)/i },
  { id: 'E2.3', title: 'Isolated risks, assumptions and edge cases', roles: all, pattern: /^\s*(?:[-*]|[A-Z]+-\d+).*\b(?:risk|assumption|edge case|riesgo|supuesto|caso límite)\b/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: 'E2.4', title: 'Singular definitions and scenarios', roles: s, pattern: /(?:GIVEN|DADO).+(?:WHEN|CUANDO).+(?:THEN|ENTONCES)|(?:Scenario|Escenario):/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: 'E2.5', title: 'Singular security and privacy properties', roles: s, pattern: /^\s*(?:[-*]|[A-Z]+-\d+).*(?:MUST|SHALL|DEBE).*(?:privacy|personal data|encrypt|secret|privacidad|datos personales|cifra|secreto)/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: 'E3.1', title: 'Verification criteria and outcomes', roles: s, pattern: /acceptance criteria|criterios de aceptación|success criteria|criterios de éxito|acceptance scenarios?|escenarios? de aceptación|\b(?:given|dado|dada)\b.+\b(?:when|cuando)\b.+\b(?:then|entonces)\b/i },
  { id: 'E3.2', title: 'Validation methods', roles: all, pattern: new RegExp(String.raw`npm (?:run )?test|pytest|cargo test|dotnet test|python3? -m unittest|go test|node --test|bun test|deno test|make (?:test|check)|mvn test|(?:\.\/)?gradlew? test|verification method|método de verificación|manual check|comprobación manual|${validationRow.source}`, 'i') },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: 'E3.3', title: 'Verification coverage', roles: all, pattern: /test.*(?:invalid|failure|boundary|edge)|prueba.*(?:inválid|fallo|límite)|(?:GIVEN|DADO).*(?:invalid|failure|inválid|fallo)/i },
  { id: 'E3.4', title: 'Verification completion and readiness', roles: all, pattern: /definition of done|exit criteria|ready when|complete when|terminad[oa] cuando|criterios de salida|definición de terminado/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: 'P1.1', title: 'Declared assumptions and dependencies', roles: all, pattern: /(?:dependenc|dependencia|assumption|supuesto).*[:—-].+|no external dependencies|sin dependencias externas/i },
  { id: 'P1.2', title: 'Explicit constraints and scope', roles: s, pattern: /constraint|restricción|out of scope|fuera de alcance|MUST NOT|NO DEBE/i },
  { id: 'P1.3', title: 'Requirement-level dependency traceability', roles: ['plan', 'tasks'], pattern: new RegExp(`${dependencyVerb}|${dependencyField}`, 'u') },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: 'P1.4', title: 'Dependency verification and failure handling', roles: all, pattern: /(?:dependency|provider|API|dependencia|proveedor).*(?:fail|timeout|unavailable|fall|tiempo|no disponible)|(?:retry|reintento|fallback).*(?:\d|limit|límite)/i },
  { id: 'P2.1', title: 'Functional and user requirement coverage', roles: s },
  { id: 'P2.2', title: 'Exceptional behavior and scope definition', roles: s, pattern: /invalid|failure|empty|boundary|edge case|inválid|fallo|vacío|caso límite/i },
  { id: 'P2.3', title: 'Operational and quality constraints', roles: s, pattern: /NFR-\d+|\bRNF-\d+\b|non-functional|no funcional|availability|accessibility|observability|disponibilidad|accesibilidad|observabilidad/i },
  { id: 'P2.4', title: 'Dependency and delivery planning', roles: ['plan', 'tasks'], pattern: /milestone|release|delivery|hito|entrega|phase|fase/i },
  { id: 'P2.5', title: 'Completeness management', roles: all, pattern: /open questions|decisiones pendientes|NEEDS CLARIFICATION|PENDIENTE DE ACLARAR|no unresolved|sin decisiones pendientes/i },
  { id: 'I1.1', title: 'Standardized document structure', supportable: true, roles: all, pattern: /^#{1,3}\s+\S+/i },
  { id: 'I1.2', title: 'Stable unique requirement identifiers', supportable: true, roles: s },
  { id: 'I1.3', title: 'Explicit template declaration', roles: all, pattern: /(?:schema|template|format|plantilla|formato|esquema)\s*[:=]\s*\S+/i },
  { id: 'I2.1', title: 'Shared terminology', roles: all, pattern: /glossary|glosario|terminology|terminología|domain terms|términos del dominio/i },
  { id: 'I2.2', title: 'Uniform identifiers and notation', supportable: true, roles: s },
  { id: 'I2.3', title: 'Cross-artifact alignment', roles: ['spec', 'plan', 'tasks'] },
  { id: 'I2.4', title: 'Consistent organization', roles: ['spec', 'plan', 'tasks'], pattern: /^#{1,3}\s+(?:Overview|Purpose|Requirements|Verification|Resumen|Objetivo|Requisitos|Verificación)/i },
  { id: 'I3.1', title: 'Structured document organization', roles: all, pattern: /^#{1,3}\s+\S+/i },
  { id: 'I3.2', title: 'Cross-document navigation', roles: ['spec', 'plan', 'tasks'], pattern: /\[[^\]]+\]\([^)]*\.md(?:#[^)]*)?\)/i },
  { id: 'I3.3', title: 'Comprehension support', roles: s, pattern: /purpose|problem statement|example|user story|objetivo|propósito|problema|ejemplo|historia de usuario/i },
  { id: 'C1.1', title: 'Behavioral product specification', supportable: true, roles: s },
  { id: 'C1.2', title: 'Separation of product and project concerns', roles: ['spec', 'plan', 'tasks'] },
  { id: 'C1.3', title: 'Traceable transition to implementation', supportable: true, roles: ['spec', 'tasks'] },
  { id: 'C2.1', title: 'Technical context and foundations', supportable: true, roles: p, pattern: /technical context|architecture|tech stack|contexto técnico|arquitectura|tecnologías/i },
  { id: 'C2.2', title: 'Task organization', supportable: true, roles: t, pattern: /^\s*[-*]\s+\[[ x]\]\s+\S+/i },
  { id: 'C2.3', title: 'Requirements-to-implementation traceability', supportable: true, roles: ['spec', 'tasks'] },
  { id: 'C2.4', title: 'Data models and evolution', roles: p, pattern: /data model|interface\s+\w+|schema|migration|modelo de datos|contrato|migración/i },
] satisfies Omit<PracticeDefinition, 'fix'>[]).map(def => ({ ...def, fix: render('en', `fix.${def.id}`) }));
