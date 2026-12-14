import * as THREE from 'three';
import { PRODUCT_BY_ID, STAGE_CONFIG } from '../config/products.js';

export const INTERACTION_STATE = {
  IDLE: 'IDLE',
  CHARGING: 'CHARGING',
  SPOTLIGHTED: 'SPOTLIGHTED',
  CENTER_STAGE: 'CENTER_STAGE',
};

export class InteractionManager {
  constructor({ domElement, camera, productsGroup, hitProxies, onSelect, onConfirmRequest, getDragRotationLimits, isCenterStageDisabled }) {
    this.domElement = domElement;
    this.camera = camera;
    this.productsGroup = productsGroup;
    this.hitProxies = hitProxies || productsGroup.children;
    this.onSelect = onSelect;
    this.onConfirmRequest = onConfirmRequest;
    this.getDragRotationLimits = getDragRotationLimits || null;
    this.isCenterStageDisabled = isCenterStageDisabled || null;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.set(2);
    this.pointerNDC = new THREE.Vector2(99, 99);
    this.pointerClient = { x: 0, y: 0 };
    this.pointerActive = false;
    this.pointerType = 'mouse';

    this.rawParallax = new THREE.Vector2(0, 0);
    this.parallax = new THREE.Vector2(0, 0);

    this.state = INTERACTION_STATE.IDLE;
    this.activeId = null;
    this.chargeElapsedMs = 0;
    this.chargeProgress = 0;
    this.exitGraceMs = 0;
    this.downPos = null;

    // Center-stage drag-to-rotate state
    this.isDragging = false;
    this.lastDragX = 0;
    this.dragMoved = 0;
    this.dragRotationY = 0;
    this.targetDragRotationY = 0;
    this.isModalOpen = false;
    this.stickySpotlight = false;
    this._lastCursor = '';
    this._rayDirty = true;
    this._lastHitId = null;
    this._lastRayView = new THREE.Matrix4();
    this._snapshot = {
      state: this.state,
      activeId: this.activeId,
      outlineId: this.activeId,
      spotlightId: null,
      isCenterStage: false,
      isDragging: false,
      dragRotationY: 0,
      chargeProgress: 0,
      pointerClient: this.pointerClient,
      pointerActive: false,
      isTouch: false,
    };

    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerCancel = this._onPointerCancel.bind(this);
    this._onPointerLeave = this._onPointerLeave.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);

