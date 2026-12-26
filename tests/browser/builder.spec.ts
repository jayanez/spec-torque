import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { belowFooter, noOverflow, tabTo, test } from './workspace-fixture.js';

/** Interface text written out per language, so a wrong or missing translation fails here. */
const words = {
  en: {
    build: 'Build a spec', heading: 'From intent to reviewable documents', done: 'done', list: 'Builder steps', steps: ['Purpose', 'Behavior', 'Boundaries', 'Verification'],
    name: 'Project name', purpose: 'What problem does it solve?', actors: 'Who uses it?', behavior: 'What must it do?',
    exclusions: 'What is outside the scope?', privacy: 'What data and security constraints apply?', success: 'How will it be verified?',
    back: 'Back', next: 'Continue', create: 'Create and analyze draft', editor: 'Document text editor',
    title: 'Bookings', goal: 'Book a room.', obligation: 'The system MUST record the booking.',
  },
  es: {
    build: 'Crear una spec', heading: 'De una idea a documentos revisables', done: 'hecho', list: 'Pasos del asistente', steps: ['Propósito', 'Comportamiento', 'Límites', 'Verificación'],
    name: 'Nombre del proyecto', purpose: '¿Qué problema resuelve?', actors: '¿Quién lo utiliza?', behavior: '¿Qué debe hacer?',
    exclusions: '¿Qué queda fuera?', privacy: '¿Qué datos y restricciones de seguridad existen?', success: '¿Cómo se comprobará?',
    back: 'Anterior', next: 'Siguiente', create: 'Crear y analizar borrador', editor: 'Editor del texto del documento',
    title: 'Reservas', goal: 'Reservar una sala.', obligation: 'El sistema DEBE registrar la reserva.',
  },
} as const;
type Language = keyof typeof words;

async function openBuilder(page: Page, url: string, language: Language) {
  const w = words[language];
  await page.goto(url + '?lang=' + language);
  // The startup read ends first, so it cannot replace a draft made by the test.
  await expect(page.locator('.source-card header strong')).toHaveText(language === 'es' ? 'Repositorio local' : 'Local repository');
  await page.getByRole('button', { name: w.build, exact: true }).click();
  const list = page.getByRole('list', { name: w.list, exact: true });
  return {
    w,
    steps: list.locator(':scope > li'),
    field: (name: string) => list.getByRole('textbox', { name, exact: true }),
    button: (name: string) => list.getByRole('button', { name, exact: true }),
    /** The title of a closed step. One that has an answer says so in its name. */
    title: (index: number, done = false) => list.getByRole('button', { name: w.steps[index] + (done ? ` (${w.done})` : ''), exact: true }),
    heading: (index: number) => list.getByRole('heading', { level: 2, name: w.steps[index], exact: true }),
  };
}
type Builder = Awaited<ReturnType<typeof openBuilder>>;

/** The state of the four steps: exactly one is open, and it holds the focus on its heading. */
async function expectSteps({ steps, heading }: Builder, states: ('current' | 'done' | 'todo')[], marks: string[]) {
  await expect(steps).toHaveClass(states.map(state => 'connect-step ' + state));
  await expect(steps.locator('.connect-step-mark')).toHaveText(marks);
  const open = states.indexOf('current');
  await expect(steps.and(steps.page().locator('[aria-current=step]'))).toHaveCount(1);
  await expect(steps.nth(open)).toHaveAttribute('aria-current', 'step');
  await expect(heading(open)).toBeFocused();
}

