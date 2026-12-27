# The login check that rolled back a release

[Course index](../../README.en.md) · [中文](../field-notes.md) · [Try the exercises →](prompts.md)

The change looked tiny. We were trimming the Infinite member benefits down to two items. The release script backed up the app, installed the update, restarted the service and checked that the business data had stayed intact.

The deployment rolled back.

## Two reasonable checks

The release notes listed two conditions. Put them side by side and the problem becomes easier to see.

1. The contents of `members.json` must be identical before and after the update.
2. After restarting, sign in as a member to verify that the membership panel opens.

A successful login updates the last sign-in time and the saved session information. By the time the script checked the file, its own test had changed it.

The next attempt used a read-only request to `GET /api/member/config` during deployment. The login test ran separately.

## Reproduce the side effect

From the project root after installing dependencies, run this command.

```sh
node scripts/login-effect.mjs --en
```

The [experiment](../../scripts/login-effect.mjs) creates a fictional member in a temporary directory. It compares three snapshots and prints only the names of the changed fields.

```text
Member file identical after reading configuration? Yes
Member file identical after signing in again? No
Changed fields  lastLoginAt, sessionHashes, updatedAt
```

The script does not perform a deployment or a rollback. Look at the first call to `login()`. Why is it above the baseline snapshot?

<details>
<summary>Why the first sign-in matters</summary>

The first sign-in creates an entire member record. Signing in once before taking the baseline isolates the changes to an existing member when that person returns.

</details>

## What I ask for now

> Group each check by what it reads and writes. Use read-only endpoints during deployment. Test login, orders and top-ups in disposable data. Name the files or tables affected by each check. Point out conflicting expectations before writing the script.

Another example came up while preparing this teaching copy. The private uploads folder was gone, but the menu still referred to it. The API returned all 28 dishes. The customer would have seen empty cards. The [first integration test](../../test/restaurant.test.mjs) now requests every image and checks its type and size.

Before asking an assistant for another check, ask one small question. **When this finishes, what will have changed on disk?**

[Try the exercises →](prompts.md)
