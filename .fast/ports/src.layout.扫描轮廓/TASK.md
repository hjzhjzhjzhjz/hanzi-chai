# Port `src.layout.扫描轮廓` to Rust

You're in a Rust crate (napi-rs) fast-anything generated for this: `/home/user/hanzi-chai-beta/.fast/ports/src.layout.扫描轮廓`.
Write `扫描轮廓` in `src/lib.rs` so it behaves **exactly** like the JavaScript below, and runs fast.
Only edit files in this folder. Don't touch the JavaScript project.

## The original (src/layout.ts:74)

```ts
function 扫描轮廓(笔画列表: 矢量图形数据, axis: 主轴) {
  const segments = 骨架线段(笔画列表);
  const other: 主轴 = axis === 0 ? 1 : 0;
  let lo = Infinity,
    hi = -Infinity,
    mainLo = Infinity,
    mainHi = -Infinity;
  for (const segment of segments)
    for (const point of segment) {
      lo = Math.min(lo, point[other]);
      hi = Math.max(hi, point[other]);
      mainLo = Math.min(mainLo, point[axis]);
      mainHi = Math.max(mainHi, point[axis]);
    }
  if (!Number.isFinite(hi - lo) || hi === lo)
    return { complexity: 1, flatness: 0 };
  const step = (hi - lo) / 扫描数;
  const hits: number[][] = Array.from({ length: 扫描数 }, () => []);
  for (const [a, b] of segments) {
    const low = Math.min(a[other], b[other]),
      high = Math.max(a[other], b[other]);
    if (low === high) continue;
    const begin = Math.max(0, Math.ceil((low - lo) / step - 0.5));
    const end = Math.min(扫描数, Math.ceil((high - lo) / step - 0.5));
    for (let i = begin; i < end; i++) {
      const t = (lo + (i + 0.5) * step - a[other]) / (b[other] - a[other]);
      hits[i]!.push(a[axis] + t * (b[axis] - a[axis]));
    }
  }
  const tolerance = Math.max(mainHi - mainLo, Number.EPSILON) * 1e-7;
  let squares = 0,
    flatness = 0;
  for (const row of hits) {
    row.sort((a, b) => a - b);
    let count = 0,
      previous = -Infinity;
    for (const value of row)
      if (value - previous > tolerance) {
        count++;
        previous = value;
      }
    squares += count * count;
    // 外接边界 1% 范围内的轮廓覆盖率。连续边框不是内部笔画层次，
    // 不应仅因两侧都有框线就比开放轮廓占更多空间。
    if (row.length && mainHi > mainLo) {
      const edge = (mainHi - mainLo) * 0.01;
      if (row[0]! - mainLo <= edge) flatness++;
      if (mainHi - row.at(-1)! <= edge) flatness++;
    }
  }
  return {
    complexity: Math.max(1, Math.sqrt(squares / 扫描数)),
    flatness: flatness / 扫描数,
  };
}
```

## Real calls

fast-anything recorded 400 real calls (out of 244,665 while the app ran). A few:

```
扫描轮廓([{ feature: "平撇", start: [75, 7], curveList: [{ command: "z", parameterList: [-11, 4, -25, 7, -50, 8] }]…  ->  { complexity: 1.7001838135919305, flatness: 0.203125 }
扫描轮廓([{ feature: "横", start: [30, 26], curveList: [{ command: "h", parameterList: [40] }] }, { feature: "竖钩",…  ->  { complexity: 1.1110243021644486, flatness: 0 }
扫描轮廓([{ feature: "点", start: [14, 3], curveList: [{ command: "c", parameterList: [7, 5, 10, 10, 14, 20] }] },…  ->  { complexity: 2.331844763272204, flatness: 0 }
扫描轮廓([{ feature: "竖", start: [38, 14], curveList: [{ command: "v", parameterList: [62] }] }, { feature: "竖钩",…  ->  { complexity: 1.7633419974582356, flatness: 1.703125 }
扫描轮廓([{ feature: "横", start: [12, 21], curveList: [{ command: "h", parameterList: [76] }] }, { feature: "横", …  ->  { complexity: 2.7894892005526746, flatness: 0 }
扫描轮廓([{ feature: "撇", start: [60, 5], curveList: [{ command: "c", parameterList: [-5, 16, -19, 37, -35, 46] }…  ->  { complexity: 1.375, flatness: 0.015625 }
扫描轮廓([{ feature: "平撇", start: [88, 2], curveList: [{ command: "z", parameterList: [-25, 2, -47, 3, -76, 3] }]…  ->  { complexity: 2.839454172900137, flatness: 0.40625 }
扫描轮廓([{ feature: "撇", start: [45, 6], curveList: [{ command: "c", parameterList: [-2, 4, -4, 7, -6, 10] }] },…  ->  { complexity: 2.011684617428885, flatness: 0 }
```

100 more recorded calls are held out: verify checks them too and reports a mismatch there without the values.

## Rules

- Same result for every input, edge cases included: empty input, zero, negatives, NaN and infinity, non-ASCII text, very long input. verify tests these too.
- JavaScript strings are UTF-16: `.length`, indexing and `charCodeAt` count UTF-16 code units. Use `s.encode_utf16()` for anything index- or length-based (bytes are fine after checking `is_ascii()`).
- JavaScript numbers are f64. Integer math is exact only up to 2^53; use `f64` unless the values are clearly small integers.
- Numbers must match within 1e-9 of their size (or of the largest value in the same array), and zeros keep their sign: -0 is not 0. Keep the same order of float operations.
- `.sum()` of an empty float iterator is -0.0 in Rust: start float sums with `fold(0.0, |a, x| a + x)`.
- Where JavaScript throws, return `Err(Error::from_reason(...))`.
- Each call crosses from JavaScript into Rust: keep conversions cheap, don't clone big inputs.
- Make it fast: no needless allocation, borrow, `with_capacity`, fast paths for common cases.
- Keep `#[napi(js_name = "扫描轮廓", catch_unwind)]` as it is.
- Note: no TypeScript types, types are inferred from recorded calls.

## Check

Run `cargo check` here. Then fast-anything builds the crate in release mode and replays all 500 recorded calls against it
(`fast-anything verify src.layout.扫描轮廓`).
