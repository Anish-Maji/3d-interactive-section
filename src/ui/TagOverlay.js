import * as THREE from 'three';
import { PRODUCTS } from '../config/products.js';
import { INTERACTION_STATE } from '../interaction/InteractionManager.js';

import contours from '../config/tagContours.json';

// Hull vertices from a horizontal slice of each upright product mesh.
const SVG_NS = 'http://www.w3.org/2000/svg';

const TELEMETRY_FEEDS = {
  scooter: [
    '> [OK] MCU_SYNC 25.0 KM/H NOMINAL',
    '> [TX] GPS_LOCK 28.494°N 77.082°E',
    '> [OK] BMS_BUS 51.8V · SOC 94%',
    '> [IO] SIDESTAND_SNSR DEPLOYED',
    '> [TX] HEARTBEAT IN-DEL-01 14ms',
  ],
  swapStation: [
    '> [BAY] 9/9 SLOTS ONLINE · 2.0 kVA',
    '> [OK] THERMAL_LOOP 29.4°C OPTIMAL',
    '> [TX] RFID_AUTH READY · TLS 1.3',
    '> [OK] GRID_SYNC 230.4V 50.0Hz',
    '> [IO] DOOR_LOCKS VERIFIED SEALED',
  ],
  battery: [
    '> [CELL] LFP_16S BALANCED Δ8mV',
    '> [OK] PACK_TEMP 31.2°C · IP67',
    '> [TX] CYCLE_CNT 412 / 2000+',
    '> [OK] CHARGE_READY 1.50 kWh',
    '> [IO] CAN_BUS 500kbps ACTIVE',
  ],
};

export class TagOverlay {
  constructor(rootContainer, modelEntries, onTagClick) {
    this.root = rootContainer;
    this.modelEntries = modelEntries;
    this.onTagClick = onTagClick;

    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'baaz-leaders-svg');
    this.svg.setAttribute('aria-hidden', 'true');

    this.cardsLayer = document.createElement('div');
    this.portrait = matchMedia('(orientation: portrait) and (max-width: 1024px)');
    this.cardsLayer.className = 'baaz-tags-layer';

    const heading = document.createElement('h2');
    heading.className = 'baaz-picker-title';
    heading.textContent = 'Explore the lineup';
    this.cardsLayer.appendChild(heading);
    this.root.appendChild(this.svg);
    this.root.appendChild(this.cardsLayer);

    this.items = new Map();
    this._contourPoint = new THREE.Vector3();
    this._projVec = new THREE.Vector3();
    this._rectsDirty = true;
    this._containerRect = { left: 0, top: 0, width: 0, height: 0 };
    this._lastViewBox = '';

    this._resizeObserver = new ResizeObserver(() => {
      this._rectsDirty = true;
    });
    this._resizeObserver.observe(this.root);

    this._onWindowScrollOrResize = () => {
      this._rectsDirty = true;
    };
    window.addEventListener('resize', this._onWindowScrollOrResize, { passive: true });
    window.addEventListener('scroll', this._onWindowScrollOrResize, { passive: true });

