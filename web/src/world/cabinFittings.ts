import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function roundedRectangle(path: THREE.Path, width: number, height: number, radius: number) {
  const x = width / 2, y = height / 2;
  path.moveTo(-x + radius, -y);
  path.lineTo(x - radius, -y);
  path.quadraticCurveTo(x, -y, x, -y + radius);
  path.lineTo(x, y - radius);
  path.quadraticCurveTo(x, y, x - radius, y);
  path.lineTo(-x + radius, y);
  path.quadraticCurveTo(-x, y, -x, y - radius);
  path.lineTo(-x, -y + radius);
  path.quadraticCurveTo(-x, -y, -x + radius, -y);
}

function frame(width: number, height: number, radius: number, gasket: number) {
  const outer = new THREE.Shape(), inner = new THREE.Path();
  roundedRectangle(outer, width, height, radius);
  roundedRectangle(inner, width - gasket * 2, height - gasket * 2, radius - gasket);
  outer.holes.push(inner);
  return new THREE.ExtrudeGeometry(outer, {
    depth: gasket / 2, curveSegments: 2, bevelEnabled: false,
  });
}

/** Fixed fittings in the player's frame, outside the aisle and the 1.4 m door openings.
 * Geometry is batched into the moving train together with the underlying GLB. */
export function addCabinFittings(root: THREE.Group, cars: readonly number[]) {
  const rubber = new THREE.MeshStandardMaterial({ name: 'M_Train_WindowGasket', color: 0x242623, roughness: 0.79 });
  const powder = new THREE.MeshStandardMaterial({ name: 'M_TrainInt_Vent', color: 0x4a4944, metalness: 0.22, roughness: 0.64 });
  const seat = new THREE.MeshStandardMaterial({ name: 'M_TrainInt_Seat', color: 0xc9c8c0, metalness: 0.19, roughness: 0.43 });
  // Continuous pressed shell. Six shallow scallops blend into the lumbar radius.
  const profile = [[.996,.406],[.973,.419],[.962,.451],[.968,.475],[.99,.491],
    [1.05,.497],[1.17,.489],[1.23,.49],[1.267,.501],[1.296,.524],
    [1.312,.56],[1.319,.61],[1.327,.738],[1.35,.867],[1.36,.9],
    [1.377,.92],[1.402,.923],[1.428,.91]];
  const shell = new THREE.PlaneGeometry(1,1,48,profile.length-1);
  for(let i=0;i<=48;i++) for(let j=0;j<profile.length;j++){
    const [z,y]=profile[j];
    const fold = Math.sin(i*Math.PI/8)**2;
    const ridge = (1-fold)**3;
    const lumbar = Math.exp(-((j-10)**2)/6);
    shell.attributes.position.setXYZ(j*49+i, (i/48-.5)*2.9,
      y + (j>=3 && j<=9 ? .009*ridge-.015*fold : 0),
      z + (j>=10 && j<=14 ? .013*fold-.009*ridge : 0) - .012*lumbar);
  }
  shell.computeVertexNormals();
  const label = new RoundedBoxGeometry(.425,.154,.019,1,.006);
  const caption = new THREE.BoxGeometry(.072,.009,.004);
  const sill = new RoundedBoxGeometry(2.61,.032,.054,1,.012);
  const seal = frame(2.575,.852,.079,.011);
  const clamp = new THREE.CylinderGeometry(.027,.027,.039,12);
  const callLabel = new THREE.BoxGeometry(.111,.079,.009);
  const iconBar = new THREE.BoxGeometry(.044,.013,.006);
  const speakerSlot = new THREE.BoxGeometry(.059,.004,.006);
  const badge = new THREE.MeshStandardMaterial({name:'M_TrainInt_Safety',color:0xad201a,roughness:.51});
  const warning = new THREE.TorusGeometry(.044,.006,5,20);
  const slash = new THREE.BoxGeometry(.098,.011,.006).rotateZ(-.77);
  const intercom = new RoundedBoxGeometry(.115,.224,.03,1,.012);
  const strap = new THREE.MeshStandardMaterial({ name: 'M_TrainInt_Strap', color: 0xc69e41, roughness: 0.52 });
  const windowGasket = frame(2.65, 0.93, 0.108, 0.035);
  const vents = new THREE.BoxGeometry(21.3, 0.009, 0.011);
  const chrome = new THREE.MeshStandardMaterial({ name: 'M_TrainInt_ChromeRail', color: 0xb2b5b6, metalness: 0.8, roughness: 0.25 });
  const rail = new THREE.CylinderGeometry(0.022, 0.022, 20.35, 14).rotateZ(Math.PI / 2);
  // Return each handrail over the seat partition with a continuous bend.
  const returnTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.88, 0.97), new THREE.Vector3(0, 1.64, 0.97),
    new THREE.Vector3(0, 1.78, 0.955), new THREE.Vector3(0, 1.868, 0.885),
    new THREE.Vector3(0, 1.889, 0.78),
  ]), 14, 0.021, 10, false);
  const endCap = new RoundedBoxGeometry(0.064, 0.054, 0.562, 2, 0.03);
  const endBand = new RoundedBoxGeometry(0.064, 1.05, 0.05, 2, 0.025);
  const collar = new THREE.CylinderGeometry(0.036, 0.042, 0.03, 12);
  const lightTrim = new THREE.BoxGeometry(21.3, 0.017, 0.026);
  const panelJoint = new THREE.BoxGeometry(0.013, 0.009, 0.62);
  const mount = new THREE.CylinderGeometry(0.015, 0.015, 0.19, 10);
  const escutcheon = new THREE.CylinderGeometry(0.046, 0.044, 0.013, 10);
  const trim = new THREE.MeshStandardMaterial({ name: 'M_TrainInt_SeatEdge', color: 0x676b68, roughness: 0.41, metalness: 0.48 });
  const benchShadowLine = new THREE.BoxGeometry(2.91, 0.045, 0.02);
  const handle = frame(0.120, 0.101, 0.027, 0.015);
  const socket = new THREE.CylinderGeometry(0.029, 0.029, 0.046, 10).rotateZ(Math.PI / 2);
  const channel = new THREE.BoxGeometry(21.3, 0.022, 0.026);
  const cove = new RoundedBoxGeometry(21.3, 0.092, 0.14, 1, 0.037);
  const lining = new THREE.MeshStandardMaterial({ name: 'M_TrainInt_Cove', color: 0x989891, roughness: 0.49 });
  const join = new THREE.BoxGeometry(0.009, 0.014, 0.36);
  const speaker = new THREE.CylinderGeometry(0.063, 0.063, 0.012, 12);
  const divider = new RoundedBoxGeometry(0.053, 1.065, 0.543, 1, 0.023);
  const dividerFinish = new THREE.MeshStandardMaterial({ name: 'M_TrainInt_Divider', color: 0xbebdb7, roughness: 0.39 });
  const poleFoot = new THREE.CylinderGeometry(0.026, 0.046, 0.119, 12);
  const grille = new THREE.BoxGeometry(2.86, 0.012, 0.016);
  const stem = new THREE.BoxGeometry(0.023, 0.194, 0.019);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, yaw = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    root.add(mesh);
  };
  for (const car of cars) for (const side of [-1, 1]) {
    const pitch = side * Math.atan2(0.32, 0.63);
    const coveJoint = new THREE.BoxGeometry(0.007, 0.013, 0.69).rotateX(pitch);
    const grilleDisk = speaker.clone().rotateX(pitch);
    const bezel = new RoundedBoxGeometry(0.49, 0.036, 0.27, 1, 0.016).rotateX(pitch);
    const display = new THREE.BoxGeometry(0.423, 0.012, 0.218).rotateX(pitch);
    add(rail, chrome, car, 1.889, side * 0.78);
    add(channel, powder, car, 1.747, side * 1.39);
    add(cove, lining, car, 1.802, side * 1.389);
    for (let j = -4; j <= 4; j++) {
      add(join, powder, car + j * 2.3, 2.071, side * 0.181);
      add(coveJoint, powder, car + j * 2.3, 1.952, side * 1.065);
      if (j % 2) add(grilleDisk, powder, car + j * 2.3 + 0.28, 1.964, side * 1.04);
      else {
        add(bezel, lining, car + j * 2.3 + 0.43, 1.945, side * 1.062);
        add(display, rubber, car + j * 2.3 + 0.43, 1.924, side * 1.051);
      }
    }
    add(lightTrim, trim, car, 2.095, side * 0.91);
    for (let i = -4; i <= 4; i++) add(panelJoint, trim, car + i * 2.3, 2.101, side * 1.23);
    for (const x of [-8.1, -4.0, 0, 4.0, 8.1]) {
      add(mount, chrome, car + x, 1.98, side * 0.78);
      add(escutcheon, chrome, car + x, 2.073, side * 0.78);
    }
    for (let slot = 0; slot < 4; slot++) {
      const x = car - 6.9 + slot * 4.6;
      for (const end of [-1, 1]) {
        const edge = x + end * 1.477;
        add(returnTube, chrome, edge, 0, 0, side > 0 ? 0 : Math.PI);
        add(divider, dividerFinish, edge, 0.534, side * 1.155);
        add(endCap, chrome, edge, 1.049, side * 1.155);
        add(endBand, chrome, edge, 0.535, side * 0.887);
        add(collar, chrome, edge, 1.089, side * 0.97);
      }
      if (side > 0) add(poleFoot, chrome, x, 0.059, 0);
      for (let j = 0; j < 6; j++) add(grille, powder, x, 0.115 + j * 0.034, side * 1.033);
      add(windowGasket, rubber, x, 1.26, side * 1.431, side > 0 ? Math.PI : 0);
      add(shell, seat, x, 0, 0, side>0 ? 0 : Math.PI);
      // The moulded ridges already separate places. Overlaid 2 mm tubes flicker against the shell.
      add(label,dividerFinish,x,1.795,side*1.31);
      add(sill,lining,x,.811,side*1.399);
      add(seal,trim,x,1.26,side*1.407,side>0?Math.PI:0);
      for(const end of [-1,1]) add(clamp,trim,x+end*1.477,1.705,side*.967);
      const callX = x + side*1.407;
      add(callLabel,seat,callX,1.266,side*1.399);
      for(let k=0;k<3;k++) add(speakerSlot,powder,callX,1.285-.016*k,side*1.392);
      for(let k=0;k<4;k++) add(speakerSlot,trim,callX,1.482-.012*k,side*1.383);
      add(intercom,badge,callX,1.425,side*1.406);
      add(new THREE.BoxGeometry(.078,.069,.005),powder,callX,1.463,side*1.388);
      add(new THREE.CylinderGeometry(.019,.02,.009,12).rotateX(Math.PI/2),chrome,callX,1.378,side*1.386);
      for(const dx of [-.122,0,.122]){
        const cx=x+dx;
        add(caption,badge,cx,1.735,side*1.295);
        add(warning,badge,cx,1.799,side*1.295);
        add(iconBar,powder,cx,1.799,side*1.294);
        if(dx!==0) add(iconBar,powder,cx+.009,1.817,side*1.294);
        add(slash,badge,cx,1.799,side*1.288);
      }
      add(benchShadowLine, trim, x, 0.398, side * 0.994);
      for (let i = 0; i < 4; i++) {
        const along = x + (i - 1.5) * 0.62;
        add(socket, chrome, along, 1.889, side * 0.78);
        add(stem, strap, along, 1.78, side * 0.78, Math.PI / 2);
        add(handle, strap, along, 1.65, side * 0.78, Math.PI / 2 + i * 0.09);
      }
    }
    for (let rib = 0; rib < 4; rib++) add(vents, powder, car, 2.102, side * (0.33 + rib * 0.023));
  }
}
