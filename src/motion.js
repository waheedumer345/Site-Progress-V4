// Which way the phone is held, from gravity. Works even when Android's auto-rotate is off.
/** cb({ turn, lean, flat }): turn is 0, 90, -90 or 180 clockwise degrees that make things upright; lean is degrees off level. */
export function watchTurn(cb) {
  let turn = 0;
  const on = e => {
    const g = e.accelerationIncludingGravity;
    if (g?.x == null) return;
    const flat = Math.hypot(g.x, g.y) < 4;
    const a = Math.atan2(g.x, g.y) * 180 / Math.PI - (screen.orientation?.angle || 0);
    const near = Math.round(a / 90) * 90;
    // Switch only when clearly past the corner, so the picture does not flip back and forth at 45 degrees.
    if (!flat && Math.abs(a - near) < 32) turn = ((near + 540) % 360) - 180 || 0;
    if (turn === -180) turn = 180;
    cb({ turn, lean: a - near, flat });
  };
  addEventListener('devicemotion', on);
  return () => removeEventListener('devicemotion', on);
}