    for (const product of PRODUCTS) {
      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('class', 'baaz-leader-group');

      const line = document.createElementNS(SVG_NS, 'polyline');
      line.setAttribute('class', 'baaz-leader-line');
      line.setAttribute('fill', 'none');

      const ring = document.createElementNS(SVG_NS, 'circle');
      ring.setAttribute('class', 'baaz-anchor-ring');
      ring.setAttribute('r', '7');

      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('class', 'baaz-anchor-dot');
      dot.setAttribute('r', '3.2');

      group.appendChild(line);
      group.appendChild(ring);
      group.appendChild(dot);
      this.svg.appendChild(group);

      const specsHtml = (product.specs || [])
        .map(
          (s) => `
            <span class="baaz-tag-spec-row">
              <span class="baaz-tag-spec-label">${s.label}</span>
              <span class="baaz-tag-spec-val">${s.value}</span>
            </span>
          `,
        )
        .join('');

      const feed = TELEMETRY_FEEDS[product.id];
      const telemetryHtml = feed
        ? `
          <span class="baaz-tag-telemetry">
            <span class="baaz-tag-telemetry-head">
              <span class="baaz-tag-telemetry-dot"></span>
              <span>STATUS // LIVE</span>
            </span>
            <span class="baaz-tag-telemetry-log" data-telemetry-log>
              <span class="baaz-tag-telemetry-line">${feed[0]}</span>
              <span class="baaz-tag-telemetry-line">${feed[1]}</span>
              <span class="baaz-tag-telemetry-line">${feed[2]}</span>
            </span>
          </span>
        `
        : '';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `baaz-tag baaz-tag--${product.tagSlot}`;
      card.dataset.productId = product.id;
      card.setAttribute('aria-label', `${product.title} — ${product.metric}`);
      card.innerHTML = `
        <span class="baaz-tag-eyebrow">${product.eyebrow}</span>
        <span class="baaz-tag-title">${product.title}</span>
        <span class="baaz-tag-box">
          <span class="baaz-tag-metric">${product.metric}</span>
          <span class="baaz-tag-cta">EXPLORE →</span>
        </span>
        <span class="baaz-tag-specs">${specsHtml}</span>
        ${telemetryHtml}
      `;

      card.addEventListener('click', (evt) => {
        evt.stopPropagation();
        if (this._isV1) return;
        this.onTagClick?.(product.id);
      });

      this.cardsLayer.appendChild(card);
      this._resizeObserver.observe(card);

      this.items.set(product.id, {
        product,
        group,
        line,
        ring,
        dot,
        card,
        eyebrowEl: card.querySelector('.baaz-tag-eyebrow'),
        titleEl: card.querySelector('.baaz-tag-title'),
        metricEl: card.querySelector('.baaz-tag-metric'),
        specsEl: card.querySelector('.baaz-tag-specs'),
        telemetryLines: Array.from(card.querySelectorAll('.baaz-tag-telemetry-line')),
        feed: feed || null,
        lastFeedTick: -1,
        cachedRect: { left: 0, top: 0, right: 0, height: 0 },
        lastClasses: {
          isActive: null,
          isSpotlighted: null,
          isCenterHero: null,
          isHiddenCenter: null,
          isDimmed: null,
          isDarkStage: null,
          isDigitalConstruct: null,
        },
        lastAx: '',
        lastAy: '',
        lastPoints: '',
      });
    }
    this._glitchTimer = null;
    this._glitchRaf = null;
    this._isV1 = false;
  }

  _updateSpecRows(specsEl, specs) {
    if (!specsEl) return;
    const list = specs || [];
    while (specsEl.children.length > list.length) {
      specsEl.lastElementChild.remove();
    }
    for (let i = 0; i < list.length; i++) {
      let row = specsEl.children[i];
      if (!row) {
        row = document.createElement('span');
        row.className = 'baaz-tag-spec-row';
        const lbl = document.createElement('span');
        lbl.className = 'baaz-tag-spec-label';
        const val = document.createElement('span');
        val.className = 'baaz-tag-spec-val';
        row.append(lbl, val);
        specsEl.appendChild(row);
      }
      const labelEl = row.firstElementChild;
      const valEl = row.lastElementChild;
      if (labelEl) labelEl.textContent = list[i].label;
      if (valEl) valEl.textContent = list[i].value;
    }
  }

  setGeneration(gen) {
    const isV1 = gen === '1.0';
    this._isV1 = isV1;
    const glitchCards = [];
    for (const item of this.items.values()) {
      item.card.style.cursor = isV1 ? 'default' : '';
      const p = item.product;
      if (!p.v1Title) continue;
      const eyebrow = isV1 ? (p.v1Eyebrow || p.eyebrow) : p.eyebrow;
      const title = isV1 ? p.v1Title : p.title;
      const metric = isV1 ? (p.v1Metric || p.metric) : p.metric;
      const specs = isV1 ? (p.v1Specs || p.specs) : p.specs;

      if (item.eyebrowEl) item.eyebrowEl.textContent = eyebrow;
      if (item.titleEl) item.titleEl.textContent = title;
      if (item.metricEl) item.metricEl.textContent = metric;
      this._updateSpecRows(item.specsEl, specs);
      item.card.setAttribute('aria-label', `${title} — ${metric}`);
      item.card.classList.remove('is-gen-glitch');
      glitchCards.push(item.card);
    }

    if (this._glitchRaf !== null) cancelAnimationFrame(this._glitchRaf);
    this._glitchRaf = requestAnimationFrame(() => {
      this._glitchRaf = null;
      for (const card of glitchCards) {
        card.classList.add('is-gen-glitch');
      }
    });

    clearTimeout(this._glitchTimer);
    this._glitchTimer = setTimeout(() => {
      for (const card of glitchCards) {
        card.classList.remove('is-gen-glitch');
      }
    }, 420);
    this._rectsDirty = true;
  }

  _refreshRects() {
    const cr = this.root.getBoundingClientRect();
    this._containerRect.left = cr.left;
    this._containerRect.top = cr.top;
    this._containerRect.width = cr.width;
    this._containerRect.height = cr.height;

    for (const item of this.items.values()) {
      const r = item.card.getBoundingClientRect();
      item.cachedRect.left = r.left;
      item.cachedRect.top = r.top;
      item.cachedRect.right = r.right;
      item.cachedRect.height = r.height;
    }
    this._rectsDirty = false;
  }

  update(camera, snapshot, spotlightMix, digitalMix = 0) {
    if (this._rectsDirty) {
      this._refreshRects();
    }

    const containerRect = this._containerRect;
    const width = containerRect.width;
    const height = containerRect.height;
    if (width <= 0 || height <= 0) return;

    const nextViewBox = `0 0 ${width} ${height}`;
    if (nextViewBox !== this._lastViewBox) {
      this.svg.setAttribute('viewBox', nextViewBox);
      this._lastViewBox = nextViewBox;
    }

    const isCenterStage = snapshot.state === INTERACTION_STATE.CENTER_STAGE;
    const isSpotlighted =
      snapshot.state === INTERACTION_STATE.SPOTLIGHTED || isCenterStage;
    const isPhoneDigital = digitalMix > 0.25;
    const isDarkStage = spotlightMix > 0.35;

    for (const [id, item] of this.items.entries()) {
      const entry = this.modelEntries[id];
      if (!entry) continue;

      const isActive = snapshot.activeId === id;
      const isCenterHero = isCenterStage && isActive;
      const isHiddenCenter = isCenterStage && !isActive;
      const isDigitalConstruct = isPhoneDigital && id !== 'phone';
      const isDimmed = !isHiddenCenter && isSpotlighted && !isActive && !isDigitalConstruct;
      const isSpotActive = isSpotlighted && isActive;

      const lc = item.lastClasses;
      let layoutClassChanged = false;
      if (lc.isActive !== isActive) {
        lc.isActive = isActive;
        item.card.classList.toggle('is-active', isActive);
        item.group.classList.toggle('is-active', isActive);
      }
      if (lc.isSpotlighted !== isSpotActive) {
        lc.isSpotlighted = isSpotActive;
        item.card.classList.toggle('is-spotlighted', isSpotActive);
        layoutClassChanged = true;
      }
      if (lc.isCenterHero !== isCenterHero) {
        lc.isCenterHero = isCenterHero;
        item.card.classList.toggle('is-center-hero', isCenterHero);
        item.group.classList.toggle('is-center-hero', isCenterHero);
        layoutClassChanged = true;
      }
      if (lc.isHiddenCenter !== isHiddenCenter) {
        lc.isHiddenCenter = isHiddenCenter;
        item.card.inert = isHiddenCenter;
        item.card.classList.toggle('is-hidden-center', isHiddenCenter);
        item.group.classList.toggle('is-hidden-center', isHiddenCenter);
      }
      if (lc.isDimmed !== isDimmed) {
        lc.isDimmed = isDimmed;
        item.card.classList.toggle('is-dimmed', isDimmed);
        item.group.classList.toggle('is-dimmed', isDimmed);
      }
      if (lc.isDarkStage !== isDarkStage) {
        lc.isDarkStage = isDarkStage;
        item.card.classList.toggle('is-dark-stage', isDarkStage);
        item.group.classList.toggle('is-dark-stage', isDarkStage);
      }
      if (lc.isDigitalConstruct !== isDigitalConstruct) {
        lc.isDigitalConstruct = isDigitalConstruct;
        item.card.classList.toggle('is-digital-construct', isDigitalConstruct);
        item.group.classList.toggle('is-digital-construct', isDigitalConstruct);
        layoutClassChanged = true;
      }

      if (isHiddenCenter || this.portrait.matches) continue;

      if (layoutClassChanged) {
        const r = item.card.getBoundingClientRect();
        item.cachedRect.left = r.left;
        item.cachedRect.top = r.top;
        item.cachedRect.right = r.right;
        item.cachedRect.height = r.height;
      }

      // Tick live scrolling console telemetry lines when HAWKEYE digital construct mode is active
      if (isDigitalConstruct && item.telemetryLines.length === 3 && item.feed) {
        const tick = Math.floor(performance.now() / 1150);
        if (tick !== item.lastFeedTick) {
          item.lastFeedTick = tick;
          const n = item.feed.length;
          item.telemetryLines[0].textContent = item.feed[tick % n];
          item.telemetryLines[1].textContent = item.feed[(tick + 1) % n];
          item.telemetryLines[2].textContent = item.feed[(tick + 2) % n];
          item.telemetryLines[2].classList.add('is-latest');
        }
      }

      const isLeftTag = item.product.tagSlot.startsWith('left');
      if (isCenterHero && contours[id]) {
        entry.group.updateWorldMatrix(true, false);
        let best = -Infinity;
        for (const point of contours[id]) {
          this._contourPoint.fromArray(point).applyMatrix4(entry.group.matrixWorld).project(camera);
          const score = this._contourPoint.x * (isLeftTag ? -1 : 1);
          if (score > best) {
            best = score;
            this._projVec.copy(this._contourPoint);
          }
        }
      } else {
        entry.anchorNode.getWorldPosition(this._projVec).project(camera);
      }

      const ax = (this._projVec.x * 0.5 + 0.5) * width;
      const ay = (-this._projVec.y * 0.5 + 0.5) * height;
      const axStr = ax.toFixed(1);
      const ayStr = ay.toFixed(1);

      if (axStr !== item.lastAx) {
        item.lastAx = axStr;
        item.dot.setAttribute('cx', axStr);
        item.ring.setAttribute('cx', axStr);
      }
      if (ayStr !== item.lastAy) {
        item.lastAy = ayStr;
        item.dot.setAttribute('cy', ayStr);
        item.ring.setAttribute('cy', ayStr);
      }

      const cardRect = item.cachedRect;
      const gap = 10;

      const tx = isLeftTag
        ? cardRect.right - containerRect.left + gap
        : cardRect.left - containerRect.left - gap;
      const ty = cardRect.top - containerRect.top + Math.min(46, cardRect.height * 0.34);

      const dy = ty - ay;
      const dx = tx - ax;
      const diag = Math.min(Math.abs(dx) * 0.48, Math.abs(dy) + 26);
      const ex = isLeftTag ? ax - diag : ax + diag;
      const ey = ty;

      const points =
        Math.abs(dx) > 36
          ? `${axStr},${ayStr} ${ex.toFixed(1)},${ey.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`
          : `${axStr},${ayStr} ${tx.toFixed(1)},${ty.toFixed(1)}`;

      if (points !== item.lastPoints) {
        item.lastPoints = points;
        item.line.setAttribute('points', points);
      }
    }
  }

  dispose() {
    if (this._glitchRaf !== null) cancelAnimationFrame(this._glitchRaf);
    clearTimeout(this._glitchTimer);
    this._resizeObserver.disconnect();
    window.removeEventListener('resize', this._onWindowScrollOrResize);
    window.removeEventListener('scroll', this._onWindowScrollOrResize);
    this.svg.remove();
    this.cardsLayer.remove();
  }
}

