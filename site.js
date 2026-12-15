/* Page behaviour besides the architecture figure: reveal-on-scroll, video viewers, summary chart. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target); } }), { threshold: 0.08 });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));

  /* hero: a looping video (a lighter, two-panel one on phones) */
  const heroVideo = document.getElementById('heroVideo');
  if (heroVideo) {
    const small = matchMedia('(max-width: 700px)').matches;
    heroVideo.poster = small ? 'assets/hero/hero_m.jpg' : 'assets/hero/hero.jpg';
    heroVideo.src = small ? 'assets/hero/hero_m.mp4' : 'assets/hero/hero.mp4';
    heroVideo.muted = true;
    heroVideo.play().catch(() => {});                       // stays on the poster if the phone blocks autoplay (Low Power Mode)
  }

  const touch = matchMedia('(hover: none)').matches;           // touch screens: native controls appear only on tap
  const phone = matchMedia('(max-width: 700px)').matches;   // phones get the stacked (one column) videos
  function viewer(root, items, base, jumps) {
    root.innerHTML = `<div class="vwrap"><video ${touch ? "" : "controls"} muted autoplay playsinline preload="auto"></video><button class="vplay" type="button" aria-label="Play video"><span></span></button></div>
      <p class="viewer-note"></p>
      ${jumps ? '<div class="frame-context"><div class="frame-jumps"><span>Jump to</span></div></div>' : ''}
      <div class="filmstrip-heading"><span>Sequences</span><span class="pos"></span></div>
      <div class="reconstruction-filmstrip"></div>`;
    const video = $('video', root), wrap = $('.vwrap', root), playBtn = $('.vplay', root), note = $('.viewer-note', root), strip = $('.reconstruction-filmstrip', root), pos = $('.pos', root);
    const buttons = items.map((it, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'filmstrip-item';
      b.innerHTML = `<img loading="lazy" alt="" src="${base}${it.poster}"><span>${String(i + 1).padStart(2, '0')} ${it.label}</span>`;
      b.addEventListener('click', () => select(i, true));
      strip.appendChild(b);
      return b;
    });
    if (jumps) {
      const box = $('.frame-jumps', root);
      jumps.forEach(j => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = j.label;
        b.addEventListener('click', () => { video.currentTime = j.t; video.play().catch(() => {}); });
        box.appendChild(b);
      });
    }
    /* autoplay: start when the video scrolls into view, pause when it leaves, respect a pause by the viewer.
       Phones may refuse the first play() (Low Power Mode, still fading in): retry, and start on the first touch. */
    video.muted = true;
    let visible = false, ratio = 0, userPaused = false, tries = 0, lastTap = -1e9;
    root.addEventListener('pointerdown', () => { lastTap = performance.now(); });
    const tryPlay = () => {
      if (!visible || userPaused || !video.paused) return;
      video.play().then(() => { tries = 0; }).catch(() => { if (tries++ < 6) setTimeout(tryPlay, 350 * tries); });
    };
    new IntersectionObserver(es => {
      ratio = es[0].intersectionRatio;
      visible = ratio >= 0.4;
      if (visible) { tries = 0; tryPlay(); } else if (!video.paused) video.pause();
    }, { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] }).observe(video);
    ['canplay', 'loadeddata'].forEach(ev => video.addEventListener(ev, tryPlay));
    ['touchend', 'click'].forEach(ev => addEventListener(ev, tryPlay, { passive: true }));   // iOS counts the end of a touch as the user gesture (needed in Low Power Mode)
    video.addEventListener('play', () => { userPaused = false; wrap.classList.add('playing'); });
    // Safari pauses clips that scroll out of view by itself; only a pause shortly after a tap on the player, while it is fully in view, counts as the viewer's
    video.addEventListener('pause', () => { wrap.classList.remove('playing'); if (visible && ratio > 0.8 && !video.ended && performance.now() - lastTap < 1500) userPaused = true; });
    video.addEventListener('ended', () => wrap.classList.remove('playing'));
    playBtn.addEventListener('click', () => { userPaused = false; video.play().catch(() => {}); });
    function select(i, play) {
      buttons.forEach((b, j) => b.classList.toggle('active', i === j));
      video.poster = base + (phone && items[i].posterM ? items[i].posterM : items[i].poster);
      video.src = base + (phone && items[i].srcM ? items[i].srcM : items[i].src);
      note.textContent = items[i].note || '';
      userPaused = false;
      pos.textContent = `${String(i + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
      if (play) video.play().catch(() => {});
    }
    if (touch) {
      let hide;
      video.addEventListener('click', () => {
        video.controls = true;
        clearTimeout(hide);
        hide = setTimeout(() => { if (!video.paused) video.controls = false; }, 3500);
      });
      video.addEventListener('loadstart', () => { video.controls = false; });
      video.addEventListener('pause', () => clearTimeout(hide));
    }
    video.addEventListener('ended', () => { const i = buttons.findIndex(b => b.classList.contains('active')); select(i < buttons.length - 1 ? i + 1 : 0, true); });
    select(0, false);
  }

  /* gated-positive examples first; wording follows the paper (SNR, resolution, complementary modalities) */
  const M = [
    ['grs_night_1101', 'Night, street', 'Night. Gated imaging retains scene content in the dark; the sparse LiDAR points alone do not resolve it.'],
    ['grs_night_941', 'Night, pedestrians', 'Night. Active gated imaging illuminates the scene, so the three pedestrians stand out; the RGB image has a low signal-to-noise ratio. The three gated slices are shown as color channels (near red, middle green, far blue).'],
    ['grs_night_1021', 'Night, vehicle', 'Night. Gated imaging illuminates the vehicle ahead where the RGB camera receives little signal.'],
    ['ms2_148', 'Thermal, pedestrian', 'Night. Thermal imaging captures the pedestrian through emitted heat, independent of illumination.'],
    ['ms2_1808', 'Thermal, cyclist', 'Thermal imaging captures the cyclist, who is barely visible in the RGB and the saturated NIR image.'],
    ['ms2_373', 'Complementary cues', 'The modalities capture different cues of the same scene; no single sensor is best everywhere.'],
    ['ms2_604', 'Complementary cues', 'The modalities capture different cues of the same scene; no single sensor is best everywhere.'],
    ['grs_day_0943_361', 'Day, resolution', 'Day. RCCB resolves more fine detail than the NIR image (mean of three gated slices).'],
    ['grs_day_1010_401', 'Day, traffic light', 'Day. The RGB camera shows the color of the traffic lights; the single-channel NIR image does not.'],
  ].map(([id, label, note]) => ({ src: `${id}.mp4`, poster: `${id}_frozen.jpg`, srcM: `${id}_m.mp4`, posterM: `${id}_m_frozen.jpg`, label, note }));
  const mv = $('#motivationViewer'); if (mv) viewer(mv, M, 'media/motivation/');

  const R = (window.RESULTS && window.RESULTS.clips) || [];
  const rv = $('#resultsViewer');
  if (rv && R.length) viewer(rv, R.map(c => ({ src: `${c.id}.mp4`, poster: `${c.id}_poster.jpg`, srcM: `${c.id}_m.mp4`, posterM: `${c.id}_m_poster.jpg`, label: '', note: c.note })), 'media/results/',
      [{ label: 'All sensors', t: 0 }, { label: 'LiDAR miscalibrated', t: 8 }, { label: 'LiDAR dropout', t: 16 }, { label: 'Right cameras lost', t: 24 }]);

  /* robustness and sensor-removal comparisons: numbers copied from the paper (main Tab. 1, 2, 5; supplemental Tab. 9, 13, 14, 15).
     Every value is MAE in metres, lower is better; bars start at zero; each section has its own scale. */
  const C = { omni: '#e8a05c', monster: '#c576c8', marigold: '#7c8da4', found: '#8fb7a0', ours: '#a9bce7' };
  const WEATHER = ['Clear, day', 'Clear, night', 'Rain, day', 'Rain, night', 'Fog, day', 'Fog, night'];
  const PANELS = [
    { tab: 'LiDAR decalibration', title: 'LiDAR decalibration vs OMNI-DC',
      note: 'The LiDAR extrinsics are perturbed at test time on GRS (supp. Tab. 9, main Tab. 5a). AnyFusionDepth stays close to its no-LiDAR result even under 10° of pitch error, where OMNI-DC and Marigold-DC exceed 54 m.',
      sections: [{ legend: [['Marigold-DC', C.marigold], ['OMNI-DC', C.omni], ['AnyFusionDepth', C.ours]], max: 60,
        rows: [['Nominal calibration', [2.70, 2.51, 1.10]], ['Roll 3°', [4.82, 4.36, 1.23]], ['Pitch 3°', [31.49, 29.70, 1.79]], ['Yaw 3°', [10.70, 9.69, 1.58]],
               ['Roll 10°', [10.01, 9.60, 1.36]], ['Pitch 10°', [55.99, 54.84, 1.83]], ['Yaw 10°', [18.76, 18.05, 1.80]], ['No LiDAR', [40.99, 41.57, 1.87]]] }] },
    { tab: 'OMNI-DC, trained with perturbations', title: 'OMNI-DC, trained with perturbations',
      note: 'Training-matched control (supp. Tab. 13): OMNI-DC is additionally trained with LiDAR sparsity, noise and calibration perturbations and improves only modestly. AnyFusionDepth is the checkpoint trained with RGB+LiDAR only. Weather rows: adverse-weather benchmark; the last three rows: GRS.',
      sections: [{ legend: [['OMNI-DC', C.omni], ['OMNI-DC, trained with perturbations', '#f0c08c'], ['AnyFusionDepth (RGB+LiDAR only)', C.ours]], max: 60,
        rows: [['Clear, day', [1.26, 1.28, 1.21]], ['Clear, night', [1.46, 1.45, 1.37]], ['Rain, day', [12.40, 11.91, 7.79]], ['Rain, night', [12.53, 12.32, 9.85]],
               ['Fog, day', [30.41, 29.82, 13.13]], ['Fog, night', [29.35, 28.89, 14.09]], ['Pitch 3°', [29.70, 28.58, 4.82]], ['Pitch 10°', [54.84, 51.71, 7.51]], ['No LiDAR', [41.57, 39.71, 7.81]]] }] },
    { tab: 'Camera decalibration', title: 'Camera decalibration vs MonSter++',
      note: 'Camera-to-camera calibration is perturbed on GRS (main Tab. 5b, supp. Tab. 14). AnyFusionDepth uses the full sensor suite here, so the rows show the robustness gap, not a matched-sensor comparison. FoundationStereo + perturbations is trained with our camera-calibration perturbations.',
      sections: [{ legend: [['MonSter++', C.monster], ['FoundationStereo', C.found], ['FoundationStereo + perturbations', '#b8d8c4'], ['AnyFusionDepth', C.ours]], max: 25,
        rows: [['Nominal calibration', [4.05, 3.67, 3.70, 1.10]], ['1° vertical error', [18.70, 16.92, 15.53, 1.19]], ['1° horizontal error', [22.90, 23.34, 20.98, 1.22]]] }] },
    { tab: 'Removing sensors', title: 'Removing sensors, same inputs as the baseline',
      note: 'AnyFusionDepth is one model trained on the full suite; only the inference inputs change to match each baseline (main Tab. 1 and 2, supp. Tab. 15). The last section shows the full suite for reference.',
      sections: [
        { title: 'RGB + LiDAR: adverse-weather benchmark', legend: [['OMNI-DC', C.omni], ['AnyFusionDepth (r+L)', C.ours]], max: 32,
          rows: [[WEATHER[0], [1.26, 1.25]], [WEATHER[1], [1.46, 1.42]], [WEATHER[2], [12.40, 7.82]], [WEATHER[3], [12.53, 9.92]], [WEATHER[4], [30.41, 13.18]], [WEATHER[5], [29.35, 14.17]]] },
        { title: 'Stereo RGB: adverse-weather benchmark', legend: [['MonSter++', C.monster], ['AnyFusionDepth (stereo r)', C.ours]], max: 32,
          rows: [[WEATHER[0], [3.45, 3.25]], [WEATHER[1], [3.17, 3.13]], [WEATHER[2], [7.35, 6.82]], [WEATHER[3], [9.92, 6.19]], [WEATHER[4], [18.52, 14.81]], [WEATHER[5], [19.08, 16.92]]] },
        { title: 'GRS, day and night', legend: [['OMNI-DC (RGB+LiDAR)', C.omni], ['AnyFusionDepth (r+L)', C.ours], ['MonSter++ (stereo RGB)', C.monster], ['AnyFusionDepth (stereo r)', '#c9d3ee']], max: 5,
          rows: [['Day', [2.33, 2.35, 3.32, 3.02]], ['Night', [2.71, 2.52, 4.82, 4.25]]] },
        { title: 'Full suite for reference: AnyFusionDepth (all sensors)', legend: [['AnyFusionDepth', C.ours]], max: 5,
          rows: [[WEATHER[0], [0.96]], [WEATHER[1], [1.00]], [WEATHER[2], [2.66]], [WEATHER[3], [2.35]], [WEATHER[4], [4.81]], [WEATHER[5], [4.76]], ['GRS, day', [1.09]], ['GRS, night', [1.12]]] }] },
  ];
  const ab = $('#ablations');
  if (ab) {
    ab.innerHTML = `<div class="section-head" style="margin-bottom:18px"><h2 style="font-size:1.5rem">Comparisons under sensor removal and miscalibration</h2><p>Values copied from the paper and its supplemental material. MAE in metres, lower is better; bars start at zero and each value is printed at the end of its bar.</p></div><div class="dataset-tabs" role="tablist"></div><div class="ab-panels"></div>`;
    const tabs = $('.dataset-tabs', ab), host = $('.ab-panels', ab);
    const section = sec => {
      const bars = vals => vals.map((v, k) => `<div class="sum-bar ${/AnyFusion/.test(sec.legend[k][0]) ? 'ours' : ''}"><span class="fill" style="--c:${sec.legend[k][1]};--w:${Math.min(100, v / sec.max * 100).toFixed(1)}%;--k:${k}"></span><b>${v.toFixed(2)}</b></div>`).join('');
      return (sec.title ? `<h4 class="ab-sub">${sec.title}</h4>` : '') +
        `<div class="sum-legend">${sec.legend.map(([nm, c]) => `<span style="--c:${c}"><i></i>${nm}</span>`).join('')}</div>` +
        sec.rows.map(([lab, vals], r) => `<div class="sum-row" style="--row:${r}"><h4>${lab}</h4><div class="sum-bars">${bars(vals)}</div></div>`).join('');
    };
    PANELS.forEach((p, i) => {
      const t = document.createElement('button');
      t.type = 'button'; t.className = 'dataset-tab' + (i ? '' : ' active'); t.textContent = p.tab; t.setAttribute('role', 'tab');
      t.addEventListener('click', () => { tabs.querySelectorAll('.dataset-tab').forEach((x, j) => x.classList.toggle('active', j === i)); host.querySelectorAll('.ab-panel').forEach((x, j) => { x.hidden = j !== i; if (j === i) { x.classList.remove('in'); void x.offsetWidth; x.classList.add('in'); } }); });
      tabs.appendChild(t);
      const el = document.createElement('div'); el.className = 'ab-panel'; el.hidden = i !== 0;
      el.innerHTML = `<div class="metric-heading"><h3>${p.title} <small>MAE [m], lower is better</small></h3></div><p class="ab-note">${p.note}</p>${p.sections.map(section).join('')}`;
      host.appendChild(el);
    });
    new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { host.querySelector('.ab-panel:not([hidden])').classList.add('in'); o.disconnect(); } }, { threshold: 0.2 }).observe(ab);
  }
})();
