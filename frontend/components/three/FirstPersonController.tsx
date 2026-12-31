"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { canCustomerStandAt } from "@/lib/three/navGrid";
import { useShopkeeperStore } from "@/lib/store/useShopkeeperStore";

const MOVE_SPEED = 2.6;
const EYE_HEIGHT = 1.65;
const MOUSE_SENSITIVITY = 0.0024;
const MAX_PITCH = THREE.MathUtils.degToRad(65);

export function FirstPersonController({
  spawnPoint,
}: {
  spawnPoint: [number, number, number];
}) {
  const { camera, gl } = useThree();
  const navGrid = useShopkeeperStore((s) => s.navGrid);

  const keysRef = useRef<Set<string>>(new Set());
  const yawRef = useRef(0);
  const pitchRef = useRef(-0.04);
  const isDraggingRef = useRef(false);
  const lastMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const initializedRef = useRef(false);

  // Place customer at entrance facing into the store
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    camera.position.set(spawnPoint[0], EYE_HEIGHT, spawnPoint[2]);
    yawRef.current = 0;
    pitchRef.current = -0.04;
    const euler = new THREE.Euler(pitchRef.current, yawRef.current, 0, "YXZ");
    camera.quaternion.setFromEuler(euler);
  }, [camera, spawnPoint]);

  useEffect(() => {
    const dom = gl.domElement;

    function isTypingTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      );
    }

    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;
      const code = e.code;
      if (
        code === "KeyW" ||
        code === "KeyA" ||
        code === "KeyS" ||
        code === "KeyD" ||
        code === "ArrowUp" ||
        code === "ArrowDown" ||
        code === "ArrowLeft" ||
        code === "ArrowRight"
      ) {
        if (code.startsWith("Arrow")) e.preventDefault();
        keysRef.current.add(code);
      }
    }

    function onKeyUp(e: KeyboardEvent) {
      keysRef.current.delete(e.code);
    }

    function onBlur() {
      keysRef.current.clear();
      isDraggingRef.current = false;
    }

    function onMouseDown(e: MouseEvent) {
      isDraggingRef.current = true;
      lastMouseRef.current = { x: e.clientX, y: e.clientY };
    }

    function onMouseUp() {
      isDraggingRef.current = false;
    }

    function onMouseMove(e: MouseEvent) {
      let dx = 0;
      let dy = 0;

      if (document.pointerLockElement === dom) {
        dx = e.movementX;
        dy = e.movementY;
      } else if (isDraggingRef.current) {
        dx = e.clientX - lastMouseRef.current.x;
        dy = e.clientY - lastMouseRef.current.y;
        lastMouseRef.current = { x: e.clientX, y: e.clientY };
      } else {
        return;
      }

      yawRef.current -= dx * MOUSE_SENSITIVITY;
      pitchRef.current = Math.max(
        -MAX_PITCH,
        Math.min(MAX_PITCH, pitchRef.current - dy * MOUSE_SENSITIVITY)
      );
    }

    function onDoubleClick() {
      if (document.pointerLockElement !== dom && dom.requestPointerLock) {
        dom.requestPointerLock();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    dom.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    dom.addEventListener("dblclick", onDoubleClick);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      dom.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      dom.removeEventListener("dblclick", onDoubleClick);
    };
  }, [gl]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);

    // Apply look orientation
    const euler = new THREE.Euler(pitchRef.current, yawRef.current, 0, "YXZ");
    camera.quaternion.setFromEuler(euler);

    const keys = keysRef.current;
    let forward = 0;
    let strafe = 0;

    if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) strafe += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) strafe -= 1;

    if (forward === 0 && strafe === 0) return;

    const len = Math.hypot(forward, strafe);
    forward /= len;
    strafe /= len;

    // Horizontal forward & right vectors from yaw
    const sinY = Math.sin(yawRef.current);
    const cosY = Math.cos(yawRef.current);
    const moveX = (-sinY * forward + cosY * strafe) * MOVE_SPEED * delta;
    const moveZ = (-cosY * forward - sinY * strafe) * MOVE_SPEED * delta;

    const curX = camera.position.x;
    const curZ = camera.position.z;

    if (!navGrid) {
      camera.position.set(curX + moveX, EYE_HEIGHT, curZ + moveZ);
      return;
    }

    // Axis-separated sliding collision so customer never clips through obstacles or walls
    let nextX = curX;
    let nextZ = curZ;
    if (canCustomerStandAt(navGrid, curX + moveX, curZ)) {
      nextX = curX + moveX;
    }
    if (canCustomerStandAt(navGrid, nextX, curZ + moveZ)) {
      nextZ = curZ + moveZ;
    }

    camera.position.set(nextX, EYE_HEIGHT, nextZ);
  });

  return null;
}