    domElement.addEventListener('pointermove', this._onPointerMove);
    domElement.addEventListener('pointerdown', this._onPointerDown);
    domElement.addEventListener('pointercancel', this._onPointerCancel);
    window.addEventListener('pointerup', this._onPointerUp);
    domElement.addEventListener('pointerleave', this._onPointerLeave);
    window.addEventListener('keydown', this._onKeyDown);
  }

  setModalOpen(open) {
    this.isModalOpen = Boolean(open);
    if (this.isModalOpen) {
      this.isDragging = false;
      this.downPos = null;
    }
  }

  exitCenterStage() {
    this._resetToIdle();
  }

  invalidateRaycast() {
    this._rayDirty = true;
  }

  _updatePointerCoords(evt) {
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((evt.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((evt.clientY - rect.top) / rect.height) * 2 - 1);

    this.pointerNDC.set(nx, ny);
    this.pointerClient.x = evt.clientX;
    this.pointerClient.y = evt.clientY;
    this.pointerType = evt.pointerType || 'mouse';
    this.pointerActive = true;
    this._rayDirty = true;

    if (this.pointerType !== 'touch' && this.state !== INTERACTION_STATE.CENTER_STAGE) {
      this.rawParallax.set(
        THREE.MathUtils.clamp(nx, -1, 1),
        THREE.MathUtils.clamp(ny, -1, 1),
      );
    }
  }

  _raycastProduct() {
    if (!this.pointerActive || this.hitProxies.length === 0) {
      this._lastHitId = null;
      return null;
    }
    if (!this._rayDirty && this._lastRayView.equals(this.camera.matrixWorld)) {
      return this._lastHitId;
    }
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitProxies, false);
    let hitId = null;
    for (let i = 0; i < hits.length; i++) {
      if (hits[i].object.userData?.productId) {
        hitId = hits[i].object.userData.productId;
        break;
      }
    }
    this._lastHitId = hitId;
    this._lastRayView.copy(this.camera.matrixWorld);
    this._rayDirty = false;
    return hitId;
  }

  _onPointerMove(evt) {
    if (evt.isPrimary === false || this.isModalOpen) return;
    this._updatePointerCoords(evt);

    if (this.state === INTERACTION_STATE.CENTER_STAGE && this.isDragging) {
      const dx = evt.clientX - this.lastDragX;
      this.lastDragX = evt.clientX;
      this.dragMoved += Math.abs(dx);
      this.targetDragRotationY += dx * 0.009;
      this._clampDragRotation();
    }
  }

  _clampDragRotation() {
    if (this.state !== INTERACTION_STATE.CENTER_STAGE || !this.getDragRotationLimits) return;
    const limits = this.getDragRotationLimits({ activeId: this.activeId });
    if (!limits) return;
    this.targetDragRotationY = THREE.MathUtils.clamp(this.targetDragRotationY, limits[0], limits[1]);
  }

  enforceDragRotationLimits() {
    if (this.state !== INTERACTION_STATE.CENTER_STAGE || !this.getDragRotationLimits) return;
    const limits = this.getDragRotationLimits({ activeId: this.activeId });
    if (!limits) return;
    const normalized = Math.atan2(
      Math.sin(this.targetDragRotationY),
      Math.cos(this.targetDragRotationY),
    );
    this.targetDragRotationY = THREE.MathUtils.clamp(normalized, limits[0], limits[1]);
  }

  _onPointerDown(evt) {
    if (evt.isPrimary === false) {
      this.downPos = null;
      this.isDragging = false;
      return;
    }
    if (this.isModalOpen || evt.button !== 0) return;
    this.domElement.setPointerCapture(evt.pointerId);
    this._updatePointerCoords(evt);
    this.downPos = { pointerId: evt.pointerId, x: evt.clientX, y: evt.clientY };

    if (this.state === INTERACTION_STATE.CENTER_STAGE) {
      this.isDragging = true;
      this.lastDragX = evt.clientX;
      this.dragMoved = 0;
    }
  }

  _onPointerUp(evt) {
    if (this.isModalOpen) return;
    if (!this.downPos || evt.pointerId !== this.downPos.pointerId) return;

    const movedDist = Math.hypot(evt.clientX - this.downPos.x, evt.clientY - this.downPos.y);
    const wasDragging = this.isDragging;
    this.downPos = null;
    this.isDragging = false;

    if (movedDist > 10 || (wasDragging && this.dragMoved > 10)) {
      return;
    }

    this._updatePointerCoords(evt);
    if (this.isCenterStageDisabled?.()) {
      if (this.state !== INTERACTION_STATE.IDLE || this.activeId !== null || this.exitGraceMs > 0) {
        this._resetToIdle();
      }
      return;
    }

    const hitId = this._raycastProduct();

    // In Center Stage mode: clicking the active hero opens confirmation; clicking outside exits
    if (this.state === INTERACTION_STATE.CENTER_STAGE) {
      if (hitId && hitId === this.activeId) {
        if (this.onConfirmRequest) {
          this.onConfirmRequest(this.activeId);
        } else {
          this.onSelect?.(this.activeId);
        }
      } else {
        this._resetToIdle();
      }
      return;
    }

    // In sticky SPOTLIGHTED mode (e.g. clicked HAWKEYE): clicking active opens confirm/select; clicking outside exits
    if (this.state === INTERACTION_STATE.SPOTLIGHTED && this.stickySpotlight) {
      if (hitId && hitId === this.activeId) {
        if (this.onConfirmRequest) {
          this.onConfirmRequest(this.activeId);
        } else {
          this.onSelect?.(this.activeId);
        }
      } else {
        this._resetToIdle();
      }
      return;
    }

    // Click on any product enters Center Stage or HAWKEYE hover state directly (no immediate redirect!)
    if (hitId) {
      this.inspectProduct(hitId);
    } else if (this.pointerType === 'touch') {
      this._resetToIdle();
    }
  }

  inspectProduct(productId) {
    if (this.isCenterStageDisabled?.()) {
      this._resetToIdle();
      return;
    }
    const cfg = PRODUCT_BY_ID[productId];
    this.activeId = productId;
    this.chargeElapsedMs = STAGE_CONFIG.dwellDurationMs;
    this.chargeProgress = 1;
    this.dragRotationY = 0;
    this.targetDragRotationY = 0;
    this._rayDirty = true;
    if (cfg?.centerStageEnabled) {
      this.state = INTERACTION_STATE.CENTER_STAGE;
      this.stickySpotlight = false;
    } else {
      this.state = INTERACTION_STATE.SPOTLIGHTED;
      this.stickySpotlight = true;
    }
  }

  _onPointerCancel(evt) {
    if (this.downPos?.pointerId !== evt.pointerId) return;
    this.downPos = null;
    this.isDragging = false;
    this.pointerActive = false;
    this._rayDirty = true;
    this.rawParallax.set(0, 0);
  }

  _onPointerLeave() {
    if (this.pointerType === 'touch') return;
    if (
      this.state === INTERACTION_STATE.CENTER_STAGE ||
      (this.state === INTERACTION_STATE.SPOTLIGHTED && this.stickySpotlight)
    ) {
      return;
    }
    this.pointerActive = false;
    this._rayDirty = true;
    this.pointerNDC.set(99, 99);
    this.rawParallax.set(0, 0);
  }

  _onKeyDown(evt) {
    if (
      evt.key === 'Escape' &&
      (this.state === INTERACTION_STATE.CENTER_STAGE || this.stickySpotlight) &&
      !this.isModalOpen
    ) {
      this._resetToIdle();
    }
  }

  _resetToIdle() {
    this.state = INTERACTION_STATE.IDLE;
    this.activeId = null;
    this.chargeElapsedMs = 0;
    this.chargeProgress = 0;
    this.exitGraceMs = 0;
    this.isDragging = false;
    this.stickySpotlight = false;
    this.dragRotationY = 0;
    this.targetDragRotationY = 0;
    this._rayDirty = true;
  }

  selectProduct(productId) {
    if (productId) this.onSelect?.(productId);
  }

  _setCursor(cursor) {
    if (cursor !== this._lastCursor) {
      this._lastCursor = cursor;
      this.domElement.style.cursor = cursor;
    }
  }

  get isAnimating() {
    if (this.state === INTERACTION_STATE.CHARGING || this.exitGraceMs > 0) {
      return true;
    }
    if (Math.abs(this.targetDragRotationY - this.dragRotationY) > 1e-4) {
      return true;
    }
    return this.parallax.distanceToSquared(this.rawParallax) > 1e-6;
  }

  update(dtSeconds) {
    const centerStageDisabled = Boolean(this.isCenterStageDisabled?.());
    if (centerStageDisabled && (this.state !== INTERACTION_STATE.IDLE || this.activeId !== null || this.exitGraceMs > 0)) {
      this._resetToIdle();
    }

    // Damped cursor parallax (settles gently toward neutral during center-stage inspection)
    if (this.state === INTERACTION_STATE.CENTER_STAGE) {
      this.rawParallax.set(0, 0);
    }
    if (this.parallax.distanceToSquared(this.rawParallax) > 1e-7) {
      const pAlpha = 1 - Math.exp(-STAGE_CONFIG.parallax.damping * dtSeconds);
      this.parallax.lerp(this.rawParallax, pAlpha);
      if (this.parallax.distanceToSquared(this.rawParallax) <= 1e-7) {
        this.parallax.copy(this.rawParallax);
      }
    }

    // Smooth inertia on drag-to-rotate
    const dragDiff = this.targetDragRotationY - this.dragRotationY;
    if (Math.abs(dragDiff) > 1e-4) {
      const dragAlpha = 1 - Math.exp(-10.0 * dtSeconds);
      this.dragRotationY += dragDiff * dragAlpha;
    } else {
      this.dragRotationY = this.targetDragRotationY;
    }

    // Touch performs its hit test on release. It has no hover cursor to update.
    if (this.pointerType === 'touch') return this.getSnapshot();

    if (centerStageDisabled) {
      this._setCursor('default');
      return this.getSnapshot();
    }

    // Center Stage is sticky until user clicks outside or presses Esc
    if (this.state === INTERACTION_STATE.CENTER_STAGE) {
      if (this.isDragging) {
        this._setCursor('grabbing');
      } else {
        const hitId = this._raycastProduct();
        this._setCursor(hitId === this.activeId ? 'pointer' : 'grab');
      }
      return this.getSnapshot();
    }

    // Sticky clicked HAWKEYE spotlight stays active until user clicks outside or presses Esc
    if (this.state === INTERACTION_STATE.SPOTLIGHTED && this.stickySpotlight) {
      const hitId = this._raycastProduct();
      this._setCursor(hitId === this.activeId ? 'pointer' : 'default');
      return this.getSnapshot();
    }

    const dtMs = dtSeconds * 1000;
    const hitId = this._raycastProduct();

    if (hitId) {
      this.exitGraceMs = 0;

      if (hitId !== this.activeId) {
        this.activeId = hitId;
        this.state = INTERACTION_STATE.CHARGING;
        this.chargeElapsedMs = 0;
        this.chargeProgress = 0;
      } else if (this.state === INTERACTION_STATE.CHARGING) {
        this.chargeElapsedMs = Math.min(STAGE_CONFIG.dwellDurationMs, this.chargeElapsedMs + dtMs);
        this.chargeProgress = this.chargeElapsedMs / STAGE_CONFIG.dwellDurationMs;

        if (this.chargeElapsedMs >= STAGE_CONFIG.dwellDurationMs) {
          const cfg = PRODUCT_BY_ID[this.activeId];
          if (cfg?.centerStageEnabled) {
            this.state = INTERACTION_STATE.CENTER_STAGE;
            this.dragRotationY = 0;
            this.targetDragRotationY = 0;
          } else {
            // HAWKEYE stack stays in normal dark-stage + digital construct hover mode
            this.state = INTERACTION_STATE.SPOTLIGHTED;
          }
          this.chargeProgress = 1;
        }
      }
    } else if (this.activeId !== null) {
      this.exitGraceMs += dtMs;
      if (this.exitGraceMs >= STAGE_CONFIG.hoverExitGraceMs || !this.pointerActive) {
        this._resetToIdle();
      }
    }

    this._setCursor(this.activeId ? 'pointer' : 'default');

    return this.getSnapshot();
  }

  getSnapshot() {
    const isCenterStage = this.state === INTERACTION_STATE.CENTER_STAGE;
    const isSpotlighted =
      this.state === INTERACTION_STATE.SPOTLIGHTED || isCenterStage;
    const snap = this._snapshot;
    snap.state = this.state;
    snap.activeId = this.activeId;
    snap.outlineId = this.activeId;
    snap.spotlightId = isSpotlighted ? this.activeId : null;
    snap.isCenterStage = isCenterStage;
    snap.isDragging = this.isDragging;
    snap.dragRotationY = this.dragRotationY;
    snap.chargeProgress = this.chargeProgress;
    snap.pointerActive = this.pointerActive;
    snap.isTouch = this.pointerType === 'touch';
    return snap;
  }

  dispose() {
    this.domElement.removeEventListener('pointermove', this._onPointerMove);
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    this.domElement.removeEventListener('pointercancel', this._onPointerCancel);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.domElement.removeEventListener('pointerleave', this._onPointerLeave);
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
