/* Animated AnyFusionDepth architecture (paper Fig. 2, with the Fig. 3 zoom).
 *
 * The animation is a pure function of the clock t: every block of the diagram owns an opacity track, a draw
 * track (connectors), a glow track and optional flow particles; the camera (SVG viewBox) and the picture swaps
 * are tracks too.  Chapters only append events, so scrubbing, chapter jumps and pausing need no extra state.
 */
(() => {
  const svg = document.getElementById('arch-svg');
  const detail = document.getElementById('arch-detail');
  if (!svg || !detail) return;
  const $ = (s, r = document) => r.querySelector(s);
  const root = $('#arch');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';
  /* Safari / iOS do not apply CSS filter functions to SVG elements: use SVG filters (referenced by attribute) there */
  const webkit = /iP(hone|ad|od)/.test(navigator.userAgent) || /^((?!chrome|chromium|android).)*safari/i.test(navigator.userAgent);
  const BR_LEVELS = [0.14, 0.18, 0.22, 0.25, 0.3, 0.35, 0.4, 0.5, 0.55, 0.6, 0.7, 0.8, 0.9];
  const GLOW_STEPS = 5;
  if (webkit) {
    const region = 'filterUnits="userSpaceOnUse" x="-40" y="-40" width="600" height="440" color-interpolation-filters="sRGB"';
    const brs = BR_LEVELS.map((b, i) => `<filter id="afBr${i}" ${region}><feColorMatrix type="matrix" values="${b} 0 0 0 0  0 ${b} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0"/></filter>`).join('');
    const gls = Array.from({ length: GLOW_STEPS }, (_, i) => {
      const q = (i + 1) / GLOW_STEPS;
      return `<filter id="afGl${i + 1}" ${region}><feGaussianBlur in="SourceAlpha" stdDeviation="${(1.4 + 2.2 * q).toFixed(2)}" result="b"/><feFlood flood-color="#a9bce7" flood-opacity="${(0.55 + 0.4 * q).toFixed(2)}"/><feComposite in2="b" operator="in" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    }).join('');
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = brs + gls;
    document.getElementById('arch-svg').prepend(defs);
  }
  const narrow = matchMedia('(max-width: 700px)').matches;   // phones: the stage is square and the camera follows the explanation

  /* ---------- blocks ---------- */
  const MAIN = [], DET = [], byId = new Map();
  function collect(svgEl, list, offset) {
    svgEl.querySelectorAll('g[data-idx]').forEach(el => {
      const idx = +el.dataset.idx + offset;
      const b = { idx, el, stage: el.dataset.stage, ln: el.classList.contains('ln'), op: [], br: [], draw: [], glow: [], flow: [] };
      const bb = el.dataset.bbox.split(',').map(Number);
      b.x = (bb[0] + bb[2]) / 2; b.y = (bb[1] + bb[3]) / 2;
      if (b.ln) {
        b.path = el.querySelector('path');
        if (b.path) { b.path.setAttribute('pathLength', '1'); b.path.style.strokeDasharray = '1 1'; }
        b.heads = [...el.querySelectorAll('.ah')];
      }
      el.style.opacity = 0;
      byId.set(idx, b); list.push(b);
    });
  }
  collect(svg, MAIN, 0);
  collect(detail, DET, 1000);
  const overlay = { idx: 'ov', el: $('#archDetail'), op: [], br: [], draw: [], glow: [], flow: [], x: 0, y: 0 };
  const D = (...a) => a.flat().map(i => 1000 + i);          // ids in the Fig. 3 detail

  const stage = name => MAIN.filter(b => b.stage === name);
  const within = (name, x0, y0, x1, y1) => stage(name).filter(b => b.x >= x0 && b.x < x1 && b.y >= y0 && b.y < y1);
  const sel = x => typeof x === 'string' ? stage(x) : Array.isArray(x) ? x.flatMap(sel) : typeof x === 'number' ? [byId.get(x)].filter(Boolean) : [x];
  const order = (list, by) => [...list].sort((a, b) => by === 'y' ? a.y - b.y || a.x - b.x : a.x - b.x || a.y - b.y);

  /* ---------- event helpers ---------- */
  const ease = p => p * p * (3 - 2 * p);
  /* to >= 0.95 shows (and restores brightness), to ~ 0 hides, anything between dims: the block darkens but stays opaque,
     so nothing behind it shines through */
  function fade(x, t, d = 0.5, to = 1, stagger = 0, by = 'x') {
    const list = order(sel(x), by);
    list.forEach((b, i) => {
      const t0 = t + (list.length > 1 ? stagger * i / (list.length - 1) : 0);
      if (to > 0.01 && to < 0.95) b.br.push({ t: t0, d, to });
      else { b.op.push({ t: t0, d, to }); if (to > 0.01) b.br.push({ t: t0, d, to: 1 }); }
    });
  }
  function show(x, t, d = 0.5, stagger = 0, by = 'x') {
    const list = order(sel(x), by);
    list.forEach((b, i) => {
      const t0 = t + (list.length > 1 ? stagger * i / (list.length - 1) : 0);
      b.op.push({ t: t0, d: 0.12, to: 1 });
      b.br.push({ t: t0, d: 0.12, to: 1 });
      if (b.ln) b.draw.push({ t: t0, d: Math.max(d, 0.3), to: 1 });
    });
  }
  const dimTo = (x, t, d = 0.5, level = 0.14) => fade(x, t, d, level);
  const glow = (x, t, d = 0.9) => sel(x).forEach(b => b.glow.push({ t, d }));
  const flow = (x, t, d = 0.9, stagger = 0) => sel(x).filter(b => b.path).forEach((b, i) => b.flow.push({ t: t + stagger * i, d }));
  function track(events, time, initial) {
    let v = initial, prev = initial;
    for (const e of events) {
      if (time < e.t) break;
      const p = Math.min(1, (time - e.t) / e.d);
      v = prev + (e.to - prev) * ease(p);
      if (p >= 1) prev = e.to;
    }
    return v;
  }

  /* camera: the viewBox of the main figure */
  const VB0 = [54, 14, 768, 334];
  const camEv = [];
  const cam = (t, d, vb) => camEv.push({ t, d, to: vb });
  const CAM0 = narrow ? [54, 22, 330, 330] : VB0;               // phones start zoomed in on the left of the finished model
  function camAt(time) {
    let v = CAM0, prev = CAM0;
    for (const e of camEv) {
      if (time < e.t) break;
      const p = ease(Math.min(1, (time - e.t) / e.d));
      v = prev.map((a, i) => a + (e.to[i] - a) * p);
      if (p >= 1) prev = e.to;
    }
    return v;
  }

  /* picture swaps (iteration previews, sensor removal) */
  const swaps = [];
  const imageOf = (idx, key) => {
    const b = byId.get(idx);
    return b && [...b.el.querySelectorAll('image')].find(i => (i.getAttribute('data-swap') || '').match(key));
  };
  const swap = (idx, key, t, name) => { const el = imageOf(idx, key); if (el) swaps.push({ t, el, href: `assets/fog/${name}.png` }); };
  ['depth_it0', 'depth_it1', 'depth_it2', 'depth_it3', 'depth_it4', 'unc_it0', 'unc_it1', 'unc_it2', 'unc_it3', 'unc_it4',
   'final_depth', 'final_unc', 'nomulti_depth', 'nomulti_unc', 'nolidar_depth', 'nolidar_unc', 'mono_depth', 'mono_unc']
    .forEach(n => { const i = new Image(); i.src = `assets/fog/${n}.png`; });

  /* ---------- captions: HTML with symbols defined where they first appear ---------- */
  const i_ = x => `<i>${x}</i>`;
  const sb = (b, s) => `${i_(b)}<sub>${s}</sub>`;
  const ss = (b, sup, sub) => `${i_(b)}<span class="ss"><sup>${sup}</sup><sub>${sub}</sub></span>`;
  const caption = [], chips = [];
  const cap = (t, chapter, title, text, eq) => caption.push({ t, chapter, title, text, eq: eq || '' });
  const chip = (t0, t1, text, tone = '') => chips.push({ t0, t1, text, tone });

  /* ---------- groups of blocks by role ---------- */
  const LIDAR = [2, 11, 12, 23, 24, 102, 177, 178, 179, 180, 181, 182, 183];
  const WARP_FLOW = [50, 87, 89, 90, 91];
  const ENC_ARROWS = [26, 27, 28, 168, 33, 34, 35, 171];
  const KEEP = new Set(sel([138, 146, 147, 108, 185, 107, 5, 3, 99]));       // shared fusion outputs stay lit
  const region = (stages, y0, y1, x0 = 0, x1 = 900) =>
    MAIN.filter(b => stages.includes(b.stage) && b.y >= y0 && b.y < y1 && b.x >= x0 && b.x < x1 && !KEEP.has(b));

  /* ======================= timeline ======================= */
  const OFF = 4;                                  // the finished model is shown first (clock 0 to OFF)
  const chapters = [
    { id: 'overview', name: 'Overview', t: -OFF },
    { id: 'inputs', name: 'Inputs', t: 7 },
    { id: 'features', name: 'Features', t: 20 },
    { id: 'proposal', name: 'Proposal', t: 30 },
    { id: 'loop', name: 'Iterative fusion', t: 40 },
    { id: 'output', name: 'Output', t: 100 },
    { id: 'robust', name: 'Fewer sensors', t: 108 },
  ];
  const END = 134;

  /* --- 0 Overview --- */
  fade('skeleton', 0.3, 0.9, 1, 1.6);
  cap(-OFF, 0, 'The full model', 'This is AnyFusionDepth. The following steps explain it piece by piece; you can also jump to any chapter.');
  cap(0, 0, 'One model, any sensor suite',
    `AnyFusionDepth fuses any subset of calibrated cameras (gated, RGB, RCCB, NIR, thermal), with optional sparse LiDAR, into one dense depth map and a per-pixel uncertainty.`);
  cap(3.6, 0, 'Three parts',
    `Per-sensor features, an initial depth proposal, and a recurrent fusion that refines a disparity ${i_('d')} (inversely proportional to depth) together with its uncertainty ${i_('ℓ')} (a log standard deviation). Sensors that are not available are skipped.`);

  /* --- 1 Inputs --- */
  const tIn = 7;
  const inPanel = within('inputs', 0, 0, 130, 400);
  const inRef = within('inputs', 130, 0, 270, 97);
  const inLidar = within('inputs', 130, 97, 270, 162);
  const inStereo = within('inputs', 130, 162, 270, 208);
  const inMulti = within('inputs', 130, 208, 270, 345);
  show(inPanel, tIn, 0.4, 3.4, 'y');
  cap(tIn, 1, 'Inputs', `A set of imaging modalities ${i_('m')} ∈ ℳ: gated, RGB, RCCB, NIR, thermal. Each is observed as a single image or as a stereo pair, with a left image ${sb('I', 'l')} and a right image ${sb('I', 'r')}.`);
  glow(inPanel, tIn + 0.4, 1.6);
  show(inRef, tIn + 3.8, 0.6, 0.6);
  cap(tIn + 3.8, 1, 'Reference camera (required)', `Depth is predicted in the frame of one reference camera ${sb('m', 'ref')}. Every other view is projected into it.`);
  glow(inRef, tIn + 4.1, 1.5);
  show([...inStereo, ...inMulti], tIn + 6.8, 0.6, 1.2);
  cap(tIn + 6.8, 1, 'Everything else is optional', `A stereo pair of the reference modality and further modalities ${sb('m', '1')} … ${sb('m', 'N')} (dashed boxes) may or may not be present.`);
  glow([...inStereo, ...inMulti], tIn + 7.1, 1.6);
  show(inLidar, tIn + 10, 0.6, 0.8);
  cap(tIn + 10, 1, 'Sparse LiDAR (optional)', `LiDAR points are projected into the reference camera and form a sparse depth map ${sb('D', 'L')}: valid at the measured pixels, zero elsewhere.`);
  glow(inLidar, tIn + 10.3, 1.6);

  /* --- 2 Features --- */
  const tF = 20;
  show('features', tF, 0.6, 7);
  flow(ENC_ARROWS, tF + 0.6, 1.1, 0.04);
  cap(tF, 2, 'One shared encoder', `A lightweight modality adapter ${sb('A', 'm')} maps each modality to three channels. A single frozen ViT with a DPT decoder then encodes every view, so all modalities share one encoder.`,
    `${ss('F', 'm', 's')} = ${sb('f', 'DPT')}(${sb('f', 'ViT')}(${sb('A', 'm')}(${ss('I', 'm', 's')})))`);
  glow(stage('features').filter(b => [103, 104, 105, 167].includes(b.idx)), tF + 1, 1.3);
  cap(tF + 5, 2, 'Sensor features', `Each view yields a feature volume ${ss('F', 'm', 's')} (colored slabs, see the legend). The sparse depth ${sb('D', 'L')} has its own small encoder ${sb('f', 'L')} that produces features ${sb('F', 'L')}.`);
  fade('legend', tF + 3, 1.2);
  glow([178, 180], tF + 5.2, 1.4);
  cap(tF + 8, 2, 'Features stay per view', 'Nothing is fused yet, and nothing assumes a fixed number of views.');

  /* --- 3 Proposal --- */
  const tP = 30;
  show('proposal', tP, 0.7, 2);
  flow([169, 170, 98], tP + 0.5, 1.0, 0.1);
  cap(tP, 3, 'Hybrid disparity proposal',
    `A monocular branch and, when a reference stereo pair exists, a stereo branch each predict a disparity with an uncertainty, (${sb('d', 'M')}, ${sb('ℓ', 'M')}) and (${sb('d', 'S')}, ${sb('ℓ', 'S')}). LiDAR features ${sb('F', 'L')} condition the monocular branch. The two are blended with weights ${sb('w', 'i')} that are high where a branch is confident (small ${sb('ℓ', 'i')}); ${sb('Δ', 'i')} is a learned correction that adapts them to local context.`,
    `${sb('w', 'i')} = exp(−2${sb('ℓ', 'i')} + ${sb('Δ', 'i')})`);
  glow([96, 97], tP + 0.8, 1.5);
  show('state', tP + 5, 0.8, 0.8);
  fade([84, 63, 163], tP + 5, 0.8);
  cap(tP + 5, 3, 'Initial state', `The blend is the first state of the recurrent fusion: a disparity ${sb('d', '0')} and its uncertainty ${sb('ℓ', '0')}. Here it is shown for a fog-chamber frame.`,
    `(${sb('d', '0')}, ${sb('ℓ', '0')})`);
  glow([84, 63, 163], tP + 5.4, 1.4);

  /* --- 4 Iterative fusion --- */
  const L0 = 40;
  const loopStages = new Set(['skeleton', 'state', 'warp', 'csff', 'corr', 'weight', 'update']);
  MAIN.filter(b => !loopStages.has(b.stage) && b.op.length).forEach(b => dimTo(b, L0 - 0.2, 0.7, 0.32));
  show([3, 99, 69, 70], L0 - 0.8, 0.6);
  const subs = [
    { s: ['state'], t: 40, d: 5, name: 'Current depth',
      text: `At iteration ${i_('t')}, the current disparity ${sb('d', 't')} is converted to depth ${sb('D', 't')}, using the focal length ${i_('f')} and the baseline ${sb('b', 'eff')}. Everything below is recomputed from it, at every iteration.`,
      eq: `${sb('D', 't')} = ${i_('f')} ${sb('b', 'eff')} / ${sb('d', 't')}` },
    { s: ['warp'], t: 45, d: 5, name: 'Depth-based warping',
      text: `With the depth ${sb('D', 't')} and the calibration ${ss('Π', 'm', 's')} of each view, the features ${ss('F', 'm', 's')} of every other view are warped into the reference frame by the operator 𝒢𝒲 (the circles). This gives aligned features ${ss('F', 'm→ref', 't')}; invalid projections are masked out.`,
      eq: `${ss('F', 'm→ref', 't')} = 𝒢𝒲(${ss('F', 'm', 's')}, ${sb('D', 't')}, ${ss('Π', 'm', 's')}, ${sb('Π', 'ref')})` },
    { s: ['csff'], t: 50, d: 5, name: 'Cross-spectral feature fusion',
      text: `CSFF merges the reference features and all warped views into one context ${ss('F', 'ctx', 't')}, using channel attention per stream and attention across streams. It also works with a single view.`,
      eq: `${ss('F', 'ctx', 't')} = ${sb('f', 'CSFF')}({${sb('F', 'ref')}} ∪ {${ss('F', 'm→ref', 't')}})` },
    { s: ['corr'], t: 55, d: 5, name: 'Correlation tensors',
      text: `Each active stereo pair compares its left and right features on the reference grid for ${i_('K')} candidate disparities around the current estimate. The two feature maps ${ss('F̄', 'm', 'l,t')} and ${ss('F̄', 'm', 'r,t')} are the left and right features after alignment to the reference grid. The result is one correlation tensor ${ss('V', 'm', 't')} per stereo modality.`,
      eq: `${ss('V', 'm', 't')} = Corr(${ss('F̄', 'm', 'l,t')}, ${ss('F̄', 'm', 'r,t')})` },
  ];
  const WZ = 60;                               // Fig. 3 zoom on the correlation weighting
  const update = { s: ['update'], t: 87.2, d: 5.5, name: 'Recurrent update',
    text: `The recurrent update ${sb('f', 'U')} combines the fused context ${ss('F', 'ctx', 't')}, the weighted correlation ${ss('V', 'fuse', 't')} with its modulation ${ss('β', 'fuse', 't')}, the uncertainty ${sb('ℓ', 't')} and the LiDAR features ${sb('F', 'L')}. It outputs the next disparity and uncertainty.`,
    eq: `(${sb('d', 't+1')}, ${sb('ℓ', 't+1')}) = ${sb('f', 'U')}(·)` };
  const steps = [...subs, { s: ['weight'], t: WZ, d: 27.2, name: 'Correlation weighting' }, update];
  steps.forEach((sub, k) => {
    const t = sub.t;
    const prior = steps.slice(0, k).flatMap(x => x.s);
    if (sub.text) cap(t, 4, `${k + 1}/6  ${sub.name}`, sub.text, sub.eq);
    show(sub.s, t + 0.2, 0.8, Math.min(sub.d, 5) * 0.4);
    dimTo(prior, t, 0.5, 0.5);
    if (sub.name === 'Recurrent update') {
      // same highlighting as the output chapter: the update and its inputs are lit, the connecting arrows are not
      const NODES = sel([152, 153, 162, 182, 84, 63, 163, 138, 146, 147, 108, 106, 184]);
      const keep = new Set([...NODES, ...sel([3, 99, 69, 70])]);
      MAIN.filter(b => b.op.length && !keep.has(b)).forEach(b => dimTo(b, t + 0.01, 0.5, 0.25));
      fade(NODES, t + 0.9, 0.3, 1);
      glow(NODES, t + 0.6, Math.min(sub.d, 5) - 1);
      show([182, 183, 148, 149, 110], t + 0.2, 0.8, 1);
      const ARR = sel([183, 148, 149, 110]);
      ARR.forEach(b => { b.br = []; });                    // the arrows are drawn already dimmed, never lit
      dimTo(ARR, t + 0.15, 0.3, 0.25);
    } else {
      glow(sub.s, t + 0.6, Math.min(sub.d, 5) - 1);
      fade(sub.s, t + 0.9, 0.2, 1);
    }
    if (sub.name === 'Depth-based warping') flow(WARP_FLOW, t + 0.5, 1.4, 0.05);
  });
  /* the Fig. 3 zoom: the camera moves into the correlation fusion box, then the detail diagram takes over */
  const zoomVB = narrow ? [440, 128, 250, 250] : [350, 125, 470, 204];
  const LOOP_VB = [372, 20, 340, 330];                          // phones: the loop region, the stage shows it at readable size
  cap(WZ, 4, '5/6  Correlation weighting',
    `Stereo evidence is not equally reliable for every modality and pixel, so the correlation tensors are weighted before they are fused. Zooming into this block shows how (paper Fig. 3).`);
  cam(WZ + 0.2, 1.6, zoomVB);
  fade(overlay, WZ + 1.6, 0.8, 1);
  const d0 = WZ + 2.4, dd = 3.9;
  const detailSteps = [
    { ids: D(0, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21), name: 'Correlation tensor',
      text: `For every pixel the tensor ${ss('V', 'm', 't')} holds the similarity of left and right features at ${i_('K')} candidate disparities ${i_('k')} (the depth axis of the cube), around the current estimate.`, eq: '' },
    { ids: D(1, 22, 37, 38, 39, 40, 41), name: 'Matching scores',
      text: `A channel-wise softmax over ${i_('k')} turns the tensor into normalized matching scores ${ss('π', 'm', 't')}, which sum to one over the candidates at every pixel.`,
      eq: `${ss('π', 'm', 't')}(${i_('x')}, ${i_('y')}, ${i_('k')}) = exp(${ss('V', 'm', 't')}(${i_('x')}, ${i_('y')}, ${i_('k')})) / ∑<sub>${i_('k')}′</sub> exp(${ss('V', 'm', 't')}(${i_('x')}, ${i_('y')}, ${i_('k')}′))` },
    { ids: D(2, 3, 4, 5, 6, 7, 8, 9, 23, 26, 29, 30, 31, 32, 33, 34, 35, 36), name: 'Peak matching score',
      text: `The largest score over ${i_('k')} is the peak matching score ${ss('q', 'm', 't')}: close to one for a sharp, unambiguous match, low when several candidates look alike.`,
      eq: `${ss('q', 'm', 't')}(${i_('x')}, ${i_('y')}) = max<sub>${i_('k')}</sub> ${ss('π', 'm', 't')}(${i_('x')}, ${i_('y')}, ${i_('k')})` },
    { ids: D(42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 59, 69, 70, 63, 64, 65, 66, 67, 68, 24, 27), name: 'Modulation factor',
      text: `A weighting head ${sb('f', 'cr')} sees the tensor ${ss('V', 'm', 't')}, the fused context ${ss('F', 'ctx', 't')} and the uncertainty ${sb('ℓ', 't')} and predicts a correction ${ss('Δ', 'm', 't')} to the peak score. The result is a modulation factor ${ss('β', 'm', 't')} between 0 and 1: how reliable this modality's matching is at each pixel.`,
      eq: `${ss('β', 'm', 't')} = sigmoid(logit(${ss('q', 'm', 't')}) + ${ss('Δ', 'm', 't')})` },
    { ids: D(52, 53, 54, 55, 56, 57, 58, 60, 61, 71, 72, 73, 74, 25, 28), name: 'Modality score',
      text: `A set encoder ${sb('f', 'set')} and a scorer ${sb('f', 'score')} take the tensor, the modulation factor and the uncertainty of one modality and give a modality score ${ss('s', 'm', 't')} (called ${ss('η', 'm', 't')} in the architecture figure). Because the modalities are treated as a set, any number of stereo modalities works.`,
      eq: `${ss('s', 'm', 't')} = ${sb('f', 'score')}(${sb('f', 'set')}([${ss('V', 'm', 't')}, ${ss('β', 'm', 't')}, ${sb('ℓ', 't')}]))` },
    { ids: D(62, 75, 76, 77), name: 'Fusion weights',
      text: `A softmax across the active stereo modalities ${i_('m')} ∈ ℳ<sub>st</sub> gives fusion weights ${ss('α', 'm', 't')} that sum to one at every pixel, so absent modalities need no placeholder. They fuse the tensors and the modulation factors that enter the update.`,
      eq: `${ss('V', 'fuse', 't')} = ∑<sub>${i_('m')}</sub> ${ss('α', 'm', 't')} ${ss('V', 'm', 't')},   ${ss('β', 'fuse', 't')} = ∑<sub>${i_('m')}</sub> ${ss('α', 'm', 't')} ${ss('β', 'm', 't')}` },
  ];
  detailSteps.forEach((st, k) => {
    const t = d0 + k * dd;
    show(st.ids, t, 0.9, 1.2);
    glow(st.ids, t + 0.2, dd - 0.6);
    dimTo(detailSteps.slice(0, k).flatMap(x => x.ids), t, 0.5, 0.55);
    cap(t, 4, `5/6  Correlation weighting: ${st.name.toLowerCase()}`, st.text, st.eq);
  });
  const dEnd = d0 + detailSteps.length * dd;     // 85.8
  fade(overlay, dEnd, 0.8, 0);
  cam(dEnd + 0.4, 1.4, narrow ? LOOP_VB : VB0);

  /* repeat: the loop runs T times */
  const tQ = update.t + update.d;
  [...subs, steps[4], update].forEach(s => fade(s.s, tQ, 0.6, 1));
  cap(tQ, 4, 'Repeat for T iterations', `The new state (${sb('d', 't+1')}, ${sb('ℓ', 't+1')}) drives the next pass: warp, fuse, correlate, weight, update. Depth and uncertainty sharpen with every iteration.`,
    `(${sb('d', 't')}, ${sb('ℓ', 't')}) → (${sb('d', 't+1')}, ${sb('ℓ', 't+1')})`);
  const passDur = 1.6;
  for (let it = 1; it <= 4; it++) {
    const t = tQ + 0.6 + (it - 1) * passDur;
    steps.forEach((s, k) => glow(sel(s.s).filter(b => !b.ln), t + k * 0.2, 0.5));
    swap(84, 'depth_it0|depth_it', t + 1.1, `depth_it${it}`);
    swap(84, 'unc_it0|unc_it', t + 1.1, `unc_it${it}`);
    chip(t, t + passDur, `iteration ${it} / 4`);
  }
  glow([70, 69], tQ + 0.6, 6);

  /* --- 5 Output --- */
  const tO = 100;
  // only the update, its inputs and the output stay lit; connectors are dimmed (lit arrows would help nobody)
  const LIT_OUT = new Set(sel([152, 153, 162, 112, 84, 63, 163, 138, 146, 147, 108, 106, 184, 182, 3, 99, 69, 70]));
  MAIN.filter(b => b.op.length && b.stage !== 'output' && !LIT_OUT.has(b)).forEach(b => dimTo(b, tO - 0.2, 0.8, 0.22));
  show('output', tO, 0.8, 1.2);
  fade([85, 86, 150], tO, 0.8);
  swap(85, 'final_unc|unc', tO + 0.1, 'final_unc');
  swap(86, 'final_depth|depth', tO + 0.1, 'final_depth');
  cap(tO, 5, 'Output: depth and uncertainty', `A dense disparity ${sb('d', 'T')} and its uncertainty ${sb('ℓ', 'T')}, converted to metric depth. Where the sensors disagree or see little, the uncertainty is high (object boundaries, the far field).`,
    `depth = ${i_('f')} ${sb('b', 'eff')} / ${sb('d', 'T')}`);
  glow([85, 86, 150, 112], tO + 0.5, 2);
  fade('legend', tO - 0.2, 0.6, 0);

  /* --- 6 Fewer sensors: whole branches are skipped, the network stays the same --- */
  const tR = 108, tB = 111.5, tC = 117, tD = 122.5, tE = 128, tFinal = 131;
  MAIN.filter(b => b.op.length && b.stage !== 'legend').forEach(b => fade(b, tR - 0.4, 0.8, 1));
  cap(tR, 6, 'Now take sensors away', 'The same network with the same weights. Branches whose inputs are missing are skipped, and the rest keeps working. We start with all sensors.');
  const multi = [...region(['inputs', 'features', 'warp', 'corr', 'weight'], 203, 400, 130, 900), ...sel(6), ...sel([101, 39, 40])];   // + its heading and the RGB / RCCB icons of the input list
  dimTo(multi, tB, 0.8, 0.1);
  cap(tB, 6, 'Without the other modalities', `The non-reference modalities (here RGB and RCCB, ${sb('m', '1')} … ${sb('m', 'N')}) are removed: their encoders, warping rows and correlation rows are skipped. Only the reference stereo pair and LiDAR remain.`);
  chip(tB, tC, 'RGB and RCCB removed', 'bad');
  swap(86, 'final_depth|nolidar|mono', tB + 0.3, 'nomulti_depth'); swap(85, 'final_unc|nolidar|mono', tB + 0.3, 'nomulti_unc');
  dimTo(LIDAR, tC, 0.8, 0.1);
  cap(tC, 6, 'Without LiDAR', `The sparse depth ${sb('D', 'L')} is removed as well. Its feature tensor ${sb('F', 'L')} is replaced by zeros, and the proposal and the update run on the cameras alone.`);
  chip(tC, tD, 'LiDAR removed', 'bad');
  swap(86, 'final_depth|nomulti|mono', tC + 0.3, 'nolidar_depth'); swap(85, 'final_unc|nomulti|mono', tC + 0.3, 'nolidar_unc');
  const stereoRow = [...region(['inputs', 'features', 'warp'], 150, 203, 130, 900), ...stage('corr'), ...stage('weight'), ...sel([169, 176, 148, 149])]   // + the Stereo heading and the arrows that carry the correlation to the update
    .filter(b => !KEEP.has(b) || b.stage === 'corr' || b.stage === 'weight');
  dimTo(stereoRow, tD, 0.8, 0.1);
  cap(tD, 6, 'A single camera view', `Finally the stereo partner of the reference is removed. With only one image left there is no correlation evidence, so the correlation branch is skipped entirely. CSFF reduces to the reference features and the proposal is monocular.`);
  chip(tD, tE, 'stereo pair removed', 'bad');
  swap(86, 'final_depth|nomulti|nolidar', tD + 0.3, 'mono_depth'); swap(85, 'final_unc|nomulti|nolidar', tD + 0.3, 'mono_unc');
  fade([...multi, ...sel(LIDAR), ...stereoRow], tE, 0.8, 1);
  swap(86, 'nomulti|nolidar|mono', tE + 0.2, 'final_depth'); swap(85, 'nomulti|nolidar|mono', tE + 0.2, 'final_unc');
  cap(tE, 6, 'Any subset, one model', 'Training with randomized modality combinations and sensing perturbations is what lets one network handle all of these configurations.');
  chip(tE, tFinal, 'all sensors', 'ok');
  glow([85, 86], tE + 0.3, 2);

  /* the finished model again: this is where the animation stops */
  MAIN.forEach(b => { b.op.push({ t: tFinal, d: 1, to: 1 }); b.br.push({ t: tFinal, d: 1, to: 1 }); });
  swap(84, 'depth_it', tFinal, 'depth_it4'); swap(84, 'unc_it', tFinal, 'unc_it4');
  cap(tFinal, 6, 'The full model', 'One network, one set of weights: any subset of calibrated cameras, with or without LiDAR. Use the chapters to revisit a step, or press play to watch it again.');

  /* enlarged result card next to the output follows the sensor configuration */
  const results = [
    { t: tO, d: 'final_depth', u: 'final_unc' }, { t: tB, d: 'nomulti_depth', u: 'nomulti_unc' },
    { t: tC, d: 'nolidar_depth', u: 'nolidar_unc' }, { t: tD, d: 'mono_depth', u: 'mono_unc' },
    { t: tE, d: 'final_depth', u: 'final_unc' }, { t: tFinal, hide: true }];

  /* phones: pan and zoom the figure along the chapters; the Fig. 3 detail follows its six steps */
  const detCamEv = [];
  if (narrow) {
    cam(-OFF, OFF - 0.9, [482, 22, 330, 330]);                  // intro: slide over the finished model from left to right
    cam(-0.8, 0.8, VB0);                                        // then show it whole before the explanation starts
    cam(tIn - 0.4, 1.0, [54, 22, 330, 330]);                    // inputs and features: left part
    cam(tP - 0.4, 1.2, [230, 30, 320, 320]);                    // proposal
    cam(L0 - 0.6, 1.2, LOOP_VB);                                // the iterative fusion
    cam(tO - 0.4, 1.2, [480, 20, 340, 330]);                    // update and output
    cam(tR - 0.4, 1.2, [320, -24, 500, 500]);                   // fewer sensors: the fusion box with the output, large enough to read
    cam(tFinal - 0.4, 1.0, VB0);                                // the finished model, whole
    const win = [[-10, 120, 300], [30, 120, 320], [100, 120, 330], [290, 120, 340], [520, 100, 380], [600, 100, 360]];
    win.forEach((w, k) => detCamEv.push({ t: d0 + k * dd - 0.3, d: 0.9, to: [w[0], w[1], w[2], w[2]] }));
  }
  const DETVB0 = [-10, 120, 300, 300];
  function detCamAt(time) {
    let v = DETVB0, prev = DETVB0;
    for (const e of detCamEv) {
      if (time < e.t) break;
      const p = ease(Math.min(1, (time - e.t) / e.d));
      v = prev.map((a, i) => a + (e.to[i] - a) * p);
      if (p >= 1) prev = e.to;
    }
    return v;
  }
  [...MAIN, ...DET, overlay].forEach(b => { for (const k of ['op', 'br', 'draw', 'glow', 'flow']) b[k].sort((a, c) => a.t - c.t); });
  swaps.sort((a, c) => a.t - c.t);
  camEv.sort((a, c) => a.t - c.t);
  caption.sort((a, c) => a.t - c.t);

  /* ======================= engine ======================= */
  /* clock: 0 .. OFF shows the finished model; u = clock - OFF is the time of the timeline above */
  const TOTAL = OFF + END;
  let clock = 0, playing = false, last = 0, seeking = false;
  const ui = {
    play: $('#archPlay'), seek: $('#archSeek'), time: $('#archTime'), rail: $('#archRail'),
    capT: $('#archCapTitle'), capB: $('#archCapText'), capE: $('#archCapEq'), capC: $('#archCapChapter'),
    chip: $('#archChip'), ticks: $('#archTicks'), res: $('#archResult'), resD: $('#archResDepth'), resU: $('#archResUnc'),
  };
  chapters.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.i = i; b.innerHTML = `<span>${i}</span>${c.name}`;
    b.addEventListener('click', () => { clock = OFF + c.t + 0.05; if (!playing) setPlaying(true); render(); });
    ui.rail.appendChild(b);
    const tick = document.createElement('i'); tick.style.left = ((OFF + c.t) / TOTAL * 100) + '%'; ui.ticks.appendChild(tick);
  });
  ui.seek.max = TOTAL; ui.seek.step = 0.01;
  function setPlaying(p) {
    if (p && clock >= TOTAL - 0.01) clock = 0;                // play again from the start
    playing = p;
    ui.play.textContent = p ? 'Pause' : 'Play';
    ui.play.setAttribute('aria-label', p ? 'Pause animation' : 'Play animation');
    last = performance.now();
  }
  ui.play.addEventListener('click', () => setPlaying(!playing));
  ui.seek.addEventListener('input', () => { seeking = true; clock = +ui.seek.value; render(); });
  ui.seek.addEventListener('change', () => { seeking = false; });

  const swapState = new Map();
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function paint(b, u, intro) {
    b.el.style.opacity = (intro === undefined ? track(b.op, u, 0) : intro).toFixed(3);
    const br = intro === undefined ? track(b.br, u, 1) : 1;
    if (b.ln && b.path) {
      const d = intro === undefined ? track(b.draw, u, 0) : 1;
      b.path.style.strokeDashoffset = (1 - d).toFixed(3);
      const hv = Math.max(0, Math.min(1, (d - 0.85) / 0.15));
      b.heads.forEach(h => h.style.opacity = hv);
      if (b.flow.length) {
        const active = intro === undefined && b.flow.find(f => u >= f.t && u <= f.t + f.d);
        if (active) {
          if (!b.dot) {
            b.dot = document.createElementNS(NS, 'circle');
            b.dot.setAttribute('r', 2.2); b.dot.setAttribute('fill', '#a9bce7'); b.len = b.path.getTotalLength();
            b.el.appendChild(b.dot);
          }
          const pt = b.path.getPointAtLength(ease((u - active.t) / active.d) * b.len);
          b.dot.setAttribute('cx', pt.x); b.dot.setAttribute('cy', pt.y); b.dot.style.display = '';
        } else if (b.dot) b.dot.style.display = 'none';
      }
    }
    let g = 0;
    if (intro === undefined) for (const e of b.glow) { const p = (u - e.t) / e.d; if (p > 0 && p < 1) g = Math.max(g, Math.sin(Math.PI * p)); }
    if (webkit && b.el instanceof SVGElement) {
      let id = '';
      if (g > 0.02) id = 'afGl' + Math.max(1, Math.min(GLOW_STEPS, Math.ceil(g * GLOW_STEPS)));
      else if (br < 0.995) id = 'afBr' + BR_LEVELS.reduce((best, l, i) => Math.abs(l - br) < Math.abs(BR_LEVELS[best] - br) ? i : best, 0);
      if (b._f !== id) { b._f = id; if (id) b.el.setAttribute('filter', `url(#${id})`); else b.el.removeAttribute('filter'); }
      return;
    }
    const parts = [];
    if (br < 0.995) parts.push(`brightness(${br.toFixed(3)})`);
    if (g > 0.02) parts.push(`drop-shadow(0 0 ${(2 + 5 * g).toFixed(1)}px rgba(169,188,231,${(0.9 * g).toFixed(2)}))`);
    b.el.style.filter = parts.join(' ');
  }
  function render() {
    const u = clock - OFF;
    const intro = clock < OFF ? (clock < OFF - 0.7 ? 1 : 1 - (clock - (OFF - 0.7)) / 0.7) : undefined;   // finished model, then clear
    MAIN.forEach(b => paint(b, u, intro));
    DET.forEach(b => paint(b, u, intro === undefined ? undefined : 0));
    paint(overlay, u, intro === undefined ? undefined : 0);
    svg.setAttribute('viewBox', camAt(u).map(v => v.toFixed(2)).join(' '));
    if (narrow) detail.setAttribute('viewBox', detCamAt(u).map(v => v.toFixed(2)).join(' '));
    const want = new Map();
    swaps.forEach(s => { if (u >= s.t) want.set(s.el, s.href); });
    swaps.forEach(s => { if (!swapState.has(s.el) && !want.has(s.el)) swapState.set(s.el, s.el.getAttribute('xlink:href')); });
    new Set(swaps.map(s => s.el)).forEach(el => {
      const href = want.get(el) || swapState.get(el);
      if (href && el.getAttribute('href') !== href) { el.setAttribute('href', href); el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', href); }
    });
    const rs = [...results].reverse().find(r => u >= r.t);
    ui.res.style.opacity = rs && !rs.hide ? 1 : 0;
    if (rs && !rs.hide) {
      const a = `assets/fog/${rs.d}.png`;
      if (ui.resD.getAttribute('src') !== a) { ui.resD.src = a; ui.resU.src = `assets/fog/${rs.u}.png`; }
    }
    let c = caption[0];
    for (const x of caption) if (u >= x.t) c = x;
    ui.capT.textContent = c.title; ui.capB.innerHTML = c.text;
    ui.capE.innerHTML = c.eq; ui.capE.style.display = c.eq ? '' : 'none';
    ui.capC.textContent = chapters[c.chapter].name;
    let ch = 0; chapters.forEach((x, i) => { if (u >= x.t - 0.001) ch = i; });
    ui.rail.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('active', i === ch); b.classList.toggle('done', i < ch); });
    const chp = u < tFinal ? chips.find(x => u >= x.t0 && u < x.t1) : null;
    ui.chip.textContent = chp ? chp.text : ''; ui.chip.className = 'arch-chip' + (chp && chp.text ? ' on ' + chp.tone : '');
    if (!seeking) ui.seek.value = clock;
    ui.time.textContent = `${fmt(clock)} / ${fmt(TOTAL)}`;
  }

  function frame(now) {
    if (playing) {
      clock += (now - last) / 1000;
      if (clock >= TOTAL) { clock = TOTAL; setPlaying(false); }     // stop on the finished model
    }
    last = now;
    render();
    requestAnimationFrame(frame);
  }
  ui.play.textContent = 'Play';
  render();                                                        // finished model while the figure is still off screen
  if (!reduced) new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { setPlaying(true); o.disconnect(); } }, { threshold: 0.35 }).observe(root);
  requestAnimationFrame(frame);
  window.__arch = { get t() { return clock - OFF; }, set t(v) { clock = v + OFF; render(); }, END, TOTAL };
})();