for (const language of ['en', 'es'] as const) {
  test(`${language} the builder is a vertical assistant that marks and summarizes answered steps`, async ({ page, workspace: { url } }) => {
    const builder = await openBuilder(page, url, language);
    const { w, steps, field, button, title } = builder;
    await expect(page.locator('.builder').getByRole('heading', { level: 1 })).toHaveText(w.heading);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(steps.getByRole('heading', { level: 2 })).toHaveText([...w.steps]);
    await expectSteps(builder, ['current', 'todo', 'todo', 'todo'], ['1', '2', '3', '4']);
    await expect(steps.nth(0).locator('.step-title')).toHaveCount(0);
    await expect(button(w.back)).toHaveCount(0);
    const tops = await steps.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })));
    for (let index = 1; index < 4; index++) expect(Math.round(tops[index].top)).toBeGreaterThanOrEqual(Math.round(tops[index - 1].bottom));

    await field(w.name).fill(w.title);
    await field(w.purpose).fill(w.goal);
    // An open step is not marked as done, whatever it holds.
    await expect(steps.nth(0).locator('.connect-step-mark')).toHaveText('1');
    await expect(steps.locator('.step-summary')).toHaveCount(0);
    await button(w.next).click();
    await expectSteps(builder, ['done', 'current', 'todo', 'todo'], ['✓', '2', '3', '4']);
    await expect(steps.nth(0).locator('.step-summary')).toHaveText(w.title);
    // Closed steps say that they open, and that they are done, without relying on the mark or on color.
    await expect(title(0, true)).toHaveAttribute('aria-expanded', 'false');
    await expect(title(2)).toHaveAttribute('aria-expanded', 'false');
    await expect(steps.locator('.step-title')).toHaveCount(3);
    for (const closed of [title(0, true), title(2)]) {
      const { line, color } = await closed.evaluate(node => {
        const { textDecorationLine, textDecorationColor } = getComputedStyle(node);
        return { line: textDecorationLine, color: textDecorationColor };
      });
      expect(line).toBe('underline');
      expect(color).not.toMatch(/transparent|, 0\)$/);
    }
    await expect(field(w.name)).toHaveCount(0);

    // A step left without an answer is not marked as done.
    await button(w.next).click();
    await expectSteps(builder, ['done', 'todo', 'current', 'todo'], ['✓', '2', '3', '4']);
    await expect(steps.locator('.step-summary')).toHaveCount(1);
    await button(w.back).click();
    await expectSteps(builder, ['done', 'current', 'todo', 'todo'], ['✓', '2', '3', '4']);
    await field(w.behavior).fill(w.obligation);

    // The title of any other step opens it, forwards and backwards, and keeps the answers.
    await title(3).click();
    await expectSteps(builder, ['done', 'done', 'todo', 'current'], ['✓', '✓', '3', '4']);
    await expect(steps.locator('.step-summary')).toHaveText([w.title, w.obligation]);
    await expect(button(w.next)).toHaveCount(0);
    await expect(button(w.create)).toBeVisible();
    await title(0, true).click();
    await expectSteps(builder, ['current', 'done', 'todo', 'todo'], ['1', '✓', '3', '4']);
    await expect(field(w.name)).toHaveValue(w.title);
    await expect(field(w.purpose)).toHaveValue(w.goal);
  });

  test(`${language} the builder is completed with the keyboard only`, async ({ page, browserName, workspace: { url } }) => {
    const builder = await openBuilder(page, url, language);
    const { w, field, button, title, heading } = builder;
    const write = async (name: string, text: string) => {
      await tabTo(page, field(name), browserName);
      await page.keyboard.type(text);
    };
    const press = async (target: Locator, back = false) => {
      await tabTo(page, target, browserName, back);
      await page.keyboard.press('Enter');
    };
    await expect(heading(0)).toBeFocused();
    // The first Tab from the heading enters the step.
    await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
    await expect(field(w.name)).toBeFocused();
    await page.keyboard.type(w.title);
    await write(w.purpose, w.goal);
    await press(button(w.next));
    await expect(heading(1)).toBeFocused();
    await write(w.behavior, w.obligation);
    await press(button(w.next));
    await expect(heading(2)).toBeFocused();
    await write(w.exclusions, 'EXCLUDED-TEXT');
    // A closed step is reached and opened from the keyboard too.
    await press(title(0, true), true);
    await expect(heading(0)).toBeFocused();
    await expect(field(w.name)).toHaveValue(w.title);
    await press(title(3));
    await expect(heading(3)).toBeFocused();
    await write(w.success, 'VERIFIED-TEXT');
    await press(button(w.create));
    const editor = page.getByRole('textbox', { name: w.editor });
    await expect(editor).toHaveValue(new RegExp(w.obligation.replaceAll('.', '\\.')));
    await expect(editor).toHaveValue(/EXCLUDED-TEXT/);
    await expect(editor).toHaveValue(/VERIFIED-TEXT/);
  });

  for (const step of [1, 4]) {
    test(`${language} builder step ${step} has no detectable accessibility violations or overflow`, async ({ page, workspace: { url } }, info) => {
      test.skip(info.project.name.endsWith('-768'), 'scanned at 375 and 1280 px');
      const builder = await openBuilder(page, url, language);
      const { w, steps, field, button, heading } = builder;
      if (step === 4) {
        // Long answers without a break are what a summary has to contain.
        await field(w.name).fill('Reservation'.repeat(10));
        await button(w.next).click();
        await field(w.behavior).fill(`${w.obligation} ${'x'.repeat(300)}`);
        await button(w.steps[3]).click();
        await expect(steps.locator('.step-summary')).toHaveCount(2);
      }
      await expect(heading(step - 1)).toBeFocused();
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target.join(' ') + ': ' + node.failureSummary) }))).toEqual([]);
      await noOverflow(page);
      const panel = (await page.locator('.builder').boundingBox())!;
      for (const box of await steps.locator('.connect-step-body').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().right)))
        expect(box).toBeLessThanOrEqual(panel.x + panel.width + 0.5);
    });
  }

  test(`${language} the header keeps a long project name clear of the language button`, async ({ page, workspace: { url } }) => {
    const { w, field, button } = await openBuilder(page, url, language);
    const long = 'Reservation of shared meeting rooms and equipment for every office of the organization';
    await field(w.name).fill(long);
    await field(w.purpose).fill(w.goal);
    await button(w.next).click();
    await field(w.behavior).fill(w.obligation);
    await button(w.steps[3]).click();
    await button(w.create).click();
    const name = page.locator('.workspace-name strong');
    await expect(name).toHaveText(long);
    const toggle = page.locator('.topbar').getByRole('button');
    await expect(toggle).toBeVisible();
    const control = (await toggle.boundingBox())!;
    expect((await name.boundingBox())!.width, 'the start of the name can be read').toBeGreaterThan(100);
    // The label beside the name counts too; it is hidden on narrow screens.
    for (const part of await page.locator('.workspace-name > *:visible').all()) {
      const box = (await part.boundingBox())!;
      const overlap = box.x < control.x + control.width && control.x < box.x + box.width
        && box.y < control.y + control.height && control.y < box.y + box.height;
      expect(overlap, JSON.stringify({ part: box, language: control })).toBe(false);
    }
    await noOverflow(page);
  });
}

