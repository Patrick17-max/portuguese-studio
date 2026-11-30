/* Minimal zero-dependency QR Code (ISO/IEC 18004, Byte mode, ECC Level L, Versions 1–6) SVG renderer. */
(function (global) {
  "use strict";

  // GF(256) with primitive polynomial 0x11D
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const rem = new Array(ecCount).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem.shift();
      rem.push(0);
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  // Version table for ECC-L (1 block for V1-2, 1 block for V3-4, 1 block for V5, 2 blocks for V6)
  // [version, size, totalDataCW, ecPerBlock, blocks, alignCoords]
  const VERSIONS = [
    [1, 21, 19, 7, 1, []],
    [2, 25, 34, 10, 1, [6, 18]],
    [3, 29, 55, 15, 1, [6, 22]],
    [4, 33, 80, 20, 1, [6, 26]],
    [5, 37, 108, 26, 1, [6, 30]],
    [6, 41, 136, 18, 2, [6, 34]],
  ];

  // Format bits for ECC-L (01) + mask 0..7 (pre-computed with BCH + XOR 0x5412)
  const FORMAT_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];

  function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }

  function makeQRMatrix(text) {
    const bytes = utf8Bytes(text);
    const vSpec = VERSIONS.find((v) => bytes.length + 2 <= v[2]);
    if (!vSpec) return null;
    const [, size, totalDataCW, ecPerBlock, blocks, align] = vSpec;

    // Build bit stream: mode 0100 (byte), length (8 bits for V1-6), data bytes, terminator
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    const maxBits = totalDataCW * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const cw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      cw.push(b);
    }
    let padIdx = 0;
    while (cw.length < totalDataCW) {
      cw.push(padIdx % 2 === 0 ? 0xec : 0x11);
      padIdx++;
    }

    // Split into blocks & interleave
    const dataPerBlock = totalDataCW / blocks;
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < blocks; b++) {
      const slice = cw.slice(b * dataPerBlock, (b + 1) * dataPerBlock);
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, ecPerBlock));
    }
    const finalCW = [];
    for (let i = 0; i < dataPerBlock; i++) {
      for (let b = 0; b < blocks; b++) finalCW.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < blocks; b++) finalCW.push(ecBlocks[b][i]);
    }

    // Initialize matrix (-1 = unassigned, 0 = light, 1 = dark)
    const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    function setMod(r, c, val, fn) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        mat[r][c] = val ? 1 : 0;
        if (fn) isFunc[r][c] = 1;
      }
    }

    function drawFinder(tr, tc) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = tr + dr, c = tc + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inside && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, dark, true);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, i % 2 === 0, true);
      setMod(i, 6, i % 2 === 0, true);
    }

    // Alignment patterns
    for (const r of align) {
      for (const c of align) {
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setMod(r + dr, c + dc, dark, true);
          }
        }
      }
    }

    // Reserve format info & dark module
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = size - 8; i < size; i++) {
      isFunc[8][i] = 1;
      isFunc[i][8] = 1;
    }
    setMod(size - 8, 8, 1, true);

    // Place data bits (mask 0: (r + c) % 2 === 0)
    const maskId = 0;
    let bitIdx = 0;
    const totalBits = finalCW.length * 8;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let i = 0; i < size; i++) {
        const r = upward ? size - 1 - i : i;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (isFunc[r][c]) continue;
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (finalCW[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          if ((r + c) % 2 === 0) bit ^= 1;
          mat[r][c] = bit;
        }
      }
      upward = !upward;
    }

    // Write format info
    const fmt = FORMAT_L[maskId];
    const fmtBit = (i) => (fmt >> i) & 1;
    for (let i = 0; i <= 5; i++) setMod(8, i, fmtBit(14 - i), true);
    setMod(8, 7, fmtBit(8), true);
    setMod(8, 8, fmtBit(7), true);
    setMod(7, 8, fmtBit(6), true);
    for (let i = 9; i < 15; i++) setMod(14 - i, 8, fmtBit(14 - i), true);
    for (let i = 0; i < 8; i++) setMod(8, size - 1 - i, fmtBit(i), true);
    for (let i = 0; i < 7; i++) setMod(size - 1 - i, 8, fmtBit(14 - i), true);

    return mat;
  }

  function renderQRSVG(text, px) {
    const mat = makeQRMatrix(text);
    if (!mat) return "";
    const n = mat.length;
    const quiet = 4;
    const total = n + quiet * 2;
    const sizePx = px || 200;
    let rects = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c] === 1) {
          rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#192330"/>`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="QR code for ${text.replace(/"/g, "")}"><rect width="${total}" height="${total}" fill="#FFFFFF"/>${rects}</svg>`;
  }

  global.PT_QR = { makeQRMatrix, renderQRSVG };
})(typeof window !== "undefined" ? window : globalThis);
