import * as THREE from 'three';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Many copies of one small mesh in a single draw call, each moved or hidden on its own. */
export class Batch {
  readonly mesh: THREE.InstancedMesh;
  private used = 0;

  constructor(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number) {
    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, capacity));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
  }

  add(color?: THREE.Color): number {
    const index = this.used++;
    this.mesh.count = this.used;
    if (color) this.mesh.setColorAt(index, color);
    this.set(index, null);
    return index;
  }

  set(index: number, matrix: THREE.Matrix4 | null): void {
    this.mesh.setMatrixAt(index, matrix ?? HIDDEN);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
