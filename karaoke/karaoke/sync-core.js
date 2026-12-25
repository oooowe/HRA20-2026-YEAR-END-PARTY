(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyncCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULT_LEN = 3;
  const r2 = (n) => Math.round(n * 100) / 100;

  // total: 전체 줄 수. 기록은 순서대로만 쌓인다.
  function create(total) {
    const lines = []; // { start, end, endSet }
    const history = []; // 'start' | 'end'

    return {
      count: () => lines.length,
      total: () => total,
      isComplete: () => lines.length >= total,
      state: () => ({ lines: lines.map((l) => ({ start: l.start, end: l.end })) }),
      recordStart(t) {
        if (lines.length >= total) return false;
        const prev = lines[lines.length - 1];
        history.push({ op: 'start', prevEnd: prev ? prev.end : null, prevEndSet: prev ? prev.endSet : false });
        if (prev && (!prev.endSet || prev.end > t)) prev.end = t;
        lines.push({ start: t, end: t + DEFAULT_LEN, endSet: false });
        return true;
      },
      recordEnd(t) {
        const last = lines[lines.length - 1];
        if (!last) return false;
        history.push({ op: 'end', end: last.end, endSet: last.endSet });
        last.end = t;
        last.endSet = true;
        return true;
      },
      undo() {
        const op = history.pop();
        if (!op) return false;
        if (op.op === 'end') {
          const last = lines[lines.length - 1];
          last.end = op.end;
          last.endSet = op.endSet;
        } else {
          lines.pop();
          const prev = lines[lines.length - 1];
          // 다음 줄 때문에 바뀌었던 앞 줄의 끝을 그대로 복원
          if (prev) { prev.end = op.prevEnd; prev.endSet = op.prevEndSet; }
        }
        return true;
      },
      toJSON(audioDuration) {
        return {
          audioDuration: r2(audioDuration || 0),
          lines: lines.map((l) => ({ start: r2(l.start), end: r2(l.end) })),
        };
      },
    };
  }

  return { create, DEFAULT_LEN };
});
