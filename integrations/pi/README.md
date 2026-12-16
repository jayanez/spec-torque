# SpecTorque for Pi and ThinkRail

![SpecTorque icon](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/brand/icon-256.png)

Review local software specifications with `/spectorque`. Inspect file and line evidence and review a proposed refinement before choosing whether to apply it. The analysis is local and needs no model turn. Three author, review and refinement skills are included.

**Español:** Revisa especificaciones locales con `/spectorque`. Consulta la evidencia con archivo y línea y revisa la mejora propuesta antes de decidir si la aplicas. El análisis se ejecuta en local y no necesita un turno de modelo. Incluye tres skills de redacción, revisión y mejora.

![SpecTorque widget and finding picker in Pi, from the 0.5.0 capture](https://raw.githubusercontent.com/jayanez/spec-torque/b4d86e053687a617e3dbcbae2f89eb7002e38f17/docs/assets/panels/pi.png)

![SpecTorque finding picker in ThinkRail running Pi, from the 0.5.0 capture](https://raw.githubusercontent.com/jayanez/spec-torque/d4625781358884abd5a3433f79950cfb0236136d/docs/assets/panels/thinkrail.jpg)

`/spectorque [feature | folder | --changed [base]]` shows scores and a widget, lets you pick a scope (filter long feature lists; the picker says why **All documents** is missing when the work tree is over one read), pick a finding and its exact evidence, and applies a refinement only after you choose **Apply to file** for the shown path, line, before and after wording (**Keep unchanged** writes nothing). **Back to findings** returns to the list for the same scope. In headless contexts the command returns a report without triggering a model turn. Three author/review/refine skills are included. No model or credentials are needed for the baseline. The widget, pickers and reports show the engine's text in Spanish when `LC_ALL`, `LC_MESSAGES` or `LANG` names Spanish (Pi gives extensions no locale of its own); `SPECTORQUE_LANGUAGE=es` or `en` overrides them.

[Pi package gallery](https://pi.dev/packages/pi-spectorque) · [Silent Pi demo](https://cdn.jsdelivr.net/gh/jayanez/spec-torque@f67b1291edc6d09e4ef75e14034743eba1735420/docs/assets/listing/pi-booking-review.mp4) (Pi 1.10.0 and SpecTorque 0.5.1).

## Install

```sh
pi install npm:pi-spectorque@<version>
```

Add `--local` to install for one project in Pi. Remove with `pi remove npm:pi-spectorque`.

In ThinkRail, open **Settings → Extensions & skills → Install package…** and enter `npm:pi-spectorque` (add `@<version>` to pin one), a git URL or a folder path. The package's `thinkrail` manifest (API 1.0, title SpecTorque) adds `/spectorque-review [feature | folder | --changed [base]]`, a local read-only review with file and line evidence that opens no model turn and leaves source files unchanged; `/spectorque` still works as a Pi command. ThinkRail's gallery has no submission: it lists the npm package when its latest version has the `thinkrail-extension` keyword and a valid manifest, and shows the package title and description, not images.

From a source checkout, build and package the repository first, then load `pi --extension /absolute/spectorque/integrations/pi/index.ts` or install the generated package. Consult the repository [compatibility matrix](https://github.com/jayanez/spec-torque/blob/develop/docs/compatibility.md) before claiming full host acceptance.
