# Nine short assignments for an AI coding assistant

[Course index](../../README.en.md) · [中文](../prompts.md) · [Read the field notes →](field-notes.md)

Pick one task. Give the assistant the relevant source file and fictional inputs. Compare the result with the check underneath. The prompts are practice assignments written for this course. Running the app requires no model account or API key.

## 1. Trace a meal

> Read start.mjs, server.js and public/app.js. Trace one purchase of dish-002. List each UI action, request, server function and file write. Separate what the code establishes from what needs a running test. Make no edits.

**Check** that adding to the cart, creating the order and recording payment are separate steps.

## 2. Break the project down

> Plan a restaurant with one dish in three independently runnable stages. For each give inputs, expected output and a stopping point. Begin with a single HTML file. Wait to implement the server until the menu works.

**Check** that two portions cost ¥1,176 with the device offline.

## 3. Explain a retry

> Walk me through the payment handler in learn/03-checkout.mjs. Before explaining the SQL, let me guess paid, changes and spend before payment, after payment and on a retry.

**Check** that the second update changes zero rows. A new paid order must still increase spending.

## 4. Diagnose an empty picture

> A menu shows names but no food photos. Inspect the local menu URLs, Express static directory, files on disk and the browser response. Write a test for every dish. Leave private uploads and live servers alone.

Compare with [the first integration test](../../test/restaurant.test.mjs). A successful response should contain image bytes of the expected type.

## 5. Draw a boundary

> Design one new ordinary tier without editing code. Predict the current and next tier just below, at and above the new threshold. Find array positions that affect event eligibility. Keep special identities separate.

Check `PARTY_REQUIRED_TIER` and `MI_LUNCH_REQUIRED_TIER`. A new tier must not accidentally change who can reserve an event.

## 6. Review a ledger

> Compare revokeHiddenCard with test/ten-seats.test.mjs. Show holders, original orders, balances and vacancies after card 003 is revoked. Write an extra test that revokes the last card using only in-memory SQLite.

Nobody moves. The original order loses its marker. The next card is 010.

## 7. Check a phone layout

> Start a temporary restaurant with scripts/sandbox.mjs. At 390 pixels wide, sign in with the dragon card. Check that the event action is disabled. Sign out and verify that the regular price and button return. Report steps and selectors without credentials or headers.

A screenshot shows the layout. Use assertions for enabled and disabled states.

## 8. Review a release

> Review git ls-files and local documentation links. Make a clean copy using git archive, install dependencies there and run the documented tests. Report what passed, what you skipped and any decisions left. Do not commit or push.

The new copy must start without the author’s account file, old orders or database.

## 9. Split a bill

> Give two different tables a portion called A. Return the first table’s portion twice, then the second table’s portion once. Add a failing test before changing the exercise. Keep the restaurant and its live data out of scope.

The total refund for these two ¥588 portions should be ¥1,176. The retry contributes zero.

## Write your own request

```text
I’m building ____ for ____.
With input ____ I see ____. I expected ____.
You may change ____. Please preserve ____.
First show a reproducible example. Then make the smallest useful edit.
Run ____ and report the result, including anything you could not check.
```

[Read the field notes →](field-notes.md)
