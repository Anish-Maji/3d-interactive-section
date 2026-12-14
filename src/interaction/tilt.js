export function installTilt(container, interaction, wake) {
  const sensor = window.DeviceOrientationEvent;
  if (!sensor || !window.isSecureContext) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'baaz-tilt';
  container.appendChild(button);
  let enabled = false;
  let baseline = null;
  let receiving = false;
  let timer;
  let disposed = false;
  let lastMoveAt = 0;

  function reset() {
    baseline = null;
    interaction.rawParallax.set(0, 0);
  }
  function setEnabled(value, label) {
    enabled = value;
    receiving = false;
    clearTimeout(timer);
    reset();
    window.removeEventListener('deviceorientation', move);
    if (enabled) window.addEventListener('deviceorientation', move, { passive: true });
    button.textContent = label || (enabled ? 'Tilt on' : 'Enable tilt');
    button.setAttribute('aria-pressed', String(enabled));
  }
  function move({ beta, gamma }) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma) || document.hidden) return;
    if (!receiving) {
      receiving = true;
      button.textContent = 'Tilt on';
    }
    clearTimeout(timer);
    if (interaction.isModalOpen || interaction.getSnapshot().isCenterStage) {
      baseline = null;
      return;
    }
    baseline ??= { beta, gamma };
    const angle = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
    const dx = gamma - baseline.gamma;
    const dy = ((beta - baseline.beta + 540) % 360) - 180;
    const clamp = v => Math.max(-0.65, Math.min(0.65, v / 35));
    const x = clamp(dx * Math.cos(angle) + dy * Math.sin(angle));
    const y = clamp(dx * Math.sin(angle) - dy * Math.cos(angle));
    const now = performance.now();
    if (now - lastMoveAt < 32) return;
    if (Math.hypot(x - interaction.rawParallax.x, y - interaction.rawParallax.y) < 0.032) return;
    lastMoveAt = now;
    interaction.rawParallax.set(x, y);
    wake();
  }
  const needsPermission = typeof sensor.requestPermission === 'function';
  setEnabled(true, needsPermission ? 'Allow tilt' : undefined);
  const firstTouch = event => {
    if (!receiving && event.target !== button) button.onclick();
  };
  if (needsPermission) container.addEventListener('click', firstTouch, { capture: true, once: true });
  button.onclick = async () => {
    if (enabled && (receiving || !needsPermission)) {
      setEnabled(false);
      wake();
      return;
    }
    button.disabled = true;
    try {
      const granted = !sensor.requestPermission || await sensor.requestPermission() === 'granted';
      if (disposed) return;
      setEnabled(granted, granted ? undefined : 'Tilt blocked');
      if (granted) timer = setTimeout(() => setEnabled(false, 'Tilt unavailable'), 4000);
    } catch {
      setEnabled(false, 'Tilt unavailable');
    } finally {
      button.disabled = false;
    }
  };
  document.addEventListener('visibilitychange', reset);
  window.addEventListener('orientationchange', reset);
  return () => {
    container.removeEventListener('click', firstTouch, true);
    disposed = true;
    setEnabled(false);
    document.removeEventListener('visibilitychange', reset);
    window.removeEventListener('orientationchange', reset);
    button.remove();
  };
}
