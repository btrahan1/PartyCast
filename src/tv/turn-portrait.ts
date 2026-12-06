import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

interface LoadedGlb {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface PortraitSubject {
  key: string;
  modelUrl: string;
  weaponUrl?: string;
  shieldUrl?: string;
  accentColor: string;
}

/**
 * Compact live front-facing 3D animated portrait for the TV Active-Turn Spotlight Card!
 * Lets the whole living room see the front of the acting Hero (with weapon/shield)
 * or Boss/Enemy right inside the top-left card.
 */
export class TurnPortraitStage {
  private container: HTMLElement;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private loader = new GLTFLoader();
  private glbCache = new Map<string, Promise<LoadedGlb>>();

  private accentLight: THREE.PointLight;
  private subjectGroup = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private clock = new THREE.Clock();

  private active = false;
  private rafId: number | null = null;
  private loadToken = 0;
  private currentKey = '';

  constructor(container: HTMLElement) {
    this.container = container;
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    const w = Math.max(84, container.clientWidth || 92);
    const h = Math.max(84, container.clientHeight || 92);

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);
    // Front-facing heroic upper/full-body framing with generous headroom!
    this.camera.position.set(0, 1.32, 3.85);
    this.camera.lookAt(0, 1.02, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Bright studio portrait lighting so the front of every hero pops cleanly!
    this.scene.add(new THREE.HemisphereLight('#f0f9ff', '#1e293b', 1.65));
    const key = new THREE.DirectionalLight('#fff7ed', 2.2);
    key.position.set(2.5, 5.5, 5.5);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#60a5fa', 1.15);
    rim.position.set(-3.5, 3.5, -3.5);
    this.scene.add(rim);

    this.accentLight = new THREE.PointLight('#fbbf24', 3.5, 7);
    this.accentLight.position.set(0, 1.1, 2.2);
    this.scene.add(this.accentLight);

    this.scene.add(this.subjectGroup);
  }

  public setActive(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    if (on) {
      const w = Math.max(84, this.container.clientWidth || 92);
      const h = Math.max(84, this.container.clientHeight || 92);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.clock.getDelta();
      this.animate();
    } else if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private async loadGlb(url: string): Promise<LoadedGlb> {
    let cached = this.glbCache.get(url);
    if (!cached) {
      cached = (async () => {
        await MeshoptDecoder.ready;
        return new Promise<LoadedGlb>((resolve, reject) => {
          this.loader.load(
            url,
            (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
            undefined,
            reject
          );
        });
      })();
      this.glbCache.set(url, cached);
    }
    return cached;
  }

  public async showSubject(sub: PortraitSubject): Promise<void> {
    // Update the accent light even when re-showing the same subject (e.g. DM reaction tier colors)
    this.accentLight.color.set(sub.accentColor);
    if (this.currentKey === sub.key) return;
    this.currentKey = sub.key;
    const token = ++this.loadToken;

    try {
      const { scene: source, animations } = await this.loadGlb(sub.modelUrl);
      if (token !== this.loadToken) return;

      while (this.subjectGroup.children.length) {
        this.subjectGroup.remove(this.subjectGroup.children[0]);
      }
      this.mixer = null;

      const model = skeletonClone(source) as THREE.Group;
      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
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

      // Play Idle BEFORE measuring bounds so SkinnedMesh vertices reflect the true standing pose
      if (animations.length) {
        this.mixer = new THREE.AnimationMixer(model);
        const idle =
          animations.find((a) => /^idle$|^idle_a$|idle|stand|breath/i.test(a.name)) ?? animations[0];
        if (idle) {
          const act = this.mixer.clipAction(idle);
          act.setLoop(THREE.LoopRepeat, Infinity);
          act.play();
          this.mixer.update(0.05);
        }
      }

      model.updateMatrixWorld(true);
      const box = new THREE.Box3();
      const tempV = new THREE.Vector3();
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          const pos = mesh.geometry?.getAttribute('position');
          if (pos) {
            const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
            for (let i = 0; i < pos.count; i++) {
              if (skinned) {
                skinned.getVertexPosition(i, tempV);
              } else {
                tempV.fromBufferAttribute(pos as THREE.BufferAttribute, i);
              }
              tempV.applyMatrix4(mesh.matrixWorld);
              box.expandByPoint(tempV);
            }
          }
        }
      });

      const rawH = box.max.y - box.min.y;
      const targetH = 1.92;
      const scale = rawH > 0.01 ? targetH / rawH : 1;
      model.scale.setScalar(scale);

      const centerX = (box.min.x + box.max.x) * 0.5;
      const centerZ = (box.min.z + box.max.z) * 0.5;
      model.position.set(-centerX * scale, -box.min.y * scale, -centerZ * scale);

      this.subjectGroup.add(model);

      if (sub.weaponUrl) await this.attachEquip(model, 'weapon', sub.weaponUrl);
      if (sub.shieldUrl) await this.attachEquip(model, 'shield', sub.shieldUrl);
    } catch (err) {
      console.warn('TurnPortraitStage load failed:', sub.modelUrl, err);
    }
  }

  private async attachEquip(model: THREE.Group, slot: 'weapon' | 'shield', url: string): Promise<void> {
    try {
      const { scene: source } = await this.loadGlb(url);
      const clone = skeletonClone(source) as THREE.Group;
      const boneName = slot === 'weapon' ? 'handslot.r' : 'handslot.l';
      const bone = model.getObjectByName(boneName) ?? model.getObjectByName(boneName.replace(/\./g, ''));
      if (bone) bone.add(clone);
    } catch {
      // Optional equipment skip
    }
  }

  private animate(): void {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(() => this.animate());

    const dt = Math.min(this.clock.getDelta(), 0.08);
    const t = this.clock.elapsedTime;
    this.mixer?.update(dt);

    // Gentle living front-facing sway (±15 deg) so you always see the Hero's front face & weapon!
    this.subjectGroup.rotation.y = Math.sin(t * 1.15) * 0.26;
    this.renderer.render(this.scene, this.camera);
  }
}
