# 07 · Publish a lab someone else can run

[← Lesson 06](06-ledger.md) · [Course index](../../README.en.md) · [中文](../07-release.md) · [Lesson 08 →](08-refunds.md)

Ship two things. The source archive lets a reader run the full app locally. The static lab gives a visitor a first experiment on a phone. Only the browser exercises and course material belong on Pages.

## Start from a clean install

Stop your previous demo and run these commands from the project root, one line at a time.

```sh
npm ci
npm test
npm run check:docs
npx playwright install chromium
npm run test:ui
```

The tests cover orders, membership, reservations, wallet transactions, limited cards and refunds in disposable data. The documentation check verifies local links and the generated lab pages. The browser tests exercise both languages and compare the guest’s receipt with the staff view. On Windows with Edge, you can skip the Chromium installation by running `$env:BROWSER_CHANNEL='msedge'` followed by `npm.cmd run test:ui` in PowerShell.

If SQLite prints an experimental warning, read the final result. A failed assertion or nonzero exit code still needs attention.

## Decide what belongs in the archive

Use `git ls-files` to review tracked files. Keep local account files, databases, uploads, logs, environment settings and private customer details out of the repository and screenshots. A new ignore rule does not erase older commits. See [the data checklist](accounts.md) and [usage terms](../../NOTICE.md) before publishing any material.

For a brand-new exercise folder containing your own work, create an empty GitHub repository. With GitHub Desktop, add the local repo and choose Publish repository. If you prefer a terminal, the following example assumes you wrote `index.html` yourself and have no existing remote.

```sh
git init
git add index.html
git commit -m "Build the first menu"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
git push -u origin main
```

Replace both placeholders. For a project that already has a remote, keep your existing configuration. Download a clean ZIP and follow your own instructions in a different folder.

## Put the classroom online

[Open the course site](https://zzhhmm-oo.github.io/ai-restaurant-from-scratch/en/). Each language has a single HTML file with the experiments, two embedded images and the lesson text. Run `npm run build:lab` after changing a lesson or the lab template. The English page is `docs/en/index.html`. The Chinese page is `docs/index.html`.

For a project you have permission to publish, put your own static site in `docs`. Update links to your repository and Pages address. In **Settings → Pages** choose **Deploy from a branch**, then **main** and **/docs**. Save and wait for GitHub to show the site URL. See [GitHub’s publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

On a phone, confirm an order twice, revoke 003, issue a card and retry a refund. Try both language links. A `127.0.0.1` URL always points to the reader’s own machine.

## Where this demo stops

The full app depends on local Express services and SQLite. Member phone numbers are demo identities, payments are simulated and separate JSON files have no shared transaction. Leave the services on loopback. A real restaurant would need verified identities, payment reconciliation, durable storage, backups and an operational review.

**Final check.** Can another person complete a whole exercise with just the published files, without your phone, account or server?

[Lesson 08 →](08-refunds.md)
