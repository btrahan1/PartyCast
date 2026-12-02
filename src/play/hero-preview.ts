import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HeroClassSpec } from '../shared/types';

interface LoadedGlb {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export class HeroPreviewStage {
  private container: HTMLElement;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private loader = new GLTFLoader();
  private glbCache = new Map<string, Promise<LoadedGlb>>();

  private pedestalRing: THREE.Mesh;
  private accentLight: THREE.PointLight;
  private heroGroup = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private clock = new THREE.Clock();

  private active = true;
  private rafId: number | null = null;
  private loadToken = 0;
  private currentClassId = '';
  private dragging = false;
  private lastPointerX = 0;
  private userYawOffset = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    const w = Math.max(240, container.clientWidth || 320);
    const h = Math.max(180, container.clientHeight || 205);

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 40);
    this.camera.position.set(0, 1.35, 4.75);
    this.camera.lookAt(0, 0.92, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    container.appendChild(this.renderer.domElement);

    // Warm studio lighting
    this.scene.add(new THREE.HemisphereLight('#e0f2fe', '#1e293b', 1.45));
    const key = new THREE.DirectionalLight('#fff7ed', 2.0);
    key.position.set(3, 6, 5);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#38bdf8', 1.1);
    rim.position.set(-4, 4, -4);
    this.scene.add(rim);

    this.accentLight = new THREE.PointLight('#fbbf24', 3.5, 8);
    this.accentLight.position.set(0, 0.6, 1.8);
    this.scene.add(this.accentLight);

    // Glowing hero pedestal
    const baseGeo = new THREE.CylinderGeometry(1.05, 1.2, 0.18, 32);
    const baseMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55, metalness: 0.35 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.09;
    this.scene.add(base);

    const ringGeo = new THREE.RingGeometry(0.92, 1.08, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#fbbf24', side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    this.pedestalRing = new THREE.Mesh(ringGeo, ringMat);
    this.pedestalRing.position.y = 0.015;
    this.scene.add(this.pedestalRing);

    this.scene.add(this.heroGroup);

    // Pointer / Touch drag to spin 360°
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'pan-y';
    dom.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastPointerX = e.clientX;
      dom.setPointerCapture?.(e.pointerId);
    });
    dom.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.userYawOffset += dx * 0.014;
    });
    const endDrag = () => {
      this.dragging = false;
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    window.addEventListener('resize', () => this.onResize());
    this.animate();
  }

  private onResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 10 || h < 10) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public setActive(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    if (on) {
      this.clock.getDelta();
      this.onResize();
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

  public async showClass(spec: HeroClassSpec): Promise<void> {
    if (this.currentClassId === spec.id) return;
    this.currentClassId = spec.id;
    const token = ++this.loadToken;

    (this.pedestalRing.material as THREE.MeshBasicMaterial).color.set(spec.accentColor);
    this.accentLight.color.set(spec.accentColor);

    try {
      const { scene: source, animations } = await this.loadGlb(spec.modelUrl);
      if (token !== this.loadToken) return;

      // Clear previous model
      while (this.heroGroup.children.length) {
        this.heroGroup.remove(this.heroGroup.children[0]);
      }
      this.mixer = null;
      this.userYawOffset = 0;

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

      this.heroGroup.add(model);

      // Attach weapon & shield if defined
      if (spec.weaponUrl) await this.attachEquip(model, 'weapon', spec.weaponUrl);
      if (spec.shieldUrl) await this.attachEquip(model, 'shield', spec.shieldUrl);
      if (token !== this.loadToken) return;

      // Start Idle pose FIRST so SkinnedMesh bones are in their true standing pose before grounding!
      let idleClip: THREE.AnimationClip | undefined;
      let cheerClip: THREE.AnimationClip | undefined;
      if (animations.length) {
        this.mixer = new THREE.AnimationMixer(model);
        idleClip = animations.find((a) => /idle/i.test(a.name)) ?? animations[0];
        cheerClip = animations.find((a) => /cheer|victory|wave|jump/i.test(a.name));
        if (idleClip) {
          const idleAct = this.mixer.clipAction(idleClip);
          idleAct.setLoop(THREE.LoopRepeat, Infinity);
          idleAct.play();
          this.mixer.update(0.05);
        }
      }

      // Compute exact post-skinning world bounding box so boots sit flush on y = 0!
      model.updateMatrixWorld(true);
      const box = new THREE.Box3();
      const tempV = new THREE.Vector3();
      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) {
          const pos = mesh.geometry.attributes.position;
          if (!pos) return;
          const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
          const step = Math.max(1, Math.floor(pos.count / 140));
          for (let i = 0; i < pos.count; i += step) {
            if (isSkinned && typeof (mesh as THREE.SkinnedMesh).getVertexPosition === 'function') {
              (mesh as THREE.SkinnedMesh).getVertexPosition(i, tempV);
            } else {
              tempV.fromBufferAttribute(pos, i);
            }
            tempV.applyMatrix4(mesh.matrixWorld);
            box.expandByPoint(tempV);
          }
        }
      });

      const rawH = box.max.y - box.min.y;
      const scale = rawH > 0.05 ? 1.85 / rawH : 1;
      model.scale.setScalar(scale);
      model.position.y = -box.min.y * scale;
      // Center horizontally too in case a model's pivot is slightly off-center
      const centerX = (box.min.x + box.max.x) * 0.5;
      const centerZ = (box.min.z + box.max.z) * 0.5;
      model.position.x = -centerX * scale;
      model.position.z = -centerZ * scale;

      // Play a quick welcome cheer flourish after grounding!
      if (this.mixer && cheerClip && idleClip && cheerClip !== idleClip) {
        const cheerAct = this.mixer.clipAction(cheerClip);
        const idleAct = this.mixer.clipAction(idleClip);
        cheerAct.setLoop(THREE.LoopOnce, 1);
        cheerAct.clampWhenFinished = true;
        idleAct.fadeOut(0.12);
        cheerAct.reset().fadeIn(0.12).play();
        setTimeout(() => {
          if (token !== this.loadToken || !this.mixer) return;
          cheerAct.fadeOut(0.25);
          idleAct.reset().fadeIn(0.25).play();
        }, 950);
      }
    } catch (err) {
      console.warn('[HeroPreview] Failed loading model:', spec.modelUrl, err);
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
    this.mixer?.update(dt);

    if (!this.dragging) {
      this.userYawOffset += dt * 0.55;
    }
    this.heroGroup.rotation.y = this.userYawOffset;
    this.renderer.render(this.scene, this.camera);
  }
}
