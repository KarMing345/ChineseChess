// ============================================================
// toys.js — extra objects to play with in free-hand mode.
//  • 惨叫鸡 the screaming rubber chicken: squeeze it (right click while
//    holding), throw it at Uncle Wang, or just drop it — it screams on impact.
// ============================================================
import * as THREE from 'three';
import { TABLE } from './environment.js';

export class RubberChicken {
  constructor(scene) {
    const rubber = new THREE.MeshPhysicalMaterial({ color: 0xffd21f, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const red = new THREE.MeshPhysicalMaterial({ color: 0xe0281e, roughness: 0.4, clearcoat: 0.5 });
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xff8a12, roughness: 0.4, clearcoat: 0.5 });
    const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
    const g = new THREE.Group();
    this.mesh = g;
    this.body = new THREE.Group();
    g.add(this.body);
    const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
    // long skinny plucked body (it is a very sad chicken)
    const torso = new THREE.Mesh(lathe([[0, -0.5], [0.3, -0.45], [0.42, -0.2], [0.45, 0.2], [0.35, 0.55], [0.18, 0.8], [0, 0.85]]), rubber);
    torso.rotation.x = Math.PI / 2;
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.9, 8, 20), rubber);
    neck.position.set(0, 0.45, 0.75); neck.rotation.x = -0.5;
    const head = new THREE.Group();
    head.position.set(0, 0.95, 1.0);
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 24), rubber));
    for (let i = 0; i < 4; i++) { // comb
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), red);
      c.position.set(0, 0.2 + Math.sin(i) * 0.02, -0.08 + i * 0.07);
      c.scale.set(0.6, 1.2, 1);
      head.add(c);
    }
    this.beak = new THREE.Group(); // wide-open screaming beak
    const upperB = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 24), orange);
    upperB.rotation.x = Math.PI / 2 - 0.25; upperB.position.set(0, 0.03, 0.27);
    const lowerB = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 24), orange);
    lowerB.rotation.x = Math.PI / 2 + 0.35; lowerB.position.set(0, -0.07, 0.24);
    this.beak.add(upperB, lowerB);
    head.add(this.beak);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), black);
      eye.position.set(sx * 0.12, 0.07, 0.15);
      eye.scale.set(1, 1.4, 1); // ✕_✕ shocked eyes
      head.add(eye);
      const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), red);
      wattle.position.set(sx * 0.03, -0.18, 0.18);
      wattle.scale.set(0.6, 1.3, 0.8);
      head.add(wattle);
    }
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.6, 6, 12), orange);
      leg.position.set(sx * 0.18, -0.45, -0.25); leg.rotation.x = 0.6;
      const foot = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.08, 3), orange);
      foot.position.set(sx * 0.18, -0.68, 0.0); foot.rotation.x = Math.PI / 2;
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 16), rubber);
      wing.position.set(sx * 0.42, 0.05, 0); wing.scale.set(0.25, 0.7, 1);
      this.body.add(leg, foot, wing);
    }
    this.body.add(torso, neck, head);
    this.headG = head;
    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.kind = 'chicken'; } });
    this.home = new THREE.Vector3(5.6, TABLE.topY + 0.72, 6.2);
    g.position.copy(this.home);
    g.rotation.y = -2.2;
    scene.add(g);
    this.squash = 0;
  }

  /** Squeeze → squash & stretch animation (sound is played by the game). */
  squeeze() { this.squash = 1; }

  update(dt) {
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * 3);
    const s = Math.sin(this.squash * Math.PI);
    this.body.scale.set(1 + s * 0.35, 1 - s * 0.4, 1 + s * 0.2);
    this.beak.scale.setScalar(1 + s * 0.6);
  }

  reset(physics) {
    physics.remove(this.mesh);
    this.mesh.position.copy(this.home);
    this.mesh.rotation.set(0, -2.2, 0);
    physics.add(this.mesh, { radius: 0.75, halfH: 0.55, restitution: 0.6, bouncy: 1.2 });
    this.mesh.userData.body.sleeping = true;
  }
}
