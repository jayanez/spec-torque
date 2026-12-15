Describe the concrete problem and resulting behavior. Link the issue and relevant requirement IDs.

Validation: commands, results, platform and native host version where relevant. Identify any remaining limitation. Do not treat mocks as real-client acceptance.

## Evidence

- [ ] `npm ci --ignore-scripts` and `npm run check` pass; results summarized above.
- [ ] Platform, Node version and, for host changes, the exact native client version are stated.
- [ ] CI, browser, installed-client, manual and participant observations are kept separate.
- [ ] Release pull requests only: candidate comment and `SHA256SUMS` linked, and the `release.yml` dry run if one was run ([release runbook](https://github.com/jayanez/spec-torque/blob/develop/docs/release-runbook.md)).

## Independent review

- [ ] Reviewed by someone other than the author (another person, or a different model or agent from the one that wrote the change).
- [ ] The review covers the exact head commit: `<sha>`.
- [ ] Correctness, security, integration contracts and scientific claims were checked; the report and the resolution of each finding are in this pull request.
- [ ] No AI assistant attribution in commits or this description.
