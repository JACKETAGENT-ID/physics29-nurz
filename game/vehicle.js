// Bridgewright vehicle — the test truck and the boulder hazard.
// One clear job: build the truck, drive it, and drop boulders on the deck.
import { makeMember, makePoint } from './physics.js';

const TRUCK = {
  wheelRadius: 13,
  wheelBase: 74,
  bodyWidth: 92,
  bodyHeight: 26,
  driveForce: 900,
  topSpeed: 210,
};

export function makeTruck(world, startX, groundY) {
  const wheelY = groundY - TRUCK.wheelRadius;
  const rear = makePoint(startX - TRUCK.wheelBase / 2, wheelY, {
    kind: 'wheel', radius: TRUCK.wheelRadius, mass: 2.2, id: 9001,
  });
  const front = makePoint(startX + TRUCK.wheelBase / 2, wheelY, {
    kind: 'wheel', radius: TRUCK.wheelRadius, mass: 2.2, id: 9002,
  });
  const bodyRear = makePoint(startX - TRUCK.bodyWidth / 2, wheelY - TRUCK.bodyHeight, {
    kind: 'truck', radius: 10, mass: 3.5, id: 9003,
  });
  const bodyFront = makePoint(startX + TRUCK.bodyWidth / 2, wheelY - TRUCK.bodyHeight, {
    kind: 'truck', radius: 10, mass: 3.5, id: 9004,
  });
  const cab = makePoint(startX + TRUCK.bodyWidth / 2 - 14, wheelY - TRUCK.bodyHeight - 16, {
    kind: 'truck', radius: 8, mass: 1.6, id: 9005,
  });
  world.points.push(rear, front, bodyRear, bodyFront, cab);
  const links = [
    makeMember(rear, front, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
    makeMember(bodyRear, bodyFront, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
    makeMember(rear, bodyRear, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
    makeMember(front, bodyFront, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
    makeMember(rear, bodyFront, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
    makeMember(front, bodyRear, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
    makeMember(bodyFront, cab, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
    makeMember(bodyRear, cab, { stiffness: 1, material: 'steel', breakStrain: Infinity }),
  ];
  for (const link of links) world.members.push(link);
  return {
    rear,
    front,
    bodyRear,
    bodyFront,
    cab,
    links,
    speed: 0,
  };
}

// Push the truck forward: a gentle engine force on the wheels, capped at a
// top speed so it cannot rocket off a steep deck.
export function driveTruck(world, truck, dt, throttle) {
  const rearVx = truck.rear.x - truck.rear.prevX;
  const frontVx = truck.front.x - truck.front.prevX;
  const speed = ((rearVx + frontVx) / 2) / dt;
  truck.speed = speed;
  if (speed >= TRUCK.topSpeed) return;
  const push = TRUCK.driveForce * throttle * dt * dt;
  truck.rear.x += push;
  truck.front.x += push;
  // A little downforce keeps the wheels glued to the deck on bumps.
  truck.rear.y += push * 0.12;
  truck.front.y += push * 0.12;
}

export function truckCentreX(truck) {
  return (truck.rear.x + truck.front.x) / 2;
}

export function truckHasFallen(truck, terrain) {
  // Fallen when the body (not just a wheel) dips below the canyon floor
  // level, or when the whole truck ends up far below the plateau.
  const floorY = terrain.level.floorY;
  const bodyY = (truck.bodyRear.y + truck.bodyFront.y) / 2;
  if (bodyY > floorY - 10) return true;
  if (truck.rear.y > floorY + 40 && truck.front.y > floorY + 40) return true;
  return false;
}

// Drop a heavy round boulder from above the deck: a stress test the player
// can call down at any moment during a test.
export function dropBoulder(world, x, y) {
  const boulder = makePoint(x, y, {
    kind: 'boulder', radius: 17, mass: 9, id: 9100 + world.points.length,
  });
  world.points.push(boulder);
  return boulder;
}
