import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { streetLife, furniture } from "./street.ts";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { groundLevel } from "./neighborhood.ts";
import { size } from "./places.ts";

export interface World {
  weather: "clear" | "fog" | "rain" | "snow";
  phase: "day" | "night" | "dawn" | "sunset";
  decor: string[];
}
function Shower({ snow, reduced }: { snow: boolean; reduced: boolean }) {
  const drops = useMemo(() => {
    const data = new Float32Array(1900 * 3);
    for (let i = 0; i < data.length; i += 3) {
      let x, z;
      do {
        x = Math.random() * 56 - 28;
        z = Math.random() * 48 - 24;
      } while (Math.abs(x) < 14 && Math.abs(z) < 10);
      data.set([x, Math.random() * 11, z], i);
    }
    return new THREE.BufferAttribute(data, 3);
  }, []);
  useFrame((_, delta) => {
    if (reduced) return;
    for (let i = 1; i < drops.array.length; i += 3)
      drops.array[i] = (drops.array[i] + 11 - Math.min(delta, 0.1) * (snow ? 1 : 9)) % 11;
    drops.needsUpdate = true;
  });
  return (
    <points raycast={() => null} frustumCulled={false}>
      <bufferGeometry>
        <primitive object={drops} attach="attributes-position" />
      </bufferGeometry>
      <pointsMaterial
        color={snow ? "#fffffb" : "#bde5ff"}
        transparent
        size={snow ? 2.8 : 1.5}
        opacity={snow ? 0.83 : 0.61}
        depthWrite={false}
      />
    </points>
  );
}

function StreetLife({ gltf, night, reduced }: { gltf: GLTF; night: boolean; reduced: boolean }) {
  const life = useMemo(() => streetLife(gltf), [gltf]);
  const time = useRef(0);
  useEffect(() => () => life.dispose(), [life]);
  useFrame(({ camera }, delta) => {
    if (!reduced) time.current += Math.min(delta, 0.1);
    life.update(time.current, night, camera);
  });
  return <primitive object={life.group} dispose={null} />;
}

function Gardens({ decor, night }: { decor: string[]; night: boolean }) {
  const pieces = useMemo(
    () => ({ bench: furniture("bench"), table: furniture("table"), planter: furniture("planter") }),
    [],
  );
  useEffect(() => () => Object.values(pieces).forEach((g) => g.dispose()), [pieces]);
  const items: [string, number, number, number][] = [];
  for (const side of [-1, 1]) {
    // Kaldırımın iç kenarındaki oturma cepleri yaya şeridinin dışında kalır.
    for (const x of [-9, 9]) {
      items.push(
        [side * x > 0 ? "table" : "bench", x, side * 10.18, side > 0 ? 0 : Math.PI],
        ["planter", x + Math.sign(x) * 1.68, side * 10.18, 0],
      );
    }
  }
  decor.forEach((kind, i) => {
    if (kind && Object.hasOwn(pieces, kind))
      items.push(
        i < 2
          ? [kind, i ? 15.6 : -15.6, 1.7, i ? -Math.PI / 2 : Math.PI / 2]
          : [kind, 0, i === 2 ? -10.18 : 10.18, i === 2 ? Math.PI : 0],
      );
  });
  return (
    <>
      {items.map(([kind, x, z, angle], i) => (
        <group key={i} position={[x, 0, z]} rotation={[0, angle, 0]}>
          <mesh geometry={pieces[kind as keyof typeof pieces]} raycast={() => null}>
            <meshStandardMaterial vertexColors roughness={0.72} color={night ? "#a6a2a0" : "#ffffff"} />
          </mesh>
          <mesh
            position={[0.04, 0.009, 0.035]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[1, 0.33, 1]}
            raycast={() => null}
          >
            <circleGeometry args={[0.92, 20]} />
            <meshBasicMaterial color="#251e17" transparent opacity={0.25} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

export function Outdoors({ world, reduced, gltf }: { world: World; reduced: boolean; gltf: GLTF }) {
  return (
    <group position={[size[0] / 2, groundLevel, size[1] / 2]}>
      <StreetLife gltf={gltf} reduced={reduced} night={world.phase === "night"} />
      {(world.weather === "rain" || world.weather === "snow") && (
        <Shower reduced={reduced} snow={world.weather === "snow"} />
      )}
      <Gardens decor={world.decor} night={world.phase === "night"} />
    </group>
  );
}
