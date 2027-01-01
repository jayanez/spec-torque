// The backlog levels and states of the four system processes of Azure DevOps, in the shape of the documented answers.
// https://learn.microsoft.com/en-us/rest/api/azure/devops/work/processconfiguration/get?view=azure-devops-rest-7.1
// https://learn.microsoft.com/en-us/rest/api/azure/devops/work/backlogconfiguration/get?view=azure-devops-rest-7.1
const level = (referenceName: string, ...names: string[]) =>
  ({ name: referenceName, referenceName, workItemTypes: names.map(name => ({ name, url: 'https://example.invalid/' + encodeURIComponent(name) })) });
const process = (requirement: string[], portfolio: string[] = ['Epic', 'Feature'], bugs: string[] = ['Bug'], task: string[] = ['Task']) => ({
  taskBacklog: level('Microsoft.TaskCategory', ...task), requirementBacklog: level('Microsoft.RequirementCategory', ...requirement),
  portfolioBacklogs: portfolio.map(name => level('Microsoft.' + name + 'Category', name)), bugWorkItems: level('Microsoft.BugCategory', ...bugs) });

/** Agile and CMMI also have an `Issue`, which is on no backlog. */
export const processes = {
  agile: process(['User Story']), scrum: process(['Product Backlog Item']), cmmi: process(['Requirement']),
  basic: { ...process(['Issue'], ['Epic']), bugWorkItems: undefined },
  /** Any type that a test needs, at the level that the system processes give it. */
  mixed: process(['User Story', 'Product Backlog Item', 'Requirement']),
};
export const states = (...types: string[]) => ({ bugsBehavior: 'asTasks', workItemTypeMappedStates: types.map(workItemTypeName => ({ workItemTypeName,
  states: { New: 'Proposed', Active: 'InProgress', Resolved: 'Resolved', Closed: 'Completed', Cut: 'Removed', Odd: 'Paused' } })) });

/** The answer to the question about the levels. The states are not served, so their category stays unknown. */
export function azureProcess(input: unknown, configuration: object = processes.mixed) {
  const { pathname } = new URL(String(input));
  if (pathname.endsWith('/_apis/work/processconfiguration')) return Response.json(configuration);
  return pathname.endsWith('/_apis/work/backlogconfiguration') ? new Response(null, { status: 404 }) : undefined;
}
