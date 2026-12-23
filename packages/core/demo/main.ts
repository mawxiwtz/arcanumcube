import * as THREE from 'three';
import { ArcanumCubeCore, FACES, getFaceNormal, getTwistRule, TWISTS } from '@arcanumcube/core';

const canvas = document.querySelector('canvas')!;
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xffffff, 0x4d5672, 3));
const light = new THREE.DirectionalLight(0xffffff, 2);
light.position.set(3, 6, 7);
scene.add(light);
const cube = new ArcanumCubeCore();
const palette = [0xffffe9, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f];
const body = new THREE.BoxGeometry(0.99, 0.99, 0.99);
const stickerGeometry = new THREE.PlaneGeometry(0.83, 0.83);
const base = new THREE.MeshStandardMaterial({ color: 0x22242b });
const materials = palette.map((color) => new THREE.MeshStandardMaterial({ color }));
const groups = new Map<number, THREE.Group>();

let snapshot = cube.snapshot();
for (const piece of snapshot.pieces) {
    if (piece.kind === 'axis') continue;
    const group = new THREE.Group();
    group.add(new THREE.Mesh(body, base));
    for (const { color } of piece.stickers) {
        const normal = new THREE.Vector3(...getFaceNormal(FACES[color]));
        const sticker = new THREE.Mesh(stickerGeometry, materials[color]);
        sticker.position.copy(normal).multiplyScalar(0.507);
        sticker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        group.add(sticker);
    }
    scene.add(group);
    groups.set(piece.id, group);
}

const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const turn = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const basis = axes.map(() => new THREE.Vector3());
let next = TWISTS[0];
let start: number | undefined;
let width = 0;
let height = 0;
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setAnimationLoop((time) => {
    start ??= time;
    if (time - start > 950) {
        cube.twist(next);
        snapshot = cube.snapshot();
        next = TWISTS[Math.floor(Math.random() * TWISTS.length)];
        start = time;
    }
    const { axis, layer, turns } = getTwistRule(next);
    const p = Math.max(0, Math.min(1, (time - start - 420) / 530));
    turn.setFromAxisAngle(axes[axis], ((turns * Math.PI) / 2) * p * p * (3 - 2 * p));
    for (const piece of snapshot.pieces) {
        const group = groups.get(piece.id);
        if (!group || !piece.orientation) continue;
        group.position.set(...piece.position).multiplyScalar(1.04);
        piece.orientation.forEach((vector, i) => basis[i].set(...vector));
        group.quaternion.setFromRotationMatrix(matrix.makeBasis(basis[0], basis[1], basis[2]));
        if (piece.position[axis] === layer) {
            group.position.applyQuaternion(turn);
            group.quaternion.premultiply(turn);
        }
    }
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }
    camera.position.set(9 * Math.sin(time / 2800), 3.8, 9 * Math.cos(time / 2800));
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
});
