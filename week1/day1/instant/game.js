import * as THREE from "https://unpkg.com/three@0.161.0/build/three.module.js";

const canvas = document.getElementById("game");
const playerHealthEl = document.getElementById("player-health");
const enemyHealthEl = document.getElementById("enemy-health");
const scoreEl = document.getElementById("score");
const timerEl = document.getElementById("timer");
const statusEl = document.getElementById("status");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1426);
scene.fog = new THREE.Fog(0x0b1426, 20, 75);

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  200
);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;

const hemiLight = new THREE.HemisphereLight(0x89b3ff, 0x111111, 1.05);
scene.add(hemiLight);

const sun = new THREE.DirectionalLight(0xffffff, 0.75);
sun.position.set(8, 16, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

const arenaSize = 40;
const arenaHalf = arenaSize / 2;
const wallHeight = 6;

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(arenaSize, arenaSize),
  new THREE.MeshStandardMaterial({ color: 0x1a253f, roughness: 0.95, metalness: 0.05 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(arenaSize, 20, 0x4f76b3, 0x305183);
grid.position.y = 0.01;
scene.add(grid);

const wallMaterial = new THREE.MeshStandardMaterial({ color: 0x2a3452, roughness: 0.85 });
function addWall(x, z, width, depth) {
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(width, wallHeight, depth),
    wallMaterial
  );
  wall.position.set(x, wallHeight / 2, z);
  wall.castShadow = true;
  wall.receiveShadow = true;
  scene.add(wall);
}

addWall(0, -arenaHalf, arenaSize, 1);
addWall(0, arenaHalf, arenaSize, 1);
addWall(-arenaHalf, 0, 1, arenaSize);
addWall(arenaHalf, 0, 1, arenaSize);

const pillarGeo = new THREE.CylinderGeometry(1.3, 1.3, 4.5, 18);
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3c4f79, roughness: 0.7 });
const pillars = [
  new THREE.Vector3(-8, 2.25, -5),
  new THREE.Vector3(8, 2.25, 6),
  new THREE.Vector3(-3, 2.25, 11),
  new THREE.Vector3(10, 2.25, -10)
];
const obstaclePillars = [];
for (const pos of pillars) {
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.copy(pos);
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  scene.add(pillar);
  obstaclePillars.push({ center: new THREE.Vector2(pos.x, pos.z), radius: 2.15 });
}

const player = {
  position: new THREE.Vector3(0, 1.7, 12),
  yaw: Math.PI,
  pitch: 0,
  health: 100,
  moveSpeed: 9,
  cooldown: 0
};

const enemy = {
  mesh: new THREE.Mesh(
    new THREE.CapsuleGeometry(0.8, 1.3, 4, 10),
    new THREE.MeshStandardMaterial({ color: 0xff6c52, roughness: 0.5, metalness: 0.1 })
  ),
  health: 100,
  cooldown: 0,
  strafeDir: 1,
  strafeTimer: 0
};
enemy.mesh.position.set(0, 1.3, -10);
enemy.mesh.castShadow = true;
scene.add(enemy.mesh);

camera.position.copy(player.position);

const keys = {
  ArrowUp: false,
  ArrowDown: false,
  ArrowLeft: false,
  ArrowRight: false
};
let pendingShoot = false;
let gameOver = false;
let roundTimer = 60;
const roundDuration = 60;
const score = { player: 0, enemy: 0 };

let pointerLocked = false;
canvas.addEventListener("click", () => {
  if (!pointerLocked) {
    canvas.requestPointerLock();
  }
});

document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === canvas;
});

window.addEventListener("mousemove", (event) => {
  if (!pointerLocked || gameOver) return;
  player.yaw -= event.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - event.movementY * 0.0018, -1.2, 1.2);
});

window.addEventListener("keydown", (event) => {
  if (event.code in keys) {
    keys[event.code] = true;
    event.preventDefault();
  }
  if (event.code === "Space") {
    pendingShoot = true;
    event.preventDefault();
  }
  if (event.code === "KeyR" && gameOver) {
    resetRound();
  }
});

