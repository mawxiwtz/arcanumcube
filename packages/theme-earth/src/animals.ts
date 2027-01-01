import { EarthNode } from './scene.js';
import { Shapes, random } from './shapes.js';
import type { Settings } from './settings.js';

export type Species = 'Macaw' | 'Gull' | 'Eagle' | 'Whale' | 'Camel' | 'Sailboat' | 'Yeti' | 'Airplane';
export function animal(kind: Species, config: Settings, scarf = 0xe82836) {
    const root = new EarthNode();
    root.name = kind;
    const p = config.props;
    const body = new Shapes();
    let resting = false;
    const motions: ((t: number, burst: number) => void)[] = [];
    const fly = kind === 'Airplane' || kind === 'Macaw' || kind === 'Gull' || kind === 'Eagle';
    const scale =
        p.scale *
        (kind === 'Airplane'
            ? p.airplaneScale
            : fly
              ? p.birdScale
              : kind === 'Whale'
                ? p.whaleScale
                : kind === 'Camel'
                  ? p.camelScale
                  : kind === 'Yeti'
                    ? p.yetiScale
                    : p.shipScale);
    root.scale.setScalar(scale);
    if (kind === 'Airplane') {
        const red = 0xe23926,
            cream = 0xfff6d2;
        body.rod([-0.19, 0, 0], [0.105, 0, 0], 0.014, 0.046, cream, 8);
        body.rod([0.105, 0, 0], [0.148, 0, 0], 0.046, 0.032, red, 8);
        body.oval(0.013, 0, 0.032, 0.052, 0.031, 0.034, 0x3c8cba, 8);
        body.box(0.027, 0, 0.005, 0.08, 0.44, 0.013, cream);
        for (const side of [-1, 1]) body.box(0.027, 0.199 * side, 0.005, 0.081, 0.044, 0.014, red);
        body.box(-0.15, 0, 0.014, 0.054, 0.17, 0.012, red);
        body.box(-0.16, 0, 0.042, 0.046, 0.011, 0.062, red);
        const propeller = new Shapes();
        propeller.box(0, 0, 0, 0.011, 0.022, 0.148, 0x343037);
        propeller.oval(0.006, 0, 0, 0.02, 0.017, 0.017, 0xffc22d);
        const rotor = propeller.mesh('Propeller');
        rotor.position.x = 0.157;
        root.add(rotor);
        motions.push((t) => {
            rotor.rotation.x = t * 28;
            root.rotation.x = 0.18 * Math.sin(t * 1.37);
        });
    } else if (fly) {
        const tint = kind === 'Macaw' ? 0xff3829 : kind === 'Gull' ? 0xffffff : 0x673221;
        body.oval(0, 0, 0, 0.069, 0.027, 0.032, tint);
        body.oval(0.054, 0, 0.022, 0.03, 0.028, 0.026, kind === 'Eagle' ? 0xfffff7 : tint);
        body.rod([0.072, 0, 0.021], [0.111, 0, 0.008], 0.015, 0, 0xffae19);
        body.tri([0, -0.016, 0], [-0.14, 0, -0.017], [0, 0.016, 0], tint);
        for (const sign of [-1, 1]) {
            const wing = new Shapes();
            wing.tri([0.04, 0, 0], [-0.05, 0, 0], [0.008, 0.095 * sign, 0.016], tint);
            wing.tri(
                [-0.05, 0, 0],
                [0.008, 0.095 * sign, 0.016],
                [-0.063, 0.166 * sign, 0.023],
                kind === 'Macaw' ? 0x2271cc : 0x303d58,
            );
            const mesh = wing.mesh('Wing');
            root.add(mesh);
            motions.push((t) => {
                mesh.rotation.x = sign * (0.2 + Math.sin(t * 9) * (0.32 + 0.28 * Math.sin(t * 2)));
            });
            body.oval(0.064, 0.025 * sign, 0.026, 0.006, 0.004, 0.006, 0x172538, 4);
        }
    } else if (kind === 'Whale') {
        body.oval(0.015, 0, 0, 0.166, 0.089, 0.076, 0x315380, 9);
        body.oval(0.03, 0, -0.029, 0.142, 0.083, 0.052, 0xebfaff, 8);
        body.rod([-0.065, 0, 0], [-0.215, 0, 0], 0.068, 0.024, 0x284b7d);
        const tail = new Shapes();
        for (const sign of [-1, 1]) {
            body.oval(0.105, 0.072 * sign, 0.012, 0.011, 0.008, 0.012, 0x101835);
            body.oval(0, 0.087 * sign, -0.014, 0.036, 0.071, 0.014, 0x345781);
            tail.tri([0.02, 0, 0], [-0.078, 0, 0], [-0.102, 0.103 * sign, 0.012], 0x28496a);
        }
        const fin = tail.mesh('Fluke');
        fin.position.x = -0.196;
        root.add(fin);
        const water = new Shapes();
        for (let i = -2; i <= 2; i++) {
            water.rod([0, 0, 0], [i * 0.022, 0, 0.14 - Math.abs(i) * 0.016], 0.009, 0.005, 0xd5ffff, 5);
            water.oval(i * 0.032, 0, 0.165 - Math.abs(i) * 0.025, 0.012, 0.012, 0.015, 0xffffff, 5);
        }
        const spray = water.mesh('Spout');
        spray.position.set(0.043, 0, 0.056);
        root.add(spray);
        const rng = random(config.seed);
        const duration = 1.2;
        const pause = 0.5;
        let resumeAt = -Infinity;
        let swimTime = 0;
        let start: number | undefined;
        let previous = -Infinity;
        motions.push((t) => {
            if (start === undefined || t < previous) {
                start = t + 3 + rng() * 5;
                resumeAt = -Infinity;
                swimTime = t;
                previous = t;
            }
            if (t >= start + duration) {
                resumeAt = start + duration + pause;
                start = t + 6 + rng() * 10;
            }
            spray.visible = t >= start;
            if (spray.visible) spray.scale.setScalar(Math.sin((Math.PI * (t - start)) / duration));
            resting = t >= start - pause || t < resumeAt;
            if (!resting) swimTime += t - previous;
            previous = t;
            fin.rotation.y = Math.sin(swimTime * 5) * 0.53;
            root.rotation.y = 0.13 * Math.sin(swimTime * 2.5);
        });
    } else if (kind === 'Yeti') {
        const fur = 0xc5eaff,
            skin = 0xe4c6a6;
        body.oval(0, 0, 0.164, 0.089, 0.115, 0.119, fur, 9);
        body.oval(0.05, 0, 0.155, 0.052, 0.084, 0.09, 0xffffff);
        body.oval(0.014, 0, 0.282, 0.09, 0.101, 0.092, 0xfaffff, 9);
        body.oval(0.082, 0, 0.28, 0.041, 0.079, 0.058, skin, 9);
        body.oval(0.12, 0, 0.268, 0.015, 0.027, 0.013, 0x172b4e);
        body.rod([0, 0, 0.213], [0, 0, 0.245], 0.103, 0.094, scarf, 10);
        body.box(0.094, 0.043, 0.181, 0.022, 0.04, 0.098, scarf);
        for (const side of [-1, 1]) {
            body.oval(0.118, side * 0.032, 0.294, 0.009, 0.01, 0.012, 0x11203c);
            body.rod([0.01, side * 0.072, 0.328], [-0.012, side * 0.108, 0.387], 0.024, 0, 0x82513d);
            const arm = new Shapes();
            arm.rod([0, 0, 0], [0.012, side * 0.034, -0.108], 0.048, 0.036, fur);
            arm.oval(0.012, side * 0.034, -0.118, 0.037, 0.037, 0.041, skin);
            const hand = arm.mesh('Arm');
            hand.position.set(0, side * 0.098, 0.201);
            const leg = new Shapes();
            leg.rod([0, 0, 0], [0, 0, -0.078], 0.045, 0.036, fur);
            leg.oval(0.017, 0, -0.084, 0.059, 0.043, 0.032, skin);
            const foot = leg.mesh('Leg');
            foot.position.set(0, side * 0.047, 0.109);
            root.add(hand);
            root.add(foot);
            motions.push((t, burst) => {
                const stride = side * Math.sin(t * 6);
                foot.rotation.y = stride * 0.39;
                hand.rotation.y = -stride * 0.54;
                hand.rotation.x = side * burst * 2.1;
            });
        }
    } else if (kind === 'Camel') {
        const fur = 0xb46a32;
        body.oval(0, 0, 0.135, 0.117, 0.057, 0.062, fur, 7);
        body.oval(-0.018, 0, 0.174, 0.059, 0.049, 0.059, 0xc87c39);
        body.rod([-0.1, 0, 0.14], [-0.15, 0, 0.085], 0.009, 0.006, 0x64311d);
        const neck = new Shapes();
        neck.rod([0, 0, 0], [0.044, 0, 0.116], 0.032, 0.021, fur);
        neck.oval(0.065, 0, 0.122, 0.047, 0.027, 0.027, 0xd9934d);
        neck.oval(0.096, 0, 0.114, 0.027, 0.023, 0.017, 0x663b2a);
        for (const sign of [-1, 1]) {
            neck.oval(0.061, 0.024 * sign, 0.13, 0.006, 0.005, 0.006, 0x221c22);
            neck.rod([0.038, 0.013 * sign, 0.14], [0.026, 0.021 * sign, 0.17], 0.009, 0.003, fur);
        }
        const head = neck.mesh('Neck');
        head.position.set(0.08, 0, 0.15);
        root.add(head);
        motions.push((t, b) => {
            head.rotation.y = 0.1 * Math.sin(t * 3) - b * 0.4;
        });
        for (const x of [-0.073, 0.073])
            for (const y of [-0.034, 0.034]) {
                const leg = new Shapes();
                leg.rod([0, 0, 0], [0, 0, -0.112], 0.019, 0.01, fur, 5);
                leg.box(0.007, 0, -0.11, 0.038, 0.023, 0.018, 0x603421);
                const limb = leg.mesh('Leg');
                limb.position.set(x, y, 0.12);
                root.add(limb);
                motions.push((t) => {
                    limb.rotation.y = Math.sign(x * y) * 0.32 * Math.sin(t * 8);
                });
            }
    } else {
        body.rod([-0.15, 0, 0], [0.11, 0, 0], 0.046, 0.072, 0xb74426);
        body.rod([0.11, 0, 0], [0.186, 0, 0.034], 0.072, 0, 0xae392b);
        body.box(-0.01, 0, 0.045, 0.28, 0.12, 0.028, 0xffc362);
        body.rod([-0.023, 0, 0.05], [-0.023, 0, 0.322], 0.008, 0.006, 0x633423);
        body.tri([-0.031, 0, 0.295], [-0.031, 0, 0.089], [-0.15, 0, 0.089], 0xfff4da);
        body.tri([-0.013, 0, 0.257], [0.128, 0, 0.087], [-0.013, 0, 0.087], 0xfffdf4);
        body.tri([-0.023, 0, 0.32], [-0.102, 0, 0.301], [-0.023, 0, 0.279], 0xf02335);
        motions.push((t) => {
            root.rotation.x = Math.sin(t * 2.1) * 0.11;
            root.rotation.y = Math.sin(t * 1.63) * 0.084;
        });
    }
    const bodyMesh = body.mesh('Body');
    root.add(bodyMesh);
    return {
        kind,
        root,
        fly,
        scale,
        pose(time: number, burst: number) {
            for (const move of motions) move(time, burst);
            return resting;
        },
    };
}
