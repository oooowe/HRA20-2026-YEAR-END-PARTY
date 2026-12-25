const test = require('node:test');
const assert = require('node:assert');
const { buildTimeline, stateAt } = require('./engine.js');

const song = { lines: ['줄0', '줄1', '줄2'] };
const timing = {
  audioDuration: 30,
  lines: [{ start: 0, end: 3 }, { start: 5, end: 8 }, { start: 20, end: 24 }],
};
const tl = buildTimeline(song, timing); // audioStart=9, total=41
const A = 9;

test('타임라인 기본값', () => {
  assert.strictEqual(tl.audioStart, 9);
  assert.strictEqual(tl.total, 41);
});

test('intro', () => {
  assert.strictEqual(stateAt(tl, 0).phase, 'intro');
  assert.strictEqual(stateAt(tl, 3.9).phase, 'intro');
});

test('countdown 5→1 후 lyrics', () => {
  const s = stateAt(tl, 4.0);
  assert.strictEqual(s.phase, 'countdown');
  assert.strictEqual(s.countdown, 5);
  assert.strictEqual(stateAt(tl, 8.5).countdown, 1);
  assert.strictEqual(stateAt(tl, 9.0).phase, 'lyrics');
});

test('첫 가사가 음원 0초 → 간주 아님', () => {
  const s = stateAt(tl, 9.5);
  assert.strictEqual(s.phase, 'lyrics');
  assert.strictEqual(s.current, '줄0');
  assert.strictEqual(s.prev, null);
  assert.strictEqual(s.next, '줄1');
  assert.strictEqual(s.lineIndex, 0);
});

test('짧은 공백(2초)은 일반 전환', () => {
  const a = stateAt(tl, A + 4);
  assert.strictEqual(a.phase, 'lyrics');
  assert.strictEqual(a.current, '줄0');
  const b = stateAt(tl, A + 5.5);
  assert.strictEqual(b.current, '줄1');
  assert.strictEqual(b.prev, '줄0');
  assert.strictEqual(b.next, '줄2');
});

test('긴 공백(12초)은 간주, dots 카운트', () => {
  const s = stateAt(tl, A + 10);
  assert.strictEqual(s.phase, 'interlude');
  assert.strictEqual(s.dots, null);
  assert.strictEqual(stateAt(tl, A + 17.5).dots, 3);
  assert.strictEqual(stateAt(tl, A + 19.5).dots, 1);
});

test('간주 경계: 정확히 6초는 간주, 5.99초는 일반', () => {
  const mk = (nextStart) => buildTimeline({ lines: ['a', 'b'] }, {
    audioDuration: 40,
    lines: [{ start: 0, end: 10 }, { start: nextStart, end: nextStart + 3 }],
  });
  assert.strictEqual(stateAt(mk(16), A + 12).phase, 'interlude');
  assert.strictEqual(stateAt(mk(15.99), A + 12).phase, 'lyrics');
  assert.strictEqual(stateAt(mk(15.99), A + 12).current, 'a');
});

test('첫 줄이 늦게 시작: 6초 이상이면 간주, 미만이면 lyrics(current=null,next=줄0)', () => {
  const mk = (first) => buildTimeline({ lines: ['a', 'b'] }, {
    audioDuration: 40,
    lines: [{ start: first, end: first + 3 }, { start: first + 4, end: first + 7 }],
  });
  const long = stateAt(mk(10), A + 2);
  assert.strictEqual(long.phase, 'interlude');
  assert.strictEqual(long.next, 'a');
  assert.strictEqual(long.prev, null);
  assert.strictEqual(stateAt(mk(10), A + 7.5).dots, 3);
  const short = stateAt(mk(4), A + 1);
  assert.strictEqual(short.phase, 'lyrics');
  assert.strictEqual(short.current, null);
  assert.strictEqual(short.prev, null);
  assert.strictEqual(short.next, 'a');
  assert.strictEqual(short.lineIndex, null);
});

test('같은 문장 반복도 lineIndex로 구분', () => {
  const t2 = buildTimeline({ lines: ['후렴', '다른', '후렴'] }, timing);
  const s = stateAt(t2, A + 21);
  assert.strictEqual(s.lineIndex, 2);
  assert.strictEqual(s.current, '후렴');
  assert.strictEqual(s.prev, '다른');
  assert.strictEqual(stateAt(t2, A + 1).lineIndex, 0);
});

test('마지막 줄: next=null, 마지막 줄 이후 outro 전까지 lyrics 유지', () => {
  const s = stateAt(tl, A + 21);
  assert.strictEqual(s.next, null);
  const after = stateAt(tl, A + 27);
  assert.strictEqual(after.phase, 'lyrics');
  assert.strictEqual(after.current, '줄2');
});

test('outro 페이드, end, 음수 t', () => {
  const s = stateAt(tl, tl.total - 1);
  assert.strictEqual(s.phase, 'outro');
  assert.ok(s.fade > 0 && s.fade < 1);
  assert.strictEqual(stateAt(tl, tl.total + 5).phase, 'end');
  assert.strictEqual(stateAt(tl, -1).phase, 'intro');
  assert.strictEqual(stateAt(tl, 20).fade, 1);
});

test('float epsilon: end 2.04 → next start 8.04 is an interlude', () => {
  const t = buildTimeline({ lines: ['a', 'b'] }, {
    audioDuration: 40,
    lines: [{ start: 0, end: 2.04 }, { start: 8.04, end: 11 }],
  });
  assert.strictEqual(stateAt(t, A + 5).phase, 'interlude');
});

