// A small synthetic Spec Kit project that continues the room-booking story for the planning examples.
// The site and the documentation capture read it, so the page and the screenshot show the same project.
// Booking is complete, Cancellation declares a final status with an open task, and Waitlist and
// Reminders form two dependency levels.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { SiteLanguage } from './config.js';

const en: Record<string, string> = {
  '.specify/memory/roadmap.md': `# Roadmap

## Planned Specs

### 001 — Booking [status: verified]
- **Depends on:** none
- **Spec dir:** specs/001-booking/

### 002 — Cancellation [status: verified]
- **Depends on:** 001
- **Spec dir:** specs/002-cancellation/

### 003 — Waitlist [status: planned]
- **Depends on:** 001
- **Spec dir:** specs/003-waitlist/

### 004 — Reminders [status: planned]
- **Depends on:** 003
- **Spec dir:** specs/004-reminders/
`,
  'specs/001-booking/spec.md': `# Room booking

## Requirements

- FR-001: The service MUST reserve a free room for the requested time slot.
- FR-002: The service MUST reject a reservation that overlaps an existing one.
`,
  'specs/001-booking/tasks.md': `# Tasks

## Validation

- [x] T001 Reserve a free room
- [x] T002 Reject overlapping reservations
`,
  'specs/002-cancellation/spec.md': `# Cancellation

## Requirements

- FR-001: The service MUST release the room when its reservation is cancelled.
`,
  'specs/002-cancellation/tasks.md': `# Tasks

## Validation

- [x] T001 Release the room
- [ ] T002 Notify the waitlist
`,
  'specs/003-waitlist/spec.md': `# Waitlist

## Requirements

- FR-001: The service MUST offer a waitlist place when the room is taken.
`,
  'specs/004-reminders/spec.md': `# Reminders

## Requirements

- FR-001: The service MUST remind the organizer one hour before the reservation.
`,
};

// Spanish status words come from the planning vocabulary; the roadmap labels stay those Spec Kit writes.
const es: Record<string, string> = {
  '.specify/memory/roadmap.md': `# Hoja de ruta

## Planned Specs

### 001 — Reserva [status: verificada]
- **Depends on:** none
- **Spec dir:** specs/001-reserva/

### 002 — Cancelación [status: verificada]
- **Depends on:** 001
- **Spec dir:** specs/002-cancelacion/

### 003 — Lista de espera [status: planificada]
- **Depends on:** 001
- **Spec dir:** specs/003-lista-espera/

### 004 — Recordatorios [status: planificada]
- **Depends on:** 003
- **Spec dir:** specs/004-recordatorios/
`,
  'specs/001-reserva/spec.md': `# Reserva de salas

## Requisitos

- FR-001: El servicio DEBE reservar una sala libre para la franja solicitada.
- FR-002: El servicio DEBE rechazar una reserva que se solape con otra existente.
`,
  'specs/001-reserva/tasks.md': `# Tareas

## Validación

- [x] T001 Reservar una sala libre
- [x] T002 Rechazar reservas solapadas
`,
  'specs/002-cancelacion/spec.md': `# Cancelación

## Requisitos

- FR-001: El servicio DEBE liberar la sala cuando se cancela su reserva.
`,
  'specs/002-cancelacion/tasks.md': `# Tareas

## Validación

- [x] T001 Liberar la sala
- [ ] T002 Avisar a la lista de espera
`,
  'specs/003-lista-espera/spec.md': `# Lista de espera

## Requisitos

- FR-001: El servicio DEBE ofrecer un puesto en la lista de espera cuando la sala está ocupada.
`,
  'specs/004-recordatorios/spec.md': `# Recordatorios

## Requisitos

- FR-001: El servicio DEBE avisar a quien organiza una hora antes de la reserva.
`,
};

export const planningProject: Record<SiteLanguage, Record<string, string>> = { en, es };

/** The booking spec the impact example edits after the baseline commit. */
export const changedSpec = { en: 'specs/001-booking/spec.md', es: 'specs/001-reserva/spec.md' } satisfies Record<SiteLanguage, string>;

export async function writePlanningProject(root: string, language: SiteLanguage = 'en'): Promise<void> {
  for (const [path, text] of Object.entries(planningProject[language])) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
}
