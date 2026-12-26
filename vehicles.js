/* IRONWRECK — 5 Detailed 3D Combat Vehicles & Catalog */
window.IRONWRECK = window.IRONWRECK || {};

(function (IW) {
  IW.PAINTS = [
    { id: 'tungsten', name: 'Tungsten', hex: 0xc2c8d1, css: '#c2c8d1' },
    { id: 'crimson', name: 'Crimson', hex: 0xb92222, css: '#b92222' },
    { id: 'amber', name: 'Desert Amber', hex: 0xd98416, css: '#d98416' },
    { id: 'cobalt', name: 'Steel Cobalt', hex: 0x22558f, css: '#22558f' },
    { id: 'olive', name: 'Tactical Olive', hex: 0x4b5c3b, css: '#4b5c3b' },
    { id: 'obsidian', name: 'Obsidian', hex: 0x22262d, css: '#22262d' },
  ];

  IW.VEHICLES = [
    {
      id: 'muscle',
      name: 'V8 INTERCEPTOR',
      className: 'MUSCLE CLASS',
      desc: 'Aggressive fastback brawler with supercharger blower, chrome bullbar, and overdrive boost.',
      maxSpeed: 43, // m/s (~155 km/h)
      displaySpeed: 155,
      accel: 30,
      accelStat: 78,
      handling: 2.35,
      handlingStat: 74,
      brake: 38,
      hp: 1000,
      weight: 1.8,
      pitchMult: 0.92,
      defaultPaint: 0xb92222,
      specialName: 'OVERDRIVE',
      specialDesc: '+35% top speed and rapid fire for 4.5s.',
      specialCd: 14,
      length: 4.9,
      width: 2.1,
      wheelRadius: 0.42,
      wheelWidth: 0.34,
      wheelX: 0.98,
      wheelFrontZ: 1.56,
      wheelRearZ: -1.48,
      turretY: 1.48,
      turretZ: -0.15,
    },
    {
      id: 'sports',
      name: 'VIPER GT-X',
      className: 'SPORTS COUPE',
      desc: 'Low-slung aero wedge with razor turn-in, twin carbon wing, and blistering nitro dash.',
      maxSpeed: 52.5, // ~189 km/h
      displaySpeed: 189,
      accel: 37,
      accelStat: 90,
      handling: 2.75,
      handlingStat: 90,
      brake: 44,
      hp: 820,
      weight: 1.45,
      pitchMult: 1.18,
      defaultPaint: 0x22558f,
      specialName: 'NITRO DASH',
      specialDesc: 'Instant forward impulse burst with evasion shock.',
      specialCd: 11,
      length: 4.75,
      width: 2.16,
      wheelRadius: 0.39,
      wheelWidth: 0.36,
      wheelX: 1.0,
      wheelFrontZ: 1.5,
      wheelRearZ: -1.42,
      turretY: 1.24,
      turretZ: -0.22,
    },
    {
      id: 'tank',
      name: 'TITAN MK-IV',
      className: 'HEAVY ARMOR',
      desc: 'Armored war rig with sloped ERA plates, spiked plow ram, and devastating collision mass.',
      maxSpeed: 33, // ~119 km/h
      displaySpeed: 119,
      accel: 21,
      accelStat: 54,
      handling: 1.75,
      handlingStat: 56,
      brake: 32,
      hp: 1450,
      weight: 3.4,
      pitchMult: 0.68,
      defaultPaint: 0x4b5c3b,
      specialName: 'ARMOR AEGIS',
      specialDesc: '70% damage reduction for 5s + kinetic pushback.',
      specialCd: 16,
      length: 5.35,
      width: 2.45,
      wheelRadius: 0.56,
      wheelWidth: 0.44,
      wheelX: 1.16,
      wheelFrontZ: 1.72,
      wheelRearZ: -1.62,
      turretY: 1.98,
      turretZ: -0.1,
    },
    {
      id: 'suv',
      name: 'NOMAD 4X4',
      className: 'OFF-ROAD SUV',
      desc: 'Lifted combat utility rig with knobby mud tires, roof spare, and emergency field repair.',
      maxSpeed: 39.5, // ~142 km/h
      displaySpeed: 142,
      accel: 27,
      accelStat: 70,
      handling: 2.45,
      handlingStat: 82,
      brake: 36,
      hp: 1180,
      weight: 2.35,
      pitchMult: 0.84,
      defaultPaint: 0xd98416,
      specialName: 'FIELD REPAIR',
      specialDesc: 'Emergency weld restores +280 HP immediately.',
      specialCd: 18,
      length: 4.85,
      width: 2.18,
      wheelRadius: 0.52,
      wheelWidth: 0.39,
      wheelX: 1.05,
      wheelFrontZ: 1.54,
      wheelRearZ: -1.52,
      turretY: 1.92,
      turretZ: -0.25,
    },
    {
      id: 'supercar',
      name: 'APEX RS-9',
      className: 'HYPERCAR',
      desc: 'Mid-engine carbon predator with extreme top speed and close-range EMP disruption pulse.',
      maxSpeed: 58.5, // ~211 km/h
      displaySpeed: 211,
      accel: 42,
      accelStat: 98,
      handling: 2.9,
      handlingStat: 95,
      brake: 48,
      hp: 720,
      weight: 1.25,
      pitchMult: 1.32,
      defaultPaint: 0xc2c8d1,
      specialName: 'EMP PULSE',
      specialDesc: 'Blasts energy shockwave: slows enemy & pops mines.',
      specialCd: 15,
      length: 4.82,
      width: 2.22,
      wheelRadius: 0.38,
      wheelWidth: 0.38,
      wheelX: 1.04,
      wheelFrontZ: 1.54,
      wheelRearZ: -1.46,
      turretY: 1.18,
      turretZ: -0.18,
    },
  ];

  IW.getVehicleSpec = function (id) {
    return IW.VEHICLES.find((v) => v.id === id) || IW.VEHICLES[0];
  };

  function makeExtrudedProfile(points, width, bevel) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      shape.lineTo(points[i][0], points[i][1]);
    }
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: bevel || 0.08,
      bevelSize: bevel || 0.07,
      bevelSegments: 2,
    });
    // Center on X (depth) and align profile X -> +Z (forward), profile Y -> +Y (up)
    geom.translate(0, 0, -width * 0.5);
    geom.rotateY(-Math.PI * 0.5);
    geom.computeVertexNormals();
    return geom;
  }

  function createDetailedWheel(radius, width, tex, rimColor) {
    const group = new THREE.Group();
    const spinGroup = new THREE.Group();
    group.add(spinGroup);

    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x1b1d20,
      map: tex.tire.map,
      bumpMap: tex.tire.bumpMap,
      bumpScale: 0.04,
      roughness: 0.9,
      metalness: 0.08,
    });

    // Main tire cylinder rotated so axis is X
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
    tireGeo.rotateZ(Math.PI * 0.5);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);

    // Sidewall beveled bulge
    const rimRadius = radius * 0.62;
    const rimMat = new THREE.MeshStandardMaterial({
      color: rimColor || 0xb5bcc7,
      metalness: 0.88,
      roughness: 0.24,
    });
    const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width + 0.02, 16);
    barrelGeo.rotateZ(Math.PI * 0.5);
    const barrel = new THREE.Mesh(barrelGeo, rimMat);
    spinGroup.add(barrel);

    // Dark recess inside rim
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x121417, roughness: 0.7, metalness: 0.5 });
    const innerGeo = new THREE.CylinderGeometry(rimRadius * 0.82, rimRadius * 0.82, width + 0.03, 14);
    innerGeo.rotateZ(Math.PI * 0.5);
    spinGroup.add(new THREE.Mesh(innerGeo, innerMat));

    // 5 crisp alloy spokes on both sides
    const spokeGeo = new THREE.BoxGeometry(width + 0.04, rimRadius * 1.56, 0.055);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (i * Math.PI) / 3;
      spinGroup.add(spoke);
    }

    // Glowing brake caliper visible on inner hub
    const calGeo = new THREE.BoxGeometry(width * 0.55, radius * 0.34, radius * 0.24);
    const calMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.45 });
    const caliper = new THREE.Mesh(calGeo, calMat);
    caliper.position.set(0, radius * 0.12, -radius * 0.34);
    group.add(caliper);

    return { group, spinGroup, baseY: radius };
  }

  function createTurret(tex, matDark, matSteel, isHeavy) {
    const turret = new THREE.Group();
    const scale = isHeavy ? 1.28 : 1.0;

    // Armored base ring
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * scale, 0.52 * scale, 0.18 * scale, 12), matDark);
    base.castShadow = true;
    turret.add(base);

    // Gun housing block
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.68 * scale, 0.32 * scale, 0.78 * scale), matSteel);
    housing.position.set(0, 0.2 * scale, -0.05 * scale);
    housing.castShadow = true;
    turret.add(housing);

    // Twin Vulcan barrels
    const barrelGeo = new THREE.CylinderGeometry(0.045 * scale, 0.052 * scale, 1.32 * scale, 10);
    barrelGeo.rotateX(Math.PI * 0.5);
    const bLeft = new THREE.Mesh(barrelGeo, matDark);
    bLeft.position.set(-0.14 * scale, 0.2 * scale, 0.76 * scale);
    bLeft.castShadow = true;
    const bRight = bLeft.clone();
    bRight.position.x = 0.14 * scale;
    turret.add(bLeft, bRight);

    // Barrel clamp
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.4 * scale, 0.12 * scale, 0.1 * scale), matDark);
    clamp.position.set(0, 0.2 * scale, 1.08 * scale);
    turret.add(clamp);

    // Side Rocket Pod (left side)
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.28 * scale, 0.26 * scale, 0.72 * scale), new THREE.MeshStandardMaterial({
      color: 0x3b3f44, metalness: 0.65, roughness: 0.45,
    }));
    pod.position.set(-0.48 * scale, 0.24 * scale, 0.05 * scale);
    pod.castShadow = true;
    turret.add(pod);
    // Rocket tips peeking out
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.4 });
    const tipGeo = new THREE.ConeGeometry(0.045 * scale, 0.12 * scale, 8);
    tipGeo.rotateX(Math.PI * 0.5);
    for (const oy of [-0.055, 0.055]) {
      for (const ox of [-0.055, 0.055]) {
        const tip = new THREE.Mesh(tipGeo, tipMat);
        tip.position.set(-0.48 * scale + ox * scale, 0.24 * scale + oy * scale, 0.42 * scale);
        turret.add(tip);
      }
    }

    // Right Plasma Energy Rail
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2 * scale, 0.22 * scale, 0.88 * scale), matDark);
    rail.position.set(0.46 * scale, 0.24 * scale, 0.14 * scale);
    turret.add(rail);
    const coilMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.5, roughness: 0.2,
    });
    const coil = new THREE.Mesh(new THREE.BoxGeometry(0.08 * scale, 0.08 * scale, 0.72 * scale), coilMat);
    coil.position.set(0.46 * scale, 0.28 * scale, 0.18 * scale);
    turret.add(coil);

    // Muzzle flash sprite + dynamic muzzle point light
    const muzzleSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex.muzzleGlow,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }));
    muzzleSprite.position.set(0, 0.2 * scale, 1.56 * scale);
    muzzleSprite.scale.set(1.25 * scale, 1.25 * scale, 1);
    turret.add(muzzleSprite);

    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.set(0, 0.2 * scale, 1.55 * scale);
    turret.add(muzzlePoint);

    return { turret, muzzleSprite, muzzlePoint, bLeft, bRight, coilMat };
  }

  IW.buildVehicleMesh = function (vehicleId, paintHex, tex) {
    const spec = IW.getVehicleSpec(vehicleId);
    const root = new THREE.Group();
    const chassis = new THREE.Group(); // suspension bounce/pitch/roll pivots this
    root.add(chassis);

    const bodyColor = paintHex !== undefined ? paintHex : spec.defaultPaint;

    const matPaint = new THREE.MeshStandardMaterial({
      color: bodyColor,
      metalness: 0.76,
      roughness: 0.24,
      roughnessMap: tex.paintRough,
      envMapIntensity: 1.35,
    });
    const matDark = new THREE.MeshStandardMaterial({
      color: 0x16191e,
      metalness: 0.5,
      roughness: 0.58,
    });
    const matCarbon = new THREE.MeshStandardMaterial({
      color: 0x262a30,
      map: tex.carbon,
      metalness: 0.58,
      roughness: 0.34,
    });
    const matSteel = new THREE.MeshStandardMaterial({
      color: 0x808894,
      metalness: 0.84,
      roughness: 0.3,
    });
    const matGlass = new THREE.MeshStandardMaterial({
      color: 0x0b121b,
      metalness: 0.94,
      roughness: 0.06,
      envMapIntensity: 1.8,
    });
    const matHeadlight = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffe49e,
      emissiveIntensity: 2.2,
      roughness: 0.1,
    });
    const matTaillight = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xd91111,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    const matFlame = new THREE.MeshBasicMaterial({
      color: 0xffa629,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Sculpted profile body per vehicle class
    let bodyGeo;
    if (spec.id === 'muscle') {
      // Classic wide aggressive fastback
      bodyGeo = makeExtrudedProfile([
        [-2.35, 0.34], [2.35, 0.34], [2.42, 0.68], [2.25, 0.94],
        [0.95, 1.0], [0.35, 1.38], [-0.92, 1.38], [-1.75, 1.02], [-2.38, 0.98],
      ], 1.88, 0.08);
      const body = new THREE.Mesh(bodyGeo, matPaint);
      body.castShadow = true; body.receiveShadow = true;
      chassis.add(body);

      // Raised supercharger blower scoop
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, 0.85), matSteel);
      blower.position.set(0, 1.08, 1.32);
      chassis.add(blower);
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.26), matDark);
      scoop.position.set(0, 1.14, 1.72);
      chassis.add(scoop);

      // Heavy front chrome bullbar
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.32, 0.24), matSteel);
      bullbar.position.set(0, 0.56, 2.5);
      bullbar.castShadow = true;
      chassis.add(bullbar);

      // Dual racing stripes
      const stripeGeo = new THREE.BoxGeometry(0.18, 0.02, 4.55);
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.4 });
      const s1 = new THREE.Mesh(stripeGeo, stripeMat); s1.position.set(-0.22, 1.01, 0);
      const s2 = s1.clone(); s2.position.x = 0.22;
      chassis.add(s1, s2);

      // Ducktail rear spoiler
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.28), matCarbon);
      wing.position.set(0, 1.08, -2.32);
      wing.rotation.x = 0.35;
      chassis.add(wing);

    } else if (spec.id === 'sports') {
      // Sleek low wedge coupe
      bodyGeo = makeExtrudedProfile([
        [-2.28, 0.28], [2.25, 0.26], [2.36, 0.54], [1.95, 0.78],
        [0.82, 0.88], [0.18, 1.18], [-0.88, 1.16], [-1.62, 0.92], [-2.3, 0.88],
      ], 1.98, 0.09);
      const body = new THREE.Mesh(bodyGeo, matPaint);
      body.castShadow = true; body.receiveShadow = true;
      chassis.add(body);

      // Carbon hood insert & front splitter
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.08, 0.44), matCarbon);
      splitter.position.set(0, 0.24, 2.26);
      chassis.add(splitter);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.04, 1.15), matCarbon);
      hood.position.set(0, 0.83, 1.38);
      hood.rotation.x = 0.11;
      chassis.add(hood);

      // Swan-neck GT rear wing
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.08, 0.42), matCarbon);
      wing.position.set(0, 1.24, -2.18);
      wing.castShadow = true;
      chassis.add(wing);
      for (const sx of [-0.62, 0.62]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.24), matDark);
        strut.position.set(sx, 1.05, -2.12);
        chassis.add(strut);
      }

    } else if (spec.id === 'tank') {
      // Heavy armored war rig
      bodyGeo = makeExtrudedProfile([
        [-2.58, 0.44], [2.52, 0.44], [2.62, 1.08], [1.9, 1.34],
        [0.85, 1.4], [0.42, 1.88], [-1.52, 1.88], [-2.18, 1.36], [-2.6, 1.28],
      ], 2.26, 0.06);
      const body = new THREE.Mesh(bodyGeo, matPaint);
      body.castShadow = true; body.receiveShadow = true;
      chassis.add(body);

      // Sloped armored plow ram
      const plow = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.68, 0.44), matDark);
      plow.position.set(0, 0.58, 2.7);
      plow.rotation.x = -0.35;
      plow.castShadow = true;
      chassis.add(plow);
      // Hazard stripe bumper beam
      const hBeam = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.2, 0.12), new THREE.MeshStandardMaterial({
        map: tex.barrier.map, roughness: 0.7, metalness: 0.25,
      }));
      hBeam.position.set(0, 0.92, 2.66);
      chassis.add(hBeam);

      // Side reactive armor plates
      for (const sx of [-1.22, 1.22]) {
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 3.6), matDark);
        skirt.position.set(sx, 0.88, -0.05);
        skirt.castShadow = true;
        chassis.add(skirt);
      }
      // Roof roll-cage bars
      const rack = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 2.0), matSteel);
      rack.position.set(0, 1.94, -0.52);
      chassis.add(rack);

    } else if (spec.id === 'suv') {
      // Rugged lifted off-road SUV
      bodyGeo = makeExtrudedProfile([
        [-2.32, 0.46], [2.28, 0.46], [2.36, 0.98], [2.1, 1.18],
        [0.9, 1.22], [0.46, 1.82], [-1.92, 1.82], [-2.32, 1.22],
      ], 2.02, 0.08);
      const body = new THREE.Mesh(bodyGeo, matPaint);
      body.castShadow = true; body.receiveShadow = true;
      chassis.add(body);

      // Bullbar + LED roof lightbar
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 0.2), matDark);
      bar.position.set(0, 0.82, 2.42);
      chassis.add(bar);
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.12), matHeadlight);
      ledBar.position.set(0, 1.88, 0.45);
      chassis.add(ledBar);

      // Roof rack + rear spare tire
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.1, 1.95), matDark);
      rack.position.set(0, 1.88, -0.78);
      chassis.add(rack);
      const spareGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.3, 16);
      spareGeo.rotateX(Math.PI * 0.5);
      const spare = new THREE.Mesh(spareGeo, matDark);
      spare.position.set(0, 1.12, -2.44);
      spare.castShadow = true;
      chassis.add(spare);

      // Fender flares
      for (const sx of [-1.05, 1.05]) {
        const flare = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 4.3), matDark);
        flare.position.set(sx, 0.68, 0);
        chassis.add(flare);
      }

    } else {
      // Hyper Supercar (APEX RS-9)
      bodyGeo = makeExtrudedProfile([
        [-2.32, 0.24], [2.28, 0.22], [2.4, 0.46], [1.86, 0.72],
        [0.78, 0.82], [0.05, 1.12], [-0.95, 1.1], [-1.72, 0.88], [-2.35, 0.84],
      ], 2.06, 0.08);
      const body = new THREE.Mesh(bodyGeo, matPaint);
      body.castShadow = true; body.receiveShadow = true;
      chassis.add(body);

      // Aggressive carbon splitter & side aero skirts
      const split = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.07, 0.48), matCarbon);
      split.position.set(0, 0.22, 2.3);
      chassis.add(split);
      for (const sx of [-1.08, 1.08]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.4), matCarbon);
        blade.position.set(sx, 0.28, 0);
        chassis.add(blade);
      }
      // Shark fin spine
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 1.15), matCarbon);
      fin.position.set(0, 1.18, -1.25);
      chassis.add(fin);
      // Wide hyper rear wing
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.08, 0.48), matCarbon);
      wing.position.set(0, 1.24, -2.26);
      wing.castShadow = true;
      chassis.add(wing);
      for (const sx of [-0.74, 0.74]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.28), matCarbon);
        s.position.set(sx, 1.04, -2.18);
        chassis.add(s);
      }
    }

    // Dark tinted reflective cabin glass wrap
    const cabinW = spec.width * 0.76;
    const cabinH = spec.id === 'suv' || spec.id === 'tank' ? 0.54 : 0.36;
    const cabinL = spec.id === 'suv' ? 2.25 : spec.id === 'tank' ? 1.8 : 1.72;
    const cabinY = spec.turretY - cabinH * 0.58;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinL), matGlass);
    cabin.position.set(0, cabinY, spec.id === 'suv' ? -0.36 : -0.18);
    chassis.add(cabin);

    // Side mirrors
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.16), matDark);
      m.position.set(sx * (spec.width * 0.5), cabinY - 0.06, 0.48);
      chassis.add(m);
    }

    // Headlights + subtle volumetric headlight beam cones
    const hlY = spec.id === 'tank' || spec.id === 'suv' ? 0.96 : 0.64;
    const hlZ = spec.length * 0.5 - 0.06;
    const hlX = spec.width * 0.34;
    const hlGeo = new THREE.BoxGeometry(0.42, 0.14, 0.12);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.09,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.ConeGeometry(1.15, 7.2, 10, 1, true);
    beamGeo.rotateX(Math.PI * 0.5);
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(hlGeo, matHeadlight);
      hl.position.set(sx * hlX, hlY, hlZ);
      chassis.add(hl);

      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(sx * hlX, hlY - 0.18, hlZ + 3.6);
      chassis.add(beam);
    }

    // Front radiator grille
    const grille = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.44, 0.24, 0.1), matDark);
    grille.position.set(0, hlY - 0.12, hlZ + 0.01);
    chassis.add(grille);

    // Taillights & brake glow
    const tlZ = -spec.length * 0.5 + 0.04;
    const tlGeo = new THREE.BoxGeometry(0.56, 0.14, 0.12);
    for (const sx of [-1, 1]) {
      const tl = new THREE.Mesh(tlGeo, matTaillight);
      tl.position.set(sx * hlX, hlY + 0.08, tlZ);
      chassis.add(tl);
    }

    // Exhaust pipes + boost flames
    const exhaustFlames = [];
    const pipeGeo = new THREE.CylinderGeometry(0.08, 0.095, 0.34, 10);
    pipeGeo.rotateX(Math.PI * 0.5);
    const flameGeo = new THREE.ConeGeometry(0.14, 1.35, 8);
    flameGeo.rotateX(-Math.PI * 0.5);
    for (const sx of [-0.45, 0.45]) {
      const pipe = new THREE.Mesh(pipeGeo, matSteel);
      pipe.position.set(sx, 0.38, tlZ - 0.08);
      chassis.add(pipe);

      const flame = new THREE.Mesh(flameGeo, matFlame.clone());
      flame.position.set(sx, 0.38, tlZ - 0.85);
      chassis.add(flame);
      exhaustFlames.push(flame);
    }

    // Grounded underbody shadow plate
    const under = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.86, 0.16, spec.length * 0.82), matDark);
    under.position.set(0, spec.wheelRadius * 0.65, 0);
    chassis.add(under);

    // 4 Detailed Wheels (front steer + all spin + suspension offset)
    const wheelOffsets = [
      { x: -spec.wheelX, z: spec.wheelFrontZ, front: true },
      { x: spec.wheelX, z: spec.wheelFrontZ, front: true },
      { x: -spec.wheelX, z: spec.wheelRearZ, front: false },
      { x: spec.wheelX, z: spec.wheelRearZ, front: false },
    ];
    const wheels = wheelOffsets.map((wo) => {
      const w = createDetailedWheel(spec.wheelRadius, spec.wheelWidth, tex, spec.id === 'tank' ? 0x52575d : 0xc5ccd6);
      w.group.position.set(wo.x, spec.wheelRadius, wo.z);
      w.front = wo.front;
      w.side = wo.x < 0 ? -1 : 1;
      root.add(w.group);
      return w;
    });

    // Roof Combat Turret
    const turretObj = createTurret(tex, matDark, matSteel, spec.id === 'tank');
    turretObj.turret.position.set(0, spec.turretY, spec.turretZ);
    chassis.add(turretObj.turret);

    // Shield energy dome (shown when shield power-up or AEGIS active)
    const shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(spec.length * 0.56, 20, 14),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shieldDome.scale.set(0.86, 0.68, 1.08);
    shieldDome.position.set(0, spec.turretY * 0.65, 0);
    chassis.add(shieldDome);

    return {
      spec,
      root,
      chassis,
      wheels,
      turret: turretObj.turret,
      muzzleSprite: turretObj.muzzleSprite,
      muzzlePoint: turretObj.muzzlePoint,
      coilMat: turretObj.coilMat,
      matPaint,
      matTaillight,
      exhaustFlames,
      shieldDome,
      setPaint(hex) {
        matPaint.color.setHex(hex);
      },
      setBraking(on) {
        matTaillight.emissiveIntensity = on ? 3.2 : 1.1;
      },
      setBoostFlame(power) {
        for (const f of exhaustFlames) {
          f.material.opacity = power * (0.72 + Math.random() * 0.28);
          f.scale.set(0.8 + power * 0.4, 0.8 + power * 0.4, 0.5 + power * 1.1);
        }
      },
    };
  };
})(window.IRONWRECK);
