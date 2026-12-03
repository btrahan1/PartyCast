import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HERO_CLASSES } from '../shared/classes';
import type { DirectorCue, EnemyState, GameState, PlayerState, PointOfInterest, SceneConfig, StageLayout, TravelStyle } from '../shared/types';
import { Dice3DRoller, type D20RollStyle } from './dice-roller';

interface LoadedGlb {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

interface StageActor {
  id: string;
  kind: 'player' | 'enemy';
  name: string;
  root: THREE.Group;
  model: THREE.Group | null;
  mixer: THREE.AnimationMixer | null;
  animations: THREE.AnimationClip[];
  currentAction: THREE.AnimationAction | null;
  targetPos: THREE.Vector3;
  isMoving: boolean;
  targetYaw: number;
  height: number;
  ring: THREE.Mesh;
  alive: boolean;
  deathElapsed: number;
  hasDeathClip: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface FlyingProjectile {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  from: THREE.Vector3;
  to: THREE.Vector3;
  progress: number;
  duration: number;
}

interface ProjectedOverlay {
  id: string;
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
}

export class TVStage {
  private container: HTMLElement;
  private overlayLayer: HTMLElement;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private loader = new GLTFLoader();
  private glbCache = new Map<string, Promise<LoadedGlb>>();

  private envGroup = new THREE.Group();
  private travelGroup = new THREE.Group();
  private actorsGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private poiGroup = new THREE.Group();
  private diceRoller = new Dice3DRoller();
  private travelState: {
    style: TravelStyle;
    actorsMode: 'players' | 'enemies';
    elapsed: number;
    scrollItems: Array<{ obj: THREE.Object3D; baseZ: number }>;
  } | null = null;

  private actors = new Map<string, StageActor>();
  private projectiles: FlyingProjectile[] = [];
  private burstParticles: BurstParticle[] = [];
  private fireLights: Array<{
    light: THREE.PointLight;
    baseIntensity: number;
    phase: number;
    flameGroup: THREE.Group;
    embers: Array<{ mesh: THREE.Mesh; speed: number; offset: number; radius: number }>;
  }> = [];
  private snowParticles: THREE.Points | null = null;
  private currentWeather: 'snow' | 'embers' | 'fireflies' | 'none' = 'snow';
  private currentSceneKey = '';
  private currentLayout: StageLayout = 'village_square';
  private animatedHazards: Array<{ mesh: THREE.Mesh; baseY: number; kind: 'water' | 'lava' | 'mist' }> = [];

  private clock = new THREE.Clock();
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private manualCamera = false;
  private focusAnim: { pos: THREE.Vector3; target: THREE.Vector3; active: boolean } = {
    pos: new THREE.Vector3(),
    target: new THREE.Vector3(),
    active: false
  };
  private onManualCamChange?: (isManual: boolean) => void;
  private onSelectPoi?: (poiId: string) => void;
  private cameraPosTarget = new THREE.Vector3(0, 10.5, 14.5);
  private cameraLookTarget = new THREE.Vector3(0, 1.2, -1.5);
  private currentLookAt = new THREE.Vector3(0, 1.2, -1.5);
  private cameraLerpSpeed = 2.5;
  private cutsceneMode = false;
  private battleCam: {
    attackerId: string;
    targetId?: string;
    elapsed: number;
    switchAt: number;
    endAt: number;
  } | null = null;
  private camShake = 0;
  private turnBeaconGroup = new THREE.Group();
  private turnBeaconBeam!: THREE.Mesh;
  private turnBeaconRing!: THREE.Mesh;
  private turnBeaconLight!: THREE.PointLight;
  private lastTurnSpotlightId = '';
  private cameraOrbit: {
    centerX: number;
    centerZ: number;
    lookY: number;
    camY: number;
    radius: number;
    startAngle: number;
    endAngle: number;
    elapsed: number;
    duration: number;
  } | null = null;
  private tempActorIds = new Set<string>();
  private npcActorIds = new Set<string>();
  private audioUnlocked = false;
  private latestState: GameState | null = null;
  private isNarratorSpeaking: () => boolean;

  private nameplateEls = new Map<string, HTMLDivElement>();
  private poiEls = new Map<string, HTMLDivElement>();

  constructor(
    container: HTMLElement,
    overlayLayer: HTMLElement,
    isNarratorSpeaking: () => boolean = () => false,
    onManualCamChange?: (isManual: boolean) => void,
    onSelectPoi?: (poiId: string) => void
  ) {
    this.container = container;
    this.overlayLayer = overlayLayer;
    this.isNarratorSpeaking = isNarratorSpeaking;
    this.onManualCamChange = onManualCamChange;
    this.onSelectPoi = onSelectPoi;

    this.camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      200
    );
    this.camera.position.copy(this.cameraPosTarget);
    this.camera.lookAt(this.cameraLookTarget);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    container.appendChild(this.renderer.domElement);

    // Crucial: enable MeshoptDecoder for KayKit/Kenney GLB compression!
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    // Interactive DM Camera Controls: Left-drag Orbit, Right-drag Pan, Scroll Zoom, Double-click Focus!
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 30.0;
    this.controls.maxPolarAngle = Math.PI * 0.47; // Prevent going underneath the floor
    this.controls.target.copy(this.cameraLookTarget);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      if (this.cutsceneMode) return;
      this.focusAnim.active = false;
      if (!this.manualCamera) {
        this.manualCamera = true;
        this.onManualCamChange?.(true);
      }
    });

    // Double-click any chest, NPC, hero, or prop to smoothly swoop in and zoom right onto it!
    this.renderer.domElement.addEventListener('dblclick', (e) => {
      if (this.cutsceneMode) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(
        [this.actorsGroup, this.envGroup, this.poiGroup],
        true
      );
      if (hits.length > 0) {
        const pt = hits[0].point.clone();
        pt.y = Math.max(0.6, Math.min(3.0, pt.y + 0.5));
        const dir = new THREE.Vector3().subVectors(this.camera.position, pt);
        if (dir.length() < 0.1) dir.set(0, 2, 4);
        dir.normalize();
        const zoomPos = pt.clone().addScaledVector(dir, 5.0);
        zoomPos.y = Math.max(2.2, zoomPos.y);

        this.manualCamera = true;
        this.onManualCamChange?.(true);
        this.focusAnim = { pos: zoomPos, target: pt, active: true };
      }
    });

    // Disable right-click context menu on canvas so right-drag pan feels seamless
    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    this.camera.add(this.diceRoller.root);
    this.setupTurnBeacon();
    this.scene.add(this.camera, this.envGroup, this.travelGroup, this.actorsGroup, this.poiGroup, this.fxGroup, this.turnBeaconGroup);
    this.setupLighting();
    this.createSnowParticles();

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('pointerdown', () => {
      this.audioUnlocked = true;
    }, { once: true });

