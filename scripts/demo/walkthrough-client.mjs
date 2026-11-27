/**
 * Inline browser script of the stakeholder walkthrough (build-walkthrough.mjs). Reads the steps from the JSON block
 * #walkthrough-data; step 0 is the intro. Navigation: hotspot, Previous / Next, the step list, arrow keys, URL hash.
 */
export const CLIENT_JS = String.raw`
(function () {
  'use strict';
  var data = JSON.parse(document.getElementById('walkthrough-data').textContent);
  var steps = data.steps;
  var total = steps.length;
  var $ = function (id) { return document.getElementById(id); };
  var intro = $('intro'), stage = $('stage'), view = $('view'), shot = $('shot'), img = $('shot-img'), hotspot = $('hotspot');
  var count = $('count'), title = $('title'), caption = $('caption'), eyebrow = $('eyebrow'), live = $('live');
  var prev = $('prev'), next = $('next'), menu = $('menu'), panelText = $('panel-text');
  var items = Array.prototype.slice.call(document.querySelectorAll('[data-step]'));
  var current = -1;

  function fit() {
    if (current < 1) return;
    var s = steps[current - 1];
    var ratio = s.width / s.height;
    var w = view.clientWidth, h = view.clientHeight;
    if (window.innerWidth <= 900 || h < 80) { shot.style.width = w + 'px'; shot.style.height = Math.round(w / ratio) + 'px'; return; }
    var width = Math.min(w, h * ratio);
    shot.style.width = Math.floor(width) + 'px';
    shot.style.height = Math.floor(width / ratio) + 'px';
  }

  function placeHotspot(s) {
    var box = s.hotspot;
    if (!box) { hotspot.hidden = true; return; }
    var pad = 6;
    var x = Math.max(0, box.x - pad), y = Math.max(0, box.y - pad);
    var w = Math.min(s.width - x, box.w + pad * 2), h = Math.min(s.height - y, box.h + pad * 2);
    hotspot.style.left = (x / s.width * 100) + '%';
    hotspot.style.top = (y / s.height * 100) + '%';
    hotspot.style.width = (w / s.width * 100) + '%';
    hotspot.style.height = (h / s.height * 100) + '%';
    hotspot.classList.toggle('up', y + h > s.height * 0.86);
    var to = current < total ? steps[current].title : '';
    hotspot.setAttribute('aria-label', 'Click here to continue to step ' + (current + 1) + ': ' + to);
    hotspot.setAttribute('data-hint', 'Click here');
    hotspot.hidden = false;
  }

  function preload(i) {
    if (i >= 1 && i <= total) { var p = new Image(); p.src = data.images[steps[i - 1].image]; }
  }

  function go(i, fromHash) {
    i = Math.max(0, Math.min(total, i));
    if (i === current) return;
    current = i;
    document.body.classList.remove('open');
    items.forEach(function (el) { if (Number(el.getAttribute('data-step')) === i) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current'); });
    intro.hidden = i !== 0;
    stage.hidden = i === 0;
    panelText.hidden = i === 0;
    prev.disabled = i === 0;
    next.textContent = i === total ? 'Back to start' : (i === 0 ? 'Start' : 'Next');
    count.textContent = i === 0 ? 'Intro' : i + ' / ' + total;
    if (!fromHash) { try { history.replaceState(null, '', i === 0 ? '#intro' : '#step-' + i); } catch (err) { /* file:// in some browsers */ } }
    if (i === 0) { live.textContent = 'Introduction'; return; }
    var s = steps[i - 1];
    img.src = data.images[s.image];
    img.alt = 'Screenshot: ' + s.title;
    eyebrow.textContent = 'Step ' + i + ' of ' + total + ' · ' + s.group;
    title.textContent = s.title;
    caption.textContent = s.caption;
    placeHotspot(s);
    fit();
    live.textContent = 'Step ' + i + ' of ' + total + ': ' + s.title;
    preload(i + 1);
  }

  function fromHash() {
    var m = /^#step-(\d+)$/.exec(location.hash);
    return m ? Number(m[1]) : 0;
  }

  prev.addEventListener('click', function () { go(current - 1); });
  next.addEventListener('click', function () { go(current === total ? 0 : current + 1); });
  $('start').addEventListener('click', function () { go(1); next.focus(); });
  hotspot.addEventListener('click', function () { go(current + 1); });
  items.forEach(function (el) { el.addEventListener('click', function () { go(Number(el.getAttribute('data-step'))); }); });
  menu.addEventListener('click', function () {
    var open = document.body.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(current + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(current - 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(total); }
    else if (e.key === 'Escape') { document.body.classList.remove('open'); }
  });
  window.addEventListener('resize', fit);
  window.addEventListener('hashchange', function () { go(fromHash(), true); });
  go(fromHash(), true);
})();
`;
