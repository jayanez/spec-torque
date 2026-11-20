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