    this.animate();
  }

  private setupTurnBeacon(): void {
    // Glowing translucent vertical spotlight shaft + rotating octagonal rune ring + overhead highlight
    const beamGeo = new THREE.CylinderGeometry(0.85, 1.25, 5.2, 24, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.turnBeaconBeam = new THREE.Mesh(beamGeo, beamMat);
    this.turnBeaconBeam.position.y = 2.6;
    this.turnBeaconGroup.add(this.turnBeaconBeam);

    const ringGeo = new THREE.RingGeometry(0.95, 1.22, 8);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85
    });
    this.turnBeaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.turnBeaconRing.position.y = 0.08;
    this.turnBeaconGroup.add(this.turnBeaconRing);

    this.turnBeaconLight = new THREE.PointLight('#fde047', 8.5, 10, 1.4);
    this.turnBeaconLight.position.y = 3.2;
    this.turnBeaconGroup.add(this.turnBeaconLight);

    this.turnBeaconGroup.visible = false;
  }

  private setupLighting(): void {
    // Rich twilight ambient fill so characters & village buildings pop on a TV
    const hemi = new THREE.HemisphereLight('#dbeafe', '#334155', 1.45);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff5e4', 1.85);
    keyLight.position.set(14, 24, 16);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -22;
    keyLight.shadow.camera.right = 22;
    keyLight.shadow.camera.top = 22;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Subtle cool rim light from behind to separate silhouettes cleanly
    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.85);
    rimLight.position.set(-12, 12, -16);
    this.scene.add(rimLight);
  }

  private createSnowParticles(): void {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 34;
      positions[i * 3 + 1] = Math.random() * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#e0f2fe',
      size: 0.14,
      transparent: true,
      opacity: 0.72
    });
    this.snowParticles = new THREE.Points(geo, mat);
    this.scene.add(this.snowParticles);
  }

  private loadGlb(url: string): Promise<LoadedGlb> {
    if (!this.glbCache.has(url)) {
      const p = (async () => {
        if (MeshoptDecoder.ready) {
          await MeshoptDecoder.ready;
        }
        return await new Promise<LoadedGlb>((resolve, reject) => {
          this.loader.load(
            url,
            (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
            undefined,
            (err) => reject(err)
          );
        });
      })();
      this.glbCache.set(url, p);
    }
    return this.glbCache.get(url)!;
  }

  private createGroundTexture(biome: SceneConfig['biome'], baseColor: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 512, 512);

    if (biome === 'tavern_interior') {
      // Rich warm oak hardwood floorboards + woven crimson hearth rug in center!
      const plankH = 32;
      for (let y = 0; y < 512; y += plankH) {
        const tone = ((y * 7) % 18) - 9;
        ctx.fillStyle = `rgb(${112 + tone}, ${72 + Math.round(tone * 0.6)}, ${42 + Math.round(tone * 0.4)})`;
        ctx.fillRect(0, y, 512, plankH - 2);
        // Plank seams
        ctx.fillStyle = 'rgba(32, 18, 10, 0.72)';
        ctx.fillRect(0, y + plankH - 2, 512, 2);
        const jointX = ((y * 5) % 256) + 64;
        ctx.fillRect(jointX, y, 2, plankH);
        ctx.fillRect((jointX + 256) % 512, y, 2, plankH);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(5, 5);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    if (biome === 'harbor') {
      // Deep shimmering ocean water with soft turquoise wave bands & sea-foam glints!
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, '#0f3d5e');
      grad.addColorStop(0.5, '#155e75');
      grad.addColorStop(1, '#0c3554');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 60; i++) {
        const y = (i * 19) % 512;
        const x = (i * 89) % 512;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(186, 230, 253, 0.22)' : 'rgba(56, 189, 248, 0.16)';
        ctx.fillRect(x, y, 48 + (i % 50), 4);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(5, 5);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    if (biome === 'mine') {
      // Rugged slate cavern rock floor flecked with glinting gold ore veins
      for (let i = 0; i < 180; i++) {
        const px = (i * 67) % 512;
        const py = (i * 113) % 512;
        const r = 12 + (i % 24);
        const shade = (i % 26) - 13;
        ctx.fillStyle = `rgba(${56 + shade}, ${52 + shade}, ${58 + shade}, 0.65)`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 55; i++) {
        const px = (i * 101 + 17) % 512;
        const py = (i * 79 + 29) % 512;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 191, 36, 0.65)' : 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath();
        ctx.arc(px, py, 3 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 6);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    if (biome === 'autumn') {
      // Warm golden harvest turf scattered with fallen amber & crimson leaves
      for (let i = 0; i < 150; i++) {
        const px = (i * 71) % 512;
        const py = (i * 127) % 512;
        const r = 18 + (i % 28);
        const shade = (i % 24) - 12;
        ctx.fillStyle = `rgba(${114 + shade}, ${82 + shade}, ${38 + shade}, 0.55)`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 110; i++) {
        const px = (i * 93 + 11) % 512;
        const py = (i * 59 + 37) % 512;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(249, 115, 22, 0.65)' : i % 3 === 1 ? 'rgba(234, 179, 8, 0.6)' : 'rgba(220, 38, 38, 0.5)';
        ctx.beginPath();
        ctx.arc(px, py, 4 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 6);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    if (biome === 'library') {
      // Royal arcane hall flagstones with warm burgundy & gold woven carpet tiles
      const tile = 64;
      for (let y = 0; y < 512; y += tile) {
        for (let x = 0; x < 512; x += tile) {
          const isAlt = ((x / tile) + (y / tile)) % 2 === 0;
          ctx.fillStyle = isAlt ? '#4c1d2e' : '#3b1725';
          ctx.fillRect(x, y, tile, tile);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 4, y + 4, tile - 8, tile - 8);
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(5, 5);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    if (biome === 'candy') {
      // Whimsical frosted pastel cobblestone with colorful sugar sprinkles!
      const tile = 64;
      for (let y = 0; y < 512; y += tile) {
        for (let x = 0; x < 512; x += tile) {
          const isAlt = ((x / tile) + (y / tile)) % 2 === 0;
          ctx.fillStyle = isAlt ? '#fbcfe8' : '#e0f2fe';
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        }
      }
      const sprinkles = ['#f43f5e', '#38bdf8', '#facc15', '#4ade80', '#c084fc'];
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = sprinkles[i % sprinkles.length];
        ctx.fillRect((i * 83) % 500, (i * 131) % 500, 10, 4);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 6);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    if (biome === 'treasure') {
      // Obsidian vault tiles glittering with thousands of scattered gold coins
      const tile = 64;
      for (let y = 0; y < 512; y += tile) {
        for (let x = 0; x < 512; x += tile) {
          const shade = ((x * 7 + y * 11) % 18) - 9;
          ctx.fillStyle = `rgb(${38 + shade}, ${32 + shade}, ${44 + shade})`;
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        }
      }
      for (let i = 0; i < 180; i++) {
        ctx.fillStyle = i % 4 === 0 ? 'rgba(253, 224, 71, 0.85)' : 'rgba(245, 158, 11, 0.72)';
        ctx.beginPath();
        ctx.arc((i * 61 + 7) % 512, (i * 97 + 13) % 512, 3 + (i % 4), 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 6);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    if (biome === 'forest') {
      // Lush mossy meadow patches + scattered golden wildflowers + woodland dirt path
      for (let i = 0; i < 160; i++) {
        const px = (i * 73) % 512;
        const py = (i * 137) % 512;
        const r = 18 + (i % 26);
        const shade = (i % 24) - 12;
        ctx.fillStyle = `rgba(${48 + shade}, ${106 + shade}, ${54 + shade}, 0.55)`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle woodland trail speckles & tiny wildflowers
      for (let i = 0; i < 90; i++) {
        const px = (i * 97 + 19) % 512;
        const py = (i * 53 + 41) % 512;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(253, 224, 71, 0.55)' : i % 3 === 1 ? 'rgba(134, 239, 172, 0.45)' : 'rgba(120, 92, 62, 0.35)';
        ctx.beginPath();
        ctx.arc(px, py, i % 3 === 2 ? 9 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 6);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    // Draw warm cobblestone + light holiday snow dusting
    const tile = 64;
    for (let y = 0; y < 512; y += tile) {
      for (let x = 0; x < 512; x += tile) {
        const offset = (y / tile) % 2 === 0 ? 0 : tile / 2;
        const shade = ((x * 13 + y * 7) % 30) - 15;
        ctx.fillStyle = biome === 'tavern'
          ? `rgba(${108 + shade}, ${120 + shade}, ${142 + shade}, 0.85)`
          : biome === 'courtyard'
            ? `rgba(${90 + shade}, ${112 + shade}, ${148 + shade}, 0.85)`
            : `rgba(${56 + shade}, ${68 + shade}, ${96 + shade}, 0.85)`;
        ctx.fillRect((x + offset) % 512 + 3, y + 3, tile - 6, tile - 6);

        // Subtle snow patches for tavern & courtyard
        if (biome !== 'crypt' && ((x + y) % 128 === 0)) {
          ctx.fillStyle = 'rgba(224, 242, 254, 0.28)';
          ctx.beginPath();
          ctx.arc((x + offset + 32) % 512, y + 32, 24, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(7, 7);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public resetCamera(): void {
    this.manualCamera = false;
    this.focusAnim.active = false;
    this.onManualCamChange?.(false);
  }

  public rollD20(value: number, style: D20RollStyle): void {
    this.diceRoller.roll(value, style);
  }

  private resolveStageLayout(cfg: SceneConfig, isFinalScene: boolean): StageLayout {
    if (cfg.layout) return cfg.layout;
    if (cfg.biome === 'tavern_interior' || cfg.biome === 'library') return 'cozy_interior';
    if (cfg.biome === 'harbor' || cfg.biome === 'mine' || cfg.biome === 'courtyard') return 'chokepoint_deck';
    if (
      isFinalScene ||
      cfg.stageTier === 4 ||
      cfg.biome === 'treasure' ||
      /boss|throne|ossuary|vault|sanctum|lair/i.test(cfg.id)
    ) {
      return 'boss_dais';
    }
    if (cfg.biome === 'forest' || cfg.biome === 'autumn' || cfg.biome === 'crypt' || cfg.biome === 'candy') {
      return 'framed_wilds';
    }
    return 'village_square';
  }

  private getFloorHeightAt(x: number, z: number): number {
    if (this.currentLayout === 'boss_dais') {
      // Raised boss dais behind z = -3.2 (radius ~7.6 around (0, -6.6))
      if (z <= -3.2 && Math.abs(x) <= 8.5) return 1.65;
      // Grand 3-step staircase ramp from z = -1.0 up to z = -3.2
      if (z < -1.0 && z > -3.2 && Math.abs(x) <= 4.2) {
        return ((-1.0 - z) / 2.2) * 1.65;
      }
      return 0;
    }
    if (this.currentLayout === 'village_square') {
      return Math.hypot(x, z) <= 7.2 ? 0.12 : 0;
    }
    return 0;
  }

  public syncState(state: GameState): void {
    this.latestState = state;

    const isFinalScene = state.totalScenes > 1 && state.sceneIndex >= state.totalScenes - 1;
    const sceneKey = `${state.activeCampaignId}:${state.scene.id}`;
    if (sceneKey !== this.currentSceneKey) {
      this.currentSceneKey = sceneKey;
      this.currentLayout = this.resolveStageLayout(state.scene, isFinalScene);
      this.resetCamera();
      this.currentWeather = state.scene.weather || 'snow';
      if (this.snowParticles) {
        const mat = this.snowParticles.material as THREE.PointsMaterial;
        this.snowParticles.visible = this.currentWeather !== 'none';
        if (this.currentWeather === 'embers') {
          mat.color.set('#fb923c');
          mat.size = 0.16;
        } else if (this.currentWeather === 'fireflies') {
          mat.color.set('#bef264');
          mat.size = 0.18;
        } else {
          mat.color.set('#e0f2fe');
          mat.size = 0.14;
        }
      }
      this.buildSceneEnvironment(state.scene, this.currentLayout);
    }

    // Update per-layout camera framing by phase (unless an active cutscene is directing the camera!)
    if (!this.cutsceneMode) {
      if (state.phase !== 'combat') {
        this.battleCam = null;
      }
      this.cameraLerpSpeed = 2.5;
      if (state.phase === 'victory') {
        this.cameraPosTarget.set(0, 6.2, 10.2);
        this.cameraLookTarget.set(0, 1.6, 2.2);
      } else if (this.currentLayout === 'cozy_interior') {
        // Intimate eye-level indoor framing right under the timber ceiling beams!
        if (state.phase === 'combat') {
          this.cameraPosTarget.set(0, 6.3, 11.4);
          this.cameraLookTarget.set(0, 1.7, -1.6);
        } else {
          this.cameraPosTarget.set(0, 5.8, 10.8);
          this.cameraLookTarget.set(0, 1.9, -2.1);
        }
      } else if (this.currentLayout === 'chokepoint_deck') {
        // Dramatic angled perspective showing the narrow bridge/pier and sheer drop-offs!
        if (state.phase === 'combat') {
          this.cameraPosTarget.set(3.8, 7.2, 12.8);
          this.cameraLookTarget.set(0, 1.1, -1.8);
        } else {
          this.cameraPosTarget.set(4.6, 7.8, 13.6);
          this.cameraLookTarget.set(0, 1.0, -2.2);
        }
      } else if (this.currentLayout === 'boss_dais') {
        // Heroic low-angle shot looking UP at the towering Boss on the raised stone dais!
        this.cameraPosTarget.set(0, 6.1, 13.8);
        this.cameraLookTarget.set(0, 2.4, -3.2);
      } else if (this.currentLayout === 'framed_wilds') {
        // Sweeping cinematic vista peering between foreground trees or catacomb arches!
        if (state.phase === 'combat') {
          this.cameraPosTarget.set(0, 7.2, 14.2);
          this.cameraLookTarget.set(0, 1.5, -1.5);
        } else {
          this.cameraPosTarget.set(0, 7.6, 15.6);
          this.cameraLookTarget.set(0, 1.6, -1.8);
        }
      } else {
        // Multi-tiered village square / hub framing
        if (state.phase === 'lobby') {
          this.cameraPosTarget.set(0, 7.8, 13.0);
          this.cameraLookTarget.set(0, 1.6, 1.2);
        } else if (state.phase === 'combat') {
          this.cameraPosTarget.set(0, 8.8, 13.2);
          this.cameraLookTarget.set(0, 1.4, -1.2);
        } else {
          this.cameraPosTarget.set(0, 9.6, 14.4);
          this.cameraLookTarget.set(0, 1.3, -1.1);
        }
      }

      // Dynamic Turn Spotlight: gently lean the combat camera toward the active Hero deciding their move!
      if (state.phase === 'combat' && !this.battleCam) {
        const activeTurn = state.turnOrder[state.activeTurnIndex];
        if (activeTurn?.kind === 'player') {
          const hero = state.players.find((p) => p.id === activeTurn.id);
          if (hero && hero.hp > 0) {
            const hx = Math.max(-7.5, Math.min(7.5, hero.x));
            this.cameraPosTarget.set(
              hx * 0.72 + (hx >= 0 ? 2.2 : -2.2),
              Math.min(this.cameraPosTarget.y, 4.6),
              Math.min(this.cameraPosTarget.z, hero.z + 5.8)
            );
            this.cameraLookTarget.set(hx * 0.65, 1.65, hero.z - 2.2);
          }
        }
      }
      // Hero turn-start ready flourish when turn switches to a new hero!
      if (state.phase === 'combat' && state.turnOrder.length > 0) {
        const curr = state.turnOrder[state.activeTurnIndex];
        const key = curr ? `${state.roundNumber}:${state.activeTurnIndex}:${curr.id}` : '';
        if (key && key !== this.lastTurnSpotlightId) {
          this.lastTurnSpotlightId = key;
          if (curr?.kind === 'player') {
            const actor = this.actors.get(curr.id);
            if (actor && actor.alive && !actor.isMoving) {
              this.playAnim(actor, 'Cheer', false);
              setTimeout(() => {
                if (actor.alive && !actor.isMoving) this.playAnim(actor, 'Idle', true);
              }, 700);
            }
          }
        }
      } else {
        this.lastTurnSpotlightId = '';
      }
    }

    this.syncPlayers(state.players, state);
    this.syncEnemies(state.enemies, state);
    this.syncNPCs(state.scene.pois, state.phase);
    this.syncPOIs(state.scene.pois, state.phase);
  }

  private addArchitectureForLayout(cfg: SceneConfig, layout: StageLayout): void {
    const floorTex = this.createGroundTexture(cfg.biome, cfg.groundColor);

    if (layout === 'cozy_interior') {
      // Rectangular enclosed hardwood/carpet hall (open on +Z camera side like a theatrical cutaway set)
      const isLibrary = cfg.biome === 'library';
      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(22, 0.5, 19),
        new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.06 })
      );
      floor.position.set(0, -0.25, 0.5);
      floor.receiveShadow = true;
      this.envGroup.add(floor);

      // Woven centerpiece rug in front of the hearth
      const rug = new THREE.Mesh(
        new THREE.BoxGeometry(8.6, 0.04, 6.2),
        new THREE.MeshStandardMaterial({ color: isLibrary ? '#312e81' : '#7f1d1d', roughness: 0.96 })
      );
      rug.position.set(0, 0.02, -0.8);
      rug.receiveShadow = true;
      this.envGroup.add(rug);
      const rugTrim = new THREE.Mesh(
        new THREE.BoxGeometry(9.0, 0.025, 6.6),
        new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.85 })
      );
      rugTrim.position.set(0, 0.015, -0.8);
      this.envGroup.add(rugTrim);

      const wallUpperMat = new THREE.MeshStandardMaterial({
        color: isLibrary ? '#3b2f4a' : '#574233',
        roughness: 0.92
      });
      const wainscotMat = new THREE.MeshStandardMaterial({
        color: isLibrary ? '#271c33' : '#3e2718',
        roughness: 0.88
      });
      const timberMat = new THREE.MeshStandardMaterial({ color: '#2b1a0e', roughness: 0.9 });

      // Back wall (z = -8.8), Left wall (x = -11), Right wall (x = +11)
      const wallSpecs: Array<{ w: number; h: number; d: number; x: number; y: number; z: number; mat: THREE.Material }> = [
        { w: 22.4, h: 6.8, d: 0.6, x: 0, y: 3.4, z: -8.8, mat: wallUpperMat },
        { w: 22.2, h: 2.1, d: 0.72, x: 0, y: 1.05, z: -8.72, mat: wainscotMat },
        { w: 0.6, h: 6.8, d: 19.2, x: -11.0, y: 3.4, z: 0.5, mat: wallUpperMat },
        { w: 0.72, h: 2.1, d: 19.0, x: -10.92, y: 1.05, z: 0.5, mat: wainscotMat },
        { w: 0.6, h: 6.8, d: 19.2, x: 11.0, y: 3.4, z: 0.5, mat: wallUpperMat },
        { w: 0.72, h: 2.1, d: 19.0, x: 10.92, y: 1.05, z: 0.5, mat: wainscotMat }
      ];
      for (const ws of wallSpecs) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(ws.w, ws.h, ws.d), ws.mat);
        m.position.set(ws.x, ws.y, ws.z);
        m.castShadow = true;
        m.receiveShadow = true;
        this.envGroup.add(m);
      }

      // Vertical timber studs along the walls
      for (let x = -10.5; x <= 10.5; x += 3.5) {
        const stud = new THREE.Mesh(new THREE.BoxGeometry(0.38, 6.8, 0.85), timberMat);
        stud.position.set(x, 3.4, -8.65);
        stud.castShadow = true;
        this.envGroup.add(stud);
      }
      for (let z = -7.5; z <= 8.5; z += 4.0) {
        for (const side of [-1, 1]) {
          const stud = new THREE.Mesh(new THREE.BoxGeometry(0.85, 6.8, 0.38), timberMat);
          stud.position.set(side * 10.85, 3.4, z);
          stud.castShadow = true;
          this.envGroup.add(stud);
        }
      }

      // Low overhead dark oak ceiling beams framing the top of the TV shot!
      for (const z of [-6.0, -1.5, 3.0, 7.2]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.45, 0.48), timberMat);
        beam.position.set(0, 6.45, z);
        beam.castShadow = true;
        this.envGroup.add(beam);
      }

      // Built-in Stone Fireplace Hearth (tavern) or Glowing Arcane Window (library) on back wall
      const stoneMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.95 });
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6.8, 1.3), stoneMat);
      chimney.position.set(0, 3.4, -8.2);
      chimney.castShadow = true;
      chimney.receiveShadow = true;
      this.envGroup.add(chimney);

      const mantle = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.32, 1.65), timberMat);
      mantle.position.set(0, 2.55, -8.05);
      this.envGroup.add(mantle);

      const firebox = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 1.85, 0.9),
        new THREE.MeshBasicMaterial({ color: isLibrary ? '#38bdf8' : '#ea580c' })
      );
      firebox.position.set(0, 0.95, -7.85);
      this.envGroup.add(firebox);

      const hearthLight = new THREE.PointLight(isLibrary ? '#60a5fa' : '#fb923c', 18.0, 24, 1.3);
      hearthLight.position.set(0, 1.8, -6.8);
      this.envGroup.add(hearthLight);

      // Warm overhead chandelier ambient fill
      const chandelierLight = new THREE.PointLight('#fde68a', 9.0, 24, 1.4);
      chandelierLight.position.set(0, 5.4, 0.5);
      this.envGroup.add(chandelierLight);
      return;
    }

    if (layout === 'chokepoint_deck') {
      const isHarbor = cfg.biome === 'harbor';
      const isLava = cfg.biome === 'mine' || cfg.weather === 'embers';

      // Wide dramatic abyss / ocean / lava plane far below the narrow causeway
      const abyssY = isHarbor ? -1.75 : -2.35;
      const abyssMat = isHarbor
        ? new THREE.MeshStandardMaterial({
            color: '#0e7490',
            emissive: '#083344',
            emissiveIntensity: 0.35,
            roughness: 0.16,
            metalness: 0.45
          })
        : isLava
          ? new THREE.MeshStandardMaterial({
              color: '#dc2626',
              emissive: '#ea580c',
              emissiveIntensity: 1.15,
              roughness: 0.4
            })
          : new THREE.MeshStandardMaterial({
              color: '#0f2942',
              emissive: '#1e3a5f',
              emissiveIntensity: 0.45,
              roughness: 0.75
            });
      const abyss = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), abyssMat);
      abyss.rotation.x = -Math.PI / 2;
      abyss.position.y = abyssY;
      this.envGroup.add(abyss);
      this.animatedHazards.push({
        mesh: abyss,
        baseY: abyssY,
        kind: isHarbor ? 'water' : isLava ? 'lava' : 'mist'
      });

      // Dramatic under-glow lighting up the sides of the bridge from below!
      const underLight = new THREE.PointLight(
        isHarbor ? '#38bdf8' : isLava ? '#f97316' : '#60a5fa',
        isLava ? 22 : 12,
        28,
        1.2
      );
      underLight.position.set(0, -1.2, -1.0);
      this.envGroup.add(underLight);

      // Long narrow elevated bridge / wooden dock causeway (11.2m wide x 28m long)
      const deckMat = new THREE.MeshStandardMaterial({
        map: isHarbor ? this.createGroundTexture('tavern_interior', '#6b4423') : floorTex,
        roughness: isHarbor ? 0.85 : 0.9,
        metalness: 0.08
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.65, 28), deckMat);
      deck.position.set(0, -0.325, -1.0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      this.envGroup.add(deck);

      // Sturdy side posts, railings / stone parapets, and support pilings plunging into the abyss!
      const railMat = new THREE.MeshStandardMaterial({
        color: isHarbor ? '#4a2c16' : '#475569',
        roughness: 0.9
      });
      for (const side of [-1, 1]) {
        const edgeX = side * 5.45;
        // Side rail beam
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, isHarbor ? 0.22 : 0.72, 28),
          railMat
        );
        rail.position.set(edgeX, isHarbor ? 0.88 : 0.36, -1.0);
        rail.castShadow = true;
        rail.receiveShadow = true;
        this.envGroup.add(rail);

        for (let z = -12; z <= 10; z += 3.6) {
          // Support piling plunging down into water/lava
          const post = new THREE.Mesh(
            new THREE.BoxGeometry(0.46, 4.6, 0.46),
            railMat
          );
          post.position.set(edgeX, -1.1, z);
          post.castShadow = true;
          this.envGroup.add(post);

          // Glowing bridge lanterns on alternating posts
          if (Math.abs(z) < 8 && (Math.round(z) % 2 === 0)) {
            const bulb = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.22, 0),
              new THREE.MeshBasicMaterial({ color: isLava ? '#fb923c' : '#fde047' })
            );
            bulb.position.set(edgeX, 1.45, z);
            this.envGroup.add(bulb);
          }
        }
      }
      return;
    }

    if (layout === 'boss_dais') {
      const isFire = cfg.weather === 'embers' || /obsidian|cinder|throne/i.test(cfg.id);
      const isGold = cfg.biome === 'treasure';
      const runeColor = isFire ? '#f97316' : isGold ? '#facc15' : '#38bdf8';

      // Main lower arena floor for the heroes (y = 0)
      const lowerFloor = new THREE.Mesh(
        new THREE.CylinderGeometry(21, 21, 0.5, 48),
        new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: isGold ? 0.55 : 0.88,
          metalness: isGold ? 0.22 : 0.08
        })
      );
      lowerFloor.position.y = -0.25;
      lowerFloor.receiveShadow = true;
      this.envGroup.add(lowerFloor);

      // Raised Boss Dais (y = 1.65) so the Boss physically towers above the party!
      const daisStoneMat = new THREE.MeshStandardMaterial({
        color: isFire ? '#2c2226' : isGold ? '#3b2f24' : '#334155',
        roughness: 0.85,
        metalness: 0.14
      });
      const dais = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 7.1, 1.65, 8), daisStoneMat);
      dais.position.set(0, 0.825, -6.8);
      dais.rotation.y = Math.PI / 8;
      dais.castShadow = true;
      dais.receiveShadow = true;
      this.envGroup.add(dais);

      // Glowing arcane rune trim around the rim of the Boss Dais
      const runeRing = new THREE.Mesh(
        new THREE.RingGeometry(5.9, 6.28, 32),
        new THREE.MeshBasicMaterial({ color: runeColor, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
      );
      runeRing.rotation.x = -Math.PI / 2;
      runeRing.position.set(0, 1.67, -6.8);
      this.envGroup.add(runeRing);

      // Grand 3-step stone staircase ascending from z = -1.0 to z = -3.2!
      for (let step = 0; step < 3; step++) {
        const h = (step + 1) * 0.55;
        const stepMesh = new THREE.Mesh(
          new THREE.BoxGeometry(6.8 - step * 0.3, h, 0.82),
          daisStoneMat
        );
        stepMesh.position.set(0, h / 2, -1.35 - step * 0.78);
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        this.envGroup.add(stepMesh);
      }

      // Flanking monumental stone pillars & glowing braziers framing the Boss!
      const pillarPositions: Array<[number, number, number]> = [
        [-4.5, 0, -2.6],
        [4.5, 0, -2.6],
        [-6.1, 1.65, -6.4],
        [6.1, 1.65, -6.4]
      ];
      for (const [px, py, pz] of pillarPositions) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 5.6, 8), daisStoneMat);
        col.position.set(px, py + 2.8, pz);
        col.castShadow = true;
        col.receiveShadow = true;
        this.envGroup.add(col);

        const brazier = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 10, 10),
          new THREE.MeshBasicMaterial({ color: runeColor })
        );
        brazier.position.set(px, py + 5.75, pz);
        this.envGroup.add(brazier);
      }

      // Dramatic rim light backlighting the Boss on the elevated dais
      const bossRim = new THREE.PointLight(runeColor, 20.0, 22, 1.3);
      bossRim.position.set(0, 5.2, -8.5);
      this.envGroup.add(bossRim);
      return;
    }

    if (layout === 'framed_wilds') {
      // Natural terrain clearing with layered central glade + dramatic foreground framing silhouettes!
      const baseFloor = new THREE.Mesh(
        new THREE.CylinderGeometry(24, 24, 0.5, 48),
        new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0.04 })
      );
      baseFloor.position.y = -0.25;
      baseFloor.receiveShadow = true;
      this.envGroup.add(baseFloor);

      // Cinematic Foreground Framing props placed close to the camera on left & right edges!
      const isCrypt = cfg.biome === 'crypt';
      const fgModels = isCrypt
        ? ['/models/dungeon/pillar_decorated.glb', '/models/dungeon/arch.glb']
        : cfg.biome === 'autumn'
          ? ['/models/dungeon/tree_pine_orange_large.glb', '/models/foliage/oak_1.glb']
          : ['/models/foliage/oak_1.glb', '/models/foliage/pine_2.glb'];

      const fgSpecs: Array<{ x: number; z: number; rot: number; scale: number; url: string }> = [
        { x: -7.8, z: 9.8, rot: 0.35, scale: isCrypt ? 2.1 : 3.1, url: fgModels[0] },
        { x: 7.8, z: 9.8, rot: -0.35, scale: isCrypt ? 2.1 : 3.1, url: fgModels[1] },
        { x: -10.4, z: 6.2, rot: 0.8, scale: isCrypt ? 1.8 : 2.7, url: fgModels[1] },
        { x: 10.4, z: 6.2, rot: -0.8, scale: isCrypt ? 1.8 : 2.7, url: fgModels[0] }
      ];
      for (const fg of fgSpecs) {
        this.loadGlb(fg.url).then((loaded) => {
          const m = loaded.scene.clone();
          m.position.set(fg.x, 0, fg.z);
          m.rotation.y = fg.rot;
          m.scale.setScalar(fg.scale);
          m.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              o.frustumCulled = false;
            }
          });
          this.envGroup.add(m);
        }).catch(() => {});
      }
      return;
    }

    // Default upgraded 'village_square': Multi-tiered stone hearth plaza with corner lantern posts!
    const outerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(22, 22, 0.5, 48),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.88, metalness: 0.06 })
    );
    outerFloor.position.y = -0.25;
    outerFloor.receiveShadow = true;
    this.envGroup.add(outerFloor);

    // Raised circular cobblestone plaza & beveled stone curb
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(7.3, 7.6, 0.14, 32),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9 })
    );
    plaza.position.y = 0.05;
    plaza.receiveShadow = true;
    this.envGroup.add(plaza);

    // 4 warm corner lantern posts around the town square
    const postMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7, metalness: 0.35 });
    const lanternPositions: Array<[number, number]> = [
      [-6.6, -4.6],
      [6.6, -4.6],
      [-6.8, 5.4],
      [6.8, 5.4]
    ];
    for (const [lx, lz] of lanternPositions) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.2, 8), postMat);
      pole.position.set(lx, 1.6, lz);
      pole.castShadow = true;
      this.envGroup.add(pole);

      const lamp = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: '#fde047' })
      );
      lamp.position.set(lx, 3.35, lz);
      this.envGroup.add(lamp);
    }
  }

  private async buildSceneEnvironment(cfg: SceneConfig, layout: StageLayout): Promise<void> {
    while (this.envGroup.children.length) {
      this.envGroup.remove(this.envGroup.children[0]);
    }
    this.fireLights = [];
    this.animatedHazards = [];

    this.scene.background = new THREE.Color(cfg.fogColor);
    this.scene.fog = new THREE.FogExp2(cfg.fogColor, layout === 'cozy_interior' ? 0.01 : 0.015);

    this.addArchitectureForLayout(cfg, layout);

    // Load all props concurrently so the scene appears immediately
    await Promise.all(
      cfg.props.map(async (prop) => {
        try {
          const loaded = await this.loadGlb(prop.modelUrl);
          const clone = loaded.scene.clone();
          const baseH = this.getFloorHeightAt(prop.x, prop.z);
          clone.position.set(prop.x, (prop.y || 0) + baseH, prop.z);
          if (prop.rotation) clone.rotation.y = prop.rotation;
          if (prop.scale) clone.scale.setScalar(prop.scale);
          clone.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.castShadow = true;
              m.receiveShadow = true;
              m.frustumCulled = false;
            }
          });
          this.envGroup.add(clone);

          if (prop.hasFireLight) {
            const fl = new THREE.PointLight('#fb923c', 16.0, 26, 1.25);
            fl.position.set(prop.x, 2.0 + baseH, prop.z);
            fl.castShadow = true;
            this.envGroup.add(fl);

            // Stylized animated 3D low-poly campfire flames + stone hearth ring + rising sparks
            const flameGroup = new THREE.Group();
            flameGroup.position.set(prop.x, 0.25 + baseH, prop.z);

            const outerFlame = new THREE.Mesh(
              new THREE.ConeGeometry(0.62, 1.55, 7),
              new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.88 })
            );
            outerFlame.position.y = 0.72;
            flameGroup.add(outerFlame);

            const midFlame = new THREE.Mesh(
              new THREE.ConeGeometry(0.42, 1.25, 6),
              new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.92 })
            );
            midFlame.position.set(0.08, 0.58, -0.05);
            flameGroup.add(midFlame);

            const coreFlame = new THREE.Mesh(
              new THREE.ConeGeometry(0.24, 0.8, 5),
              new THREE.MeshBasicMaterial({ color: '#fef08a' })
            );
            coreFlame.position.set(-0.05, 0.42, 0.04);
            flameGroup.add(coreFlame);

            // Cozy stone ring around the fire
            const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.95 });
            for (let s = 0; s < 10; s++) {
              const a = (s / 10) * Math.PI * 2;
              const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), stoneMat);
              stone.position.set(Math.cos(a) * 0.95, -0.1, Math.sin(a) * 0.95);
              stone.scale.set(1.1, 0.65, 1.0);
              stone.castShadow = true;
              stone.receiveShadow = true;
              flameGroup.add(stone);
            }

            // Rising glowing sparks / embers
            const embers: Array<{ mesh: THREE.Mesh; speed: number; offset: number; radius: number }> = [];
            const emberGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
            const emberMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
            for (let e = 0; e < 12; e++) {
              const em = new THREE.Mesh(emberGeo, emberMat);
              flameGroup.add(em);
              embers.push({
                mesh: em,
                speed: 0.9 + Math.random() * 1.1,
                offset: Math.random() * 3.0,
                radius: 0.15 + Math.random() * 0.45
              });
            }

            this.envGroup.add(flameGroup);
            this.fireLights.push({
              light: fl,
              baseIntensity: 16.0,
              phase: Math.random() * 10,
              flameGroup,
              embers
            });
          }
        } catch (err) {
          console.warn('Prop load skipped:', prop.modelUrl, err);
        }
      })
    );
  }

  private syncPlayers(players: PlayerState[], state: GameState): void {
    const validIds = new Set(players.map((p) => p.id));

    // Remove departed players
    for (const [id, actor] of this.actors.entries()) {
      if (actor.kind === 'player' && !validIds.has(id)) {
        this.actorsGroup.remove(actor.root);
        this.actors.delete(id);
        this.nameplateEls.get(id)?.remove();
        this.nameplateEls.delete(id);
      }
    }

    const activeTurn = state.phase === 'combat' ? state.turnOrder[state.activeTurnIndex] : null;

    for (const p of players) {
      let actor = this.actors.get(p.id);
      const spec = HERO_CLASSES[p.classId];

      if (!actor) {
        actor = this.spawnActor({
          id: p.id,
          kind: 'player',
          name: p.name,
          modelUrl: spec.modelUrl,
          weaponUrl: spec.weaponUrl,
          shieldUrl: spec.shieldUrl,
          x: p.x,
          z: p.z,
          facing: Math.PI,
          height: 2.35,
          ringColor: spec.accentColor
        });
      }

      // Move smoothly if coordinates shifted (paused while marching in a travel montage!)
      if (!this.travelState) {
        actor.root.visible = true;
        const dist = Math.hypot(actor.targetPos.x - p.x, actor.targetPos.z - p.z);
        if (dist > 0.2) {
          actor.targetPos.set(p.x, 0, p.z);
          actor.isMoving = true;
          this.playAnim(actor, 'Walking_A', true);
        }
      }

      const isAlive = p.hp > 0;
      if (!isAlive && actor.alive) {
        this.markActorDead(actor);
      } else if (isAlive && !actor.alive) {
        this.reviveActor(actor);
      }

      const isMyTurn = isAlive && activeTurn?.kind === 'player' && activeTurn.id === p.id;
      const ringMat = actor.ring.material as THREE.MeshBasicMaterial;
      ringMat.color.set(!isAlive ? '#ef4444' : isMyTurn ? '#fbbf24' : spec.accentColor);
      actor.ring.scale.setScalar(isMyTurn ? 1.35 : 1.0);

      this.updateNameplate(
        p.id,
        !isAlive ? `💀 ${p.name} (DOWN)` : `${spec.icon} ${p.name}${p.autoPlay ? ' 🤖' : ''}`,
        p.hp,
        p.maxHp,
        !isAlive ? '#ef4444' : spec.accentColor,
        isMyTurn,
        false
      );
    }
  }

  private syncEnemies(enemies: EnemyState[], state: GameState): void {
    const validIds = new Set(enemies.map((e) => e.id));

    for (const [id, actor] of this.actors.entries()) {
      if (actor.kind === 'enemy' && !validIds.has(id) && !this.tempActorIds.has(id) && !this.npcActorIds.has(id)) {
        this.actorsGroup.remove(actor.root);
        this.actors.delete(id);
        this.nameplateEls.get(id)?.remove();
        this.nameplateEls.delete(id);
      }
    }

    const activeTurn = state.phase === 'combat' ? state.turnOrder[state.activeTurnIndex] : null;

    for (const e of enemies) {
      let actor = this.actors.get(e.id);
      if (!actor) {
        actor = this.spawnActor({
          id: e.id,
          kind: 'enemy',
          name: e.name,
          modelUrl: e.modelUrl,
          weaponUrl: e.weaponUrl,
          shieldUrl: e.shieldUrl,
          x: e.x,
          z: e.z,
          facing: 0,
          height: e.isBoss ? 3.1 : 2.35,
          ringColor: e.isBoss ? '#c084fc' : '#ef4444'
        });
      }

      if (!e.alive && actor.alive) {
        this.markActorDead(actor);
      } else if (e.alive && !actor.alive) {
        this.reviveActor(actor);
      }

      const isTurn = e.alive && activeTurn?.kind === 'enemy' && activeTurn.id === e.id;
      actor.ring.visible = e.alive;
      actor.ring.scale.setScalar(isTurn ? 1.35 : 1.0);

      if (e.alive) {
        this.updateNameplate(e.id, e.isBoss ? `👑 ${e.name}` : e.name, e.hp, e.maxHp, '#ef4444', isTurn, true);
      } else {
        this.nameplateEls.get(e.id)?.remove();
        this.nameplateEls.delete(e.id);
      }
    }

    if (this.travelState?.actorsMode === 'enemies') {
      this.positionTravelActors();
    }
  }

  private syncNPCs(pois: PointOfInterest[], phase: GameState['phase']): void {
    const npcPois = phase === 'combat' ? [] : pois.filter((p) => p.kind === 'npc' || (p.kind === 'shop' && !!p.npcModelUrl));
    const expectedIds = new Set(npcPois.map((p) => `npc_${p.id}`));

    // Despawn NPCs from previous scenes or during combat
    for (const id of Array.from(this.npcActorIds)) {
      if (!expectedIds.has(id)) {
        const actor = this.actors.get(id);
        if (actor) {
          this.actorsGroup.remove(actor.root);
          this.actors.delete(id);
        }
        this.npcActorIds.delete(id);
      }
    }

    // Spawn animated 3D NPC characters right on their POI positions!
    for (const poi of npcPois) {
      const id = `npc_${poi.id}`;
      if (!this.actors.has(id)) {
        this.npcActorIds.add(id);
        const facing = Math.atan2(0 - poi.x, 4.5 - poi.z);
        this.spawnActor({
          id,
          kind: 'enemy', // uses non-player cleanup path, protected by npcActorIds
          name: poi.npcSpeaker || poi.label,
          modelUrl: poi.npcModelUrl || '/models/chars/players/druid.glb',
          weaponUrl: poi.npcWeaponUrl,
          x: poi.x,
          z: poi.z,
          facing,
          height: 2.35,
          ringColor: '#fbbf24'
        });
      }
    }
  }

  private syncPOIs(pois: PointOfInterest[], phase: GameState['phase']): void {
    while (this.poiGroup.children.length) {
      this.poiGroup.remove(this.poiGroup.children[0]);
    }
    for (const el of this.poiEls.values()) el.remove();
    this.poiEls.clear();

    if (phase !== 'explore') return;

    for (const poi of pois) {
      const ringGeo = new THREE.RingGeometry(0.7, 1.05, 24);
      ringGeo.rotateX(-Math.PI / 2);
      const ringColor = poi.resolved
        ? '#64748b'
        : poi.kind === 'combat'
          ? '#ef4444'
          : poi.kind === 'portal'
            ? '#a855f7'
            : poi.kind === 'shop'
              ? '#22c55e'
              : poi.kind === 'riddle'
                ? '#38bdf8'
                : poi.kind === 'dilemma'
                  ? '#f59e0b'
                  : poi.kind === 'skill_check'
                    ? '#fb923c'
                    : '#fbbf24';
      const ringMat = new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: poi.resolved ? 0.35 : 0.85
      });
      const mesh = new THREE.Mesh(ringGeo, ringMat);
      mesh.position.set(poi.x, this.getFloorHeightAt(poi.x, poi.z) + 0.06, poi.z);
      this.poiGroup.add(mesh);

      const el = document.createElement('div');
      el.className = `poi-badge ${poi.resolved ? 'resolved' : ''}`;
      el.title = `Click to send party to: ${poi.label}`;
      const voteBadge = poi.votes.length ? `<span class="poi-votes">${poi.votes.length} vote${poi.votes.length > 1 ? 's' : ''}</span>` : '';
      el.innerHTML = `<span class="poi-icon">${poi.icon}</span><span>${poi.label}</span>${voteBadge}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onSelectPoi?.(poi.id);
      });
      this.overlayLayer.appendChild(el);
      this.poiEls.set(poi.id, el);
    }
  }

  private spawnActor(opts: {
    id: string;
    kind: 'player' | 'enemy';
    name: string;
    modelUrl: string;
    weaponUrl?: string;
    shieldUrl?: string;
    x: number;
    z: number;
    facing: number;
    height: number;
    ringColor: string;
  }): StageActor {
    const root = new THREE.Group();
    const spawnY = this.getFloorHeightAt(opts.x, opts.z);
    root.position.set(opts.x, spawnY, opts.z);
    root.rotation.y = opts.facing;

    const ringGeo = new THREE.RingGeometry(0.62, 0.82, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: opts.ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.04;
    root.add(ring);

    this.actorsGroup.add(root);

    const actor: StageActor = {
      id: opts.id,
      kind: opts.kind,
      name: opts.name,
      root,
      model: null,
      mixer: null,
      animations: [],
      currentAction: null,
      targetPos: new THREE.Vector3(opts.x, 0, opts.z),
      isMoving: false,
      targetYaw: opts.facing,
      height: opts.height,
      ring,
      alive: true,
      deathElapsed: 0,
      hasDeathClip: false
    };
    this.actors.set(opts.id, actor);

    this.loadGlb(opts.modelUrl).then(async ({ scene: source, animations }) => {
      const model = skeletonClone(source) as THREE.Group;
      model.updateMatrixWorld(true);

      // Compute exact skinned vertex bounds so characters scale & ground accurately
      const box = new THREE.Box3();
      const tempV = new THREE.Vector3();
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          const pos = mesh.geometry.getAttribute('position');
          if (pos) {
            for (let i = 0; i < pos.count; i++) {
              tempV.fromBufferAttribute(pos as THREE.BufferAttribute, i);
              if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
                (mesh as THREE.SkinnedMesh).applyBoneTransform(i, tempV);
              }
              tempV.applyMatrix4(mesh.matrixWorld);
              box.expandByPoint(tempV);
            }
          }
        }
      });

      const rawH = box.max.y - box.min.y;
      const scale = rawH > 0 ? opts.height / rawH : 1;
      model.scale.setScalar(scale);
      model.position.y = -box.min.y * scale;

      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = false;
          m.frustumCulled = false;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats as any[]) {
            if (mat) {
              mat.opacity = 1.0;
              mat.transparent = false;
              mat.alphaTest = 0;
            }
          }
        }
      });

      root.add(model);
      actor.model = model;
      actor.animations = animations;
      actor.hasDeathClip = animations.some((a) => /death|die|dead|knockdown|fall/i.test(a.name));
      actor.mixer = new THREE.AnimationMixer(model);
      if (actor.alive) {
        if (this.travelState && ((this.travelState.actorsMode === 'enemies' && actor.kind === 'enemy' && !this.npcActorIds.has(actor.id)) || (this.travelState.actorsMode === 'players' && actor.kind === 'player'))) {
          this.playWalkAnim(actor);
        } else {
          this.playAnim(actor, 'Idle', true);
        }
      } else {
        this.markActorDead(actor, true);
      }

      if (opts.weaponUrl) await this.attachEquip(model, 'weapon', opts.weaponUrl);
      if (opts.shieldUrl) await this.attachEquip(model, 'shield', opts.shieldUrl);
    }).catch((err) => console.error('Failed loading actor model:', opts.modelUrl, err));

    return actor;
  }

  private async attachEquip(model: THREE.Group, slot: 'weapon' | 'shield', url: string): Promise<void> {
    try {
      const { scene: source } = await this.loadGlb(url);
      const clone = skeletonClone(source) as THREE.Group;
      const boneName = slot === 'weapon' ? 'handslot.r' : 'handslot.l';
      const bone = model.getObjectByName(boneName) ?? model.getObjectByName(boneName.replace(/\./g, ''));
      if (bone) {
        bone.add(clone);
      }
    } catch {
      // Optional equipment skip
    }
  }

  private markActorDead(actor: StageActor, silent = false): void {
    actor.alive = false;
    actor.isMoving = false;
    actor.deathElapsed = 0;

    // Play a genuine Death clip if this rig has one; otherwise animate() smoothly tips them onto the floor!
    const deathClip = actor.animations.find((a) => /death_a|death_b|death|die|dead|knockdown/i.test(a.name));
    if (deathClip && actor.mixer) {
      actor.hasDeathClip = true;
      const next = actor.mixer.clipAction(deathClip);
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      if (actor.currentAction && actor.currentAction !== next) {
        actor.currentAction.fadeOut(0.15);
      }
      next.reset().fadeIn(0.15).play();
      actor.currentAction = next;
    } else {
      actor.hasDeathClip = false;
      // Stop walking/idling mixer so the fallen creature stays still on the ground
      if (actor.currentAction) {
        actor.currentAction.fadeOut(0.2);
      }
    }

    if (!silent) {
      this.spawnBurst(
        actor.root.position,
        actor.kind === 'enemy' ? '#f87171' : '#fbbf24',
        actor.kind === 'enemy' ? 22 : 14
      );
    }
  }

  private reviveActor(actor: StageActor): void {
    actor.alive = true;
    actor.deathElapsed = 0;
    actor.root.visible = true;
    actor.root.position.y = this.getFloorHeightAt(actor.root.position.x, actor.root.position.z);
    actor.root.rotation.x = 0;
    actor.root.rotation.z = 0;
    this.playAnim(actor, 'Cheer', false);
    setTimeout(() => {
      if (actor.alive) this.playAnim(actor, 'Idle', true);
    }, 1100);
    this.spawnBurst(actor.root.position, '#4ade80', 18);
  }

  private spawnBurst(origin: THREE.Vector3, colorHex: string, count = 18): void {
    const geo = new THREE.OctahedronGeometry(0.14, 0);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(origin.x, origin.y + 1.0, origin.z);
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 2.8;
      const vel = new THREE.Vector3(Math.cos(angle) * spd, 2.2 + Math.random() * 3.0, Math.sin(angle) * spd);
      this.fxGroup.add(m);
      this.burstParticles.push({ mesh: m, vel, life: 0, maxLife: 0.75 + Math.random() * 0.45 });
    }
  }

  private playWalkAnim(actor: StageActor): void {
    if (!actor.mixer || !actor.animations.length) return;
    const clip =
      actor.animations.find((a) => /walking_a|walk|run|gallop|flying|fly|move/i.test(a.name)) ??
      actor.animations[0];
    if (!clip) return;
    const next = actor.mixer.clipAction(clip);
    next.setLoop(THREE.LoopRepeat, Infinity);
    if (actor.currentAction && actor.currentAction !== next) {
      actor.currentAction.fadeOut(0.18);
    }
    next.reset().fadeIn(0.18).play();
    actor.currentAction = next;
  }

  private positionTravelActors(): void {
    if (!this.travelState) return;
    const { style, actorsMode } = this.travelState;

    const marchers: StageActor[] = [];
    for (const actor of this.actors.values()) {
      const isNpc = this.npcActorIds.has(actor.id);
      const shouldMarch =
        actorsMode === 'enemies'
          ? actor.kind === 'enemy' && !isNpc && actor.alive
          : actor.kind === 'player';
      actor.root.visible = shouldMarch;
      if (shouldMarch) marchers.push(actor);
    }

    marchers.forEach((p, idx) => {
      p.isMoving = false;
      p.root.rotation.x = 0;
      p.root.rotation.z = 0;
      p.targetYaw = Math.PI; // Facing -Z (forward along trail)
      p.root.rotation.y = Math.PI;
      if (style === 'stairs') {
        const col = idx % 2 === 0 ? -1.1 : 1.1;
        const rowZ = 3.2 + Math.floor(idx / 2) * 2.1;
        p.root.position.set(col, 2.2 - (3.2 - rowZ) * 0.28, rowZ);
      } else {
        const col = idx === 0 ? 0 : idx % 2 === 1 ? -2.0 : 2.0;
        const rowZ = (actorsMode === 'enemies' ? 0.2 : 0.8) + Math.floor((idx + 1) / 2) * 2.2;
        p.root.position.set(col, 0, rowZ);
      }
      if (p.alive) this.playWalkAnim(p);
    });
  }

  private startTravelSequence(style: TravelStyle, actorsMode: 'players' | 'enemies' = 'players'): void {
    this.endTravelSequence();
    this.cutsceneMode = true;
    this.cameraOrbit = null;
    this.focusAnim.active = false;
    this.manualCamera = false;
    this.controls.enabled = false;
    this.overlayLayer.style.opacity = '0';

    // Hide main scene environment & POIs during the travel montage
    this.envGroup.visible = false;
    this.poiGroup.visible = false;

    const scrollItems: Array<{ obj: THREE.Object3D; baseZ: number }> = [];
    this.travelState = { style, actorsMode, elapsed: 0, scrollItems };

    // Atmosphere & Weather per travel style
    const bgHex =
      style === 'forest' ? '#132a1e' :
      style === 'graveyard' ? '#111d33' :
      style === 'ember_road' ? '#241114' :
      '#0b0f1b';
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, style === 'stairs' ? 0.032 : 0.022);

    this.currentWeather =
      style === 'forest' ? 'fireflies' :
      style === 'graveyard' ? 'snow' :
      'embers';
    if (this.snowParticles) {
      const mat = this.snowParticles.material as THREE.PointsMaterial;
      this.snowParticles.visible = true;
      mat.color.set(
        this.currentWeather === 'fireflies' ? '#bef264' :
        this.currentWeather === 'snow' ? '#e0f2fe' : '#fb923c'
      );
      mat.size = this.currentWeather === 'fireflies' ? 0.18 : 0.15;
    }

    if (style === 'stairs') {
      // Build dramatic torchlit descending stone staircase!
      const stepMat = new THREE.MeshStandardMaterial({ color: '#3b4252', roughness: 0.9 });
      const wallMat = new THREE.MeshStandardMaterial({ color: '#252a38', roughness: 0.95 });
      for (let i = 0; i < 28; i++) {
        const z = 8 - i * 1.15;
        const y = 3.2 - i * 0.34;
        const step = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 1.25), stepMat);
        step.position.set(0, y, z);
        step.receiveShadow = true;
        this.travelGroup.add(step);
      }
      // Side stone walls framing the stairwell
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 12, 36), wallMat);
      leftWall.position.set(-4.0, 2.0, -8);
      leftWall.rotation.x = -0.28;
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 12, 36), wallMat);
      rightWall.position.set(4.0, 2.0, -8);
      rightWall.rotation.x = -0.28;
      this.travelGroup.add(leftWall, rightWall);

      // Warm torch lights descending down the stairs
      for (let tIdx = 0; tIdx < 5; tIdx++) {
        const z = 4 - tIdx * 6;
        const y = 4.6 - tIdx * 1.75;
        const torchL = new THREE.PointLight('#fb923c', 12, 14, 1.4);
        torchL.position.set(tIdx % 2 === 0 ? -3.1 : 3.1, y, z);
        this.travelGroup.add(torchL);
      }

      // Add descending skull candles / arches along the stairwell
      for (let i = 0; i < 6; i++) {
        const z = 5 - i * 5.2;
        const y = 2.6 - i * 1.5;
        this.loadGlb('/models/dungeon/wall_inset_candles.glb').then((loaded) => {
          if (!this.travelState || this.travelState.style !== 'stairs') return;
          const m = loaded.scene.clone();
          m.position.set(i % 2 === 0 ? -3.4 : 3.4, y, z);
          m.rotation.y = i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
          m.scale.setScalar(1.35);
          this.travelGroup.add(m);
        }).catch(() => {});
      }

      // Position camera cleanly inside the stairwell looking UP at heroes descending the torchlit steps!
      this.camera.position.set(2.1, 1.4, -4.8);
      this.cameraPosTarget.set(1.4, -0.6, -9.8);
      this.cameraLookTarget.set(0, 1.6, 1.5);
      this.currentLookAt.copy(this.cameraLookTarget);
      this.camera.lookAt(this.currentLookAt);
      this.cameraLerpSpeed = 0.55;
    } else {
      // Scrolling corridor floor (Forest trail / Moonlit Graveyard road / Ember Causeway)
      const biomeForTex = style === 'forest' ? 'forest' : style === 'graveyard' ? 'courtyard' : 'crypt';
      const groundColor = style === 'forest' ? '#2f5934' : style === 'graveyard' ? '#36465f' : '#2d2023';
      const roadGeo = new THREE.PlaneGeometry(34, 48);
      roadGeo.rotateX(-Math.PI / 2);
      const roadMat = new THREE.MeshStandardMaterial({
        map: this.createGroundTexture(biomeForTex, groundColor),
        roughness: 0.9
      });
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.receiveShadow = true;
      this.travelGroup.add(road);

      // Center worn dirt/stone path ribbon
      const pathGeo = new THREE.PlaneGeometry(5.6, 48);
      pathGeo.rotateX(-Math.PI / 2);
      const pathMat = new THREE.MeshStandardMaterial({
        color: style === 'forest' ? '#5c4935' : style === 'graveyard' ? '#475569' : '#3f2e2b',
        roughness: 0.95
      });
      const pathMesh = new THREE.Mesh(pathGeo, pathMat);
      pathMesh.position.y = 0.02;
      pathMesh.receiveShadow = true;
      this.travelGroup.add(pathMesh);

      const propUrls =
        style === 'forest'
          ? ['/models/foliage/oak_1.glb', '/models/foliage/pine_2.glb', '/models/foliage/oak_3.glb', '/models/foliage/fern.glb', '/models/foliage/mushroom.glb', '/models/foliage/rock_1.glb']
          : style === 'graveyard'
            ? ['/models/props/gravestone_cross.glb', '/models/props/gravestone_decorative.glb', '/models/foliage/dead_1.glb', '/models/foliage/pine_3.glb', '/models/dungeon/lantern_standing.glb', '/models/props/column_broken.glb']
            : ['/models/props/column_broken.glb', '/models/dungeon/banner_red.glb', '/models/foliage/twisted_1.glb', '/models/props/column.glb', '/models/dungeon/lantern_standing.glb'];

      // Populate scrolling left & right scenery strips
      for (let i = 0; i < 16; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const baseZ = -20 + i * 2.4;
        const x = side * (4.6 + (i % 3) * 2.1);
        const url = propUrls[i % propUrls.length];
        const scale = url.includes('oak') || url.includes('pine') ? 2.1 : 1.55;

        this.loadGlb(url).then((loaded) => {
          if (!this.travelState || this.travelState.style !== style) return;
          const m = loaded.scene.clone();
          m.position.set(x, 0, baseZ);
          m.rotation.y = (i * 1.1) % (Math.PI * 2);
          m.scale.setScalar(scale);
          m.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              o.frustumCulled = false;
            }
          });
          this.travelGroup.add(m);
          this.travelState.scrollItems.push({ obj: m, baseZ });
        }).catch(() => {});
      }

      // Warm lantern / ember glow along the path
      const pathLight = new THREE.PointLight(style === 'forest' ? '#bef264' : style === 'graveyard' ? '#93c5fd' : '#fb923c', 10, 22);
      pathLight.position.set(0, 3.5, -2);
      this.travelGroup.add(pathLight);

      // Low cinematic 3/4 side-front tracking camera showing the party or horde marching toward us!
      this.camera.position.set(actorsMode === 'enemies' ? 6.2 : 5.4, 3.1, -5.6);
      this.cameraPosTarget.set(actorsMode === 'enemies' ? 5.0 : 4.6, 2.7, -3.6);
      this.cameraLookTarget.set(0, 1.6, 1.4);
      this.currentLookAt.copy(this.cameraLookTarget);
      this.camera.lookAt(this.currentLookAt);
      this.cameraLerpSpeed = 0.85;
    }

    this.positionTravelActors();
  }

  private endTravelSequence(): void {
    if (!this.travelState) return;
    this.travelState = null;

    while (this.travelGroup.children.length) {
      this.travelGroup.remove(this.travelGroup.children[0]);
    }
    this.envGroup.visible = true;
    this.poiGroup.visible = true;

    for (const actor of this.actors.values()) {
      if (actor.kind === 'player') {
        actor.root.visible = true;
        const pState = this.latestState?.players.find((pl) => pl.id === actor.id);
        if (pState) {
          const gy = this.getFloorHeightAt(pState.x, pState.z);
          actor.root.position.set(pState.x, gy, pState.z);
          actor.targetPos.set(pState.x, gy, pState.z);
        } else {
          actor.root.position.y = this.getFloorHeightAt(actor.root.position.x, actor.root.position.z);
        }
        actor.isMoving = false;
        actor.targetYaw = Math.PI;
        actor.root.rotation.y = Math.PI;
        if (actor.alive) this.playAnim(actor, 'Idle', true);
      } else {
        actor.root.visible = actor.alive;
      }
    }

    // Restore current scene background & weather cleanly
    if (this.latestState) {
      const cfg = this.latestState.scene;
      this.scene.background = new THREE.Color(cfg.fogColor);
      this.scene.fog = new THREE.FogExp2(cfg.fogColor, 0.015);
      this.currentWeather = cfg.weather || 'snow';
      if (this.snowParticles) {
        const mat = this.snowParticles.material as THREE.PointsMaterial;
        this.snowParticles.visible = this.currentWeather !== 'none';
        mat.color.set(
          this.currentWeather === 'embers' ? '#fb923c' :
          this.currentWeather === 'fireflies' ? '#bef264' : '#e0f2fe'
        );
      }
    }
  }

  private playAnim(actor: StageActor, name: string, loop: boolean): void {
    if (!actor.mixer || !actor.animations.length) return;
    const low = name.toLowerCase();
    let clip: THREE.AnimationClip | undefined =
      THREE.AnimationClip.findByName(actor.animations, name) ??
      actor.animations.find((a) => a.name.toLowerCase().includes(low));

    if (!clip) {
      if (low.includes('attack') || low.includes('spell') || low.includes('shoot') || low.includes('chop') || low.includes('spin')) {
        clip = actor.animations.find((a) => /attack|slash|punch|sword|bite|shoot|gun|cast|kick/i.test(a.name));
      } else if (low.includes('cheer')) {
        clip = actor.animations.find((a) => /victory|wave|yes|jump|dance|cheer/i.test(a.name));
      } else if (low.includes('hit')) {
        clip = actor.animations.find((a) => /hit|recieve|damage|hurt|no/i.test(a.name));
      } else if (low.includes('walk')) {
        clip = actor.animations.find((a) => /walk|run|gallop|fly/i.test(a.name));
      } else if (low.includes('idle')) {
        clip = actor.animations.find((a) => /idle|stand|breath/i.test(a.name));
      }
    }
    clip = clip ?? actor.animations[0];
    if (!clip) return;

    const next = actor.mixer.clipAction(clip);
    if (!loop) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
    }

    if (actor.currentAction && actor.currentAction !== next) {
      actor.currentAction.fadeOut(0.18);
    }
    next.reset().fadeIn(0.18).play();
    actor.currentAction = next;
  }

  public executeCues(cues: DirectorCue[]): void {
    for (const cue of cues) {
      switch (cue.type) {
        case 'actor.attack': {
          const a = cue.actorId ? this.actors.get(cue.actorId) : undefined;
          const t = cue.targetId ? this.actors.get(cue.targetId) : undefined;
          if (a) {
            if (t && t !== a) {
              a.targetYaw = Math.atan2(t.root.position.x - a.root.position.x, t.root.position.z - a.root.position.z);
            }
            this.playAnim(a, cue.anim || '1H_Melee_Attack_Chop', false);
            setTimeout(() => {
              if (a.alive) this.playAnim(a, 'Idle', true);
            }, 950);
            // Trigger dynamic cinematic Attacker -> Target battle camera during live combat!
            if (!this.cutsceneMode && !this.manualCamera && this.latestState?.phase === 'combat') {
              this.battleCam = {
                attackerId: a.id,
                targetId: t && t !== a ? t.id : undefined,
                elapsed: 0,
                switchAt: 0.72,
                endAt: 2.35
              };
            }
          }
          break;
        }
        case 'actor.hit': {
          const a = cue.actorId ? this.actors.get(cue.actorId) : undefined;
          if (a) {
            this.playAnim(a, 'Hit_A', false);
            setTimeout(() => {
              if (a.alive) this.playAnim(a, 'Idle', true);
            }, 650);
          }
          break;
        }
        case 'actor.death': {
          const a = cue.actorId ? this.actors.get(cue.actorId) : undefined;
          if (a) {
            this.markActorDead(a);
          }
          break;
        }
        case 'fx.heal': {
          const t = cue.targetId ? this.actors.get(cue.targetId) : undefined;
          if (t) {
            this.spawnBurst(t.root.position, cue.color || '#4ade80', 24);
          }
          break;
        }
        case 'actor.cheer': {
          if (cue.actorId) {
            const a = this.actors.get(cue.actorId);
            if (a) {
              this.playAnim(a, 'Cheer', false);
              setTimeout(() => this.playAnim(a, 'Idle', true), 1200);
            }
          } else {
            for (const a of this.actors.values()) {
              if (a.kind === 'player') {
                this.playAnim(a, 'Cheer', false);
                setTimeout(() => this.playAnim(a, 'Idle', true), 1400);
              }
            }
          }
          break;
        }
        case 'cutscene.start': {
          this.cutsceneMode = true;
          this.manualCamera = false;
          this.focusAnim.active = false;
          this.controls.enabled = false;
          this.onManualCamChange?.(false);
          this.overlayLayer.style.opacity = '0';
          break;
        }
        case 'cutscene.end': {
          this.cutsceneMode = false;
          this.cameraOrbit = null;
          if (this.travelState) this.endTravelSequence();
          this.controls.enabled = true;
          this.overlayLayer.style.opacity = '1';
          // Clean up any leftover cameo actors
          for (const tid of Array.from(this.tempActorIds)) {
            const act = this.actors.get(tid);
            if (act) {
              this.actorsGroup.remove(act.root);
              this.actors.delete(tid);
            }
            this.tempActorIds.delete(tid);
          }
          if (this.latestState) this.syncState(this.latestState);
          break;
        }
        case 'travel.start': {
          this.startTravelSequence(cue.travelStyle || 'forest', cue.travelActors || 'players');
          break;
        }
        case 'travel.end': {
          this.endTravelSequence();
          break;
        }
        case 'camera.move': {
          this.cameraOrbit = null;
          if (cue.x !== undefined && cue.y !== undefined && cue.z !== undefined) {
            this.cameraPosTarget.set(cue.x, cue.y, cue.z);
          }
          if (cue.lookX !== undefined && cue.lookY !== undefined && cue.lookZ !== undefined) {
            this.cameraLookTarget.set(cue.lookX, cue.lookY, cue.lookZ);
          }
          this.cameraLerpSpeed = cue.speed ?? 1.4;
          break;
        }
        case 'camera.orbit': {
          const cx = cue.lookX ?? 0;
          const cz = cue.lookZ ?? 4.6;
          const lookY = cue.lookY ?? 1.75;
          const camY = cue.y ?? 2.9;
          const radius = cue.radius ?? 5.4;
          const startAngle = cue.startAngle ?? -Math.PI * 0.72;
          const endAngle = cue.endAngle ?? -Math.PI * 1.28;
          const duration = cue.duration ?? 7.5;
          this.cameraOrbit = {
            centerX: cx,
            centerZ: cz,
            lookY,
            camY,
            radius,
            startAngle,
            endAngle,
            elapsed: 0,
            duration
          };
          this.cameraLerpSpeed = 2.4;
          break;
        }
        case 'temp.spawn': {
          if (cue.actorId && cue.modelUrl) {
            // Remove previous if exists
            const prev = this.actors.get(cue.actorId);
            if (prev) {
              this.actorsGroup.remove(prev.root);
              this.actors.delete(cue.actorId);
            }
            this.tempActorIds.add(cue.actorId);
            this.spawnActor({
              id: cue.actorId,
              kind: 'enemy',
              name: cue.value || 'Cameo',
              modelUrl: cue.modelUrl,
              weaponUrl: cue.weaponUrl,
              x: cue.x ?? 0,
              z: cue.z ?? -4,
              facing: cue.facing ?? 0,
              height: cue.height ?? 3.2,
              ringColor: cue.color || '#38bdf8'
            });
          }
          break;
        }
        case 'temp.despawn': {
          if (cue.actorId) {
            const act = this.actors.get(cue.actorId);
            if (act) {
              this.actorsGroup.remove(act.root);
              this.actors.delete(cue.actorId);
            }
            this.tempActorIds.delete(cue.actorId);
          }
          break;
        }
        case 'fx.projectile': {
          const fromActor = cue.actorId ? this.actors.get(cue.actorId) : undefined;
          const toActor = cue.targetId ? this.actors.get(cue.targetId) : undefined;
          const fromPos = fromActor ? fromActor.root.position : new THREE.Vector3(cue.x ?? 0, 0, cue.z ?? -4);
          const toPos = toActor ? toActor.root.position : new THREE.Vector3(cue.lookX ?? 0, 0, cue.lookZ ?? -1);
          this.spawnProjectile(fromPos, toPos, cue.fx || 'fire');
          break;
        }
        case 'damage.pop': {
          const target = cue.targetId ? this.actors.get(cue.targetId) : undefined;
          if (target && cue.value) {
            this.spawnFloatingText(target.root.position, cue.value, cue.color || '#fbbf24');
            if (/CRIT|DOWNED/i.test(cue.value)) {
              this.camShake = Math.max(this.camShake, 0.24);
            }
          }
          break;
        }
        case 'sfx.play': {
          if (cue.sfx) this.playSfx(cue.sfx);
          break;
        }
      }
    }
  }

  private spawnProjectile(fromPos: THREE.Vector3, toPos: THREE.Vector3, fx: string): void {
    const color = fx === 'frost' ? '#38bdf8' : fx === 'arrow' ? '#fde047' : '#fb923c';
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(fx === 'arrow' ? 0.14 : 0.28, 12, 12),
      new THREE.MeshBasicMaterial({ color })
    );
    const light = new THREE.PointLight(color, 4, 8);
    const from = fromPos.clone().add(new THREE.Vector3(0, 1.5, 0));
    const to = toPos.clone().add(new THREE.Vector3(0, 1.4, 0));
    mesh.position.copy(from);
    light.position.copy(from);
    this.fxGroup.add(mesh, light);
    this.projectiles.push({ mesh, light, from, to, progress: 0, duration: 0.42 });
  }

  private spawnFloatingText(worldPos: THREE.Vector3, text: string, color: string): void {
    const p = worldPos.clone().add(new THREE.Vector3(0, 2.8, 0)).project(this.camera);
    const x = (p.x * 0.5 + 0.5) * this.container.clientWidth;
    const y = (-p.y * 0.5 + 0.5) * this.container.clientHeight;

    const el = document.createElement('div');
    el.className = 'damage-pop';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.color = color;
    this.overlayLayer.appendChild(el);
    setTimeout(() => el.remove(), 1400);
  }

  private playSfx(name: string): void {
    if (!this.audioUnlocked) return;
    try {
      const audio = new Audio(`/audio/sfx/${name}.mp3`);
      // Broadcast audio ducking: soften SFX while the Dungeon Master is actively speaking
      audio.volume = this.isNarratorSpeaking() ? 0.16 : 0.52;
      audio.play().catch(() => {});
    } catch {
      // ignore audio autoplay block
    }
  }

  private updateNameplate(
    id: string,
    label: string,
    hp: number,
    maxHp: number,
    color: string,
    isTurn: boolean,
    isEnemy: boolean
  ): void {
    let el = this.nameplateEls.get(id);
    if (!el) {
      el = document.createElement('div');
      el.className = `actor-plate ${isEnemy ? 'enemy' : 'player'}`;
      this.overlayLayer.appendChild(el);
      this.nameplateEls.set(id, el);
    }
    el.classList.toggle('active-turn', isTurn);
    const pct = Math.max(0, Math.min(100, Math.round((hp / Math.max(1, maxHp)) * 100)));
    el.innerHTML = `
      <div class="plate-name">${isTurn ? '▶ ' : ''}${label}</div>
      <div class="plate-hp-bg"><div class="plate-hp-fill" style="width:${pct}%; background:${color};"></div></div>
      <div class="plate-hp-num">${hp}/${maxHp}</div>
    `;
  }

  private updateOverlays(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const v = new THREE.Vector3();

    for (const [id, el] of this.nameplateEls.entries()) {
      const actor = this.actors.get(id);
      if (!actor) continue;
      v.copy(actor.root.position).add(new THREE.Vector3(0, actor.height + 0.45, 0));
      v.project(this.camera);
      if (v.z > 1) {
        el.style.display = 'none';
      } else {
        el.style.display = 'flex';
        el.style.left = `${(v.x * 0.5 + 0.5) * w}px`;
        el.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
      }
    }

    if (this.latestState?.phase === 'explore') {
      for (const poi of this.latestState.scene.pois) {
        const el = this.poiEls.get(poi.id);
        if (!el) continue;
        const baseY = this.getFloorHeightAt(poi.x, poi.z);
        v.set(poi.x, baseY + (poi.kind === 'npc' ? 3.1 : 2.3), poi.z).project(this.camera);
        if (v.z > 1) {
          el.style.display = 'none';
        } else {
          el.style.display = 'inline-flex';
          el.style.left = `${(v.x * 0.5 + 0.5) * w}px`;
          el.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
        }
      }
    }
  }

  private onResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate(): void {
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.08);
    const t = this.clock.elapsedTime;

    // Update active travel transition scrolling / stair descent
    if (this.travelState) {
      this.travelState.elapsed += dt;
      if (this.travelState.style === 'stairs') {
        // Heroes steadily march downward along the stone steps!
        const players = Array.from(this.actors.values()).filter((a) => a.kind === 'player');
        players.forEach((p, idx) => {
          const col = idx % 2 === 0 ? -1.1 : 1.1;
          const startZ = 4.2 + Math.floor(idx / 2) * 2.1;
          const z = startZ - this.travelState!.elapsed * 1.45;
          const stepIndex = (8 - z) / 1.15;
          const y = 3.45 - stepIndex * 0.34;
          p.root.position.set(col, y, z);
        });
        const lead = players[0];
        if (lead) {
          this.cameraLookTarget.set(0, lead.root.position.y + 1.4, lead.root.position.z);
        }
      } else {
        // Scroll trees, gravestones, and lanterns smoothly past the marching party or monster horde!
        const scrollSpeed = this.travelState.actorsMode === 'enemies' ? 4.8 : 4.2;
        for (const item of this.travelState.scrollItems) {
          let z = item.obj.position.z + dt * scrollSpeed;
          if (z > 16) z -= 38;
          item.obj.position.z = z;
        }
        // Subtle heavy stomping cadence for marching monster hordes!
        if (this.travelState.actorsMode === 'enemies') {
          let idx = 0;
          for (const actor of this.actors.values()) {
            if (actor.kind === 'enemy' && !this.npcActorIds.has(actor.id) && actor.root.visible) {
              actor.root.position.y = Math.abs(Math.sin(this.travelState.elapsed * 6.2 + idx * 1.1)) * 0.16;
              idx++;
            }
          }
        }
      }
    }

    // Camera update: Cutscene Mode vs Manual DM Free-Cam vs Auto Framing
    if (this.cutsceneMode) {
      this.controls.enabled = false;
      if (this.cameraOrbit) {
        this.cameraOrbit.elapsed = Math.min(this.cameraOrbit.duration, this.cameraOrbit.elapsed + dt);
        const u = this.cameraOrbit.elapsed / Math.max(0.1, this.cameraOrbit.duration);
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const angle = this.cameraOrbit.startAngle + (this.cameraOrbit.endAngle - this.cameraOrbit.startAngle) * ease;
        this.cameraPosTarget.set(
          this.cameraOrbit.centerX + Math.sin(angle) * this.cameraOrbit.radius,
          this.cameraOrbit.camY,
          this.cameraOrbit.centerZ + Math.cos(angle) * this.cameraOrbit.radius
        );
        this.cameraLookTarget.set(this.cameraOrbit.centerX, this.cameraOrbit.lookY, this.cameraOrbit.centerZ);
      }
      const swayX = this.cameraOrbit ? 0 : Math.sin(t * 0.35) * 0.25;
      this.camera.position.lerp(
        new THREE.Vector3(this.cameraPosTarget.x + swayX, this.cameraPosTarget.y, this.cameraPosTarget.z),
        Math.min(1, dt * this.cameraLerpSpeed)
      );
      this.currentLookAt.lerp(this.cameraLookTarget, Math.min(1, dt * (this.cameraLerpSpeed + 0.5)));
      this.camera.lookAt(this.currentLookAt);
      this.controls.target.copy(this.currentLookAt);
    } else if (this.manualCamera) {
      this.controls.enabled = true;
      if (this.focusAnim.active) {
        this.camera.position.lerp(this.focusAnim.pos, Math.min(1, dt * 4.5));
        this.controls.target.lerp(this.focusAnim.target, Math.min(1, dt * 5.0));
        if (this.camera.position.distanceTo(this.focusAnim.pos) < 0.08) {
          this.focusAnim.active = false;
        }
      }
      this.controls.update();
      this.currentLookAt.copy(this.controls.target);
    } else {
      this.controls.enabled = true;
      let desiredPos = new THREE.Vector3(this.cameraPosTarget.x + Math.sin(t * 0.22) * 0.65, this.cameraPosTarget.y, this.cameraPosTarget.z);
      let desiredLook = this.cameraLookTarget.clone();
      let lerpSpd = this.cameraLerpSpeed;

      // Dynamic Battle Camera: Zoom to Attacker on windup -> Swoop to Target on impact!
      if (this.battleCam) {
        this.battleCam.elapsed += dt;
        if (this.battleCam.elapsed >= this.battleCam.endAt) {
          this.battleCam = null;
        } else {
          const focusId =
            this.battleCam.elapsed >= this.battleCam.switchAt && this.battleCam.targetId
              ? this.battleCam.targetId
              : this.battleCam.attackerId;
          const focusActor = this.actors.get(focusId);
          if (focusActor) {
            const p = focusActor.root.position;
            const isHero = focusActor.kind === 'player';
            const sideOffset = p.x >= 0 ? (isHero ? 2.5 : -2.6) : (isHero ? -2.5 : 2.6);
            const camX = Math.max(-8.2, Math.min(8.2, p.x * 0.72 + sideOffset));
            const camY = p.y + (isHero ? 3.2 : 3.3);
            const camZ = Math.max(1.2, Math.min(10.2, p.z + (isHero ? 4.8 : 5.6)));
            desiredPos.set(camX, camY, camZ);
            desiredLook.set(p.x, p.y + (focusActor.height > 2.6 ? 2.0 : 1.55), p.z);
            lerpSpd = 4.4;
          }
        }
      }

      // Subtle decaying screen shake on Crits & Boss/Downed impacts!
      if (this.camShake > 0.004) {
        desiredPos.x += (Math.random() - 0.5) * this.camShake * 2.0;
        desiredPos.y += (Math.random() - 0.5) * this.camShake * 1.4;
        this.camShake *= Math.max(0, 1 - dt * 7.5);
      } else {
        this.camShake = 0;
      }

      this.camera.position.lerp(desiredPos, Math.min(1, dt * lerpSpd));
      this.currentLookAt.lerp(desiredLook, Math.min(1, dt * (lerpSpd + 0.8)));
      this.camera.lookAt(this.currentLookAt);
      this.controls.target.copy(this.currentLookAt);
    }

    // Update actors (animations, movement, death collapse & enemy sink-out)
    for (const actor of this.actors.values()) {
      actor.mixer?.update(dt);

      if (!actor.alive) {
        actor.deathElapsed += dt;
        const groundY = this.getFloorHeightAt(actor.root.position.x, actor.root.position.z);

        // If the rig doesn't have a built-in Death clip, dramatically keel over onto its back!
        if (!actor.hasDeathClip) {
          const fallT = Math.min(1, actor.deathElapsed / 0.45);
          const ease = 1 - Math.pow(1 - fallT, 3);
          actor.root.rotation.x = -Math.PI * 0.48 * ease;
          actor.root.position.y = groundY + 0.25 * ease;
        }

        // Slain enemies lie defeated for 2.2s, then smoothly dissolve into the earth!
        if (actor.kind === 'enemy' && !this.npcActorIds.has(actor.id) && !this.tempActorIds.has(actor.id)) {
          if (actor.deathElapsed > 2.2) {
            const sinkT = Math.min(1, (actor.deathElapsed - 2.2) / 1.1);
            actor.root.position.y = groundY + (actor.hasDeathClip ? 0 : 0.25) - sinkT * 2.2;
            if (sinkT >= 1) {
              actor.root.visible = false;
            }
          }
        }
        continue;
      }

      if (actor.isMoving) {
        const diff = new THREE.Vector3().subVectors(actor.targetPos, actor.root.position);
        diff.y = 0;
        const dist = diff.length();
        if (dist < 0.12) {
          actor.root.position.x = actor.targetPos.x;
          actor.root.position.z = actor.targetPos.z;
          actor.isMoving = false;
          actor.targetYaw = actor.kind === 'player' ? Math.PI : 0;
          this.playAnim(actor, 'Idle', true);
        } else {
          diff.normalize();
          actor.root.position.addScaledVector(diff, dt * 4.5);
          actor.targetYaw = Math.atan2(diff.x, diff.z);
        }
      }

      // Smoothly match architectural floor elevation (Boss Dais stairs, raised plaza, etc.)
      if (!this.travelState) {
        const targetFloorY = this.getFloorHeightAt(actor.root.position.x, actor.root.position.z);
        actor.root.position.y += (targetFloorY - actor.root.position.y) * Math.min(1, dt * 10);
      }

      // Smooth yaw
      let dy = actor.targetYaw - actor.root.rotation.y;
      while (dy < -Math.PI) dy += Math.PI * 2;
      while (dy > Math.PI) dy -= Math.PI * 2;
      actor.root.rotation.y += dy * Math.min(1, dt * 8);
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      if (p.progress >= 1) {
        this.fxGroup.remove(p.mesh, p.light);
        this.projectiles.splice(i, 1);
      } else {
        const pos = new THREE.Vector3().lerpVectors(p.from, p.to, p.progress);
        pos.y += Math.sin(p.progress * Math.PI) * 1.4;
        p.mesh.position.copy(pos);
        p.light.position.copy(pos);
      }
    }

    // Update death/heal burst particles
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const bp = this.burstParticles[i];
      bp.life += dt;
      if (bp.life >= bp.maxLife) {
        this.fxGroup.remove(bp.mesh);
        this.burstParticles.splice(i, 1);
      } else {
        bp.vel.y -= 7.5 * dt;
        bp.mesh.position.addScaledVector(bp.vel, dt);
        bp.mesh.rotation.x += dt * 5;
        bp.mesh.rotation.y += dt * 6;
        const s = Math.max(0.01, 1 - bp.life / bp.maxLife);
        bp.mesh.scale.setScalar(s);
      }
    }

    // Animate ocean waves, molten lava glow, and chasm mist under bridges
    for (const hz of this.animatedHazards) {
      if (hz.kind === 'water') {
        hz.mesh.position.y = hz.baseY + Math.sin(t * 1.4) * 0.16;
      } else if (hz.kind === 'lava') {
        const mat = hz.mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.95 + Math.sin(t * 2.6) * 0.35;
      } else {
        hz.mesh.position.y = hz.baseY + Math.sin(t * 0.9) * 0.12;
      }
    }

    // Flicker bonfires, dance flames, and float embers upward
    for (const fl of this.fireLights) {
      const flicker = Math.sin(t * 7 + fl.phase) * 1.1 + Math.cos(t * 13 + fl.phase) * 0.55;
      fl.light.intensity = fl.baseIntensity + flicker;

      const sY = 1.0 + Math.sin(t * 11 + fl.phase) * 0.14;
      const sXZ = 1.0 + Math.cos(t * 9 + fl.phase) * 0.08;
      fl.flameGroup.children[0]?.scale.set(sXZ, sY, sXZ);
      fl.flameGroup.children[1]?.scale.set(1 / sXZ, 1.0 + Math.cos(t * 14 + fl.phase) * 0.18, 1 / sXZ);
      if (fl.flameGroup.children[0]) fl.flameGroup.children[0].rotation.y = t * 1.6;
      if (fl.flameGroup.children[1]) fl.flameGroup.children[1].rotation.y = -t * 2.1;

      for (const em of fl.embers) {
        const cycle = (t * em.speed + em.offset) % 2.4;
        const angle = t * 2.2 + em.offset * 4;
        em.mesh.position.set(
          Math.cos(angle) * em.radius * (1 - cycle * 0.2),
          0.35 + cycle * 1.1,
          Math.sin(angle) * em.radius * (1 - cycle * 0.2)
        );
        const s = Math.max(0.01, 1 - cycle / 2.4);
        em.mesh.scale.setScalar(s);
      }
    }

    // Snowfall (falling), Embers (rising), or Fireflies (bobbing gently through the trees!)
    if (this.snowParticles && this.snowParticles.visible) {
      const attr = this.snowParticles.geometry.getAttribute('position') as THREE.BufferAttribute;
      const isEmbers = this.currentWeather === 'embers';
      const isFireflies = this.currentWeather === 'fireflies';
      for (let i = 0; i < attr.count; i++) {
        if (isFireflies) {
          let y = attr.getY(i) + Math.sin(t * 2.0 + i) * dt * 0.55;
          if (y < 0.6) y = 0.6;
          if (y > 9.0) y = 2.0 + (i % 5);
          attr.setY(i, y);
        } else {
          let y = attr.getY(i) + (isEmbers ? dt * 1.4 : -dt * 1.6);
          if (isEmbers && y > 18) y = 0.2;
          if (!isEmbers && y < 0) y = 18;
          attr.setY(i, y);
        }
      }
      attr.needsUpdate = true;
    }

    // Update glowing 3D Active-Turn Spotlight Beacon beneath the acting Hero or Enemy!
    if (
      !this.cutsceneMode &&
      !this.travelState &&
      this.latestState?.phase === 'combat' &&
      this.latestState.turnOrder.length > 0
    ) {
      const curr = this.latestState.turnOrder[this.latestState.activeTurnIndex];
      const activeActor = curr ? this.actors.get(curr.id) : undefined;
      if (activeActor && activeActor.alive && activeActor.root.visible) {
        this.turnBeaconGroup.visible = true;
        this.turnBeaconGroup.position.lerp(activeActor.root.position, Math.min(1, dt * 12));
        this.turnBeaconRing.rotation.z = t * 1.4;
        const pulse = 1.0 + Math.sin(t * 4.5) * 0.08;
        this.turnBeaconRing.scale.setScalar(pulse);
        const col = curr.kind === 'enemy' ? '#ef4444' : '#fbbf24';
        (this.turnBeaconBeam.material as THREE.MeshBasicMaterial).color.set(col);
        (this.turnBeaconRing.material as THREE.MeshBasicMaterial).color.set(col);
        this.turnBeaconLight.color.set(col);
      } else {
        this.turnBeaconGroup.visible = false;
      }
    } else {
      this.turnBeaconGroup.visible = false;
    }

    this.diceRoller.update(dt);
    this.updateOverlays();
    this.renderer.render(this.scene, this.camera);
  }
}
