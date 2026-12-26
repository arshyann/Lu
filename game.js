/* IRONWRECK — Main 3D Engine, Industrial Arena, Physics, Combat, Effects & UI Controller */
(function () {
  'use strict';
  const IW = window.IRONWRECK;
  const ARENA_HALF = 132;
  const GRAVITY = 28;
  const SETTINGS_KEY = 'ironwreck_settings_v1';

  const DEFAULT_SETTINGS = {
    graphics: 'medium',
    controls: 'auto',
    sfx: 80,
    engine: 65,
    music: 35,
    camDist: 100,
    aimSens: 100,
    steerSens: 100,
    showFps: false,
    autoFullscreen: true,
    vehicleId: 'muscle',
    paintHex: 0xb92222,
    callsign: 'PILOT',
  };

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch (e) {
      return { ...DEFAULT_SETTINGS };
    }
  }
  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {}
  }

  let settings = loadSettings();

  // Game states
  const STATE = {
    MAIN_MENU: 'MAIN_MENU',
    VEHICLE_GARAGE: 'VEHICLE_GARAGE',
    MULTIPLAYER_LOBBY: 'MULTIPLAYER_LOBBY',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    PLAYER_DESTROYED: 'PLAYER_DESTROYED',
    MATCH_FINISHED: 'MATCH_FINISHED',
  };

  let gameState = STATE.MAIN_MENU;
  let matchMode = 'practice'; // 'practice' | 'free' | 'survival'
  let lobbyMode = 'free';
  let isMultiplayer = false;
  let hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  let settingsReturnState = STATE.MAIN_MENU;

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const screens = {
    main: $('screen-main-menu'),
    garage: $('screen-garage'),
    lobby: $('screen-lobby'),
    pause: $('screen-pause'),
    result: $('screen-result'),
    disconnect: $('screen-disconnect'),
    settings: $('screen-settings'),
    howto: $('screen-howto'),
  };

  function showScreen(name) {
    Object.values(screens).forEach((el) => el && el.classList.remove('active'));
    if (name && screens[name]) screens[name].classList.add('active');
    const inPlay = gameState === STATE.PLAYING || gameState === STATE.PAUSED || gameState === STATE.PLAYER_DESTROYED || gameState === STATE.MATCH_FINISHED;
    $('hud').classList.toggle('hidden', !inPlay);
    document.body.classList.toggle('in-match', inPlay);
    updateTouchVisibility();
  }

  function updateTouchVisibility() {
    const useTouch = settings.controls === 'mobile' || (settings.controls === 'auto' && hasTouch);
    const show = useTouch && gameState === STATE.PLAYING;
    $('mobile-controls').classList.toggle('hidden', !show);
    document.body.classList.toggle('touch-active', show);
  }

  function requestLandscapeFullscreen() {
    if (!settings.autoFullscreen) return;
    try {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (req && !document.fullscreenElement && !document.webkitFullscreenElement) {
        const p = req.call(el);
        if (p && p.then) {
          p.then(() => {
            try {
              if (screen.orientation && screen.orientation.lock) {
                screen.orientation.lock('landscape').catch(() => {});
              }
            } catch (e) {}
          }).catch(() => {});
        }
      } else if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (e) {}
  }

  function toggleFullscreen() {
    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        const el = document.documentElement;
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) req.call(el);
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        const ex = document.exitFullscreen || document.webkitExitFullscreen;
        if (ex) ex.call(document);
      }
    } catch (e) {}
  }

  // Three.js core
  const canvas = $('game-canvas');
  let renderer, scene, camera, tex, sunLight, flashLight, muzzleLight;
  let colliders = []; // { minX, maxX, minZ, maxZ, maxY }
  let ramps = [];     // { minX, maxX, minZ, maxZ, dir, hStart, hEnd }
  let platforms = []; // { minX, maxX, minZ, maxZ, y }
  let powerups = [];
  let projectiles = [];
  let mines = [];
  let particles = [];
  let shockwaves = [];
  let skidMarks = [];
  let skidIndex = 0;
  const MAX_SKIDS = 640;
  const MAX_PARTICLES = () => (settings.graphics === 'low' ? 140 : settings.graphics === 'high' ? 380 : 250);

  // Shared reusable geometries/materials for performance
  let sharedGeos = {};
  let sharedMats = {};

  // Player & Opponent entities
  let localPlayer = null;
  let remotePlayer = null;
  let garageCar = null;
  let garageTurntable = null;
  let garageOrbitYaw = 0.65;
  let garageOrbitPitch = 0.24;
  let garageDragging = false;
  let garageLastX = 0;
  let garageLastY = 0;

  // Match stats
  let stats = { damageDealt: 0, hits: 0, pickups: 0, myScore: 0, enemyScore: 0 };
  let enemyMeta = { callsign: 'OPPONENT', vehicleId: 'sports', paintHex: 0x22558f };
  let myRematchReady = false;
  let enemyRematchReady = false;
  let netSendAccum = 0;
  let lastHudTime = 0;
  let camShake = 0;
  let hitMarkerTimer = 0;
  let dmgArcTimer = 0;
  let dmgArcAngle = 0;
  let damageFlash = 0;
  let lowHpBeepTimer = 0;
  let activeMuzzleLightTimer = 0;
  let activeFlashLightTimer = 0;
  let fpsCount = 0, fpsTimer = 0, currentFps = 60;
  let camPosCurrent = null;
  let camLookCurrent = null;

  // Controls state
  const keys = {};
  const touchInput = { steer: 0, throttle: 0, drift: false, boost: false, fire: false };
  let mouseDown = false;
  let turretTargetYaw = 0; // relative to world
  let mouseScreenX = 0.5;
  let mouseScreenY = 0.5;
  let pointerLocked = false;
  let raycaster = null;
  let groundPlane = null;
  let tmpVec = null;
  let tmpVec2 = null;
  let tmpVec3 = null;

  // Weapon definitions
  const WEAPONS = {
    mg: { name: 'VULCAN', cd: 0.095, speed: 138, dmg: 24, life: 1.5, range: 180 },
    rocket: { name: 'ROCKET', cd: 0.95, reload: 3.2, mag: 6, speed: 68, dmg: 145, splash: 9.5, life: 3.2 },
    energy: { name: 'PLASMA', cd: 2.6, speed: 108, dmg: 118, splash: 5.5, life: 2.1 },
    mine: { name: 'MINES', cd: 1.1, reload: 8, mag: 3, dmg: 185, radius: 4.5, life: 28 },
  };

  function createEntityState(isLocal, vehicleId, paintHex, callsign) {
    const spec = IW.getVehicleSpec(vehicleId);
    return {
      isLocal,
      callsign: callsign || 'PILOT',
      vehicleId: spec.id,
      paintHex: paintHex !== undefined ? paintHex : spec.defaultPaint,
      spec,
      mesh: null,
      pos: new THREE.Vector3(0, 0, 0),
      vel: new THREE.Vector3(0, 0, 0),
      yaw: 0,
      pitch: 0,
      roll: 0,
      steerAngle: 0,
      wheelSpin: 0,
      turretYaw: 0, // world yaw
      speed: 0,
      grounded: true,
      drifting: false,
      boosting: false,
      braking: false,
      suspY: 0,
      suspVel: 0,
      hp: spec.hp,
      maxHp: spec.hp,
      shield: 0,
      maxShield: 350,
      boost: 100,
      alive: true,
      activeWeapon: 'mg',
      cd: { mg: 0, rocket: 0, energy: 0, mine: 0, special: 0 },
      rocketMag: WEAPONS.rocket.mag,
      rocketReload: 0,
      mineMag: WEAPONS.mine.mag,
      mineReload: 0,
      buffs: { speed: 0, damage: 0, rapid: 0, overdrive: 0, aegis: 0, empSlow: 0 },
      muzzleTimer: 0,
      smokeTimer: 0,
      skidTimer: 0,
      lastSkidL: null,
      lastSkidR: null,
      // Interpolation targets for remote peer
      targetPos: new THREE.Vector3(0, 0, 0),
      targetVel: new THREE.Vector3(0, 0, 0),
      targetYaw: 0,
      targetTurretYaw: 0,
      targetSteer: 0,
    };
  }

  // ===== INITIALIZE THREE.JS =====
  let engineStarted = false;
  let bootAttempts = 0;

  function showFatalLoadError(msg) {
    setLoader(100, msg);
    const box = document.querySelector('#loading-screen .loader-box');
    if (box && !document.getElementById('btn-loader-retry')) {
      const btn = document.createElement('button');
      btn.id = 'btn-loader-retry';
      btn.className = 'btn btn-primary btn-sm';
      btn.style.marginTop = '16px';
      btn.textContent = 'RETRY';
      btn.onclick = () => location.reload();
      box.appendChild(btn);
    }
  }

  function initEngine() {
    if (engineStarted) return;
    if (typeof window.THREE === 'undefined') {
      bootAttempts++;
      if (bootAttempts < 40) {
        setLoader(10, 'Loading 3D engine (Three.js)…');
        setTimeout(initEngine, 150);
        return;
      }
      showFatalLoadError('Failed to load Three.js. Check internet connection and retry.');
      return;
    }
    engineStarted = true;

    try {
      camPosCurrent = new THREE.Vector3(0, 8, -14);
      camLookCurrent = new THREE.Vector3(0, 1.5, 0);
      raycaster = new THREE.Raycaster();
      groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0);
      tmpVec = new THREE.Vector3();
      tmpVec2 = new THREE.Vector3();
      tmpVec3 = new THREE.Vector3();

      setLoader(18, 'Configuring WebGL renderer & reflections…');
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.graphics !== 'low', powerPreference: 'high-performance' });
      } catch (webglErr) {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
      }
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x7c6f63, 0.0042);

      camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.3, 620);
      applyGraphicsSettings();
      onResize();

      setLoader(42, 'Generating procedural metallic & asphalt textures…');
      tex = IW.getTextures(renderer);
      if (tex.envMap) scene.environment = tex.envMap;

    // Sky dome
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 18),
      new THREE.MeshBasicMaterial({ map: tex.sky, side: THREE.BackSide, fog: false })
    );
    scene.add(skyDome);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xc2d5ea, 0x4a3c30, 0.82);
    scene.add(hemi);

    sunLight = new THREE.DirectionalLight(0xffdfb0, 1.85);
    sunLight.position.set(85, 118, 62);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = settings.graphics === 'high' ? 2048 : 1024;
    sunLight.shadow.mapSize.height = settings.graphics === 'high' ? 2048 : 1024;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 340;
    const d = 110;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0007;
    scene.add(sunLight);

    // Dynamic combat lights
    flashLight = new THREE.PointLight(0xff8c22, 0, 58, 1.6);
    scene.add(flashLight);
    muzzleLight = new THREE.PointLight(0xffcc55, 0, 18, 2);
    scene.add(muzzleLight);

    // Shared geometries/materials
    sharedGeos = {
      bullet: new THREE.BoxGeometry(0.14, 0.14, 1.45),
      rocket: new THREE.CylinderGeometry(0.14, 0.18, 0.92, 8),
      energy: new THREE.SphereGeometry(0.46, 12, 10),
      mine: new THREE.CylinderGeometry(0.68, 0.78, 0.24, 8),
      spark: new THREE.BoxGeometry(0.08, 0.08, 0.65),
      debris: new THREE.BoxGeometry(0.45, 0.35, 0.55),
      skid: new THREE.PlaneGeometry(0.48, 1.0),
      ring: new THREE.RingGeometry(0.6, 1.0, 28),
      fireSphere: new THREE.SphereGeometry(1, 14, 10),
    };
    sharedGeos.rocket.rotateX(Math.PI * 0.5);
    sharedGeos.skid.rotateX(-Math.PI * 0.5);
    sharedGeos.ring.rotateX(-Math.PI * 0.5);

    sharedMats = {
      bullet: new THREE.MeshBasicMaterial({ color: 0xffe28a }),
      rocketBody: new THREE.MeshStandardMaterial({ color: 0x444950, metalness: 0.7, roughness: 0.35 }),
      energy: new THREE.MeshBasicMaterial({ color: 0x4ce0ff }),
      mine: new THREE.MeshStandardMaterial({ color: 0x262a2f, metalness: 0.8, roughness: 0.4 }),
      mineLed: new THREE.MeshBasicMaterial({ color: 0xff2b2b }),
      debris: new THREE.MeshStandardMaterial({ color: 0x2b241f, roughness: 0.9, metalness: 0.2 }),
      skid: new THREE.MeshBasicMaterial({
        map: tex.skid,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    };

    setLoader(68, 'Constructing industrial combat arena…');
    buildArena();
    buildPowerups();
    initSkidPool();
    buildGarageShowcase();

    setLoader(88, 'Spawning combat rigs…');
    spawnLocalPlayer();

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 180));
    bindEvents();
    applyAudioSettings();

    setLoader(100, 'Ready for deployment.');
    setTimeout(() => {
      $('loading-screen').classList.remove('active');
      showScreen('main');
    }, 280);

    requestAnimationFrame(loop);
    } catch (err) {
      console.error('IRONWRECK init error:', err);
      showFatalLoadError('Startup error: ' + (err && err.message ? err.message : String(err)));
    }
  }

  function setLoader(pct, text) {
    const fill = $('loader-fill');
    const st = $('loader-status');
    if (fill) fill.style.width = pct + '%';
    if (st) st.textContent = text;
  }

  function applyGraphicsSettings() {
    if (!renderer) return;
    const pr = window.devicePixelRatio || 1;
    if (settings.graphics === 'low') {
      renderer.setPixelRatio(Math.min(1, pr));
      renderer.shadowMap.enabled = false;
    } else if (settings.graphics === 'medium') {
      renderer.setPixelRatio(Math.min(1.5, pr));
      renderer.shadowMap.enabled = true;
    } else {
      renderer.setPixelRatio(Math.min(2, pr));
      renderer.shadowMap.enabled = true;
    }
    if (sunLight) {
      const sz = settings.graphics === 'high' ? 2048 : 1024;
      if (sunLight.shadow.mapSize.width !== sz) {
        sunLight.shadow.mapSize.set(sz, sz);
        if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
      }
    }
    onResize();
  }

  function onResize() {
    if (!renderer) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    if (camera) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    renderer.setSize(w, h, false);
  }

  // ===== BUILD OPEN-WORLD INDUSTRIAL ARENA =====
  function addBoxCollider(cx, cz, w, d, maxY) {
    colliders.push({ minX: cx - w * 0.5, maxX: cx + w * 0.5, minZ: cz - d * 0.5, maxZ: cz + d * 0.5, maxY: maxY || 20 });
  }

  function addRampMesh(x, z, w, l, height, dir, mat) {
    // dir: 'N'(+Z up), 'S'(-Z up), 'E'(+X up), 'W'(-X up)
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(l, 0);
    shape.lineTo(l, height);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    geo.translate(-l * 0.5, 0, -w * 0.5);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);

    // Shape goes up toward +X in local coords
    if (dir === 'E') mesh.rotation.y = 0;
    else if (dir === 'W') mesh.rotation.y = Math.PI;
    else if (dir === 'S') mesh.rotation.y = Math.PI * 0.5;
    else if (dir === 'N') mesh.rotation.y = -Math.PI * 0.5;

    scene.add(mesh);

    const isEW = dir === 'E' || dir === 'W';
    const sx = isEW ? l : w;
    const sz = isEW ? w : l;
    ramps.push({
      minX: x - sx * 0.5,
      maxX: x + sx * 0.5,
      minZ: z - sz * 0.5,
      maxZ: z + sz * 0.5,
      dir,
      hStart: 0,
      hEnd: height,
    });
  }

  function buildArena() {
    // Base concrete battlefield
    const groundMat = new THREE.MeshStandardMaterial({
      map: tex.concrete.map,
      bumpMap: tex.concrete.bumpMap,
      bumpScale: 0.14,
      roughness: 0.9,
      metalness: 0.08,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_HALF * 2 + 80, ARENA_HALF * 2 + 80), groundMat);
    ground.rotation.x = -Math.PI * 0.5;
    ground.receiveShadow = true;
    scene.add(ground);

    // Cross-axis weathered asphalt roads
    const roadMatX = new THREE.MeshStandardMaterial({
      map: tex.asphaltX.map,
      bumpMap: tex.asphaltX.bumpMap,
      bumpScale: 0.08,
      roughness: 0.84,
      metalness: 0.1,
    });
    const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(18, ARENA_HALF * 2 - 4), roadMatX);
    roadNS.rotation.x = -Math.PI * 0.5;
    roadNS.position.y = 0.02;
    roadNS.receiveShadow = true;
    scene.add(roadNS);

    const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(18, ARENA_HALF * 2 - 4), roadMatX);
    roadEW.rotation.x = -Math.PI * 0.5;
    roadEW.rotation.z = Math.PI * 0.5;
    roadEW.position.y = 0.022;
    roadEW.receiveShadow = true;
    scene.add(roadEW);

    // Central Elevated Combat Platform + 4 Approach Ramps
    const platMat = new THREE.MeshStandardMaterial({
      map: tex.platform.map,
      bumpMap: tex.platform.bumpMap,
      bumpScale: 0.1,
      roughness: 0.58,
      metalness: 0.52,
    });
    const rampMat = new THREE.MeshStandardMaterial({
      map: tex.ramp.map,
      bumpMap: tex.ramp.bumpMap,
      bumpScale: 0.08,
      roughness: 0.55,
      metalness: 0.5,
    });
    const platH = 2.4;
    const platW = 24;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(platW, platH, platW), platMat);
    plat.position.set(0, platH * 0.5, 0);
    plat.receiveShadow = true;
    plat.castShadow = true;
    scene.add(plat);
    platforms.push({ minX: -platW * 0.5, maxX: platW * 0.5, minZ: -platW * 0.5, maxZ: platW * 0.5, y: platH });

    addRampMesh(0, -platW * 0.5 - 7, 10, 14, platH, 'N', rampMat);
    addRampMesh(0, platW * 0.5 + 7, 10, 14, platH, 'S', rampMat);
    addRampMesh(-platW * 0.5 - 7, 0, 10, 14, platH, 'E', rampMat);
    addRampMesh(platW * 0.5 + 7, 0, 10, 14, platH, 'W', rampMat);

    // Outer High-Air Stunt Ramps
    addRampMesh(-54, 0, 11, 13, 3.6, 'N', rampMat);
    addRampMesh(54, 0, 11, 13, 3.6, 'S', rampMat);
    addRampMesh(0, -68, 12, 13, 3.5, 'E', rampMat);
    addRampMesh(0, 68, 12, 13, 3.5, 'W', rampMat);

    // Perimeter Concrete Blast Walls + Corner Beacon Towers
    const wallMat = new THREE.MeshStandardMaterial({
      map: tex.warehouse.map,
      bumpMap: tex.warehouse.bumpMap,
      bumpScale: 0.16,
      roughness: 0.78,
      metalness: 0.25,
    });
    const wallH = 9.5;
    const wallT = 4;
    const span = ARENA_HALF * 2 + wallT;
    const wallSpecs = [
      [0, ARENA_HALF + wallT * 0.5, span, wallT],
      [0, -ARENA_HALF - wallT * 0.5, span, wallT],
      [ARENA_HALF + wallT * 0.5, 0, wallT, span],
      [-ARENA_HALF - wallT * 0.5, 0, wallT, span],
    ];
    for (const [wx, wz, ww, wd] of wallSpecs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ww, wallH, wd), wallMat);
      m.position.set(wx, wallH * 0.5, wz);
      m.receiveShadow = true;
      scene.add(m);
    }

    // Corner Floodlight Towers
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x262a30, metalness: 0.7, roughness: 0.5 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tx = sx * (ARENA_HALF - 4);
        const tz = sz * (ARENA_HALF - 4);
        const post = new THREE.Mesh(new THREE.BoxGeometry(2.6, 24, 2.6), towerMat);
        post.position.set(tx, 12, tz);
        post.castShadow = true;
        scene.add(post);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(5, 1.4, 2.2), lampMat);
        lamp.position.set(tx, 24.4, tz);
        lamp.lookAt(0, 0, 0);
        scene.add(lamp);
        addBoxCollider(tx, tz, 3.4, 3.4, 26);
      }
    }

    // Helper for weathered Shipping Containers
    const contMats = tex.containers.map((t) => new THREE.MeshStandardMaterial({
      map: t.map, bumpMap: t.bumpMap, bumpScale: 0.14, roughness: 0.65, metalness: 0.42,
    }));
    function placeContainer(x, z, rotY, stacked, idx) {
      const cw = 3.4, ch = 3.4, cl = 12.2;
      const mat = contMats[idx % contMats.length];
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cl), mat);
      m1.position.set(x, ch * 0.5, z);
      m1.rotation.y = rotY;
      m1.castShadow = true; m1.receiveShadow = true;
      scene.add(m1);
      if (stacked) {
        const m2 = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cl), contMats[(idx + 1) % contMats.length]);
        m2.position.set(x, ch * 1.5, z);
        m2.rotation.y = rotY;
        m2.castShadow = true; m2.receiveShadow = true;
        scene.add(m2);
      }
      const isRot = Math.abs(Math.sin(rotY)) > 0.7;
      addBoxCollider(x, z, isRot ? cl : cw, isRot ? cw : cl, stacked ? ch * 2 : ch);
    }

    // NW ZONE: Shipping Container Yard
    placeContainer(-52, -44, 0, true, 0);
    placeContainer(-66, -44, 0, false, 1);
    placeContainer(-58, -68, Math.PI * 0.5, true, 2);
    placeContainer(-82, -62, 0, false, 3);
    placeContainer(-40, -82, Math.PI * 0.5, false, 0);
    placeContainer(-92, -36, Math.PI * 0.5, true, 1);
    placeContainer(-38, -28, 0, false, 2);

    // NE ZONE: Open Drive-Through Abandoned Warehouse
    const whX = 62, whZ = -58, whW = 44, whD = 36, whH = 11.5;
    const whWallMat = new THREE.MeshStandardMaterial({
      map: tex.warehouseSmall.map, bumpMap: tex.warehouseSmall.bumpMap, bumpScale: 0.14, roughness: 0.75, metalness: 0.3,
    });
    const pillarGeo = new THREE.BoxGeometry(2.2, whH, 2.2);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3b3f44, metalness: 0.65, roughness: 0.45 });
    for (const px of [-whW * 0.5, 0, whW * 0.5]) {
      for (const pz of [-whD * 0.5, whD * 0.5]) {
        const p = new THREE.Mesh(pillarGeo, pillarMat);
        p.position.set(whX + px, whH * 0.5, whZ + pz);
        p.castShadow = true; p.receiveShadow = true;
        scene.add(p);
        addBoxCollider(whX + px, whZ + pz, 2.8, 2.8, whH);
      }
    }
    // Side walls leaving giant front/back drive-through doors open
    const sideWallGeo = new THREE.BoxGeometry(1.6, whH, whD - 4);
    for (const sx of [-1, 1]) {
      const sw = new THREE.Mesh(sideWallGeo, whWallMat);
      sw.position.set(whX + sx * (whW * 0.5), whH * 0.5, whZ);
      sw.castShadow = true; sw.receiveShadow = true;
      scene.add(sw);
      addBoxCollider(whX + sx * (whW * 0.5), whZ, 2.4, whD - 2, whH);
    }
    // Warehouse roof canopy
    const roof = new THREE.Mesh(new THREE.BoxGeometry(whW + 3, 1.1, whD + 3), pillarMat);
    roof.position.set(whX, whH + 0.5, whZ);
    roof.castShadow = true; roof.receiveShadow = true;
    scene.add(roof);

    // SW ZONE: Industrial Refinery Silos & Containers
    const siloMat = new THREE.MeshStandardMaterial({
      color: 0x7b7e80, bumpMap: tex.concrete.bumpMap, bumpScale: 0.1, roughness: 0.52, metalness: 0.58,
    });
    const siloSpots = [[-64, 54, 7.2, 18], [-86, 56, 6.2, 14], [-64, 80, 5.8, 12], [-94, 88, 6.5, 16]];
    for (const [sx, sz, r, h] of siloSpots) {
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), siloMat);
      silo.position.set(sx, h * 0.5, sz);
      silo.castShadow = true; silo.receiveShadow = true;
      scene.add(silo);
      // Hazard ring stripe
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.15, r + 0.15, 1.2, 20), new THREE.MeshStandardMaterial({
        map: tex.barrier.map, roughness: 0.65,
      }));
      band.position.set(sx, 2.8, sz);
      scene.add(band);
      addBoxCollider(sx, sz, r * 1.82, r * 1.82, h);
    }
    placeContainer(-40, 44, Math.PI * 0.5, false, 3);
    placeContainer(-36, 78, 0, true, 0);

    // SE ZONE: Tactical Container + Pillar Combat Yard
    placeContainer(48, 42, Math.PI * 0.5, true, 1);
    placeContainer(74, 48, 0, false, 2);
    placeContainer(56, 78, Math.PI * 0.5, false, 3);
    placeContainer(92, 72, 0, true, 0);
    placeContainer(36, 64, 0, false, 2);

    // Concrete Jersey Hazard Barriers around tactical choke points
    const barMat = new THREE.MeshStandardMaterial({
      map: tex.barrier.map, bumpMap: tex.concrete.bumpMap, bumpScale: 0.08, roughness: 0.85,
    });
    const barriers = [
      [-26, -20, 0], [26, -20, 0], [-26, 20, 0], [26, 20, 0],
      [0, -42, 0], [0, 42, 0], [-42, 0, Math.PI * 0.5], [42, 0, Math.PI * 0.5],
      [62, -24, 0], [62, -92, 0], [-95, -8, Math.PI * 0.5], [95, 8, Math.PI * 0.5],
    ];
    for (const [bx, bz, rot] of barriers) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.45, 1.2), barMat);
      m.position.set(bx, 0.72, bz);
      m.rotation.y = rot;
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      const isR = Math.abs(Math.sin(rot)) > 0.7;
      addBoxCollider(bx, bz, isR ? 1.4 : 8.5, isR ? 8.5 : 1.4, 1.5);
    }

    // Wooden Combat Crates clusters
    const crateMat = new THREE.MeshStandardMaterial({
      map: tex.crate.map, bumpMap: tex.crate.bumpMap, bumpScale: 0.09, roughness: 0.84,
    });
    const crateCoords = [
      [62, -58], [65, -55], [48, -68], [76, -48],
      [-58, -56], [-44, 58], [40, 28], [-32, -52], [86, 28], [-82, 22],
    ];
    for (const [cx, cz] of crateCoords) {
      const s = 2.0 + Math.random() * 0.5;
      const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
      m.position.set(cx, s * 0.5, cz);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      addBoxCollider(cx, cz, s, s, s);
    }

    // Derelict Rusted Vehicle Wrecks (atmospheric cover)
    const wreckMat = new THREE.MeshStandardMaterial({ color: 0x3b2c25, roughness: 0.92, metalness: 0.42 });
    const wrecks = [[-22, 62, 0.4], [24, -74, 2.2], [96, -24, 1.1], [-102, 28, -0.7]];
    for (const [wx, wz, wr] of wrecks) {
      const wg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 4.5), wreckMat);
      body.position.y = 0.65; body.castShadow = true; body.receiveShadow = true;
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.6, 2.2), wreckMat);
      top.position.set(0, 1.32, -0.2); top.castShadow = true;
      wg.add(body, top);
      wg.position.set(wx, 0, wz);
      wg.rotation.y = wr;
      scene.add(wg);
      addBoxCollider(wx, wz, 2.8, 3.8, 1.8);
    }
  }

  // ===== POWER-UPS =====
  const POWERUP_TYPES = [
    { id: 'repair', label: '+300 HP', color: 0x22c55e, css: 'repair' },
    { id: 'shield', label: 'SHIELD +350', color: 0x38bdf8, css: 'powerup' },
    { id: 'boost', label: 'TURBO BOOST', color: 0xf59e0b, css: 'powerup' },
    { id: 'damage', label: 'DAMAGE +45%', color: 0xef4444, css: 'kill' },
    { id: 'rapid', label: 'RAPID FIRE', color: 0xfacc15, css: 'powerup' },
  ];

  function buildPowerups() {
    const spots = [
      { x: 0, z: 0, y: 2.4, type: 'damage' },
      { x: 62, z: -58, y: 0, type: 'repair' },
      { x: -58, z: -54, y: 0, type: 'shield' },
      { x: -52, z: 64, y: 0, type: 'boost' },
      { x: 64, z: 60, y: 0, type: 'rapid' },
      { x: 0, z: -88, y: 0, type: 'repair' },
      { x: 0, z: 88, y: 0, type: 'shield' },
      { x: -94, z: 0, y: 0, type: 'boost' },
      { x: 94, z: 0, y: 0, type: 'damage' },
    ];

    spots.forEach((sp, i) => {
      const def = POWERUP_TYPES.find((p) => p.id === sp.type) || POWERUP_TYPES[0];
      const group = new THREE.Group();
      group.position.set(sp.x, sp.y + 1.45, sp.z);

      const coreGeo = sp.type === 'repair'
        ? new THREE.BoxGeometry(0.95, 0.95, 0.95)
        : new THREE.OctahedronGeometry(0.75, 0);
      const coreMat = new THREE.MeshStandardMaterial({
        color: def.color, emissive: def.color, emissiveIntensity: 1.4, metalness: 0.4, roughness: 0.2,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      group.add(core);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.18, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.72 })
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = -1.25;
      group.add(ring);

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sp.type === 'shield' ? tex.cyanGlow : tex.fireGlow,
        color: def.color,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      glow.scale.set(3.2, 3.2, 1);
      group.add(glow);

      scene.add(group);
      powerups.push({
        id: i,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        type: sp.type,
        def,
        group,
        core,
        active: true,
        respawnTimer: 0,
      });
    });
  }

  // ===== TIRE SKID MARKS POOL =====
  function initSkidPool() {
    for (let i = 0; i < MAX_SKIDS; i++) {
      const m = new THREE.Mesh(sharedGeos.skid, sharedMats.skid.clone());
      m.visible = false;
      m.renderOrder = 1;
      scene.add(m);
      skidMarks.push(m);
    }
  }

  function addSkidMark(x, y, z, angle, length, opacity) {
    const m = skidMarks[skidIndex];
    skidIndex = (skidIndex + 1) % MAX_SKIDS;
    m.position.set(x, y + 0.035, z);
    m.rotation.set(0, angle, 0);
    m.scale.set(1, 1, Math.max(0.55, length));
    m.material.opacity = opacity || 0.68;
    m.visible = true;
  }

  // ===== GARAGE SHOWCASE BAY =====
  function buildGarageShowcase() {
    garageTurntable = new THREE.Group();
    // Place showcase slightly above an elevated clear corner of the arena (visible on menu & garage)
    garageTurntable.position.set(0, 2.4, 0);
    scene.add(garageTurntable);
    rebuildGarageCar();
  }

  function rebuildGarageCar() {
    if (garageCar && garageCar.root) {
      garageTurntable.remove(garageCar.root);
    }
    garageCar = IW.buildVehicleMesh(settings.vehicleId, settings.paintHex, tex);
    garageTurntable.add(garageCar.root);
  }

  // ===== SPAWN & RESET ENTITIES =====
  function getSpawnPoint(isHostSlot) {
    if (matchMode === 'practice') return { x: 0, z: -32, yaw: 0 };
    return isHostSlot
      ? { x: -34, z: -32, yaw: Math.PI * 0.25 }
      : { x: 34, z: 32, yaw: -Math.PI * 0.75 };
  }

  function spawnLocalPlayer() {
    if (localPlayer && localPlayer.mesh) scene.remove(localPlayer.mesh.root);
    localPlayer = createEntityState(true, settings.vehicleId, settings.paintHex, settings.callsign || 'PILOT');
    localPlayer.mesh = IW.buildVehicleMesh(localPlayer.vehicleId, localPlayer.paintHex, tex);
    scene.add(localPlayer.mesh.root);
    resetEntityToSpawn(localPlayer, getSpawnPoint(IW.net.isHost || !isMultiplayer));
  }

  function spawnRemotePlayer() {
    if (remotePlayer && remotePlayer.mesh) scene.remove(remotePlayer.mesh.root);
    remotePlayer = createEntityState(false, enemyMeta.vehicleId, enemyMeta.paintHex, enemyMeta.callsign);
    remotePlayer.mesh = IW.buildVehicleMesh(remotePlayer.vehicleId, remotePlayer.paintHex, tex);
    scene.add(remotePlayer.mesh.root);
    resetEntityToSpawn(remotePlayer, getSpawnPoint(!IW.net.isHost));
  }

  function resetEntityToSpawn(ent, sp) {
    ent.pos.set(sp.x, getGroundHeight(sp.x, sp.z, 0), sp.z);
    ent.vel.set(0, 0, 0);
    ent.yaw = sp.yaw;
    ent.turretYaw = sp.yaw;
    ent.pitch = 0; ent.roll = 0; ent.speed = 0;
    ent.hp = ent.maxHp;
    ent.shield = 0;
    ent.boost = 100;
    ent.alive = true;
    ent.rocketMag = WEAPONS.rocket.mag;
    ent.mineMag = WEAPONS.mine.mag;
    ent.rocketReload = 0;
    ent.mineReload = 0;
    ent.cd = { mg: 0, rocket: 0, energy: 0, mine: 0, special: 0 };
    ent.buffs = { speed: 0, damage: 0, rapid: 0, overdrive: 0, aegis: 0, empSlow: 0 };
    ent.targetPos.copy(ent.pos);
    ent.targetYaw = sp.yaw;
    ent.lastSkidL = null;
    ent.lastSkidR = null;
    if (ent.mesh) {
      ent.mesh.root.visible = true;
      ent.mesh.root.position.copy(ent.pos);
      ent.mesh.root.rotation.set(0, ent.yaw, 0);
      ent.mesh.chassis.rotation.set(0, 0, 0);
      ent.mesh.shieldDome.material.opacity = 0;
    }
  }

  // ===== GROUND HEIGHT / RAMP / PLATFORM QUERY =====
  function getGroundHeight(x, z, currentY) {
    let h = 0;
    for (const p of platforms) {
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) {
        if (currentY >= p.y - 1.35) h = Math.max(h, p.y);
      }
    }
    for (const r of ramps) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        let t = 0;
        if (r.dir === 'N') t = (z - r.minZ) / (r.maxZ - r.minZ);
        else if (r.dir === 'S') t = (r.maxZ - z) / (r.maxZ - r.minZ);
        else if (r.dir === 'E') t = (x - r.minX) / (r.maxX - r.minX);
        else if (r.dir === 'W') t = (r.maxX - x) / (r.maxX - r.minX);
        t = Math.max(0, Math.min(1, t));
        const rh = r.hStart + (r.hEnd - r.hStart) * t;
        if (currentY >= rh - 1.65) h = Math.max(h, rh);
      }
    }
    return h;
  }

  // ===== PARTICLES, SPARKS, EXPLOSIONS & POLLUTION =====
  function spawnParticle(opts) {
    if (particles.length >= MAX_PARTICLES()) {
      const old = particles.shift();
      scene.remove(old.mesh);
    }
    let mesh;
    if (opts.kind === 'spark' || opts.kind === 'debris') {
      const mat = new THREE.MeshBasicMaterial({
        color: opts.color || 0xffbb44,
        transparent: true,
        opacity: 1,
      });
      mesh = new THREE.Mesh(opts.kind === 'spark' ? sharedGeos.spark : sharedGeos.debris, opts.kind === 'debris' ? sharedMats.debris.clone() : mat);
      if (opts.kind === 'debris') mesh.material.transparent = true;
    } else {
      const mat = new THREE.SpriteMaterial({
        map: opts.map || tex.smoke,
        color: opts.color !== undefined ? opts.color : 0xcccccc,
        transparent: true,
        opacity: opts.opacity !== undefined ? opts.opacity : 0.72,
        blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
      });
      mesh = new THREE.Sprite(mat);
    }
    const sz = opts.size || 1;
    mesh.scale.set(sz, sz, sz);
    mesh.position.set(opts.x, opts.y, opts.z);
    scene.add(mesh);

    particles.push({
      mesh,
      kind: opts.kind || 'smoke',
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      vz: opts.vz || 0,
      life: opts.life || 0.7,
      maxLife: opts.life || 0.7,
      grow: opts.grow || 0,
      gravity: opts.gravity || 0,
      startOpacity: opts.opacity !== undefined ? opts.opacity : 0.85,
      rotSpeed: (Math.random() - 0.5) * 9,
    });
  }

  function spawnSparks(x, y, z, count, colorHex) {
    const n = settings.graphics === 'low' ? Math.max(4, Math.floor(count * 0.5)) : count;
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 18;
      spawnParticle({
        kind: 'spark',
        color: colorHex || (Math.random() > 0.35 ? 0xffbb33 : 0xfff5c0),
        x, y, z,
        vx: Math.cos(ang) * spd,
        vy: 3 + Math.random() * 12,
        vz: Math.sin(ang) * spd,
        life: 0.22 + Math.random() * 0.26,
        gravity: 24,
        size: 0.9 + Math.random() * 0.6,
      });
    }
  }

  function spawnExplosion(x, y, z, scale) {
    const s = scale || 1;
    IW.sound.playExplosion(s);

    // Dynamic explosion light flash
    flashLight.position.set(x, y + 3, z);
    flashLight.intensity = 10 * s;
    activeFlashLightTimer = 0.28 * s;

    // Camera shake scaled by distance to local player
    if (localPlayer) {
      const dist = localPlayer.pos.distanceTo(tmpVec.set(x, y, z));
      if (dist < 85) {
        camShake = Math.min(2.2, camShake + (1 - dist / 85) * 1.45 * s);
      }
    }

    // Expanding shockwave ring
    const ring = new THREE.Mesh(
      sharedGeos.ring,
      new THREE.MeshBasicMaterial({
        color: 0xffa838, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    ring.position.set(x, Math.max(0.18, y * 0.3 + 0.18), z);
    ring.scale.set(0.8 * s, 0.8 * s, 0.8 * s);
    scene.add(ring);
    shockwaves.push({ mesh: ring, life: 0.48 * s, maxLife: 0.48 * s, maxScale: 13 * s });

    // Bright fiery core puffs
    const fireCount = settings.graphics === 'low' ? 6 : 12;
    for (let i = 0; i < fireCount; i++) {
      spawnParticle({
        map: tex.fireGlow,
        color: i < 4 ? 0xfff0aa : 0xff6b1a,
        additive: true,
        x: x + (Math.random() - 0.5) * 2.5 * s,
        y: y + Math.random() * 2.2 * s,
        z: z + (Math.random() - 0.5) * 2.5 * s,
        vx: (Math.random() - 0.5) * 9 * s,
        vy: 3 + Math.random() * 11 * s,
        vz: (Math.random() - 0.5) * 9 * s,
        size: (3.2 + Math.random() * 2.8) * s,
        grow: 9 * s,
        life: 0.38 + Math.random() * 0.34,
        opacity: 0.95,
      });
    }

    // Thick black rising pollution smoke plume
    const smokeCount = settings.graphics === 'low' ? 8 : 16;
    for (let i = 0; i < smokeCount; i++) {
      spawnParticle({
        map: tex.smoke,
        color: Math.random() > 0.3 ? 0x23201e : 0x4b423a,
        x: x + (Math.random() - 0.5) * 3.8 * s,
        y: y + 0.8 + Math.random() * 2.5 * s,
        z: z + (Math.random() - 0.5) * 3.8 * s,
        vx: (Math.random() - 0.5) * 6 * s,
        vy: 4.5 + Math.random() * 8.5 * s,
        vz: (Math.random() - 0.5) * 6 * s,
        size: (2.8 + Math.random() * 2.6) * s,
        grow: 7.5 * s,
        life: 1.35 + Math.random() * 1.15,
        opacity: 0.72,
      });
    }

    // Flying glowing sparks & charred metal debris
    spawnSparks(x, y + 0.5, z, Math.round(18 * s));
    const debN = settings.graphics === 'low' ? 4 : 9;
    for (let i = 0; i < debN; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 15;
      spawnParticle({
        kind: 'debris',
        x, y: y + 0.8, z,
        vx: Math.cos(ang) * spd,
        vy: 9 + Math.random() * 13,
        vz: Math.sin(ang) * spd,
        life: 0.85 + Math.random() * 0.65,
        gravity: 26,
        size: (0.7 + Math.random() * 0.7) * s,
      });
    }
  }

  // ===== WEAPONS & COMBAT =====
  function getMuzzleWorld(ent) {
    ent.mesh.root.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    ent.mesh.muzzlePoint.getWorldPosition(wp);
    return wp;
  }

  function fireWeapon(ent, weaponId, remoteOrigin, remoteDir) {
    if (!ent || !ent.alive) return;
    const def = WEAPONS[weaponId];
    if (!def) return;

    const rapidMult = (ent.buffs.rapid > 0 || ent.buffs.overdrive > 0) ? 0.52 : 1.0;

    if (ent.isLocal) {
      if (ent.cd[weaponId] > 0) return;
      if (weaponId === 'rocket' && (ent.rocketMag <= 0 || ent.rocketReload > 0)) {
        if (ent.rocketReload <= 0) startRocketReload(ent);
        return;
      }
      if (weaponId === 'mine' && (ent.mineMag <= 0 || ent.mineReload > 0)) {
        if (ent.mineReload <= 0) startMineReload(ent);
        return;
      }
      ent.cd[weaponId] = def.cd * rapidMult;
      if (weaponId === 'rocket') {
        ent.rocketMag--;
        if (ent.rocketMag <= 0) startRocketReload(ent);
      }
      if (weaponId === 'mine') {
        ent.mineMag--;
        if (ent.mineMag <= 0) startMineReload(ent);
      }
    }

    const origin = remoteOrigin
      ? new THREE.Vector3(remoteOrigin.x, remoteOrigin.y, remoteOrigin.z)
      : getMuzzleWorld(ent);
    const dir = remoteDir
      ? new THREE.Vector3(remoteDir.x, remoteDir.y, remoteDir.z).normalize()
      : new THREE.Vector3(Math.sin(ent.turretYaw), -0.015, Math.cos(ent.turretYaw)).normalize();

    if (weaponId === 'mine') {
      const mx = ent.pos.x - Math.sin(ent.yaw) * 3.1;
      const mz = ent.pos.z - Math.cos(ent.yaw) * 3.1;
      const my = getGroundHeight(mx, mz, ent.pos.y) + 0.14;
      spawnMine(mx, my, mz, ent.isLocal);
      IW.sound.playMineDrop();
      if (ent.isLocal && isMultiplayer) {
        IW.net.send({ t: 'FIRE', w: 'mine', o: { x: mx, y: my, z: mz }, d: { x: 0, y: 0, z: 0 } });
      }
      return;
    }

    // Muzzle flash + sparks on barrel
    ent.muzzleTimer = weaponId === 'mg' ? 0.055 : 0.13;
    ent.mesh.muzzleSprite.material.opacity = 1;
    ent.mesh.muzzleSprite.material.rotation = Math.random() * Math.PI;
    if (ent.isLocal) {
      muzzleLight.position.copy(origin);
      muzzleLight.intensity = weaponId === 'energy' ? 6 : 4.5;
      muzzleLight.color.setHex(weaponId === 'energy' ? 0x38bdf8 : 0xffcc55);
      activeMuzzleLightTimer = 0.06;
      spawnSparks(origin.x, origin.y, origin.z, weaponId === 'mg' ? 4 : 9, weaponId === 'energy' ? 0x5be4ff : 0xffc64b);
      $('crosshair').classList.add('firing');
      setTimeout(() => $('crosshair').classList.remove('firing'), 70);
      camShake = Math.min(1.4, camShake + (weaponId === 'mg' ? 0.06 : 0.24));
    }

    // Sound
    if (weaponId === 'mg') IW.sound.playMG();
    else if (weaponId === 'rocket') IW.sound.playRocket();
    else if (weaponId === 'energy') IW.sound.playEnergy();

    // Create projectile mesh
    let mesh;
    if (weaponId === 'mg') {
      mesh = new THREE.Mesh(sharedGeos.bullet, sharedMats.bullet);
    } else if (weaponId === 'rocket') {
      mesh = new THREE.Mesh(sharedGeos.rocket, sharedMats.rocketBody);
      const flare = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex.fireGlow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      }));
      flare.position.set(0, 0, -0.58);
      flare.scale.set(1.15, 1.15, 1);
      mesh.add(flare);
    } else {
      mesh = new THREE.Mesh(sharedGeos.energy, sharedMats.energy);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex.cyanGlow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      }));
      halo.scale.set(2.4, 2.4, 1);
      mesh.add(halo);
    }

    mesh.position.copy(origin);
    mesh.lookAt(tmpVec.copy(origin).add(dir));
    scene.add(mesh);

    const dmgMult = ent.buffs.damage > 0 ? 1.45 : 1.0;
    projectiles.push({
      weapon: weaponId,
      ownerLocal: ent.isLocal,
      mesh,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(def.speed),
      dmg: Math.round(def.dmg * dmgMult),
      splash: def.splash || 0,
      life: def.life,
      trailTimer: 0,
    });

    if (ent.isLocal && isMultiplayer) {
      IW.net.send({
        t: 'FIRE',
        w: weaponId,
        o: { x: +origin.x.toFixed(2), y: +origin.y.toFixed(2), z: +origin.z.toFixed(2) },
        d: { x: +dir.x.toFixed(3), y: +dir.y.toFixed(3), z: +dir.z.toFixed(3) },
      });
    }
  }

  function startRocketReload(ent) {
    ent.rocketReload = WEAPONS.rocket.reload;
    if (ent.isLocal) pushFeed('RELOADING ROCKETS…', '');
  }
  function startMineReload(ent) {
    ent.mineReload = WEAPONS.mine.reload;
  }

  function spawnMine(x, y, z, ownerLocal) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.add(new THREE.Mesh(sharedGeos.mine, sharedMats.mine));
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), sharedMats.mineLed.clone());
    led.position.y = 0.16;
    grp.add(led);
    scene.add(grp);
    mines.push({ grp, led, x, y, z, ownerLocal, armTimer: 0.85, life: WEAPONS.mine.life, blink: 0 });
  }

  function triggerSpecial(ent, fromNet) {
    if (!ent || !ent.alive) return;
    if (ent.isLocal && ent.cd.special > 0) return;

    if (ent.isLocal) {
      ent.cd.special = ent.spec.specialCd;
      if (isMultiplayer) IW.net.send({ t: 'SPECIAL' });
    }

    const id = ent.spec.id;
    if (id === 'muscle') {
      ent.buffs.overdrive = 4.5;
      if (ent.isLocal) { pushFeed('OVERDRIVE ENGAGED', 'powerup'); IW.sound.playBoost(); }
    } else if (id === 'sports') {
      const fx = Math.sin(ent.yaw), fz = Math.cos(ent.yaw);
      ent.vel.x += fx * 34; ent.vel.z += fz * 34;
      ent.boost = Math.min(100, ent.boost + 30);
      spawnExplosion(ent.pos.x - fx * 2.5, ent.pos.y + 0.8, ent.pos.z - fz * 2.5, 0.55);
      if (ent.isLocal) pushFeed('NITRO DASH!', 'powerup');
    } else if (id === 'tank') {
      ent.buffs.aegis = 5.0;
      spawnSparks(ent.pos.x, ent.pos.y + 1.4, ent.pos.z, 18, 0x38bdf8);
      if (ent.isLocal) { pushFeed('ARMOR AEGIS ACTIVE', 'powerup'); IW.sound.playPowerup(); }
    } else if (id === 'suv') {
      ent.hp = Math.min(ent.maxHp, ent.hp + 280);
      spawnSparks(ent.pos.x, ent.pos.y + 1.2, ent.pos.z, 16, 0x22c55e);
      if (ent.isLocal) { pushFeed('FIELD REPAIR +280 HP', 'repair'); IW.sound.playPowerup(); }
    } else if (id === 'supercar') {
      // EMP shockwave
      const ring = new THREE.Mesh(sharedGeos.ring, new THREE.MeshBasicMaterial({
        color: 0x38bdf8, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      ring.position.set(ent.pos.x, ent.pos.y + 0.8, ent.pos.z);
      scene.add(ring);
      shockwaves.push({ mesh: ring, life: 0.55, maxLife: 0.55, maxScale: 24 });
      IW.sound.playEnergy();
      // Destroy nearby mines
      for (let i = mines.length - 1; i >= 0; i--) {
        const mn = mines[i];
        if (Math.hypot(mn.x - ent.pos.x, mn.z - ent.pos.z) < 24) {
          spawnExplosion(mn.x, mn.y, mn.z, 0.8);
          scene.remove(mn.grp);
          mines.splice(i, 1);
        }
      }
      // Slow opponent if nearby
      const target = ent.isLocal ? remotePlayer : localPlayer;
      if (target && target.alive && target.pos.distanceTo(ent.pos) < 24) {
        target.buffs.empSlow = 3.5;
        if (target.isLocal) pushFeed('EMP DISRUPTED!', 'kill');
      }
      if (ent.isLocal && !fromNet) pushFeed('EMP PULSE DISCHARGED', 'powerup');
    }
  }

  // ===== DAMAGE & DESTRUCTION (Authoritative Host in Multiplayer) =====
  function applyDamage(target, amount, sourcePos, hitWeapon, attackerIsLocal) {
    if (!target || !target.alive) return;
    let dmg = Math.max(1, Math.round(amount));
    if (target.buffs.aegis > 0) dmg = Math.round(dmg * 0.3);

    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
    }
    target.hp = Math.max(0, target.hp - dmg);

    if (attackerIsLocal && target !== localPlayer) {
      stats.damageDealt += Math.round(amount);
      stats.hits++;
      hitMarkerTimer = 0.16;
      IW.sound.playHitSpark();
    }

    if (target.isLocal) {
      damageFlash = Math.min(0.95, damageFlash + Math.min(0.7, dmg / 140));
      camShake = Math.min(1.8, camShake + Math.min(0.85, dmg / 150));
      if (sourcePos) {
        const ang = Math.atan2(sourcePos.x - target.pos.x, sourcePos.z - target.pos.z) - target.yaw;
        dmgArcAngle = (-ang * 180) / Math.PI + 180;
        dmgArcTimer = 0.55;
      }
    }

    if (target.hp <= 0 && target.alive) {
      handleDestruction(target);
    }
  }

  function handleDestruction(target) {
    target.alive = false;
    target.hp = 0;
    spawnExplosion(target.pos.x, target.pos.y + 1.0, target.pos.z, 1.85);
    target.mesh.root.visible = false;

    if (isMultiplayer) {
      if (target.isLocal) stats.enemyScore++;
      else stats.myScore++;

      if (IW.net.isHost) {
        IW.net.send({
          t: 'DESTROYED',
          victim: target.isLocal ? 'host' : 'client',
          hostScore: target.isLocal ? stats.enemyScore : stats.myScore,
          clientScore: target.isLocal ? stats.myScore : stats.enemyScore,
        });
      }

      if (matchMode === 'survival') {
        showResultModal(!target.isLocal);
      } else {
        // Free Combat — banner + quick auto respawn option / instant rematch
        showBanner(target.isLocal ? 'HULL DESTROYED — RESPAWNING' : 'TARGET ELIMINATED!');
        pushFeed(target.isLocal ? 'YOUR RIG WAS DESTROYED' : 'ENEMY RIG DESTROYED', 'kill');
        setTimeout(() => {
          if (gameState !== STATE.PLAYING) return;
          resetEntityToSpawn(target, getSpawnPoint(target.isLocal ? IW.net.isHost : !IW.net.isHost));
        }, 2800);
      }
    } else {
      showResultModal(false);
    }
  }

  function showResultModal(won) {
    gameState = won ? STATE.MATCH_FINISHED : STATE.PLAYER_DESTROYED;
    unlockPointer();
    myRematchReady = false;
    enemyRematchReady = false;
    $('result-kicker').textContent = matchMode === 'survival' ? 'SURVIVAL COMBAT' : 'COMBAT REPORT';
    $('result-title').textContent = won ? 'VICTORY' : 'DESTROYED';
    $('result-title').style.color = won ? '#22c55e' : '#ef4444';
    $('result-subtitle').textContent = won ? 'Enemy vehicle completely neutralized.' : 'Your chassis suffered catastrophic failure.';
    $('res-damage').textContent = stats.damageDealt;
    $('res-hits').textContent = stats.hits;
    $('res-score').textContent = `${stats.myScore} - ${stats.enemyScore}`;
    $('res-pickups').textContent = stats.pickups;
    $('rematch-wait-text').textContent = '';
    $('btn-result-rematch').disabled = false;
    showScreen('result');
  }

  // ===== VEHICLE PHYSICS UPDATE =====
  function updateLocalPhysics(dt) {
    const p = localPlayer;
    if (!p || !p.alive) {
      IW.sound.updateEngine(false, 0, false, 0, 1);
      return;
    }

    // Cooldowns & buffs
    Object.keys(p.cd).forEach((k) => { if (p.cd[k] > 0) p.cd[k] = Math.max(0, p.cd[k] - dt); });
    Object.keys(p.buffs).forEach((k) => { if (p.buffs[k] > 0) p.buffs[k] = Math.max(0, p.buffs[k] - dt); });
    if (p.rocketReload > 0) {
      p.rocketReload -= dt;
      if (p.rocketReload <= 0) { p.rocketMag = WEAPONS.rocket.mag; pushFeed('ROCKETS READY', 'powerup'); }
    }
    if (p.mineReload > 0) {
      p.mineReload -= dt;
      if (p.mineReload <= 0) p.mineMag = WEAPONS.mine.mag;
    }

    // Gather inputs
    let throttle = 0;
    if (keys['KeyW'] || keys['ArrowUp']) throttle += 1;
    if (keys['KeyS'] || keys['ArrowDown']) throttle -= 1;
    if (Math.abs(touchInput.throttle) > 0.08) throttle = touchInput.throttle;
    throttle = Math.max(-1, Math.min(1, throttle));

    let steerIn = 0;
    if (keys['KeyA'] || keys['ArrowLeft']) steerIn += 1;
    if (keys['KeyD'] || keys['ArrowRight']) steerIn -= 1;
    if (Math.abs(touchInput.steer) > 0.05) steerIn = -touchInput.steer;
    steerIn *= (settings.steerSens / 100);
    steerIn = Math.max(-1.25, Math.min(1.25, steerIn));

    const handbrake = !!(keys['Space'] || touchInput.drift);
    const wantBoost = !!(keys['ShiftLeft'] || keys['ShiftRight'] || touchInput.boost);
    p.boosting = wantBoost && p.boost > 2 && throttle >= 0;
    if (p.boosting) {
      p.boost = Math.max(0, p.boost - dt * 28);
    } else {
      p.boost = Math.min(100, p.boost + dt * 11);
    }

    const fwdX = Math.sin(p.yaw), fwdZ = Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw), rightZ = -Math.sin(p.yaw);

    // Project velocity into local forward/lateral axes
    let forwardVel = p.vel.x * fwdX + p.vel.z * fwdZ;
    let lateralVel = p.vel.x * rightX + p.vel.z * rightZ;

    // Speed & acceleration modifiers
    let maxSpd = p.spec.maxSpeed;
    if (p.buffs.speed > 0) maxSpd *= 1.24;
    if (p.buffs.overdrive > 0) maxSpd *= 1.35;
    if (p.boosting) maxSpd *= 1.34;
    if (p.buffs.empSlow > 0) maxSpd *= 0.48;

    p.braking = (throttle < 0 && forwardVel > 2) || handbrake;

    if (p.grounded) {
      if (throttle > 0) {
        forwardVel += throttle * p.spec.accel * (p.boosting ? 1.65 : 1.0) * (p.buffs.overdrive > 0 ? 1.3 : 1.0) * dt;
      } else if (throttle < 0) {
        if (forwardVel > 1.5) forwardVel -= p.spec.brake * dt;
        else forwardVel += throttle * p.spec.accel * 0.62 * dt;
      } else {
        // Rolling friction
        forwardVel *= Math.pow(0.45, dt);
      }

      if (handbrake) forwardVel *= Math.pow(0.28, dt);

      // Clamp speed
      forwardVel = Math.max(-maxSpd * 0.42, Math.min(maxSpd, forwardVel));

      // Smooth steering scaled by speed
      const speedFactor = Math.min(1, Math.abs(forwardVel) / 10);
      const revSign = forwardVel >= -0.4 ? 1 : -1;
      const driftTurnBoost = handbrake ? 1.48 : 1.0;
      p.yaw += steerIn * p.spec.handling * speedFactor * revSign * driftTurnBoost * dt;

      // Lateral tire grip (lower grip during handbrake drift => smooth tail-out slide!)
      const grip = handbrake ? 1.6 : 6.4;
      lateralVel *= Math.exp(-grip * dt);

      // Recompute world velocity
      const nfX = Math.sin(p.yaw), nfZ = Math.cos(p.yaw);
      const nrX = Math.cos(p.yaw), nrZ = -Math.sin(p.yaw);
      p.vel.x = nfX * forwardVel + nrX * lateralVel;
      p.vel.z = nfZ * forwardVel + nrZ * lateralVel;
    } else {
      // Airborne slight drag
      p.vel.x *= Math.pow(0.92, dt);
      p.vel.z *= Math.pow(0.92, dt);
    }

    // Apply horizontal movement
    p.pos.x += p.vel.x * dt;
    p.pos.z += p.vel.z * dt;

    // Arena boundary bounce
    const limit = ARENA_HALF - 3.2;
    if (p.pos.x > limit) { p.pos.x = limit; p.vel.x = -Math.abs(p.vel.x) * 0.45; IW.sound.playCrash(0.45); }
    if (p.pos.x < -limit) { p.pos.x = -limit; p.vel.x = Math.abs(p.vel.x) * 0.45; IW.sound.playCrash(0.45); }
    if (p.pos.z > limit) { p.pos.z = limit; p.vel.z = -Math.abs(p.vel.z) * 0.45; IW.sound.playCrash(0.45); }
    if (p.pos.z < -limit) { p.pos.z = -limit; p.vel.z = Math.abs(p.vel.z) * 0.45; IW.sound.playCrash(0.45); }

    // Static obstacle collisions (anti-stick separation)
    const carR = p.spec.width * 0.62;
    for (const c of colliders) {
      if (p.pos.y > c.maxY - 0.3) continue;
      const cx = Math.max(c.minX, Math.min(p.pos.x, c.maxX));
      const cz = Math.max(c.minZ, Math.min(p.pos.z, c.maxZ));
      const dx = p.pos.x - cx;
      const dz = p.pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < carR * carR) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist, nz = dz / dist;
        const pen = carR - dist;
        p.pos.x += nx * pen;
        p.pos.z += nz * pen;
        const vn = p.vel.x * nx + p.vel.z * nz;
        if (vn < 0) {
          p.vel.x -= 1.42 * vn * nx;
          p.vel.z -= 1.42 * vn * nz;
          if (Math.abs(vn) > 7) {
            spawnSparks(cx, p.pos.y + 0.9, cz, 8);
            IW.sound.playCrash(Math.abs(vn) / 30);
            camShake = Math.min(1.5, camShake + Math.abs(vn) * 0.025);
          }
        }
      }
    }

    // Vehicle-to-Vehicle collision & ram damage
    if (remotePlayer && remotePlayer.alive) {
      const dx = p.pos.x - remotePlayer.pos.x;
      const dz = p.pos.z - remotePlayer.pos.z;
      const minD = (p.spec.width + remotePlayer.spec.width) * 0.56;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD && Math.abs(p.pos.y - remotePlayer.pos.y) < 2.2) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist, nz = dz / dist;
        const pen = (minD - dist) * 0.65;
        p.pos.x += nx * pen; p.pos.z += nz * pen;
        const rvx = p.vel.x - remotePlayer.vel.x;
        const rvz = p.vel.z - remotePlayer.vel.z;
        const rel = rvx * nx + rvz * nz;
        if (rel < -2) {
          const bounce = -rel * 0.65;
          p.vel.x += nx * bounce; p.vel.z += nz * bounce;
          const mx = (p.pos.x + remotePlayer.pos.x) * 0.5;
          const mz = (p.pos.z + remotePlayer.pos.z) * 0.5;
          spawnSparks(mx, p.pos.y + 1.0, mz, 14);
          IW.sound.playCrash(Math.min(1, Math.abs(rel) / 26));
          camShake = Math.min(1.6, camShake + 0.45);
          // Authoritative host deals ram damage based on weight ratio
          if (isMultiplayer && IW.net.isHost && Math.abs(rel) > 10) {
            const pSpeed = Math.hypot(p.vel.x, p.vel.z);
            const rSpeed = Math.hypot(remotePlayer.vel.x, remotePlayer.vel.z);
            const ramDmg = Math.min(160, Math.round(Math.abs(rel) * 3.4));
            if (pSpeed > rSpeed) {
              applyDamage(remotePlayer, Math.round(ramDmg * (p.spec.weight / remotePlayer.spec.weight)), p.pos, 'ram', true);
            } else {
              applyDamage(p, Math.round(ramDmg * (remotePlayer.spec.weight / p.spec.weight)), remotePlayer.pos, 'ram', false);
            }
          }
        }
      }
    }

    // Vertical / Ramp / Airborne Physics
    const gH = getGroundHeight(p.pos.x, p.pos.z, p.pos.y);
    const wasAir = !p.grounded;
    if (p.pos.y > gH + 0.08 || p.vel.y > 0.5) {
      p.vel.y -= GRAVITY * dt;
      p.pos.y += p.vel.y * dt;
      p.grounded = false;
      if (p.pos.y <= gH) {
        if (wasAir && p.vel.y < -5) {
          p.suspVel = p.vel.y * 0.08;
          camShake = Math.min(1.4, camShake + Math.min(0.6, Math.abs(p.vel.y) * 0.035));
          IW.sound.playCrash(Math.min(0.7, Math.abs(p.vel.y) / 24));
          // Landing dust puff
          for (let i = 0; i < 6; i++) {
            spawnParticle({
              map: tex.smoke, color: 0xa8947d,
              x: p.pos.x + (Math.random() - 0.5) * 2.5,
              y: gH + 0.3,
              z: p.pos.z + (Math.random() - 0.5) * 2.5,
              vx: (Math.random() - 0.5) * 7, vy: 1 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 7,
              size: 1.8, grow: 4.5, life: 0.65, opacity: 0.52,
            });
          }
        }
        p.pos.y = gH;
        p.vel.y = 0;
        p.grounded = true;
      }
    } else {
      // Smoothly follow ramp slope & launch off crest
      const dy = gH - p.pos.y;
      if (dy > 0.02) {
        p.vel.y = Math.max(p.vel.y, (dy / dt) * 0.88);
      } else {
        p.vel.y = 0;
      }
      p.pos.y = gH;
      p.grounded = true;
    }

    // Visual pitch, roll, suspension bounce
    const slopeTarget = p.grounded ? Math.max(-0.34, Math.min(0.34, -(p.vel.y / Math.max(10, Math.abs(forwardVel))) * 0.7)) : Math.max(-0.42, Math.min(0.42, -p.vel.y * 0.024));
    p.pitch += (slopeTarget - p.pitch) * Math.min(1, dt * 10);
    const targetRoll = -Math.max(-0.14, Math.min(0.14, lateralVel * 0.008 + steerIn * (Math.abs(forwardVel) / 60) * 0.08));
    p.roll += (targetRoll - p.roll) * Math.min(1, dt * 9);

    p.suspVel += (-p.suspY * 45 - p.suspVel * 6.5) * dt;
    p.suspY += p.suspVel * dt;

    p.speed = Math.hypot(p.vel.x, p.vel.z);
    p.steerAngle += (steerIn * 0.45 - p.steerAngle) * Math.min(1, dt * 12);
    p.wheelSpin += (forwardVel / p.spec.wheelRadius) * dt;

    // Drifting detection, TIRE SKID MARKS & tire smoke!
    const slipRatio = Math.abs(lateralVel) / Math.max(4, p.speed);
    p.drifting = p.grounded && (handbrake && p.speed > 5 || (slipRatio > 0.28 && p.speed > 9));

    if (p.drifting) {
      p.skidTimer -= dt;
      if (p.skidTimer <= 0) {
        p.skidTimer = 0.028;
        const cosY = Math.cos(p.yaw), sinY = Math.sin(p.yaw);
        const rx = p.spec.wheelX, rz = p.spec.wheelRearZ;
        const lx = p.pos.x + (-rx * cosY + rz * sinY);
        const lz = p.pos.z + (rx * sinY + rz * cosY);
        const rwx = p.pos.x + (rx * cosY + rz * sinY);
        const rwz = p.pos.z + (-rx * sinY + rz * cosY);
        const moveAngle = Math.atan2(p.vel.x, p.vel.z);
        addSkidMark(lx, p.pos.y, lz, moveAngle, Math.max(0.8, p.speed * 0.065), 0.72);
        addSkidMark(rwx, p.pos.y, rwz, moveAngle, Math.max(0.8, p.speed * 0.065), 0.72);

        // Tire smoke puffs
        if (Math.random() > 0.2) {
          for (const [sx, sz] of [[lx, lz], [rwx, rwz]]) {
            spawnParticle({
              map: tex.smoke, color: 0xcfcfcb,
              x: sx, y: p.pos.y + 0.25, z: sz,
              vx: (Math.random() - 0.5) * 2.5, vy: 1.2 + Math.random() * 1.8, vz: (Math.random() - 0.5) * 2.5,
              size: 1.15, grow: 3.4, life: 0.7, opacity: 0.45,
            });
          }
        }
      }
    }

    // Turret aiming
    updateTurretAim(p, dt);

    // Firing input
    if (mouseDown || touchInput.fire) {
      fireWeapon(p, p.activeWeapon);
    }

    // Audio engine feedback
    IW.sound.updateEngine(true, p.speed / p.spec.maxSpeed, p.boosting, p.drifting ? slipRatio + 0.45 : slipRatio, p.spec.pitchMult);

    // Low HP warning beep
    if (p.hp < p.maxHp * 0.25 && p.alive) {
      lowHpBeepTimer -= dt;
      if (lowHpBeepTimer <= 0) { lowHpBeepTimer = 1.1; IW.sound.playUI('back'); }
    }

    syncVehicleVisuals(p, dt);
  }

  function updateTurretAim(ent, dt) {
    if (!pointerLocked && !hasTouch) {
      // Raycast cursor to ground/combat plane for razor-accurate aiming
      const ndcX = mouseScreenX * 2 - 1;
      const ndcY = -(mouseScreenY * 2 - 1);
      raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
      groundPlane.constant = -(ent.pos.y + 1.0);
      if (raycaster.ray.intersectPlane(groundPlane, tmpVec)) {
        turretTargetYaw = Math.atan2(tmpVec.x - ent.pos.x, tmpVec.z - ent.pos.z);
      }
    }
    // Smooth angular wrap
    let diff = turretTargetYaw - ent.turretYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    ent.turretYaw += diff * Math.min(1, dt * 16);
  }

  function syncVehicleVisuals(ent, dt) {
    if (!ent.mesh) return;
    ent.mesh.root.position.copy(ent.pos);
    ent.mesh.root.rotation.set(0, ent.yaw, 0);
    ent.mesh.chassis.position.y = ent.suspY;
    ent.mesh.chassis.rotation.set(ent.pitch, 0, ent.roll);

    // Wheels
    for (const w of ent.mesh.wheels) {
      if (w.front) w.group.rotation.y = ent.steerAngle;
      w.spinGroup.rotation.x = ent.wheelSpin;
    }

    // Turret local yaw = world target - body yaw
    ent.mesh.turret.rotation.y = ent.turretYaw - ent.yaw;
    ent.mesh.setBraking(ent.braking);
    ent.mesh.setBoostFlame(ent.boosting || ent.buffs.overdrive > 0 ? 1 : ent.speed > 18 ? 0.25 : 0);

    // Shield dome visibility
    const hasShield = ent.shield > 0 || ent.buffs.aegis > 0;
    ent.mesh.shieldDome.material.opacity = hasShield ? (0.28 + Math.sin(performance.now() * 0.008) * 0.08) : 0;

    // Muzzle flash fade
    if (ent.muzzleTimer > 0) {
      ent.muzzleTimer -= dt;
      ent.mesh.muzzleSprite.material.opacity = Math.max(0, ent.muzzleTimer / 0.08);
    } else {
      ent.mesh.muzzleSprite.material.opacity = 0;
    }

    // Progressive engine damage smoke & fire pollution!
    const hpPct = ent.hp / ent.maxHp;
    if (ent.alive && hpPct < 0.65) {
      ent.smokeTimer -= dt;
      if (ent.smokeTimer <= 0) {
        ent.smokeTimer = hpPct < 0.25 ? 0.055 : 0.12;
        const fx = ent.pos.x + Math.sin(ent.yaw) * 1.45;
        const fz = ent.pos.z + Math.cos(ent.yaw) * 1.45;
        spawnParticle({
          map: tex.smoke,
          color: hpPct < 0.3 ? 0x1e1b18 : 0x7a7670,
          x: fx + (Math.random() - 0.5) * 0.5,
          y: ent.pos.y + 1.25,
          z: fz + (Math.random() - 0.5) * 0.5,
          vx: (Math.random() - 0.5) * 1.8, vy: 2.8 + Math.random() * 2.2, vz: (Math.random() - 0.5) * 1.8,
          size: hpPct < 0.25 ? 1.5 : 1.0,
          grow: 2.8,
          life: 0.9,
          opacity: hpPct < 0.3 ? 0.68 : 0.42,
        });
        if (hpPct < 0.22 && Math.random() > 0.35) {
          spawnParticle({
            map: tex.fireGlow, color: 0xff7718, additive: true,
            x: fx, y: ent.pos.y + 1.25, z: fz,
            vx: 0, vy: 3.5, vz: 0,
            size: 1.25, grow: 1.2, life: 0.28, opacity: 0.9,
          });
        }
      }
    }
  }

  function updateRemoteInterpolation(dt) {
    const r = remotePlayer;
    if (!r || !r.alive) return;
    // Dead reckoning extrapolation + smooth exponential convergence
    r.targetPos.addScaledVector(r.targetVel, dt * 0.25);
    const lerp = 1 - Math.exp(-12 * dt);
    r.pos.lerp(r.targetPos, lerp);

    let dyaw = r.targetYaw - r.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    r.yaw += dyaw * lerp;

    let dty = r.targetTurretYaw - r.turretYaw;
    while (dty > Math.PI) dty -= Math.PI * 2;
    while (dty < -Math.PI) dty += Math.PI * 2;
    r.turretYaw += dty * lerp;

    r.steerAngle += (r.targetSteer - r.steerAngle) * lerp;
    r.speed = r.targetVel.length();
    r.wheelSpin += (r.speed / r.spec.wheelRadius) * dt;
    Object.keys(r.buffs).forEach((k) => { if (r.buffs[k] > 0) r.buffs[k] = Math.max(0, r.buffs[k] - dt); });

    // Remote drift skid marks
    if (r.drifting && Math.random() > 0.45) {
      addSkidMark(r.pos.x, r.pos.y, r.pos.z, r.yaw, 1.0, 0.52);
    }

    syncVehicleVisuals(r, dt);
  }

  // ===== UPDATE PROJECTILES, MINES, POWERUPS & PARTICLES =====
  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        scene.remove(pr.mesh);
        projectiles.splice(i, 1);
        continue;
      }

      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);

      // Rocket smoke pollution trail & plasma trail!
      if (pr.weapon === 'rocket') {
        pr.trailTimer -= dt;
        if (pr.trailTimer <= 0) {
          pr.trailTimer = settings.graphics === 'low' ? 0.05 : 0.024;
          spawnParticle({
            map: tex.smoke,
            color: Math.random() > 0.35 ? 0x5c5650 : 0x383430,
            x: pr.pos.x, y: pr.pos.y, z: pr.pos.z,
            vx: (Math.random() - 0.5) * 1.4, vy: 0.9 + Math.random() * 1.1, vz: (Math.random() - 0.5) * 1.4,
            size: 1.05, grow: 3.8, life: 0.85, opacity: 0.65,
          });
          spawnParticle({
            map: tex.fireGlow, color: 0xff9b28, additive: true,
            x: pr.pos.x, y: pr.pos.y, z: pr.pos.z,
            size: 0.95, grow: 0.6, life: 0.12, opacity: 0.85,
          });
        }
      } else if (pr.weapon === 'energy') {
        pr.trailTimer -= dt;
        if (pr.trailTimer <= 0) {
          pr.trailTimer = 0.035;
          spawnParticle({
            map: tex.cyanGlow, color: 0x38bdf8, additive: true,
            x: pr.pos.x, y: pr.pos.y, z: pr.pos.z,
            size: 1.1, grow: 1.2, life: 0.18, opacity: 0.72,
          });
        }
      }

      let hit = false;
      let hitTarget = null;

      // Ground / Arena boundary
      if (pr.pos.y <= getGroundHeight(pr.pos.x, pr.pos.z, pr.pos.y) + 0.1 || Math.abs(pr.pos.x) > ARENA_HALF + 2 || Math.abs(pr.pos.z) > ARENA_HALF + 2) {
        hit = true;
      }

      // Static obstacles
      if (!hit) {
        for (const c of colliders) {
          if (pr.pos.x >= c.minX && pr.pos.x <= c.maxX && pr.pos.z >= c.minZ && pr.pos.z <= c.maxZ && pr.pos.y <= c.maxY) {
            hit = true;
            break;
          }
        }
      }

      // Vehicle hit checks
      if (!hit) {
        const candidates = [];
        if (pr.ownerLocal && remotePlayer && remotePlayer.alive) candidates.push(remotePlayer);
        if (!pr.ownerLocal && localPlayer && localPlayer.alive) candidates.push(localPlayer);
        for (const t of candidates) {
          const hitR = t.spec.width * 0.78 + (pr.weapon === 'mg' ? 0.5 : 0.85);
          if (Math.hypot(pr.pos.x - t.pos.x, pr.pos.z - t.pos.z) < hitR && Math.abs(pr.pos.y - (t.pos.y + 1.0)) < 1.95) {
            hit = true;
            hitTarget = t;
            break;
          }
        }
      }

      if (hit) {
        if (pr.weapon === 'rocket' || pr.weapon === 'energy') {
          spawnExplosion(pr.pos.x, pr.pos.y, pr.pos.z, pr.weapon === 'rocket' ? 1.18 : 0.85);
          if (pr.weapon === 'energy') spawnSparks(pr.pos.x, pr.pos.y, pr.pos.z, 18, 0x38bdf8);
        } else {
          // Bullet impact sparks!
          spawnSparks(pr.pos.x, pr.pos.y, pr.pos.z, hitTarget ? 12 : 7);
          if (hitTarget) IW.sound.playHitSpark();
        }

        // Authoritative damage resolution
        const shouldApply = !isMultiplayer || IW.net.isHost;
        if (shouldApply) {
          if (hitTarget) {
            applyDamage(hitTarget, pr.dmg, pr.pos, pr.weapon, pr.ownerLocal);
            if (isMultiplayer) {
              IW.net.send({ t: 'HIT', victim: hitTarget.isLocal ? 'host' : 'client', dmg: pr.dmg, w: pr.weapon, sx: +pr.pos.x.toFixed(1), sz: +pr.pos.z.toFixed(1) });
            }
          } else if (pr.splash > 0) {
            const checkT = pr.ownerLocal ? remotePlayer : localPlayer;
            if (checkT && checkT.alive) {
              const d = Math.hypot(pr.pos.x - checkT.pos.x, pr.pos.z - checkT.pos.z);
              if (d < pr.splash) {
                const sdmg = Math.round(pr.dmg * (1 - d / pr.splash) * 0.85);
                applyDamage(checkT, sdmg, pr.pos, pr.weapon, pr.ownerLocal);
                if (isMultiplayer) {
                  IW.net.send({ t: 'HIT', victim: checkT.isLocal ? 'host' : 'client', dmg: sdmg, w: pr.weapon, sx: +pr.pos.x.toFixed(1), sz: +pr.pos.z.toFixed(1) });
                }
              }
            }
          }
        } else if (pr.ownerLocal && hitTarget) {
          // Immediate visual hit-marker prediction for client responsiveness
          hitMarkerTimer = 0.14;
          IW.sound.playHitSpark();
        }

        scene.remove(pr.mesh);
        projectiles.splice(i, 1);
      }
    }
  }

  function updateMines(dt) {
    for (let i = mines.length - 1; i >= 0; i--) {
      const m = mines[i];
      m.life -= dt;
      m.armTimer -= dt;
      m.blink += dt * (m.armTimer > 0 ? 12 : 4);
      m.led.material.color.setHex(Math.sin(m.blink) > 0 ? 0xff2222 : 0x330000);

      let detonate = m.life <= 0;
      if (!detonate && m.armTimer <= 0) {
        const target = m.ownerLocal ? remotePlayer : localPlayer;
        if (target && target.alive && Math.hypot(m.x - target.pos.x, m.z - target.pos.z) < WEAPONS.mine.radius) {
          detonate = true;
          if (!isMultiplayer || IW.net.isHost) {
            applyDamage(target, WEAPONS.mine.dmg, m, 'mine', m.ownerLocal);
            if (isMultiplayer) {
              IW.net.send({ t: 'HIT', victim: target.isLocal ? 'host' : 'client', dmg: WEAPONS.mine.dmg, w: 'mine', sx: m.x, sz: m.z });
            }
          }
        }
      }

      if (detonate) {
        spawnExplosion(m.x, m.y + 0.3, m.z, 1.35);
        scene.remove(m.grp);
        mines.splice(i, 1);
      }
    }
  }

  function updatePowerups(dt, timeSec) {
    for (const pu of powerups) {
      if (!pu.active) {
        pu.respawnTimer -= dt;
        if (pu.respawnTimer <= 0 && (!isMultiplayer || IW.net.isHost)) {
          pu.active = true;
          pu.group.visible = true;
          if (isMultiplayer) IW.net.send({ t: 'PU_SPAWN', id: pu.id });
        }
        continue;
      }
      pu.core.rotation.y = timeSec * 1.9 + pu.id;
      pu.core.position.y = Math.sin(timeSec * 2.8 + pu.id) * 0.25;

      // Pickup check (local player, or host validates remote)
      const checkEnts = [localPlayer];
      if (isMultiplayer && IW.net.isHost && remotePlayer) checkEnts.push(remotePlayer);
      for (const ent of checkEnts) {
        if (!ent || !ent.alive) continue;
        if (Math.hypot(ent.pos.x - pu.x, ent.pos.z - pu.z) < 3.6 && Math.abs(ent.pos.y - pu.y) < 3.0) {
          applyPowerup(ent, pu);
          if (isMultiplayer) IW.net.send({ t: 'PU_TAKE', id: pu.id, who: ent.isLocal ? 'host' : 'client' });
          break;
        }
      }
    }
  }

  function applyPowerup(ent, pu) {
    pu.active = false;
    pu.respawnTimer = 18;
    pu.group.visible = false;
    if (pu.type === 'repair') ent.hp = Math.min(ent.maxHp, ent.hp + 300);
    else if (pu.type === 'shield') ent.shield = ent.maxShield;
    else if (pu.type === 'boost') { ent.boost = 100; ent.buffs.speed = 6.5; }
    else if (pu.type === 'damage') ent.buffs.damage = 8.0;
    else if (pu.type === 'rapid') ent.buffs.rapid = 8.0;

    if (ent.isLocal) {
      stats.pickups++;
      pushFeed(pu.def.label, pu.def.css);
      IW.sound.playPowerup();
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.mesh);
        particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.kind === 'debris' && p.mesh.position.y < 0.2) {
        p.mesh.position.y = 0.2;
        p.vy = -p.vy * 0.4;
        p.vx *= 0.7; p.vz *= 0.7;
      }
      if (p.kind === 'spark' || p.kind === 'debris') {
        p.mesh.rotation.x += p.rotSpeed * dt;
        p.mesh.rotation.y += p.rotSpeed * dt;
      } else {
        const s = p.mesh.scale.x + p.grow * dt;
        p.mesh.scale.set(s, s, s);
      }
      p.mesh.material.opacity = (p.life / p.maxLife) * p.startOpacity;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        scene.remove(sw.mesh);
        shockwaves.splice(i, 1);
        continue;
      }
      const prog = 1 - sw.life / sw.maxLife;
      const sc = 1 + prog * sw.maxScale;
      sw.mesh.scale.set(sc, sc, sc);
      sw.mesh.material.opacity = (1 - prog) * 0.85;
    }

    if (activeFlashLightTimer > 0) {
      activeFlashLightTimer -= dt;
      if (activeFlashLightTimer <= 0) flashLight.intensity = 0;
      else flashLight.intensity *= Math.pow(0.08, dt);
    }
    if (activeMuzzleLightTimer > 0) {
      activeMuzzleLightTimer -= dt;
      if (activeMuzzleLightTimer <= 0) muzzleLight.intensity = 0;
    }
  }

  // ===== CAMERA SYSTEM =====
  function updateCamera(dt) {
    if (gameState === STATE.MAIN_MENU || gameState === STATE.MULTIPLAYER_LOBBY || gameState === STATE.VEHICLE_GARAGE) {
      // Dramatic live showcase orbit around selected garage rig on central platform
      if (localPlayer && localPlayer.mesh) localPlayer.mesh.root.visible = false;
      garageTurntable.visible = true;
      if (!garageDragging) garageOrbitYaw += dt * 0.28;
      const rad = gameState === STATE.VEHICLE_GARAGE ? 8.2 : 9.4;
      const xOff = gameState === STATE.MAIN_MENU ? -2.2 : 0;
      camera.position.set(
        Math.sin(garageOrbitYaw) * rad + xOff,
        2.4 + 2.6 + Math.sin(garageOrbitPitch) * 3.8,
        Math.cos(garageOrbitYaw) * rad
      );
      camera.lookAt(xOff * 0.35, 3.25, 0);
      camera.fov += (50 - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
      return;
    }

    garageTurntable.visible = false;
    if (localPlayer && localPlayer.mesh && localPlayer.alive) localPlayer.mesh.root.visible = true;

    const p = localPlayer;
    if (!p) return;

    const distScale = settings.camDist / 100;
    const dist = (10.5 + Math.min(3.5, p.speed * 0.055)) * distScale;
    const height = (4.6 + Math.min(1.4, p.speed * 0.02)) * distScale;

    const backX = -Math.sin(p.yaw);
    const backZ = -Math.cos(p.yaw);
    const desiredPos = tmpVec2.set(
      p.pos.x + backX * dist,
      p.pos.y + height,
      p.pos.z + backZ * dist
    );
    const desiredLook = tmpVec3.set(
      p.pos.x + Math.sin(p.yaw) * 6.5,
      p.pos.y + 1.9,
      p.pos.z + Math.cos(p.yaw) * 6.5
    );

    const followLerp = 1 - Math.exp(-8.5 * dt);
    camPosCurrent.lerp(desiredPos, followLerp);
    camLookCurrent.lerp(desiredLook, 1 - Math.exp(-12 * dt));

    // Apply impact camera shake
    let sx = 0, sy = 0;
    if (camShake > 0.01) {
      sx = (Math.random() - 0.5) * camShake * 0.9;
      sy = (Math.random() - 0.5) * camShake * 0.7;
      camShake = Math.max(0, camShake - dt * 3.6);
    }

    camera.position.set(camPosCurrent.x + sx, camPosCurrent.y + sy, camPosCurrent.z);
    camera.lookAt(camLookCurrent);

    // Dynamic FOV boost kick
    const targetFov = 62 + (p.boosting || p.buffs.overdrive > 0 ? 11 : Math.min(6, p.speed * 0.1));
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
    camera.updateProjectionMatrix();
  }

  // ===== HUD & RADAR =====
  function pushFeed(text, cls) {
    const feed = $('hud-feed');
    const el = document.createElement('div');
    el.className = 'feed-item ' + (cls || '');
    el.textContent = text;
    feed.appendChild(el);
    setTimeout(() => el.remove(), 2600);
    while (feed.children.length > 4) feed.firstChild.remove();
  }

  function showBanner(text) {
    const b = $('hud-banner');
    b.textContent = text;
    b.classList.remove('hidden');
    setTimeout(() => b.classList.add('hidden'), 2400);
  }

  function updateHUD(dt) {
    if (gameState !== STATE.PLAYING && gameState !== STATE.PAUSED) return;
    const p = localPlayer;
    if (!p) return;

    // Vignette & indicators fade
    if (damageFlash > 0) damageFlash = Math.max(0, damageFlash - dt * 2.2);
    const lowHpPulse = p.hp < p.maxHp * 0.25 && p.alive ? 0.35 + Math.sin(performance.now() * 0.008) * 0.2 : 0;
    $('damage-vignette').style.opacity = Math.max(damageFlash, lowHpPulse);
    $('boost-lines').style.opacity = p.boosting || p.buffs.overdrive > 0 ? '0.85' : '0';
    $('low-hp-warning').classList.toggle('hidden', !(p.hp < p.maxHp * 0.25 && p.alive));

    if (hitMarkerTimer > 0) {
      hitMarkerTimer -= dt;
      $('hit-marker').classList.add('show');
    } else {
      $('hit-marker').classList.remove('show');
    }

    if (dmgArcTimer > 0) {
      dmgArcTimer -= dt;
      const arc = $('damage-arc');
      arc.style.transform = `rotate(${dmgArcAngle}deg)`;
      arc.classList.add('show');
    } else {
      $('damage-arc').classList.remove('show');
    }

    // Throttle text DOM updates (~20 Hz)
    const now = performance.now();
    if (now - lastHudTime < 50) return;
    lastHudTime = now;

    const hpPct = (p.hp / p.maxHp) * 100;
    const hpBar = $('hud-hp-bar');
    hpBar.style.width = hpPct + '%';
    hpBar.classList.toggle('mid', hpPct <= 55 && hpPct > 25);
    hpBar.classList.toggle('low', hpPct <= 25);
    $('hud-hp-text').textContent = `${Math.round(p.hp)} / ${p.maxHp}`;
    $('hud-top-player-hp').style.width = hpPct + '%';

    const shBar = $('hud-shield-bar');
    const shVal = $('hud-shield-val');
    shBar.style.width = (p.shield / p.maxShield) * 100 + '%';
    shVal.classList.toggle('hidden', p.shield <= 0);
    shVal.textContent = `+${Math.round(p.shield)}`;

    $('hud-boost-bar').style.width = p.boost + '%';
    $('hud-boost-pct').textContent = Math.round(p.boost) + '%';

    const kmh = Math.round(p.speed * 3.6);
    $('hud-speed').textContent = kmh;
    $('tag-gear').textContent = kmh < 3 ? 'N' : kmh < 35 ? '1' : kmh < 72 ? '2' : kmh < 112 ? '3' : kmh < 152 ? '4' : '5';
    $('tag-drift').classList.toggle('hidden', !p.drifting);
    $('tag-air').classList.toggle('hidden', p.grounded);
    $('tag-boost').classList.toggle('hidden', !p.boosting);

    // Opponent top bar
    const oppBlock = $('hud-opponent-block');
    oppBlock.classList.toggle('hidden', !isMultiplayer || !remotePlayer);
    if (remotePlayer) {
      $('hud-enemy-name').textContent = remotePlayer.callsign;
      $('hud-top-enemy-hp').style.width = (remotePlayer.hp / remotePlayer.maxHp) * 100 + '%';
    }
    $('hud-player-name').textContent = p.callsign;
    $('hud-player-score').textContent = stats.myScore;
    $('hud-enemy-score').textContent = stats.enemyScore;

    // Network status pill
    $('hud-conn-pill').classList.toggle('hidden', !isMultiplayer);
    if (isMultiplayer) {
      $('hud-room-code').textContent = IW.net.roomCode;
      $('hud-ping').textContent = (IW.net.pingMs || '--') + 'ms';
    }
    $('hud-fps').classList.toggle('hidden', !settings.showFps);
    if (settings.showFps) $('hud-fps').textContent = currentFps + ' FPS';

    // Weapon slots
    document.querySelectorAll('.wep-slot[data-weapon]').forEach((el) => {
      el.classList.toggle('active', el.dataset.weapon === p.activeWeapon);
    });
    $('wep-rocket-meta').textContent = p.rocketReload > 0 ? `${p.rocketReload.toFixed(1)}s` : `${p.rocketMag}/${WEAPONS.rocket.mag}`;
    $('wep-mine-meta').textContent = p.mineReload > 0 ? `${p.mineReload.toFixed(1)}s` : `${p.mineMag}/${WEAPONS.mine.mag}`;
    $('wep-energy-meta').textContent = p.cd.energy > 0 ? `${p.cd.energy.toFixed(1)}s` : 'RDY';
    $('wep-energy-cd').style.height = (p.cd.energy / WEAPONS.energy.cd) * 100 + '%';
    $('hud-special-name').textContent = p.spec.specialName;
    $('hud-special-meta').textContent = p.cd.special > 0 ? `${p.cd.special.toFixed(0)}s` : 'READY';
    $('hud-special-cd').style.height = (p.cd.special / p.spec.specialCd) * 100 + '%';

    // Active buffs chips
    const buffsEl = $('hud-buffs');
    const chips = [];
    if (p.buffs.overdrive > 0) chips.push(`OVERDRIVE ${p.buffs.overdrive.toFixed(1)}s`);
    if (p.buffs.aegis > 0) chips.push(`AEGIS ${p.buffs.aegis.toFixed(1)}s`);
    if (p.buffs.damage > 0) chips.push(`DMG+ ${p.buffs.damage.toFixed(1)}s`);
    if (p.buffs.rapid > 0) chips.push(`RAPID ${p.buffs.rapid.toFixed(1)}s`);
    if (p.buffs.speed > 0) chips.push(`TURBO ${p.buffs.speed.toFixed(1)}s`);
    buffsEl.innerHTML = chips.map((c) => `<span class="buff-chip">${c}</span>`).join('');

    drawRadar();
  }

  function drawRadar() {
    const c = $('radar-canvas');
    if (!c || !localPlayer) return;
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height, cx = w * 0.5, cy = h * 0.5, rad = w * 0.48;
    ctx.clearRect(0, 0, w, h);

    // Subtle radar rings
    ctx.strokeStyle = 'rgba(245,158,11,0.22)';
    ctx.lineWidth = 1;
    for (const r of [0.33, 0.66, 0.96]) {
      ctx.beginPath(); ctx.arc(cx, cy, rad * r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, h); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.stroke();

    const scale = rad / (ARENA_HALF * 0.95);
    const px = localPlayer.pos.x, pz = localPlayer.pos.z;
    const cosY = Math.cos(localPlayer.yaw), sinY = Math.sin(localPlayer.yaw);

    function toRadar(wx, wz) {
      const dx = wx - px, dz = wz - pz;
      const rx = -(dx * cosY - dz * sinY) * scale;
      const ry = -(dx * sinY + dz * cosY) * scale;
      return [cx + rx, cy + ry];
    }

    // Power-ups
    for (const pu of powerups) {
      if (!pu.active) continue;
      const [rx, ry] = toRadar(pu.x, pu.z);
      if (Math.hypot(rx - cx, ry - cy) > rad - 3) continue;
      ctx.fillStyle = '#' + pu.def.color.toString(16).padStart(6, '0');
      ctx.beginPath(); ctx.arc(rx, ry, 2.7, 0, Math.PI * 2); ctx.fill();
    }

    // Mines
    ctx.fillStyle = '#fb923c';
    for (const m of mines) {
      const [rx, ry] = toRadar(m.x, m.z);
      if (Math.hypot(rx - cx, ry - cy) > rad - 3) continue;
      ctx.fillRect(rx - 2, ry - 2, 4, 4);
    }

    // Opponent blip
    if (remotePlayer && remotePlayer.alive) {
      const [rx, ry] = toRadar(remotePlayer.pos.x, remotePlayer.pos.z);
      const d = Math.hypot(rx - cx, ry - cy);
      let bx = rx, by = ry;
      if (d > rad - 6) {
        bx = cx + ((rx - cx) / d) * (rad - 6);
        by = cy + ((ry - cy) / d) * (rad - 6);
      }
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(bx, by, 4.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke();
    }

    // Player center arrow
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6); ctx.lineTo(cx - 4.5, cy + 5); ctx.lineTo(cx + 4.5, cy + 5);
    ctx.closePath(); ctx.fill();
  }

  // ===== NETWORKING CALLBACKS =====
  function setupNetworkHandlers() {
    IW.net.onStatus = (msg) => {
      $('host-status-text').textContent = msg;
      const js = $('join-status-text');
      js.textContent = msg;
      js.classList.remove('err');
    };

    IW.net.onError = (msg) => {
      const js = $('join-status-text');
      js.textContent = msg;
      js.classList.add('err');
      $('host-status-text').textContent = msg;
      $('btn-join-room').disabled = false;
    };

    IW.net.onPeerConnected = ({ isHost, roomCode }) => {
      IW.sound.playUI('connect');
      isMultiplayer = true;
      $('join-status-text').classList.add('ok');
      $('join-status-text').textContent = 'Connected! Launching arena…';
      $('btn-join-room').disabled = false;

      // Exchange HELLO with vehicle choice & callsign
      IW.net.send({
        t: 'HELLO',
        callsign: settings.callsign || 'PILOT',
        vehicleId: settings.vehicleId,
        paintHex: settings.paintHex,
        mode: lobbyMode,
      });
    };

    IW.net.onMessage = (msg) => {
      switch (msg.t) {
        case 'HELLO':
          enemyMeta = {
            callsign: String(msg.callsign || 'OPPONENT').slice(0, 12).toUpperCase(),
            vehicleId: msg.vehicleId || 'muscle',
            paintHex: msg.paintHex !== undefined ? msg.paintHex : 0x22558f,
          };
          if (IW.net.isHost) {
            matchMode = lobbyMode;
            IW.net.send({ t: 'START', mode: matchMode });
            startMatch(matchMode, true);
          }
          break;

        case 'START':
          matchMode = msg.mode || 'free';
          startMatch(matchMode, true);
          break;

        case 'STATE':
          if (remotePlayer) {
            remotePlayer.targetPos.set(msg.x, msg.y, msg.z);
            remotePlayer.targetVel.set(msg.vx, msg.vy, msg.vz);
            remotePlayer.targetYaw = msg.ry;
            remotePlayer.targetTurretYaw = msg.ty;
            remotePlayer.targetSteer = msg.st || 0;
            remotePlayer.drifting = !!msg.dr;
            remotePlayer.boosting = !!msg.bo;
            remotePlayer.braking = !!msg.br;
            if (typeof msg.hp === 'number' && !IW.net.isHost) {
              remotePlayer.hp = msg.hp;
            }
          }
          break;

        case 'HOST_SYNC':
          // Authoritative health/shield sync from host -> client
          if (!IW.net.isHost && localPlayer) {
            localPlayer.hp = msg.cHp;
            localPlayer.shield = msg.cSh;
            if (remotePlayer) {
              remotePlayer.hp = msg.hHp;
              remotePlayer.shield = msg.hSh;
            }
            stats.myScore = msg.cScore;
            stats.enemyScore = msg.hScore;
          }
          break;

        case 'FIRE':
          if (remotePlayer) fireWeapon(remotePlayer, msg.w, msg.o, msg.d);
          break;

        case 'SPECIAL':
          if (remotePlayer) triggerSpecial(remotePlayer, true);
          break;

        case 'HIT':
          if (!IW.net.isHost) {
            const victim = msg.victim === 'client' ? localPlayer : remotePlayer;
            if (victim) {
              applyDamage(victim, msg.dmg, { x: msg.sx, z: msg.sz }, msg.w, victim !== localPlayer);
            }
          }
          break;

        case 'PU_TAKE': {
          const pu = powerups.find((p) => p.id === msg.id);
          if (pu && pu.active) {
            const ent = (IW.net.isHost ? msg.who === 'host' : msg.who === 'client') ? localPlayer : remotePlayer;
            if (ent) applyPowerup(ent, pu);
          }
          break;
        }

        case 'PU_SPAWN': {
          const pu = powerups.find((p) => p.id === msg.id);
          if (pu) { pu.active = true; pu.group.visible = true; }
          break;
        }

        case 'DESTROYED':
          if (!IW.net.isHost) {
            stats.myScore = msg.clientScore;
            stats.enemyScore = msg.hostScore;
            const victim = msg.victim === 'client' ? localPlayer : remotePlayer;
            if (victim && victim.alive) handleDestruction(victim);
          }
          break;

        case 'REMATCH_REQ':
          enemyRematchReady = true;
          $('rematch-wait-text').textContent = 'Opponent is ready for rematch!';
          if (myRematchReady) {
            if (IW.net.isHost) IW.net.send({ t: 'REMATCH_GO' });
            restartRound();
          }
          break;

        case 'REMATCH_GO':
          restartRound();
          break;
      }
    };

    IW.net.onDisconnected = (reason) => {
      if (isMultiplayer && gameState !== STATE.MAIN_MENU && gameState !== STATE.MULTIPLAYER_LOBBY) {
        unlockPointer();
        $('disconnect-reason').textContent = reason || 'Lost WebRTC link to opponent.';
        showScreen('disconnect');
      }
    };
  }

  function startMatch(mode, mp) {
    matchMode = mode;
    isMultiplayer = !!mp;
    requestLandscapeFullscreen();
    IW.sound.unlock();
    IW.sound.setMusicActive(true);

    stats = { damageDealt: 0, hits: 0, pickups: 0, myScore: 0, enemyScore: 0 };
    clearCombatObjects();
    spawnLocalPlayer();
    if (isMultiplayer) {
      spawnRemotePlayer();
    } else if (remotePlayer) {
      scene.remove(remotePlayer.mesh.root);
      remotePlayer = null;
    }

    // Reset all power-ups
    powerups.forEach((pu) => { pu.active = true; pu.respawnTimer = 0; pu.group.visible = true; });
    skidMarks.forEach((s) => { s.visible = false; });

    $('hud-mode-badge').textContent = mode === 'practice' ? 'PRACTICE' : mode === 'survival' ? 'SURVIVAL' : 'FREE COMBAT';
    gameState = STATE.PLAYING;
    showScreen(null);
    showBanner(isMultiplayer ? 'COMBAT ENGAGED' : 'OPEN ARENA — PRACTICE');
  }

  function restartRound() {
    clearCombatObjects();
    resetEntityToSpawn(localPlayer, getSpawnPoint(IW.net.isHost || !isMultiplayer));
    if (remotePlayer) resetEntityToSpawn(remotePlayer, getSpawnPoint(!IW.net.isHost));
    powerups.forEach((pu) => { pu.active = true; pu.respawnTimer = 0; pu.group.visible = true; });
    myRematchReady = false;
    enemyRematchReady = false;
    gameState = STATE.PLAYING;
    showScreen(null);
    showBanner('ROUND START!');
  }

  function clearCombatObjects() {
    projectiles.forEach((pr) => scene.remove(pr.mesh));
    projectiles = [];
    mines.forEach((m) => scene.remove(m.grp));
    mines = [];
    particles.forEach((p) => scene.remove(p.mesh));
    particles = [];
    shockwaves.forEach((s) => scene.remove(s.mesh));
    shockwaves = [];
  }

  function leaveMatchToMenu() {
    unlockPointer();
    IW.net.disconnect(false);
    isMultiplayer = false;
    IW.sound.setMusicActive(false);
    IW.sound.updateEngine(false, 0, false, 0, 1);
    clearCombatObjects();
    if (remotePlayer) { scene.remove(remotePlayer.mesh.root); remotePlayer = null; }
    resetHostLobbyUI();
    gameState = STATE.MAIN_MENU;
    updateMenuChip();
    showScreen('main');
  }

  function sendNetState(dt) {
    if (!isMultiplayer || !IW.net.connected || !localPlayer) return;
    netSendAccum += dt;
    if (netSendAccum < 0.05) return; // 20 Hz efficient packet rate
    netSendAccum = 0;

    const p = localPlayer;
    IW.net.send({
      t: 'STATE',
      x: +p.pos.x.toFixed(2),
      y: +p.pos.y.toFixed(2),
      z: +p.pos.z.toFixed(2),
      vx: +p.vel.x.toFixed(1),
      vy: +p.vel.y.toFixed(1),
      vz: +p.vel.z.toFixed(1),
      ry: +p.yaw.toFixed(3),
      ty: +p.turretYaw.toFixed(3),
      st: +p.steerAngle.toFixed(2),
      dr: p.drifting ? 1 : 0,
      bo: p.boosting ? 1 : 0,
      br: p.braking ? 1 : 0,
      hp: Math.round(p.hp),
    });

    if (IW.net.isHost && remotePlayer) {
      IW.net.send({
        t: 'HOST_SYNC',
        hHp: Math.round(p.hp),
        hSh: Math.round(p.shield),
        cHp: Math.round(remotePlayer.hp),
        cSh: Math.round(remotePlayer.shield),
        hScore: stats.myScore,
        cScore: stats.enemyScore,
      });
    }
  }

  // ===== MAIN LOOP =====
  let lastTime = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    // FPS tracking
    fpsCount++;
    fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      currentFps = Math.round(fpsCount / fpsTimer);
      fpsCount = 0; fpsTimer = 0;
    }

    if (gameState === STATE.PLAYING) {
      updateLocalPhysics(dt);
      if (isMultiplayer) updateRemoteInterpolation(dt);
      updateProjectiles(dt);
      updateMines(dt);
      updatePowerups(dt, now * 0.001);
      updateParticles(dt);
      sendNetState(dt);
      updateHUD(dt);
    } else if (gameState === STATE.PAUSED) {
      IW.sound.updateEngine(false, 0, false, 0, 1);
    } else {
      updatePowerups(dt, now * 0.001);
      updateParticles(dt);
    }

    updateCamera(dt);
    renderer.render(scene, camera);
  }

  // ===== UI, GARAGE, LOBBY & INPUT BINDINGS =====
  function updateMenuChip() {
    const spec = IW.getVehicleSpec(settings.vehicleId);
    $('menu-vehicle-name').textContent = spec.name;
    $('menu-vehicle-class').textContent = `${spec.className} • ${spec.hp} HP`;
    $('lobby-rig-name').textContent = spec.name;
  }

  function populateGarage() {
    const list = $('garage-vehicle-list');
    list.innerHTML = '';
    IW.VEHICLES.forEach((v) => {
      const btn = document.createElement('button');
      btn.className = 'veh-card' + (v.id === settings.vehicleId ? ' selected' : '');
      btn.innerHTML = `
        <div class="veh-card-top">
          <span class="veh-card-name">${v.name}</span>
          <span class="veh-card-hp">${v.hp} HP</span>
        </div>
        <div class="veh-card-sub">${v.className} · ${v.displaySpeed} KM/H</div>
      `;
      btn.addEventListener('click', () => {
        IW.sound.unlock(); IW.sound.playUI('click');
        settings.vehicleId = v.id;
        settings.paintHex = v.defaultPaint;
        saveSettings();
        populateGarage();
        rebuildGarageCar();
        updateMenuChip();
      });
      list.appendChild(btn);
    });

    const sw = $('paint-swatches');
    sw.innerHTML = '';
    IW.PAINTS.forEach((pt) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (pt.hex === settings.paintHex ? ' selected' : '');
      b.style.background = pt.css;
      b.title = pt.name;
      b.addEventListener('click', () => {
        IW.sound.unlock(); IW.sound.playUI('click');
        settings.paintHex = pt.hex;
        saveSettings();
        if (garageCar) garageCar.setPaint(pt.hex);
        populateGarage();
      });
      sw.appendChild(b);
    });

    const spec = IW.getVehicleSpec(settings.vehicleId);
    $('spec-class').textContent = spec.className;
    $('spec-name').textContent = spec.name;
    $('spec-desc').textContent = spec.desc;
    $('stat-speed').style.width = (spec.displaySpeed / 220) * 100 + '%';
    $('stat-speed-val').textContent = spec.displaySpeed;
    $('stat-accel').style.width = spec.accelStat + '%';
    $('stat-accel-val').textContent = spec.accelStat;
    $('stat-handling').style.width = spec.handlingStat + '%';
    $('stat-handling-val').textContent = spec.handlingStat;
    $('stat-armor').style.width = (spec.hp / 1500) * 100 + '%';
    $('stat-armor-val').textContent = spec.hp;
    $('stat-weight').style.width = (spec.weight / 3.6) * 100 + '%';
    $('stat-weight-val').textContent = spec.weight.toFixed(1) + 'T';
    $('spec-special-name').textContent = spec.specialName;
    $('spec-special-desc').textContent = spec.specialDesc;
    $('input-callsign').value = settings.callsign || 'PILOT';
  }

  function resetHostLobbyUI() {
    $('host-idle-view').classList.remove('hidden');
    $('host-active-view').classList.add('hidden');
    $('join-status-text').textContent = '';
    $('join-status-text').className = 'lobby-status';
    $('btn-join-room').disabled = false;
  }

  function renderHostOtp(code) {
    const spans = $('host-otp-digits').querySelectorAll('span:not(.otp-sep)');
    for (let i = 0; i < 6; i++) spans[i].textContent = code[i] || '-';
  }

  function getJoinOtp() {
    return Array.from(document.querySelectorAll('#join-otp-group .otp-cell'))
      .map((el) => el.value.replace(/\D/g, ''))
      .join('');
  }

  function applyAudioSettings() {
    IW.sound.setVolumes(settings.sfx / 100, settings.engine / 100, settings.music / 100);
  }

  function syncSettingsUI() {
    document.querySelectorAll('#set-graphics .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.val === settings.graphics));
    document.querySelectorAll('#set-controls .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.val === settings.controls));
    $('set-sfx').value = settings.sfx; $('val-sfx').textContent = settings.sfx + '%';
    $('set-engine').value = settings.engine; $('val-engine').textContent = settings.engine + '%';
    $('set-music').value = settings.music; $('val-music').textContent = settings.music + '%';
    $('set-camdist').value = settings.camDist; $('val-camdist').textContent = settings.camDist + '%';
    $('set-aimsens').value = settings.aimSens; $('val-aimsens').textContent = settings.aimSens + '%';
    $('set-steersens').value = settings.steerSens; $('val-steersens').textContent = settings.steerSens + '%';
    $('set-fps').checked = !!settings.showFps;
    $('set-autofull').checked = !!settings.autoFullscreen;
  }

  function unlockPointer() {
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {}
    pointerLocked = false;
  }

  function bindEvents() {
    setupNetworkHandlers();
    updateMenuChip();
    populateGarage();
    syncSettingsUI();

    // Main Menu
    $('btn-play').addEventListener('click', () => { IW.sound.unlock(); IW.sound.playUI('click'); startMatch('practice', false); });
    $('btn-multiplayer').addEventListener('click', () => {
      IW.sound.unlock(); IW.sound.playUI('click');
      gameState = STATE.MULTIPLAYER_LOBBY;
      updateMenuChip();
      showScreen('lobby');
    });
    $('btn-garage').addEventListener('click', () => {
      IW.sound.unlock(); IW.sound.playUI('click');
      gameState = STATE.VEHICLE_GARAGE;
      populateGarage();
      rebuildGarageCar();
      showScreen('garage');
    });
    $('btn-settings').addEventListener('click', () => {
      IW.sound.unlock(); IW.sound.playUI('click');
      settingsReturnState = STATE.MAIN_MENU;
      syncSettingsUI();
      showScreen('settings');
    });
    $('btn-howto').addEventListener('click', () => { IW.sound.unlock(); IW.sound.playUI('click'); showScreen('howto'); });
    $('btn-menu-mute').addEventListener('click', () => {
      IW.sound.unlock();
      IW.sound.setMuted(!IW.sound.muted);
      $('btn-menu-mute').textContent = IW.sound.muted ? '🔇' : '🔊';
    });
    $('btn-menu-fullscreen').addEventListener('click', toggleFullscreen);
    $('btn-hud-fullscreen').addEventListener('click', toggleFullscreen);
    $('btn-force-landscape').addEventListener('click', requestLandscapeFullscreen);

    // Garage
    $('btn-garage-back').addEventListener('click', () => { IW.sound.playUI('back'); gameState = STATE.MAIN_MENU; updateMenuChip(); showScreen('main'); });
    $('btn-garage-deploy').addEventListener('click', () => { IW.sound.playUI('click'); startMatch('practice', false); });
    $('btn-garage-mp').addEventListener('click', () => { IW.sound.playUI('click'); gameState = STATE.MULTIPLAYER_LOBBY; updateMenuChip(); showScreen('lobby'); });
    $('input-callsign').addEventListener('input', (e) => {
      settings.callsign = e.target.value.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 12) || 'PILOT';
      saveSettings();
    });

    // Garage 3D drag orbit
    canvas.addEventListener('pointerdown', (e) => {
      if (gameState === STATE.VEHICLE_GARAGE || gameState === STATE.MAIN_MENU) {
        garageDragging = true; garageLastX = e.clientX; garageLastY = e.clientY;
      } else if (gameState === STATE.PLAYING && !hasTouch && e.button === 0) {
        mouseDown = true;
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (garageDragging) {
        garageOrbitYaw -= (e.clientX - garageLastX) * 0.008;
        garageOrbitPitch = Math.max(0.06, Math.min(0.65, garageOrbitPitch + (e.clientY - garageLastY) * 0.004));
        garageLastX = e.clientX; garageLastY = e.clientY;
      }
      if (gameState === STATE.PLAYING && !hasTouch) {
        if (pointerLocked) {
          turretTargetYaw -= e.movementX * 0.0032 * (settings.aimSens / 100);
        } else {
          mouseScreenX = e.clientX / Math.max(1, window.innerWidth);
          mouseScreenY = e.clientY / Math.max(1, window.innerHeight);
        }
      }
    });
    window.addEventListener('pointerup', () => { garageDragging = false; mouseDown = false; });

    // Multiplayer Lobby
    $('btn-lobby-back').addEventListener('click', () => {
      IW.sound.playUI('back');
      IW.net.disconnect(true);
      resetHostLobbyUI();
      gameState = STATE.MAIN_MENU;
      showScreen('main');
    });
    $('btn-lobby-garage').addEventListener('click', () => {
      IW.sound.playUI('click');
      gameState = STATE.VEHICLE_GARAGE;
      populateGarage();
      showScreen('garage');
    });
    document.querySelectorAll('#screen-lobby .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#screen-lobby .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        lobbyMode = btn.dataset.mode;
      });
    });

    $('btn-create-room').addEventListener('click', () => {
      IW.sound.unlock(); IW.sound.playUI('click');
      $('host-idle-view').classList.add('hidden');
      $('host-active-view').classList.remove('hidden');
      renderHostOtp('------');
      IW.net.createRoom((otp) => renderHostOtp(otp));
    });
    $('btn-cancel-host').addEventListener('click', () => {
      IW.sound.playUI('back');
      IW.net.disconnect(true);
      resetHostLobbyUI();
    });
    $('btn-copy-code').addEventListener('click', () => {
      if (!IW.net.roomCode) return;
      navigator.clipboard?.writeText(IW.net.roomCode).catch(() => {});
      $('btn-copy-code').textContent = 'COPIED!';
      setTimeout(() => ($('btn-copy-code').textContent = 'COPY CODE'), 1400);
    });

    // 6-digit OTP Input cells with auto-advance, backspace & paste!
    const otpCells = Array.from(document.querySelectorAll('#join-otp-group .otp-cell'));
    otpCells.forEach((cell, idx) => {
      cell.addEventListener('input', (e) => {
        const clean = e.target.value.replace(/\D/g, '');
        e.target.value = clean.slice(-1);
        if (clean && idx < otpCells.length - 1) otpCells[idx + 1].focus();
      });
      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !cell.value && idx > 0) otpCells[idx - 1].focus();
        if (e.key === 'Enter' && getJoinOtp().length === 6) $('btn-join-room').click();
      });
      cell.addEventListener('paste', (e) => {
        const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6);
        if (!pasted) return;
        e.preventDefault();
        pasted.split('').forEach((ch, i) => { if (otpCells[i]) otpCells[i].value = ch; });
        otpCells[Math.min(5, pasted.length - 1)].focus();
      });
    });

    $('btn-join-room').addEventListener('click', () => {
      IW.sound.unlock(); IW.sound.playUI('click');
      const code = getJoinOtp();
      if (code.length !== 6) {
        const js = $('join-status-text');
        js.textContent = 'Enter all 6 digits first.';
        js.classList.add('err');
        return;
      }
      $('btn-join-room').disabled = true;
      IW.net.joinRoom(code);
    });

    // Weapon slots clickable
    document.querySelectorAll('.wep-slot[data-weapon]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (localPlayer) localPlayer.activeWeapon = el.dataset.weapon;
      });
    });
    $('wep-special').addEventListener('click', (e) => {
      e.stopPropagation();
      if (localPlayer) triggerSpecial(localPlayer);
    });

    // Pause Menu
    $('btn-hud-pause').addEventListener('click', () => pauseGame());
    $('btn-pause-resume').addEventListener('click', () => resumeGame());
    $('btn-pause-respawn').addEventListener('click', () => {
      if (localPlayer) resetEntityToSpawn(localPlayer, getSpawnPoint(IW.net.isHost || !isMultiplayer));
      resumeGame();
    });
    $('btn-pause-settings').addEventListener('click', () => {
      settingsReturnState = STATE.PAUSED; syncSettingsUI(); showScreen('settings');
    });
    $('btn-pause-controls').addEventListener('click', () => showScreen('howto'));
    $('btn-pause-leave').addEventListener('click', leaveMatchToMenu);

    // Result Modal
    $('btn-result-rematch').addEventListener('click', () => {
      IW.sound.playUI('click');
      if (isMultiplayer) {
        myRematchReady = true;
        $('btn-result-rematch').disabled = true;
        $('rematch-wait-text').textContent = 'Waiting for opponent…';
        IW.net.send({ t: 'REMATCH_REQ' });
        if (enemyRematchReady) {
          if (IW.net.isHost) IW.net.send({ t: 'REMATCH_GO' });
          restartRound();
        }
      } else {
        restartRound();
      }
    });
    $('btn-result-garage').addEventListener('click', () => {
      IW.net.disconnect(false); isMultiplayer = false;
      gameState = STATE.VEHICLE_GARAGE; populateGarage(); showScreen('garage');
    });
    $('btn-result-menu').addEventListener('click', leaveMatchToMenu);

    // Disconnect Modal
    $('btn-dc-reconnect').addEventListener('click', () => {
      showScreen('lobby'); gameState = STATE.MULTIPLAYER_LOBBY; IW.net.attemptReconnect();
    });
    $('btn-dc-lobby').addEventListener('click', () => {
      IW.net.disconnect(true); resetHostLobbyUI(); gameState = STATE.MULTIPLAYER_LOBBY; showScreen('lobby');
    });
    $('btn-dc-menu').addEventListener('click', leaveMatchToMenu);

    // Settings Modal
    const closeSettings = () => {
      saveSettings();
      applyGraphicsSettings();
      applyAudioSettings();
      updateTouchVisibility();
      if (settingsReturnState === STATE.PAUSED) showScreen('pause');
      else showScreen('main');
    };
    $('btn-settings-close').addEventListener('click', closeSettings);
    $('btn-settings-save').addEventListener('click', closeSettings);
    $('btn-howto-close').addEventListener('click', () => {
      showScreen(gameState === STATE.PAUSED ? 'pause' : 'main');
    });
    $('btn-settings-reset').addEventListener('click', () => {
      settings = { ...DEFAULT_SETTINGS };
      saveSettings(); syncSettingsUI(); applyGraphicsSettings(); applyAudioSettings();
    });

    document.querySelectorAll('#set-graphics .seg-btn').forEach((b) => {
      b.addEventListener('click', () => { settings.graphics = b.dataset.val; syncSettingsUI(); });
    });
    document.querySelectorAll('#set-controls .seg-btn').forEach((b) => {
      b.addEventListener('click', () => { settings.controls = b.dataset.val; syncSettingsUI(); });
    });
    const rangeBind = (id, key, labelId) => {
      $(id).addEventListener('input', (e) => {
        settings[key] = +e.target.value;
        $(labelId).textContent = settings[key] + '%';
        if (key === 'sfx' || key === 'engine' || key === 'music') applyAudioSettings();
      });
    };
    rangeBind('set-sfx', 'sfx', 'val-sfx');
    rangeBind('set-engine', 'engine', 'val-engine');
    rangeBind('set-music', 'music', 'val-music');
    rangeBind('set-camdist', 'camDist', 'val-camdist');
    rangeBind('set-aimsens', 'aimSens', 'val-aimsens');
    rangeBind('set-steersens', 'steerSens', 'val-steersens');
    $('set-fps').addEventListener('change', (e) => { settings.showFps = e.target.checked; });
    $('set-autofull').addEventListener('change', (e) => { settings.autoFullscreen = e.target.checked; });

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      keys[e.code] = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && gameState === STATE.PLAYING) {
        e.preventDefault();
      }
      if (e.code === 'Escape') {
        if (gameState === STATE.PLAYING) pauseGame();
        else if (gameState === STATE.PAUSED) resumeGame();
      }
      if (gameState === STATE.PLAYING && localPlayer) {
        if (e.code === 'Digit1') localPlayer.activeWeapon = 'mg';
        else if (e.code === 'Digit2') localPlayer.activeWeapon = 'rocket';
        else if (e.code === 'Digit3') localPlayer.activeWeapon = 'energy';
        else if (e.code === 'Digit4') localPlayer.activeWeapon = 'mine';
        else if (e.code === 'KeyE') triggerSpecial(localPlayer);
        else if (e.code === 'KeyR' && localPlayer.rocketMag < WEAPONS.rocket.mag && localPlayer.rocketReload <= 0) startRocketReload(localPlayer);
      }
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });

    // Mobile Touch Joystick & Multi-Touch Buttons
    bindMobileControls();
  }

  function pauseGame() {
    if (gameState !== STATE.PLAYING) return;
    gameState = STATE.PAUSED;
    mouseDown = false;
    unlockPointer();
    showScreen('pause');
  }

  function resumeGame() {
    if (gameState !== STATE.PAUSED) return;
    gameState = STATE.PLAYING;
    showScreen(null);
  }

  function bindMobileControls() {
    const jZone = $('joystick-zone');
    const jBase = $('joystick-base');
    const jThumb = $('joystick-thumb');
    let jId = null, jMouseDown = false, jOriginX = 0, jOriginY = 0;
    const maxDist = 44;

    const resetStick = () => {
      jId = null;
      jMouseDown = false;
      touchInput.steer = 0;
      touchInput.throttle = 0;
      jThumb.style.transform = 'translate(-50%, -50%)';
      if (jBase) jBase.classList.remove('throttle-gas', 'throttle-rev');
    };

    const moveStick = (cx, cy) => {
      let dx = cx - jOriginX, dy = cy - jOriginY;
      const d = Math.hypot(dx, dy);
      if (d > maxDist) { dx = (dx / d) * maxDist; dy = (dy / d) * maxDist; }
      jThumb.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      touchInput.steer = dx / maxDist;
      const thr = -dy / maxDist; // Push UP => positive gas, pull DOWN => negative reverse/brake
      touchInput.throttle = Math.abs(thr) > 0.12 ? thr : 0;
      if (jBase) {
        jBase.classList.toggle('throttle-gas', touchInput.throttle > 0.12);
        jBase.classList.toggle('throttle-rev', touchInput.throttle < -0.12);
      }
    };

    const startOrigin = () => {
      const rect = jZone.getBoundingClientRect();
      jOriginX = rect.left + rect.width * 0.5;
      jOriginY = rect.top + rect.height * 0.5;
    };

    jZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      jId = t.identifier;
      startOrigin();
      moveStick(t.clientX, t.clientY);
    }, { passive: false });

    jZone.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      jMouseDown = true;
      startOrigin();
      moveStick(e.clientX, e.clientY);
    });

    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === jId) moveStick(t.clientX, t.clientY);
      }
    }, { passive: true });

    window.addEventListener('mousemove', (e) => {
      if (jMouseDown) moveStick(e.clientX, e.clientY);
    });

    const endStick = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === jId) resetStick();
      }
    };
    window.addEventListener('touchend', endStick);
    window.addEventListener('touchcancel', endStick);
    window.addEventListener('mouseup', () => { if (jMouseDown) resetStick(); });

    // Touch Aim Pad
    const aimZone = $('touch-aim-zone');
    let aimId = null, aimLastX = 0;
    aimZone.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      aimId = t.identifier; aimLastX = t.clientX;
    }, { passive: true });
    aimZone.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === aimId) {
          turretTargetYaw -= (t.clientX - aimLastX) * 0.0085 * (settings.aimSens / 100);
          aimLastX = t.clientX;
        }
      }
    }, { passive: true });
    aimZone.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) if (t.identifier === aimId) aimId = null;
    });

    // Multi-touch ergonomic buttons
    const bindHoldBtn = (id, key, isAction) => {
      const el = $(id);
      if (!el) return;
      const down = (e) => {
        e.preventDefault();
        el.classList.add('pressed');
        if (isAction) { if (localPlayer) triggerSpecial(localPlayer); }
        else touchInput[key] = true;
      };
      const up = (e) => {
        e.preventDefault();
        el.classList.remove('pressed');
        if (!isAction) touchInput[key] = false;
      };
      el.addEventListener('touchstart', down, { passive: false });
      el.addEventListener('touchend', up, { passive: false });
      el.addEventListener('touchcancel', up, { passive: false });
      el.addEventListener('mousedown', down);
      el.addEventListener('mouseup', up);
      el.addEventListener('mouseleave', up);
    };
    bindHoldBtn('mbtn-drift', 'drift');
    bindHoldBtn('mbtn-boost', 'boost');
    bindHoldBtn('mbtn-fire', 'fire');
    bindHoldBtn('mbtn-special', 'special', true);
  }

  // Boot immediately if DOM is already ready
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initEngine);
  } else {
    initEngine();
  }
})();