test('타이밍 줄 수가 다르면 오류', () => {
  assert.throws(
    () => buildTimeline({ lines: ['a', 'b', 'c'] }, { audioDuration: 10, lines: [{ start: 0, end: 1 }] }),
    /타이밍 줄 수\(1\)가 가사 줄 수\(3\)와 다릅니다/
  );
});

// ---- pairAt (현재 줄 + 다음 줄 고정) ----
{
  const { buildTimeline: bt, pairAt } = require('./engine.js');
  const song = { lines: ['가나다라마', '바사아자차', '카타파하가', '나다라마바'] };
  const timing = { audioDuration: 60, lines: [{ start: 10, end: 12 }, { start: 13, end: 15 }, { start: 16, end: 18 }, { start: 30, end: 32 }] };
  const tl = bt(song, timing);
  const at = (a) => pairAt(tl, tl.audioStart + a);
  test('pairAt: 첫 줄 5초 전까지는 제목 카드(beforeFirst)', () => {
    assert.strictEqual(at(4).beforeFirst, true);
    assert.strictEqual(at(4).current, null);
    assert.strictEqual(at(4).firstShow, 5);
  });
  test('pairAt: 처음부터 두 줄(현재+다음)이 함께 보인다', () => {
    const v = at(5.5);
    assert.strictEqual(v.current.index, 0);
    assert.strictEqual(v.next.index, 1);
    assert.strictEqual(v.current.progress, 0);
  });
  test('pairAt: 첫 줄 앞 마지막 3초 점 카운트다운', () => {
    assert.strictEqual(at(7.5).current.dots, 3);
    assert.strictEqual(at(9.5).current.dots, 1);
  });
  test('pairAt: 부르는 동안 progress 0→1, 다 부르면 다음 줄이 현재 줄이 된다', () => {
    const p1 = at(10.5).current.progress, p2 = at(11.5).current.progress;
    assert.ok(p1 > 0 && p2 > p1 && p2 <= 1);
    const v = at(13);
    assert.strictEqual(v.current.index, 1);
    assert.strictEqual(v.next.index, 2);
  });
  test('pairAt: 짧은 가사를 길게 불러도 다음 줄이 시작되기 직전까지 그대로 남는다', () => {
    assert.strictEqual(at(12.7).current.index, 0);
    assert.strictEqual(at(12.9).current.index, 1);
  });
  test('실제 곡: 모든 줄이 다음 줄 시작 0.3초 전까지 보이고, 시작할 때는 바뀌어 있다', () => {
    const songs = require('./songs.js');
    for (const id of Object.keys(songs)) {
      const real = bt(songs[id], require('./timings/' + id + '.json'));
      real.lines.forEach((l, i) => {
        const next = real.lines[i + 1];
        if (!next) return;
        assert.ok(next.start > l.start, `${id} ${i + 1}번 줄 순서`);
        if (next.start - l.end < 6) assert.strictEqual(pairAt(real, real.audioStart + next.start - 0.3).current.index, i, `${id} ${i + 1}번 줄이 일찍 넘어감`);
        assert.strictEqual(pairAt(real, real.audioStart + next.start).current.index, i + 1, `${id} ${i + 2}번 줄이 늦게 나옴`);
      });
    }
  });
  test('pairAt: 긴 공백 동안에도 다음에 부를 줄과 그다음 줄을 고정 표시, 끝 3초 점', () => {
    const v = at(20);
    assert.strictEqual(v.current.index, 3);
    assert.strictEqual(v.current.dots, null);
    assert.strictEqual(v.next, null);
    assert.strictEqual(at(28.5).current.dots, 2);
  });
  test('pairAt: 곡이 끝나면 비움', () => {
    assert.strictEqual(at(61).current, null);
    assert.strictEqual(at(40).current, null);
  });
}

// ---- 글자 단위 색 채우기 ----
{
  const { buildTimeline: bt, pairAt } = require('./engine.js');
  const tl = bt({ lines: ['가나 다', '라'] }, { audioDuration: 20, lines: [{ start: 1, end: 6, syl: [[0, 1], [1, 1.5], [3, 5]] }, { start: 8, end: 9 }] });
  const fill = (a) => pairAt(tl, tl.audioStart + a).current.fill;
  test('fill: 글자 시각에 맞춰 차고, 쉬는 동안에는 멈춘다', () => {
    assert.strictEqual(fill(0.5), 0);
    assert.strictEqual(fill(1.25), 0.5);
    assert.strictEqual(fill(1.5), 1);
    assert.strictEqual(fill(4), 3);
    assert.strictEqual(fill(4.9), 3);
    assert.strictEqual(fill(5.5), 3.5555555555555554);
    assert.strictEqual(fill(7), 4);
  });
  test('fill: 글자 시각이 없는 줄은 채우지 않는다', () => {
    assert.strictEqual(fill(8.5), null);
  });
  test('실제 곡: 글자 시각은 순서대로이고 줄 안에 들어 있다', () => {
    const songs = require('./songs.js');
    for (const id of Object.keys(songs)) require('./timings/' + id + '.json').lines.forEach((l, i) => {
      if (!l.syl) return;
      assert.strictEqual(l.syl[0][1], l.start);
      l.syl.forEach(([c, s], k) => {
        assert.match(songs[id].lines[i][c], /[가-힣A-Za-z0-9']/);
        assert.ok(s < (l.syl[k + 1] || [0, l.end])[1], `${id} ${i + 1}번 줄`);
      });
    });
  });
}