test('focus rings mark controls, not the heading of the open step', async ({ page, browserName, workspace: { url } }) => {
  const { w, field, button, heading } = await openBuilder(page, url, 'en');
  // Opened from the keyboard: after a pointer press the browser draws no ring on a heading anyway.
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await tabTo(page, page.getByRole('button', { name: w.build, exact: true }), browserName);
  await page.keyboard.press('Enter');
  const ring = (target: ReturnType<typeof field>) => target.evaluate(node => {
    const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(node);
    return outlineStyle === 'none' ? 'none' : `${outlineStyle} ${outlineWidth} ${outlineColor}`;
  });
  const accent = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--accent)';
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  });
  await expect(heading(0)).toBeFocused();
  expect(await ring(heading(0))).toBe('none');
  await tabTo(page, field(w.name), browserName);
  expect(await ring(field(w.name))).toBe(`solid 2px ${accent}`);
  await tabTo(page, button(w.next), browserName);
  expect(await ring(button(w.next))).toBe('solid 3px rgb(25, 109, 131)');
});

test('the summary of an answered step is cut to 160 characters', async ({ page, workspace: { url } }) => {
  const { w, steps, field, title } = await openBuilder(page, url, 'en');
  await title(1).click();
  await field(w.behavior).fill('x'.repeat(161));
  await title(0).click();
  await expect(steps.nth(1).locator('.step-summary')).toHaveText('x'.repeat(160));
  // Only the summary is cut.
  await title(1, true).click();
  await expect(field(w.behavior)).toHaveValue('x'.repeat(161));
});

for (const name of ['Sources', 'Build a spec', 'History', 'Connect agents'] as const) for (const height of [900, 2400]) {
  test(`the footer sits at the bottom of a window ${height} px tall on ${name}`, async ({ page, workspace: { url } }) => {
    await page.setViewportSize({ width: page.viewportSize()!.width, height });
    await page.goto(url);
    await page.locator('.main-tabs').getByRole('button', { name, exact: true }).click();
    expect(await belowFooter(page)).toBe(0);
  });
}
