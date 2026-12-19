// 評価値グラフ（先手から見た評価値を勝率に換算して描く）
import { MATE_SCORE } from './engine.js';

// 評価値を期待勝率に変換する係数（設定で変更できる）
let sigmoid = 600;
export function setSigmoid(c) { sigmoid = c > 0 ? c : 600; }
export const winRate = cp => 1 / (1 + Math.exp(-cp / sigmoid));

export function formatScore(s) {
  if (s == null) return '—';
  if (Math.abs(s) >= MATE_SCORE - 1000) {
    const n = MATE_SCORE - Math.abs(s);
    return `${s > 0 ? '+' : '-'}詰${n ? ` ${n}手` : ''}`;
  }
  return (s > 0 ? '+' : '') + s;
}

// クリックした手の吹き出しを出しておく時間（ミリ秒）
const PICK_MS = 6000;

export class EvalGraph {
  /**
   * onPick(i): グラフで i 手目をクリックしたとき（局面を移すかは呼ぶ側が決める）
   * labelOf(i): 吹き出しに出す文字（例「42手目 ▲7六歩 +123」）
   */
  constructor(canvas, onPick, labelOf) {
    this.canvas = canvas;
    this.values = [];
    this.marks = [];
    this.cur = 0;
    this.pick = null; // クリックで示している手（null なら出さない）
    this.pickTimer = 0;
    this.onPick = onPick;
    this.labelOf = labelOf;
    canvas.addEventListener('click', e => {
      if (!this.values.length) return;
      const r = canvas.getBoundingClientRect();
      const n = Math.max(this.values.length - 1, 1);
      const i = Math.max(0, Math.min(this.values.length - 1, Math.round(((e.clientX - r.left) / r.width) * n)));
      this.pick = i;
      clearTimeout(this.pickTimer);
      this.pickTimer = setTimeout(() => { this.pick = null; this.draw(); }, PICK_MS);
      this.onPick?.(i);
      this.draw();
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  set(values, cur, marks = []) {
    this.values = values;
    this.cur = cur;
    this.marks = marks;
    // 新しい対局などで手数が減ったら、示していた手の印は消す
    if (this.pick != null && this.pick >= values.length) this.pick = null;
    this.draw();
  }

  draw() {
    const c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    c.width = w * devicePixelRatio;
    c.height = h * devicePixelRatio;
    const g = c.getContext('2d');
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    const css = getComputedStyle(document.body);
    const colB = css.getPropertyValue('--black-color').trim() || '#e33';
    const colW = css.getPropertyValue('--white-color').trim() || '#39f';
    const grid = css.getPropertyValue('--text-dim').trim() || '#888';
    const accent = css.getPropertyValue('--accent').trim() || '#fc0';

    g.clearRect(0, 0, w, h);
    // 目盛り（評価値 0 / ±500 / ±1000 / ±2000）。縦軸は勝率換算なので、評価値ごとの高さに線を引く
    g.lineWidth = 1;
    g.font = '10px sans-serif';
    g.textBaseline = 'middle';
    const labels = [];
    for (const v of [0, 500, -500, 1000, -1000, 2000, -2000]) {
      const y = Math.round((1 - winRate(v)) * h) + 0.5;
      // 端に近すぎる線や、隣の目盛りと重なる文字は省く
      if (y < 6 || y > h - 6 || labels.some(l => Math.abs(l - y) < 11)) continue;
      labels.push(y);
      g.globalAlpha = v === 0 ? 0.45 : 0.25;
      g.strokeStyle = grid;
      g.setLineDash(v === 0 ? [] : [2, 3]);
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
      g.globalAlpha = 0.8;
      g.fillStyle = grid;
      g.fillText(v > 0 ? `+${v}` : `${v}`, 3, y - 6 < 0 ? y + 6 : y - 6);
    }
    g.setLineDash([]);
    g.globalAlpha = 1;

    const n = Math.max(this.values.length - 1, 1);
    const pts = [];
    let last = 0;
    this.values.forEach((v, i) => {
      if (v != null) last = v;
      pts.push([(i / n) * w, (1 - winRate(last)) * h]);
    });
    if (pts.length > 1) {
      const mid = h / 2;
      for (const [clipTop, col] of [[true, colB], [false, colW]]) {
        g.save();
        g.beginPath();
        if (clipTop) g.rect(0, 0, w, mid); else g.rect(0, mid, w, h - mid);
        g.clip();
        g.beginPath();
        g.moveTo(pts[0][0], mid);
        for (const [x, y] of pts) g.lineTo(x, y);
        g.lineTo(pts[pts.length - 1][0], mid);
        g.closePath();
        g.globalAlpha = 0.35;
        g.fillStyle = col;
        g.fill();
        g.restore();
      }
      g.globalAlpha = 1;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = accent;
      g.lineWidth = 2;
      g.stroke();
    }
    // 悪手マーク
    for (const { i, color } of this.marks) {
      if (!pts[i]) continue;
      g.fillStyle = color;
      g.beginPath();
      g.arc(pts[i][0], pts[i][1], 3.5, 0, Math.PI * 2);
      g.fill();
    }
    // 現在位置
    const x = (this.cur / n) * w;
    g.strokeStyle = accent;
    g.globalAlpha = 0.9;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, h);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
    if (this.pick != null && pts[this.pick]) this.drawPick(g, pts[this.pick], w, h, css, accent);
  }

  /** クリックした手の縦線・点・吹き出し（「42手目 ▲7六歩 +123」） */
  drawPick(g, [px, py], w, h, css, accent) {
    const fg = css.getPropertyValue('--text').trim() || '#fff';
    const bg = css.getPropertyValue('--bg').trim() || '#000';
    const lx = Math.round(px) + 0.5;
    g.strokeStyle = fg;
    g.globalAlpha = 0.6;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(lx, 0);
    g.lineTo(lx, h);
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = accent;
    g.strokeStyle = bg;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(px, py, 4, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    const text = this.labelOf?.(this.pick) || `${this.pick}手目`;
    g.font = `bold 12px ${css.fontFamily || 'sans-serif'}`;
    g.textBaseline = 'middle';
    const bw = Math.ceil(g.measureText(text).width) + 12, bh = 20;
    const bx = Math.max(2, Math.min(w - bw - 2, px - bw / 2));
    // 線の点を隠さないよう、点が下半分なら上端に、上半分なら下端に置く
    const by = py > h / 2 ? 3 : h - bh - 3;
    g.beginPath();
    g.roundRect(bx, by, bw, bh, 5);
    g.globalAlpha = 0.92;
    g.fillStyle = bg;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = accent;
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = fg;
    g.fillText(text, bx + 6, by + bh / 2 + 0.5);
  }
}
