import type { Evidence } from '../../src/core.js';
import type { categories } from './replay-schema.js';

type Category = typeof categories[number];
export type Question = { category: Category; text: string; evidence: Evidence };

const prompts = {
  en: {
    actor: 'Who is responsible for this requirement?',
    obligation: 'Is this behavior mandatory, recommended, or optional?',
    exclusion: 'Which cases should be excluded, and under what conditions?',
    quantity: 'What numeric limit should we verify, and under what conditions?',
    unit: 'Which unit should be used to verify the limit?',
    identifier: 'Which stable requirement identifier should be used?',
    open_decision: 'What decision is pending, and who can resolve it?',
  },
  es: {
    actor: '¿Quién es responsable de este requisito?',
    obligation: '¿Es obligatorio, recomendado u opcional este comportamiento?',
    exclusion: '¿Qué casos deben excluirse y en qué condiciones?',
    quantity: '¿Qué límite numérico debemos verificar y en qué condiciones?',
    unit: '¿Qué unidad debe utilizarse para verificar el límite?',
    identifier: '¿Qué identificador estable debe usarse para el requisito?',
    open_decision: '¿Qué decisión está pendiente y quién puede resolverla?',
  },
};

export function question(language: keyof typeof prompts, category: Category, evidence: Evidence): Question {
  return { category, text: prompts[language][category], evidence };
}

const contextCues: Record<keyof typeof prompts, Record<Category, RegExp>> = {
  en: {
    actor: /\b(?:responsible (?:actor|service|component)|who is responsible)\b/iu,
    obligation: /\b(?:is .+ (?:permitted or required|mandatory|optional)|obligation is pending)\b/iu,
    exclusion: /\b(?:are excluded|should be excluded|which exceptions)\b/iu,
    quantity: /\b(?:numeric limit|response time .+ (?:target|limit))\b/iu,
    unit: /\b(?:time unit|unit of measure)\b/iu,
    identifier: /\b(?:identifier .+ stable|stable requirement id)\b/iu,
    open_decision: /\b(?:decision pending|open decision): (?:whether|what remains)\b/iu,
  },
  es: {
    actor: /\b(?:actor|servicio|componente) responsable\b/iu,
    obligation: /\b(?:si es obligatori[oa]|si es opcional|obligación pendiente)\b/iu,
    exclusion: /\b(?:si se excluyen|qué excepciones|deben excluirse)\b/iu,
    quantity: /\b(?:límite numérico|objetivo de tiempo de respuesta)\b/iu,
    unit: /\b(?:unidad de tiempo|unidad de medida)\b/iu,
    identifier: /\b(?:identificador .+ estable|identificador estable)\b/iu,
    open_decision: /\b(?:decisión pendiente|decisión abierta): (?:aclarar si|qué queda)\b/iu,
  },
};

export function contextQuestions(language: keyof typeof prompts, context: Evidence[]): Question[] {
  const questions: Question[] = [];
  for (const category of Object.keys(prompts[language]) as Category[]) {
    const evidence = context.find(item => contextCues[language][category].test(item.text.normalize('NFC')));
    if (evidence) questions.push(question(language, category, evidence));
  }
  return questions;
}
