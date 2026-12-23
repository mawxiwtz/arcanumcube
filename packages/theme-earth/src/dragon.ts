import { Group, type Material, type Mesh } from 'three';
import { Shapes, clamp, random, tau, type V } from './shapes.js';
import type { Settings } from './settings.js';

function ease(x: number) {
    const u = clamp(x);
    return u * u * (3 - 2 * u);
}

// The mouth points along local +X. Each tongue tapers from a bright core to a red tip.
function makeFlame(material: Material) {
    const fire = new Shapes();
    for (let i = 0; i < 7; i++) {
        const angle = (i * tau) / 6;
        const y = i ? Math.cos(angle) * 0.083 : 0;
        const z = i ? Math.sin(angle) * 0.083 : 0;
        const tip: V = [i ? 0.39 + 0.055 * (i % 3) : 0.56, y, z];
        const ring = (j: number): V => [
            tip[0] * 0.64,
            y * 0.52 + 0.035 * Math.cos((j * tau) / 5),
            z * 0.52 + 0.035 * Math.sin((j * tau) / 5),
        ];
        for (let j = 0; j < 5; j++) {
            const a = ring(j),
                b = ring(j + 1);
            fire.tri([0, 0, 0], a, b, i % 2 ? 0xff8c0b : 0xffdc42, 3);
            fire.tri(a, tip, b, i ? 0xff4308 : 0xffac13, 2);
        }
    }
    return fire.mesh(material, 'Dragon flame');
}

