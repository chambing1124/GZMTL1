import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CollisionWorld } from '../core/Collision.ts';
import { registerWalls } from '../world/wallColliders.ts';

function wall(root: THREE.Group,x:number,y:number,w:number,h:number) {
  const panel = new THREE.Mesh(new THREE.BoxGeometry(w,h,.18));
  panel.position.set(x,y,0);
  root.add(panel);
  return panel;
}

test('Gallery doorway stays open beneath an upper storey and between collinear wall pieces',()=>{
  const room=new THREE.Group(), col=new CollisionWorld();
  wall(room,-2,1.5,2,3);
  wall(room,2,1.5,2,3);
  wall(room,0,3.7,6,2);
  registerWalls(col,room);
  assert.equal(col.crosses(0,-1,0,1,.3,.18),false);
  assert.equal(col.crosses(0,-1,0,1,.3,3),true);
  assert.equal(col.crosses(-2,-1,-2,1,.3,.18),true);
  assert.equal(col.crosses(2,-1,2,1,.3,-5),false);
});

test('Rotated wall preserves its diagonal and excludes hidden or animated door geometry',()=>{
  const room=new THREE.Group(), col=new CollisionWorld();
  room.position.set(10,0,8);
  wall(room,0,1.5,6,3).rotation.y=Math.PI/4;
  wall(room,4,1.5,1,3).visible=false;
  wall(room,-4,1.5,1,3).userData.movingLeaf=true;
  registerWalls(col,room);
  assert.equal(col.crosses(11,6,11,7.5,.1,.18),true);
  assert.equal(col.crosses(11,7.7,11,8.3,.1,.18),false);
  for (const x of [6,14]) assert.equal(col.crosses(x,7,x,9,.3,.18),false);
});

test('Elevated trim blocks head contact without converting a low step to a wall',()=>{
  const root=new THREE.Group(), col=new CollisionWorld();
  wall(root,0,2.35,3,.16);
  wall(root,5,.18,3,.20);
  registerWalls(col,root,{elevatedTrim:{minY:2.15,maxY:2.48}});
  assert.ok(col.crosses(0,-1,0,1,.3,.73));
  assert.equal(col.crosses(0,-1,0,1,.3,.18),false);
  assert.equal(col.crosses(5,-1,5,1,.3,.18),false);
});
