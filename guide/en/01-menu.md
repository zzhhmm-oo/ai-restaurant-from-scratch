# 01 · Write a menu with two buttons

[← Lesson 00](00-start.md) · [Course index](../../README.en.md) · [中文](../01-menu.md) · [Lesson 02 →](02-api.md)

Write “Mi’s Wellington, ¥588” on a scrap of paper. A guest asks for two. You have a fixed unit price, a quantity that changes and a total you can always work out again.

Create a folder called `my-table`. Save the following as `index.html` and double-click it. Or open [the styled example](../../learn/01-menu.html) from your download and select English.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>My first menu</title>
<h1>Mi’s Wellington</h1>
<button id="less">One less</button>
<button id="more">One more</button>
<output id="bill"></output>
<script>
  const price = 588;
  let count = 1;
  function render() {
    document.querySelector('#bill').textContent = count + ' × ¥588 = ¥' + count * price;
    document.querySelector('#less').disabled = count <= 1;
  }
  document.querySelector('#more').onclick = () => { count++; render(); };
  document.querySelector('#less').onclick = () => { count = Math.max(1, count - 1); render(); };
  render();
</script>
</html>
```

## Why render before any clicks?

`querySelector` finds an element on the page. The function assigned to `onclick` runs later, when you press the button. The last line calls `render()` immediately so the first visitor sees the total and a disabled minus button.

Press **One more** twice. You should see 1764. Subtract two portions and the bill returns to 588. Refresh and the count starts at one because this page has no storage.

## Give the kitchen a limit

> Change only index.html. The kitchen can serve nine portions. Disable the plus button at nine and the minus button at one. Enforce both limits in the click handlers too. Suggest three manual checks before you edit the file.

<details>
<summary>Compare your solution</summary>

Inside `render()` set `document.querySelector('#more').disabled = count >= 9;`. Use `count = Math.min(9, count + 1);` in the plus handler, then call `render()`. At nine, the bill is ¥5,292. Go back to eight and check that the plus button comes back to life. Keep subtracting until you reach one.

</details>

## Find the same ideas in the restaurant

Look for `dish-002` in [the menu](../../demo/menu.json). It has one price and two names. In [the storefront](../../public/app.js) find `addToCart`, `renderCart` and `drinkOptions`. Try two blueberry lavender sodas with different sweetness levels. Would counting by dish ID alone keep those choices separate?

One last thought. The manager changes the price to ¥598. A tab from yesterday still says ¥588. How can every guest get today’s price?

[Lesson 02 →](02-api.md)