export function dragon(config: Settings, material: Material) {
    const root = new Group();
    root.name = 'Red Dragon';
    const scale = config.props.scale * config.props.dragonScale;
    root.scale.setScalar(scale);
    const red = 0xe52224,
        gold = 0xffca28,
        crimson = 0x93152b;
    const torso = new Shapes();
    torso.oval(0, 0, 0, 0.113, 0.057, 0.061, red, 9);
    torso.oval(0.016, 0, -0.031, 0.091, 0.041, 0.036, gold, 8);
    for (let i = 0; i < 4; i++) {
        const x = 0.043 - i * 0.038;
        torso.rod([x, 0, 0.042], [x - 0.019, 0, 0.086 - i * 0.007], 0.014, 0, crimson, 4);
    }
    const body = torso.mesh(material, 'Dragon body');
    root.add(body);
    const tailShape = new Shapes();
    tailShape.rod([0, 0, 0], [-0.17, 0, 0.018], 0.037, 0.005, red);
    tailShape.rod([0, 0, -0.03], [-0.17, 0, 0.014], 0.014, 0.003, gold);
    tailShape.rod([-0.148, 0, 0.016], [-0.19, 0, 0.026], 0.016, 0, crimson, 4);
    const tail = tailShape.mesh(material, 'Dragon tail');
    tail.position.x = -0.069;
    body.add(tail);
    const wings: { mesh: Mesh; side: number }[] = [];
    for (const side of [-1, 1]) {
        for (const x of [-0.056, 0.055]) {
            const leg = new Shapes();
            leg.rod([0, 0, 0], [-0.018, side * 0.011, -0.042], 0.019, 0.012, red);
            leg.oval(-0.012, side * 0.011, -0.042, 0.021, 0.013, 0.012, crimson);
            leg.rod([0, side * 0.011, -0.044], [0.016, side * 0.011, -0.049], 0.007, 0, 0xffebbe, 4);
            const foot = leg.mesh(material, 'Dragon leg');
            foot.position.set(x, side * 0.035, -0.026);
            body.add(foot);
        }
        const wing = new Shapes();
        const wrist: V = [0.047, side * 0.107, 0.043];
        const edge: V[] = [
            [0, 0, 0],
            [-0.103, side * 0.05, 0],
            [-0.079, side * 0.099, 0.007],
            [-0.144, side * 0.151, -0.009],
            [-0.087, side * 0.17, 0.012],
            [-0.097, side * 0.242, 0],
        ];
        wing.rod([0, 0, 0], wrist, 0.014, 0.009, crimson);
        for (let i = 1; i < edge.length; i++) {
            wing.tri(wrist, edge[i - 1], edge[i], i % 2 ? 0xff4930 : red);
            if (i % 2) wing.rod(wrist, edge[i], 0.007, 0.002, crimson, 4);
        }
        const mesh = wing.mesh(material, 'Dragon wing');
        mesh.position.set(0.014, side * 0.035, 0.029);
        body.add(mesh);
        wings.push({ mesh, side });
    }
    const headShape = new Shapes();
    headShape.rod([0, 0, 0], [0.065, 0, 0.012], 0.041, 0.03, red);
    headShape.rod([0, 0, -0.033], [0.065, 0, -0.013], 0.019, 0.013, gold);
    headShape.oval(0.076, 0, 0.014, 0.049, 0.046, 0.042, red, 8);
    headShape.box(0.125, 0, 0.01, 0.067, 0.059, 0.032, red);
    for (const side of [-1, 1]) {
        headShape.rod([0.061, side * 0.024, 0.041], [0.017, side * 0.044, 0.09], 0.014, 0, 0xffedb8);
        headShape.oval(0.096, side * 0.035, 0.025, 0.014, 0.01, 0.012, gold);
        headShape.oval(0.101, side * 0.042, 0.025, 0.004, 0.004, 0.008, 0x231225);
        headShape.rod([0.139, side * 0.022, -0.004], [0.139, side * 0.022, -0.02], 0.006, 0, 0xffedb8, 4);
    }
    const head = headShape.mesh(material, 'Dragon head');
    head.position.set(0.065, 0, 0.008);
    body.add(head);
    const chin = new Shapes();
    chin.box(0.034, 0, 0, 0.07, 0.052, 0.014, gold);
    const jaw = chin.mesh(material, 'Dragon jaw');
    jaw.position.set(0.084, 0, -0.014);
    head.add(jaw);
    const flame = makeFlame(material);
    flame.position.set(0.149, 0, -0.022);
    flame.visible = false;
    head.add(flame);

    const rng = random(config.seed ^ 0xd4a6);
    const inhale = 0.85,
        thrust = 0.25,
        burn = 2,
        recover = 0.75;
    let next: number | undefined;
    let previous = -Infinity;
    return {
        root,
        scale,
        fly: true,
        pose(t: number) {
            if (next === undefined || t < previous) next = t + 4 + rng() * 5;
            previous = t;
            const elapsed = t - next;
            const fireTime = elapsed - inhale - thrust;
            if (fireTime >= burn + recover) next = t + 7 + rng() * 9;
            const lift = ease(elapsed / inhale) * (1 - ease((elapsed - inhale) / thrust));
            const aim = ease((elapsed - inhale) / thrust) * (1 - ease((fireTime - burn) / recover));
            body.rotation.y = -0.71 * lift + 0.28 * aim;
            body.scale.set(1, 1 + 0.2 * lift, 1 + 0.22 * lift);
            head.rotation.y = -0.14 * lift + 0.91 * aim;
            head.position.x = 0.065 - 0.02 * lift + 0.031 * aim;
            jaw.rotation.y = 0.19 * lift + 0.48 * aim;
            tail.rotation.z = 0.26 * Math.sin(t * 4);
            for (const { mesh, side } of wings) mesh.rotation.x = side * (0.22 + 0.56 * Math.sin(t * 8) + 0.27 * lift);
            flame.visible = fireTime >= 0 && fireTime < burn;
            if (flame.visible) {
                const intensity = ease(fireTime / 0.16) * ease((burn - fireTime) / 0.22);
                const width = intensity * (1 + 0.14 * Math.sin(t * 37));
                flame.scale.set(intensity * (1 + 0.08 * Math.sin(t * 29)), width, width);
                flame.rotation.x = t * 5;
            }
            return elapsed >= 0 && fireTime < burn + recover;
        },
    };
}