window.addEventListener("keyup", (event) => {
  if (event.code in keys) {
    keys[event.code] = false;
    event.preventDefault();
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const raycaster = new THREE.Raycaster();
const toEnemy = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const playerMuzzle = new THREE.PointLight(0x7bc8ff, 0, 11, 2);
const enemyMuzzle = new THREE.PointLight(0xff9a73, 0, 10, 2);
scene.add(playerMuzzle);
scene.add(enemyMuzzle);

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function beep(freq, duration = 0.08, type = "square", volume = 0.03) {
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  const now = audioCtx.currentTime;
  const oscillator = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(audioCtx.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function clampArena(position, padding = 1.3) {
  position.x = THREE.MathUtils.clamp(position.x, -arenaHalf + padding, arenaHalf - padding);
  position.z = THREE.MathUtils.clamp(position.z, -arenaHalf + padding, arenaHalf - padding);
}

function updatePlayer(dt) {
  if (gameOver) return;
  if (keys.ArrowLeft) player.yaw += 1.5 * dt;
  if (keys.ArrowRight) player.yaw -= 1.5 * dt;

  forward.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  right.set(forward.z, 0, -forward.x);

  const move = new THREE.Vector3();
  if (keys.ArrowUp) move.add(forward);
  if (keys.ArrowDown) move.sub(forward);
  if (move.lengthSq() > 0) {
    move.normalize().multiplyScalar(player.moveSpeed * dt);
    player.position.add(move);
    clampArena(player.position);
  }

  camera.position.copy(player.position);
  const pitchCos = Math.cos(player.pitch);
  const lookDir = new THREE.Vector3(
    Math.sin(player.yaw) * pitchCos,
    Math.sin(player.pitch),
    Math.cos(player.yaw) * pitchCos
  ).normalize();
  camera.lookAt(player.position.clone().add(lookDir));

  if (player.cooldown > 0) player.cooldown -= dt;
  if (pendingShoot && player.cooldown <= 0) {
    firePlayerShot();
    player.cooldown = 0.35;
  }
  pendingShoot = false;
}

function enemyHasSight() {
  const from = enemy.mesh.position.clone();
  from.y = 1.7;
  const to = player.position.clone();
  const dir = to.sub(from).normalize();
  raycaster.set(from, dir);
  raycaster.far = enemy.mesh.position.distanceTo(player.position);
  const hits = raycaster.intersectObjects(scene.children, true);
  if (hits.length === 0) return true;
  const firstHit = hits[0].object;
  return firstHit === enemy.mesh;
}

function updateEnemy(dt) {
  if (gameOver || enemy.health <= 0) return;
  enemy.cooldown = Math.max(0, enemy.cooldown - dt);
  enemy.strafeTimer -= dt;

  toEnemy.subVectors(player.position, enemy.mesh.position);
  const distance = toEnemy.length();
  const dir = toEnemy.normalize();

  if (enemy.strafeTimer <= 0) {
    enemy.strafeDir = Math.random() > 0.5 ? 1 : -1;
    enemy.strafeTimer = 0.8 + Math.random() * 1.5;
  }

  const strafe = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(enemy.strafeDir);
  const moveDir = new THREE.Vector3();

  if (distance > 10) {
    moveDir.add(dir);
  } else if (distance < 5) {
    moveDir.sub(dir);
  }
  moveDir.add(strafe.multiplyScalar(0.65));
  const enemyPos2 = new THREE.Vector2(enemy.mesh.position.x, enemy.mesh.position.z);
  for (const pillar of obstaclePillars) {
    const away = enemyPos2.clone().sub(pillar.center);
    const near = away.length();
    if (near < pillar.radius + 2.4) {
      const push = new THREE.Vector3(away.x, 0, away.y).normalize();
      moveDir.add(push.multiplyScalar((pillar.radius + 2.4 - near) * 1.8));
    }
  }

  if (moveDir.lengthSq() > 0) {
    moveDir.normalize().multiplyScalar(5.6 * dt);
    enemy.mesh.position.add(moveDir);
    clampArena(enemy.mesh.position, 1.8);
  }

  enemy.mesh.lookAt(player.position.x, enemy.mesh.position.y, player.position.z);

  if (distance < 28 && enemy.cooldown <= 0 && enemyHasSight()) {
    enemyFire();
    enemy.cooldown = 0.75 + Math.random() * 0.45;
  }
}

function fireTracer(start, end, color) {
  const geom = new THREE.BufferGeometry().setFromPoints([start, end]);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
  const line = new THREE.Line(geom, mat);
  scene.add(line);
  setTimeout(() => {
    scene.remove(line);
    geom.dispose();
    mat.dispose();
  }, 70);
}

function firePlayerShot() {
  const origin = player.position.clone();
  origin.y = 1.7;
  const pitchCos = Math.cos(player.pitch);
  const direction = new THREE.Vector3(
    Math.sin(player.yaw) * pitchCos,
    Math.sin(player.pitch),
    Math.cos(player.yaw) * pitchCos
  ).normalize();
  raycaster.set(origin, direction);
  raycaster.far = 35;
  beep(490, 0.07, "square", 0.035);
  flashMuzzle(playerMuzzle, origin, direction, 0.23);

  const hits = raycaster.intersectObject(enemy.mesh, true);
  if (hits.length > 0) {
    enemy.health = Math.max(0, enemy.health - 20);
    beep(880, 0.05, "triangle", 0.02);
    enemy.mesh.material.color.setHex(0xffcb5c);
    setTimeout(() => enemy.mesh.material.color.setHex(0xff6c52), 80);
  }

  const end = origin.clone().add(direction.multiplyScalar(30));
  fireTracer(origin, end, 0x9de1ff);
}

function enemyFire() {
  const origin = enemy.mesh.position.clone();
  origin.y = 1.7;

  const target = player.position.clone();
  const miss = new THREE.Vector3(
    (Math.random() - 0.5) * 1.2,
    0,
    (Math.random() - 0.5) * 1.2
  );
  target.add(miss);
  const direction = target.sub(origin).normalize();
  beep(230, 0.09, "sawtooth", 0.028);
  flashMuzzle(enemyMuzzle, origin, direction, 0.2);

  raycaster.set(origin, direction);
  raycaster.far = 40;

  const intersects = raycaster.intersectObjects([enemy.mesh], false);
  if (intersects.length === 0) {
    const angleToPlayer = direction.angleTo(player.position.clone().sub(origin).normalize());
    if (angleToPlayer < 0.08) {
      player.health = Math.max(0, player.health - 10);
      beep(150, 0.12, "triangle", 0.025);
      camera.position.y += 0.08;
      setTimeout(() => {
        camera.position.y = player.position.y;
      }, 45);
    }
  }

  const end = origin.clone().add(direction.multiplyScalar(30));
  fireTracer(origin, end, 0xff966b);
}

function flashMuzzle(light, origin, direction, intensity) {
  light.position.copy(origin).add(direction.clone().multiplyScalar(0.8));
  light.intensity = intensity * 8;
  setTimeout(() => {
    light.intensity = 0;
  }, 45);
}

function updateHud() {
  playerHealthEl.textContent = `Player HP: ${player.health}`;
  enemyHealthEl.textContent = `Enemy HP: ${enemy.health}`;
  scoreEl.textContent = `Score: ${score.player} - ${score.enemy}`;
  timerEl.textContent = `Time: ${Math.ceil(roundTimer)}`;

  if (enemy.health <= 0 && !gameOver) {
    score.player += 1;
    gameOver = true;
    statusEl.textContent = "You win! Press R to restart.";
  } else if (player.health <= 0 && !gameOver) {
    score.enemy += 1;
    gameOver = true;
    statusEl.textContent = "You were defeated. Press R to restart.";
  } else if (roundTimer <= 0 && !gameOver) {
    gameOver = true;
    if (player.health > enemy.health) {
      score.player += 1;
      statusEl.textContent = "Time up: you win round! Press R to restart.";
    } else if (enemy.health > player.health) {
      score.enemy += 1;
      statusEl.textContent = "Time up: enemy wins round. Press R to restart.";
    } else {
      statusEl.textContent = "Time up: draw round. Press R to restart.";
    }
  } else if (!gameOver) {
    statusEl.textContent = "Fight!";
  }
}

function resetRound() {
  gameOver = false;
  roundTimer = roundDuration;
  player.health = 100;
  player.position.set(0, 1.7, 12);
  player.yaw = Math.PI;
  player.pitch = 0;
  player.cooldown = 0;
  enemy.health = 100;
  enemy.mesh.position.set(0, 1.3, -10);
  enemy.cooldown = 0;
  enemy.strafeTimer = 0;
  statusEl.textContent = "Fight!";
}

const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!gameOver) {
    roundTimer = Math.max(0, roundTimer - dt);
  }
  updatePlayer(dt);
  updateEnemy(dt);
  updateHud();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

loop();
