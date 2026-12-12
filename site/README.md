# SpecTorque website

The public site publishes to [jayanez.github.io/spec-torque](https://jayanez.github.io/spec-torque/). English is the default page and Spanish is at `/spec-torque/es/`. Both pages use the same structure and a locale-specific booking fixture. The build obtains the finding, guarded proposal and downloadable reports from the product engine. The two social images show the same review in each language.

## Local preview

From the repository root with the Node version from `.nvmrc`:

```sh
npm ci --ignore-scripts
npm run site:build
npm run site:preview
```

Open [localhost:3000/spec-torque/](http://127.0.0.1:3000/spec-torque/). The preview serves the generated `site/dist` directory under the same prefix as Pages. Build again after editing the copy, styles or fixtures. Use `npm run site:preview -- --port 4173` if port 3000 is taken.

Use the following commands to rerun the browser checks. Set `SITE_CHROMIUM_PATH` to an installed Chromium executable to use that browser.

```sh
npm run browsers:install -- chromium
npm run site:check
```

## Enable deployment

1. In [Settings → Pages](https://github.com/jayanez/spec-torque/settings/pages), set **Build and deployment → Source** to **GitHub Actions**.
2. In [Settings → Environments](https://github.com/jayanez/spec-torque/settings/environments), create or select `github-pages`. Set **Deployment branches and tags** to **Selected branches and tags** and allow the `main` branch.
3. Review the **GitHub Pages** PR build and its `pages-preview` artifact. Merge the reviewed site into `main` to run the first deployment. Pushes to `main` publish subsequent updates.
4. Open the deployment link in Actions, verify both locales and add the public site URL to the repository's **About → Website** field.
5. Forward-port the site changes from `main` to `develop` through a PR. With the workflow on the default branch, **Run workflow** supports a manual build and deployment from `main`.

The workflow builds and deploys changes to `main` in sequence. It checks that the build still matches the head of `main` before publishing. To roll back, revert the affected site changes on `main` through a PR and check the new Pages deployment.
