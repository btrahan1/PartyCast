import * as THREE from 'three';

export interface D20RollStyle {
  isCrit: boolean;
  isFumble: boolean;
  success: boolean;
}

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Live 3D Tumbling d20 Icosahedron attached to the TV camera's foreground!
 * Physically arcs, bounces, spins in 3D, and lands with the exact rolled
 * number (1-20) upright and facing the living-room TV.
 */
export class Dice3DRoller {
  public readonly root = new THREE.Group();
  private dieGroup = new THREE.Group();
  private dieMesh: THREE.Mesh;
  private edgeLines: THREE.LineSegments;
  private rimLight: THREE.PointLight;
  private keyLight: THREE.DirectionalLight;
  private faceMaterials: THREE.MeshStandardMaterial[] = [];
  private faceQuats: THREE.Quaternion[] = [];
  private sparksGroup = new THREE.Group();
  private sparks: Spark[] = [];

  private active = false;
  private elapsed = 0;
  private rolledValue = 20;
  private style: D20RollStyle = { isCrit: false, isFumble: false, success: true };
  private landedBurstFired = false;
  private startQuat = new THREE.Quaternion();
  private spinAxis = new THREE.Vector3(1, 0.7, 0.4).normalize();
  private fromSide = -1;

  constructor() {
    this.root.visible = false;
    // Positioned cleanly in front of the camera (near=0.5, well ahead of all stage props)
    this.root.position.set(0, -0.45, -4.1);

    // Dedicated crisp local lighting so the d20 always gleams regardless of dark crypt scenes
    this.keyLight = new THREE.DirectionalLight('#fff8eb', 2.4);
    this.keyLight.position.set(2.5, 4.0, 4.5);
    this.root.add(this.keyLight);

    this.rimLight = new THREE.PointLight('#fbbf24', 5.0, 9.0);
    this.rimLight.position.set(-1.5, 1.2, 2.2);
    this.root.add(this.rimLight);

    const { geometry, materials, faceQuats } = this.buildNumberedIcosahedron(0.62);
    this.faceMaterials = materials;
    this.faceQuats = faceQuats;

    this.dieMesh = new THREE.Mesh(geometry, materials);
    this.dieGroup.add(this.dieMesh);

    // Crisp metallic gold bevel edges on every icosahedron ridge
    const edges = new THREE.EdgesGeometry(geometry, 1);
    const edgeMat = new THREE.LineBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.88 });
    this.edgeLines = new THREE.LineSegments(edges, edgeMat);
    this.edgeLines.scale.setScalar(1.006);
    this.dieGroup.add(this.edgeLines);

    this.root.add(this.dieGroup);
    this.root.add(this.sparksGroup);
  }

  private createFaceTexture(num: number): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Rich deep faceted enamel background with subtle radial sheen
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 14, size * 0.5, size * 0.5, size * 0.52);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle engraved inner triangle border
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.14);
    ctx.lineTo(size * 0.84, size * 0.76);
    ctx.lineTo(size * 0.16, size * 0.76);
    ctx.closePath();
    ctx.stroke();

    // Bold high-contrast numeral centered in the triangle
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = num >= 10 ? '900 84px "Segoe UI", system-ui, sans-serif' : '900 94px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = num === 20 ? '#fde047' : num === 1 ? '#f87171' : '#f8fafc';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 8;
    ctx.fillText(String(num), size * 0.5, size * 0.54);

    // Classic tabletop underline beneath 6 and 9
    if (num === 6 || num === 9) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fde047';
      ctx.fillRect(size * 0.38, size * 0.71, size * 0.24, 7);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private buildNumberedIcosahedron(radius: number): {
    geometry: THREE.BufferGeometry;
    materials: THREE.MeshStandardMaterial[];
    faceQuats: THREE.Quaternion[];
  } {
    const rawGeo = new THREE.IcosahedronGeometry(radius, 0);
    const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);

    const materials: THREE.MeshStandardMaterial[] = [];
    const faceQuats: THREE.Quaternion[] = [];

    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const centroid = new THREE.Vector3();
    const up = new THREE.Vector3();
    const right = new THREE.Vector3();
    const rotMat = new THREE.Matrix4();

    geo.clearGroups();

    for (let f = 0; f < 20; f++) {
      const i0 = f * 3;
      v0.fromBufferAttribute(pos, i0);
      v1.fromBufferAttribute(pos, i0 + 1);
      v2.fromBufferAttribute(pos, i0 + 2);

      centroid.copy(v0).add(v1).add(v2).divideScalar(3);
      e1.subVectors(v1, v0);
      e2.subVectors(v2, v0);
      normal.crossVectors(e1, e2).normalize();
      if (normal.dot(centroid) < 0) normal.negate();

      // Local upright basis on this equilateral triangle:
      // 'up' points toward v0 (top apex of the triangle), 'right' = up x normal -> actually right = normal x (-up)
      up.subVectors(v0, centroid).normalize();
      right.crossVectors(up, normal).normalize();
      // Ensure right-handed orthonormal frame (right x up = normal)
      up.crossVectors(normal, right).normalize();

      // Project all 3 vertices into the 2D triangle UV space centered at (0.5, 0.46)
      const verts = [v0, v1, v2];
      const maxDist = v0.distanceTo(centroid) || 1;
      for (let k = 0; k < 3; k++) {
        const rel = new THREE.Vector3().subVectors(verts[k], centroid);
        const u = 0.5 + (rel.dot(right) / maxDist) * 0.41;
        const v = 0.46 + (rel.dot(up) / maxDist) * 0.41;
        uvs[(i0 + k) * 2] = u;
        uvs[(i0 + k) * 2 + 1] = v;
      }

      // Compute exact quaternion that aligns this face's (right, up, normal) with camera (+X, +Y, +Z)
      rotMat.makeBasis(right, up, normal);
      const faceOrientation = new THREE.Quaternion().setFromRotationMatrix(rotMat);
      // Invert so applying q to the die brings this face to face +Z upright!
      faceQuats.push(faceOrientation.invert());

      const mat = new THREE.MeshStandardMaterial({
        map: this.createFaceTexture(f + 1),
        roughness: 0.28,
        metalness: 0.35,
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0.35
      });
      materials.push(mat);
      geo.addGroup(i0, 3, f);
    }

    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();

    return { geometry: geo, materials, faceQuats };
  }

  public roll(value: number, style: D20RollStyle): void {
    const clamped = Math.max(1, Math.min(20, Math.round(value)));
    this.rolledValue = clamped;
    this.style = style;
    this.elapsed = 0;
    this.active = true;
    this.landedBurstFired = false;
    this.fromSide = Math.random() < 0.5 ? -1 : 1;

    // Tint edges & glow according to Nat 20 / Nat 1 / Hit / Miss
    const accentHex = style.isCrit
      ? '#fbbf24'
      : style.isFumble
        ? '#ef4444'
        : style.success
          ? '#38bdf8'
          : '#94a3b8';

    (this.edgeLines.material as THREE.LineBasicMaterial).color.set(accentHex);
    this.rimLight.color.set(accentHex);
    this.rimLight.intensity = style.isCrit ? 9.5 : style.isFumble ? 7.0 : 4.5;

    const emissiveColor = new THREE.Color(
      style.isCrit ? '#92400e' : style.isFumble ? '#7f1d1d' : style.success ? '#0c4a6e' : '#1e293b'
    );
    for (const mat of this.faceMaterials) {
      mat.emissive.copy(emissiveColor);
      mat.emissiveIntensity = style.isCrit ? 0.55 : style.isFumble ? 0.45 : 0.25;
    }

    // Randomize initial tumble angle & spin axis so every roll feels alive!
    this.startQuat.setFromEuler(
      new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      )
    );
    this.spinAxis
      .set(0.6 + Math.random() * 0.8, 0.5 + Math.random() * 0.8, 0.3 + Math.random() * 0.6)
      .normalize();

    this.dieGroup.scale.setScalar(1);
    this.root.visible = true;
  }

  private spawnLandingSparks(): void {
    const color = this.style.isCrit ? '#fde047' : this.style.isFumble ? '#ef4444' : '#38bdf8';
    const count = this.style.isCrit ? 26 : 12;
    const geo = new THREE.OctahedronGeometry(this.style.isCrit ? 0.065 : 0.045, 0);
    const mat = new THREE.MeshBasicMaterial({ color });

    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(this.dieGroup.position);
      const a = Math.random() * Math.PI * 2;
      const spd = (this.style.isCrit ? 2.4 : 1.5) + Math.random() * 2.2;
      const vel = new THREE.Vector3(
        Math.cos(a) * spd,
        (Math.random() * 0.8 + 0.3) * spd,
        (Math.random() - 0.5) * 1.6
      );
      this.sparksGroup.add(m);
      this.sparks.push({ mesh: m, vel, life: 0, maxLife: 0.65 + Math.random() * 0.35 });
    }
  }

  public update(dt: number): void {
    // Update landing sparks even as die fades out
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparksGroup.remove(sp.mesh);
        this.sparks.splice(i, 1);
      } else {
        sp.vel.y -= 5.2 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.rotation.x += dt * 7;
        sp.mesh.rotation.y += dt * 6;
        sp.mesh.scale.setScalar(Math.max(0.01, 1 - sp.life / sp.maxLife));
      }
    }

    if (!this.active) return;

    this.elapsed += dt;
    const tumbleDur = 0.92;
    const holdDur = 2.45;
    const fadeDur = 2.85;

    const targetQuat = this.faceQuats[this.rolledValue - 1];

    if (this.elapsed < tumbleDur) {
      const u = this.elapsed / tumbleDur;
      const easeOut = 1 - Math.pow(1 - u, 3);

      // Arc in from left/right with two juicy physical bounces!
      const x = this.fromSide * (1 - easeOut) * 2.85;
      const bounce = Math.abs(Math.sin(u * Math.PI * 2.5)) * Math.pow(1 - u, 1.35) * 1.45;
      const y = -0.58 + bounce;
      const z = (1 - easeOut) * -1.4;
      this.dieGroup.position.set(x, y, z);

      // Fast 3D tumble that smoothly resolves right onto the exact target face!
      const spinAngle = (1 - easeOut) * Math.PI * 6.5;
      const spinQ = new THREE.Quaternion().setFromAxisAngle(this.spinAxis, spinAngle);
      const blended = this.startQuat.clone().slerp(targetQuat, Math.min(1, Math.pow(u, 1.45)));
      this.dieGroup.quaternion.copy(spinQ).multiply(blended);
      this.dieGroup.scale.setScalar(0.82 + easeOut * 0.24);
    } else if (this.elapsed < holdDur) {
      if (!this.landedBurstFired) {
        this.landedBurstFired = true;
        if (this.style.isCrit || this.style.isFumble || this.style.success) {
          this.spawnLandingSparks();
        }
      }
      const holdT = this.elapsed - tumbleDur;
      // Subtle heroic hover & gentle tilt so the light gleams across the face!
      const wobble = this.style.isFumble ? Math.sin(holdT * 24) * Math.exp(-holdT * 4) * 0.14 : 0;
      const pulse = this.style.isCrit ? 1.12 + Math.sin(holdT * 7) * 0.05 : 1.06;
      this.dieGroup.position.set(wobble, -0.58 + Math.sin(holdT * 3.2) * 0.035, 0);
      const gleamTilt = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(Math.sin(holdT * 2.1) * 0.06, Math.cos(holdT * 1.8) * 0.09, 0)
      );
      this.dieGroup.quaternion.copy(gleamTilt).multiply(targetQuat);
      this.dieGroup.scale.setScalar(pulse);
    } else if (this.elapsed < fadeDur) {
      const f = (this.elapsed - holdDur) / (fadeDur - holdDur);
      const s = Math.max(0.01, (1 - f) * 1.06);
      this.dieGroup.scale.setScalar(s);
      this.dieGroup.position.y = -0.58 - f * 0.45;
    } else {
      this.active = false;
      this.root.visible = false;
    }
  }
}
