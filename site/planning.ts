import { execFileSync } from 'node:child_process';
import { appendFile, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { t, type MessageKey } from '../src/core/i18n.js';
import type { PlanningSource, PlanningUnit, StatusReportV1 } from '../src/core/types.js';
import { readPlanning } from '../src/integration.js';
import type { SiteLanguage } from './config.js';
import { changedSpec, writePlanningProject } from './planning-project.js';

const at = (s: PlanningSource) => s.path + ':' + s.line;

/**
 * Reads the synthetic project with the real engine: status and roadmap from the files, and impact from a
 * second commit that adds a requirement to the booking spec. The build fails if the example loses a signal.
 */
export async function buildPlanning(language: SiteLanguage) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'spectorque-site-planning-')));
  try {
    await writePlanningProject(root, language);
    const git = (...args: string[]) => execFileSync('git', [
      '-c', 'user.name=SpecTorque site', '-c', 'user.email=site@example.invalid', '-c', 'init.defaultBranch=main',
      '-c', 'commit.gpgsign=false', ...args], { cwd: root, stdio: 'ignore' });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'baseline');
    await appendFile(join(root, changedSpec[language]), language === 'en'
      ? '- FR-003: The service MUST let the organizer extend a reservation by 30 minutes.\n'
      : '- FR-003: El servicio DEBE permitir ampliar una reserva 30 minutos.\n');
    git('commit', '-qam', 'change booking');
    const status = await readPlanning(root, 'status');
    const roadmap = await readPlanning(root, 'roadmap');
    const impact = await readPlanning(root, 'impact', { base: 'HEAD~1' });
    return present(language, status, roadmap, impact);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function present(language: SiteLanguage, status: StatusReportV1, roadmap: StatusReportV1, impact: StatusReportV1) {
  const fail = (what: string) => { throw new Error('Review the Pages planning example (' + language + '): ' + what); };
  const label = (code: string) => t(language, ('planning.label.' + code) as MessageKey);
  const title = new Map(status.units.map(u => [u.id, u.title]));
  const name = (id: string) => title.get(id) ?? fail('unknown unit ' + id);

  const units = status.units.map((u: PlanningUnit) => {
    const checked = u.tasks.filter(task => task.checked).length;
    return {
      title: u.title,
      state: u.states[0] && { value: u.states[0].value, at: at(u.states[0]) },
      tasks: u.tasks.length ? checked + '/' + u.tasks.length : undefined,
      review: label(u.review ?? 'unknown'),
      issues: u.issues.map(i => ({ text: label(i.code), at: at(i) })),
      next: u.next && u.next !== 'review-evidence' ? label(u.next) : undefined,
    };
  });
  if (!status.units.some(u => u.issues.some(i => i.code === 'open-tasks'))) fail('no unit declares a final status with open tasks.');

  const dependencies = new Map(roadmap.units.map(u => [u.id, u.links.filter(e => e.kind === 'requires')]));
  const levels = roadmap.groups.map(group => group.map(id => ({
    title: name(id),
    after: dependencies.get(id)!.map(e => ({ title: name(e.target), at: at(e) })),
  })));
  if (levels.length < 2) fail('the roadmap no longer has two dependency levels.');

  const affected = impact.affected.map(a => ({ title: name(a.id), via: a.via && name(a.via), at: at(a.source) }));
  if (!impact.changes || !affected.some(a => !a.via) || !affected.some(a => a.via)) fail('impact no longer reaches a dependent unit.');

  return {
    units,
    levels,
    affected,
    // The roadmap report is the download; the impact report names a commit that changes on every build.
    report: roadmap,
  };
}

export type Planning = Awaited<ReturnType<typeof buildPlanning>>;
