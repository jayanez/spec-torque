/**
 * Bounded, read-only discovery for the Sources assistant: the lists a person picks a scope from after
 * authenticating. Every URL is built in the module of its provider from a validated tenant and fixed provider hosts;
 * the client never supplies a URL. Results are reduced to an identifier and display text.
 */
export { clip, presentable, type Account, type Discovery, type DiscoveryOption } from '../core/lifecycle-provider.js';
export { azureAccount, azureAreas, azureItems, azureProjects } from './lifecycle-azure.js';
export { jiraAccess, jiraAccount, jiraFields, jiraItems, jiraProjectKeyPattern, jiraProjects } from './lifecycle-jira.js';
export { githubAccess } from './lifecycle-github.js';
