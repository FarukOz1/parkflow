// Demo floor plan: opposing rows share one two-way aisle. A ramp connects
// adjacent floors at one end. All lengths are illustrative metres.
export function guidance(db, site, { entrance = 'west', floor, target, preference, mode, kind } = {}) {
  const { ramp = 'west', lift = 'east' } = site ?? {};
  const levels = db.levels.listWithCounts().map((level, depth) => {
    const spaces = db.spaces.byLevel(level.id).map(({ id, code, status, zone }) => ({
      id,
      code,
      status,
      zone,
      kind: site?.dedicated?.[id] ?? 'standard',
      column: /^[AB][1-6]$/.test(code) ? Number(code[1]) : null,
    }));
    return { id: level.id, name: level.name, depth, spaces, free: level.free_spaces ?? 0 };
  });
  // Walking starts at the lift on the parked floor. Never substitute a
  // different occupied bay if the car has left while the map is open.
  if (mode === 'walk') {
    const level = levels.find((l) => l.spaces.some((s) => s.id === target));
    const bay = level?.spaces.find((s) => s.id === target && s.column && s.status === 'occupied');
    const walk = bay ? (lift === 'west' ? bay.column : 7 - bay.column) * 3 : 0;
    const side = bay && (bay.zone === 'A') === (lift === 'west') ? 'left' : 'right';
    return {
      levels,
      ramp,
      lift,
      start: lift,
      rerouted: false,
      updatedAt: new Date().toISOString(),
      route: bay
        ? {
            id: bay.id,
            level: level.id,
            code: bay.code,
            column: bay.column,
            walk,
            distance: walk,
            from: lift,
            side,
            mode: 'walk',
            steps: [
              'Start at the ' + lift + ' lift on ' + level.id + '.',
              'Walk ' + walk + ' m along the aisle. ' + bay.code + ' is on your ' + side + '.',
            ],
          }
        : null,
    };
  }
  const required = ['accessible', 'ev'].includes(kind) ? kind : 'standard';
  const routes = [];
  const start = entrance === 'east' ? 'east' : 'west';
  for (const level of levels) {
    if (floor && floor !== level.id) continue;
    const from = level.depth ? ramp : start;
    for (const space of level.spaces) {
      if (space.kind !== required || space.status !== 'free' || !space.column) continue;
      const x = 3 * space.column;
      const aisle = from === 'west' ? x : 21 - x;
      const cross = level.depth && start !== ramp ? 21 : 0;
      const distance = cross + 30 * level.depth + aisle;
      const walk = lift === 'west' ? x : 21 - x;
      const side = (space.zone === 'A') === (from === 'west') ? 'left' : 'right';
      const steps = [];
      if (cross) steps.push('Cross the first aisle to the ' + ramp + ' ramp (21 m).');
      if (level.depth) steps.push('Take the ' + ramp + ' ramp to ' + level.id + '.');
      steps.push('Follow the aisle for ' + aisle + ' m. ' + space.code + ' is on your ' + side + '.');
      routes.push({
        mode: 'drive',
        id: space.id,
        level: level.id,
        code: space.code,
        column: space.column,
        distance,
        walk,
        from,
        side,
        steps,
      });
    }
  }
  routes.sort((a, b) => (preference === 'lift' ? a.walk - b.walk : 0) || a.distance - b.distance);
  const selected = routes.find((r) => r.id === target);
  return {
    levels,
    ramp,
    lift,
    start,
    route: selected ?? routes[0] ?? null,
    rerouted: Boolean(target && !selected),
    updatedAt: new Date().toISOString(),
  };
}
