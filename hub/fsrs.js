/* Zero-Dependency FSRS-5 Spaced-Repetition Scheduler (Official 19 Default Weights) */
(function (global) {
  "use strict";

  const STATE = {
    NEW: 0,
    LEARNING: 1,
    REVIEW: 2,
    RELEARNING: 3,
  };

  const RATINGS = {
    AGAIN: 1,
    HARD: 2,
    GOOD: 3,
    EASY: 4,
  };

  // FSRS-5 official default parameters (19 weights)
  const DEFAULT_WEIGHTS = [
    0.40255, 1.18385, 3.173, 15.69105,
    7.1949, 0.5345, 1.4604, 0.0046,
    1.54575, 0.1192, 1.01925,
    1.9395, 0.11, 0.29605, 2.2698,
    0.2315, 2.9898,
    0.51655, 0.6621,
  ];

  const DECAY = -0.5;
  const FACTOR = Math.pow(0.9, 1 / DECAY) - 1; // 19 / 81 for FSRS-5
  const DAY_MS = 86400000;
  const MIN_MS = 60000;
  const MAX_INTERVAL_DAYS = 36500;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function sanitizeRetention(ret) {
    const n = Number(ret);
    if (!Number.isFinite(n)) return 0.9;
    return clamp(n, 0.75, 0.97);
  }

  function initStability(rating, w) {
    return Math.max(0.1, w[clamp(rating, 1, 4) - 1]);
  }

  function initDifficulty(rating, w) {
    return clamp(w[4] - Math.exp(w[5] * (rating - 1)) + 1, 1, 10);
  }

  function retrievability(elapsedDays, stability) {
    const t = Math.max(0, Number.isFinite(elapsedDays) ? elapsedDays : 0);
    const s = Math.max(0.1, Number.isFinite(stability) ? stability : 0.1);
    return Math.pow(1 + (FACTOR * t) / s, DECAY);
  }

  function nextDifficulty(d, rating, w) {
    const d0Four = initDifficulty(4, w);
    const delta = -w[6] * (rating - 3);
    const damped = d + (delta * (10 - d)) / 9;
    const meanRev = w[7] * d0Four + (1 - w[7]) * damped;
    return clamp(meanRev, 1, 10);
  }

  function nextRecallStability(d, s, r, rating, w) {
    const hardPenalty = rating === RATINGS.HARD ? w[15] : 1;
    const easyBonus = rating === RATINGS.EASY ? w[16] : 1;
    const factor =
      Math.exp(w[8]) *
      (11 - d) *
      Math.pow(s, -w[9]) *
      (Math.exp((1 - r) * w[10]) - 1) *
      hardPenalty *
      easyBonus +
      1;
    return clamp(s * factor, 0.1, MAX_INTERVAL_DAYS);
  }

  function nextForgetStability(d, s, r, w) {
    const fs =
      w[11] *
      Math.pow(d, -w[12]) *
      (Math.pow(s + 1, w[13]) - 1) *
      Math.exp((1 - r) * w[14]);
    return clamp(Math.min(s, fs), 0.1, MAX_INTERVAL_DAYS);
  }

  function nextIntervalDays(stability, retention) {
    const ret = sanitizeRetention(retention);
    const raw = (stability / FACTOR) * (Math.pow(ret, 1 / DECAY) - 1);
    return clamp(Math.round(raw), 1, MAX_INTERVAL_DAYS);
  }

  function createCard(nowMs) {
    const ts = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    return {
      state: STATE.NEW,
      step: 0,
      due: ts,
      s: 0,
      d: 0,
      reps: 0,
      lapses: 0,
      lastReview: 0,
      intervalDays: 0,
    };
  }

  function normalizeCard(raw, nowMs) {
    if (!raw || typeof raw !== "object") return createCard(nowMs);
    const st = Number.isInteger(raw.state) && raw.state >= 0 && raw.state <= 3 ? raw.state : STATE.NEW;
    const ts = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    return {
      state: st,
      step: Number.isInteger(raw.step) && raw.step >= 0 ? raw.step : 0,
      due: Number.isFinite(Number(raw.due)) ? Number(raw.due) : ts,
      s: Number.isFinite(Number(raw.s)) && raw.s >= 0 ? Number(raw.s) : 0,
      d: Number.isFinite(Number(raw.d)) && raw.d >= 0 ? Number(raw.d) : 0,
      reps: Number.isInteger(raw.reps) && raw.reps >= 0 ? raw.reps : 0,
      lapses: Number.isInteger(raw.lapses) && raw.lapses >= 0 ? raw.lapses : 0,
      lastReview: Number.isFinite(Number(raw.lastReview)) && raw.lastReview >= 0 ? Number(raw.lastReview) : 0,
      intervalDays: Number.isFinite(Number(raw.intervalDays)) && raw.intervalDays >= 0 ? Number(raw.intervalDays) : 0,
    };
  }

  function scheduleOne(cardInput, ratingInput, nowMs, retentionInput, weights) {
    const w = Array.isArray(weights) && weights.length >= 19 ? weights : DEFAULT_WEIGHTS;
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const rating = clamp(parseInt(ratingInput, 10) || RATINGS.GOOD, 1, 4);
    const retention = sanitizeRetention(retentionInput);
    const prev = normalizeCard(cardInput, now);
    const next = Object.assign({}, prev);
    next.reps += 1;
    next.lastReview = now;

    if (prev.state === STATE.NEW) {
      const s0 = initStability(rating, w);
      const d0 = initDifficulty(rating, w);
      next.s = s0;
      next.d = d0;
      if (rating === RATINGS.AGAIN) {
        next.state = STATE.LEARNING;
        next.step = 0;
        next.intervalDays = 0;
        next.due = now + 1 * MIN_MS;
      } else if (rating === RATINGS.HARD) {
        next.state = STATE.LEARNING;
        next.step = 0;
        next.intervalDays = 0;
        next.due = now + 6 * MIN_MS;
      } else if (rating === RATINGS.GOOD) {
        next.state = STATE.LEARNING;
        next.step = 1;
        next.intervalDays = 0;
        next.due = now + 10 * MIN_MS;
      } else {
        const ivl = Math.max(1, nextIntervalDays(s0, retention));
        next.state = STATE.REVIEW;
        next.step = 0;
        next.intervalDays = ivl;
        next.due = now + ivl * DAY_MS;
      }
      return next;
    }

    if (prev.state === STATE.LEARNING || prev.state === STATE.RELEARNING) {
      const elapsed = prev.lastReview > 0 ? Math.max(0, (now - prev.lastReview) / DAY_MS) : 0;
      const curS = Math.max(0.1, prev.s || initStability(rating, w));
      const curD = prev.d > 0 ? prev.d : initDifficulty(rating, w);
      const r = retrievability(elapsed, curS);

      if (rating === RATINGS.AGAIN) {
        next.state = prev.state;
        next.step = 0;
        next.s = nextForgetStability(curD, curS, r, w);
        next.d = nextDifficulty(curD, rating, w);
        next.intervalDays = 0;
        next.due = now + 1 * MIN_MS;
      } else if (rating === RATINGS.HARD) {
        const mins = prev.step === 0 ? 6 : 10;
        next.state = prev.state;
        next.step = prev.step;
        next.s = nextRecallStability(curD, curS, r, rating, w);
        next.d = nextDifficulty(curD, rating, w);
        next.intervalDays = 0;
        next.due = now + mins * MIN_MS;
      } else if (rating === RATINGS.GOOD && prev.step === 0) {
        next.state = prev.state;
        next.step = 1;
        next.s = curS;
        next.d = nextDifficulty(curD, rating, w);
        next.intervalDays = 0;
        next.due = now + 10 * MIN_MS;
      } else {
        const updatedS = nextRecallStability(curD, curS, r, rating, w);
        let ivl = Math.max(1, nextIntervalDays(updatedS, retention));
        if (rating === RATINGS.EASY) {
          const goodS = nextRecallStability(curD, curS, r, RATINGS.GOOD, w);
          const goodIvl = prev.step === 0 ? 1 : Math.max(1, nextIntervalDays(goodS, retention));
          ivl = Math.max(ivl, goodIvl + 1);
        }
        next.state = STATE.REVIEW;
        next.step = 0;
        next.s = updatedS;
        next.d = nextDifficulty(curD, rating, w);
        next.intervalDays = ivl;
        next.due = now + ivl * DAY_MS;
      }
      return next;
    }

    // STATE.REVIEW
    const elapsed = prev.lastReview > 0 ? Math.max(0, (now - prev.lastReview) / DAY_MS) : Math.max(1, prev.intervalDays);
    const curS = Math.max(0.1, prev.s || Math.max(1, prev.intervalDays));
    const curD = prev.d > 0 ? prev.d : initDifficulty(3, w);
    const r = retrievability(elapsed, curS);
    next.d = nextDifficulty(curD, rating, w);

    if (rating === RATINGS.AGAIN) {
      next.state = STATE.RELEARNING;
      next.step = 0;
      next.lapses += 1;
      next.s = nextForgetStability(curD, curS, r, w);
      next.intervalDays = 0;
      next.due = now + 10 * MIN_MS;
      return next;
    }

    const hardS = nextRecallStability(curD, curS, r, RATINGS.HARD, w);
    const goodS = nextRecallStability(curD, curS, r, RATINGS.GOOD, w);
    const easyS = nextRecallStability(curD, curS, r, RATINGS.EASY, w);

    let hardIvl = Math.max(1, nextIntervalDays(hardS, retention));
    let goodIvl = Math.max(hardIvl, nextIntervalDays(goodS, retention));
    if (elapsed >= 1) goodIvl = Math.max(goodIvl, Math.min(MAX_INTERVAL_DAYS, prev.intervalDays + 1));
    if (hardIvl === goodIvl && goodIvl > 1) hardIvl = Math.max(1, goodIvl - 1);
    let easyIvl = Math.max(goodIvl + 1, nextIntervalDays(easyS, retention));

    let chosenS = goodS;
    let chosenIvl = goodIvl;
    if (rating === RATINGS.HARD) {
      chosenS = hardS;
      chosenIvl = hardIvl;
    } else if (rating === RATINGS.EASY) {
      chosenS = easyS;
      chosenIvl = easyIvl;
    }

    next.state = STATE.REVIEW;
    next.step = 0;
    next.s = chosenS;
    next.intervalDays = clamp(chosenIvl, 1, MAX_INTERVAL_DAYS);
    next.due = now + next.intervalDays * DAY_MS;
    return next;
  }

  function formatInterval(msDelta) {
    const diff = Math.max(0, Number.isFinite(Number(msDelta)) ? Number(msDelta) : 0);
    const mins = Math.round(diff / MIN_MS);
    if (mins < 1) return "<1m";
    if (mins < 60) return `${mins}m`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.round(diff / DAY_MS);
    if (days < 30) return `${days}d`;
    if (days < 365) return `${(days / 30).toFixed(1).replace(/\.0$/, "")}mo`;
    return `${(days / 365).toFixed(1).replace(/\.0$/, "")}y`;
  }

  function previewIntervals(cardInput, nowMs, retention, weights) {
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const out = {};
    for (const r of [RATINGS.AGAIN, RATINGS.HARD, RATINGS.GOOD, RATINGS.EASY]) {
      const next = scheduleOne(cardInput, r, now, retention, weights);
      out[r] = formatInterval(next.due - now);
    }
    return out;
  }

  global.PT_FSRS = {
    STATE,
    RATINGS,
    DEFAULT_WEIGHTS,
    createCard,
    normalizeCard,
    reviewCard: scheduleOne,
    previewIntervals,
    formatInterval,
    retrievability,
  };
})(typeof window !== "undefined" ? window : globalThis);
