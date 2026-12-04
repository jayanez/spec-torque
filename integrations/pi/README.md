# SpecTorque for Pi and ThinkRail

`/spectorque [feature | folder | --changed [base]]` shows scores and a widget, lets you pick a scope (filter long feature lists; the picker says why **All documents** is missing when the work tree is over one read), pick a finding and its exact evidence, and applies a refinement only after you choose **Apply to file** for the shown path, line, before and after wording (**Keep unchanged** writes nothing). **Back to findings** returns to the list for the same scope. In headless contexts the command returns a report without triggering a model turn. Three author/review/refine skills are included. No model or credentials are needed for the baseline.

## Install

```sh
pi install npm:pi-spectorque@<version>
```

Add `--local` to install for one project in Pi. Remove with `pi remove npm:pi-spectorque`.

In ThinkRail, open **Settings → Extensions & skills → Install package…** and enter `npm:pi-spectorque@<version>`. In a trusted workspace, a release with the ThinkRail manifest provides `/spectorque-review [feature | folder | --changed [base]]`, a local read-only review with file and line evidence. It opens no model turn. ThinkRail Browse and the public gallery depend on catalog indexing of a published package with that manifest.

From a source checkout, build and package the repository first, then load `pi --extension /absolute/spectorque/integrations/pi/index.ts` or install the generated package. Consult the repository [compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md) before claiming full host acceptance.
